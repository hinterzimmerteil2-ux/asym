'use strict';

const { MessageType, Security, GameMap, Cosmetics, Characters, distanceBetween, PATIENT_HP_MIN, CHAT_MAX_LENGTH, CHAT_HISTORY_LIMIT, CHAT_RATE_LIMIT_MS, MUTATIONS, HEART_RANGE, Boss, MODES } = require('./RoomShared');

module.exports = {
  /**
   * Cambia el nombre visible del jugador dentro de esta sala (chat,
   * lista de jugadores, cartel de fin de partida). El nombre "real" de
   * la cuenta/invitado vive en el JWT y se actualiza aparte vía HTTP
   * (/auth/update-name), esto solo mantiene en sincro lo que ya se
   * está mostrando en una sala sin forzar una reconexión.
   */
  setCosmetics(playerId, selection) {
    const player = this.players.get(playerId);
    if (!player) return;
    player.cosmetics = Cosmetics.sanitize(selection);
    this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId });
  },
  setDisplayName(playerId, displayName) {
    const player = this.players.get(playerId);
    if (!player) return;
    const trimmed = typeof displayName === 'string' ? displayName.trim().slice(0, 30) : '';
    if (!trimmed) return;
    player.name = trimmed;
    this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId });
  },
  /**
   * El host elige manualmente quién es el Curador, en vez de que siempre
   * sea el primero en entrar. Solo tiene efecto en el lobby, antes de
   * iniciar la partida.
   */
  setAsymRole(requesterId, targetPlayerId) {
    if (this.phase !== 'lobby') {
      this.sendTo(requesterId, MessageType.ERROR, { message: 'Solo puedes cambiar el rol antes de iniciar la partida. Tarde, causa.' });
      return;
    }
    if (requesterId !== this.hostId || this.isDefault) {
      this.sendTo(requesterId, MessageType.ERROR, { message: this.isDefault ? 'En las salas predeterminadas el Curador se vota' : 'Solo el host decide quién es el Curador. Calma, causa.' });
      return;
    }
    if (targetPlayerId === 'random') {
      const hs = [...this.players.entries()].filter(([, p]) => !p.isBot).map(([id]) => id);
      if (hs.length) targetPlayerId = hs[Math.floor(Math.random() * hs.length)];
    }
    const target = this.players.get(targetPlayerId);
    if (!target) {
      this.sendTo(requesterId, MessageType.ERROR, { message: 'Ese jugador ya se esfumó de la sala.' });
      return;
    }
    for (const [id, p] of this.players) {
      const wasAsym = p.isAsymRole;
      p.isAsymRole = id === targetPlayerId;
      if (p.isAsymRole && !wasAsym && !p.characterId) {
        p.characterId = Characters.DEFAULT_CHARACTER_ID;
      }
    }
    this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId });
  },
  /**
   * El Curador elige entre los personajes disponibles (mismas stats,
   * solo cambia nombre/arma). Solo en el lobby.
   */
  selectCharacter(playerId, characterId) {
    if (this.phase !== 'lobby') {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Personaje solo se elige antes de iniciar la partida. Ya fue.' });
      return;
    }
    const player = this.players.get(playerId);
    if (!player || !player.isAsymRole) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Personaje: solo lo elige el Curador' });
      return;
    }
    const validIds = Characters.getUnlockedCharacterIds();
    if (!validIds.includes(characterId)) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Ese personaje no existe, pe.' });
      return;
    }
    player.characterId = characterId;
    this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId });
  },
  /**
   * El host elige qué mapa se juega la próxima partida, solo en el
   * lobby. mapId debe existir en el catálogo de GameMap (incluye los
   * mapas guardados desde el editor visual).
   */
  castVote(playerId, kind, value) {
    if (!this.isDefault || this.phase !== 'lobby') return;
    const player = this.players.get(playerId);
    if (!player || player.isBot || !this.votes[kind]) return;
    if (kind === 'bots') {
      if (![0, 4, 8, 12, 16].includes(value)) return;
    } else if (kind === 'map') {
      if (!GameMap.MAPS[value] || String(value).startsWith('c_')) return;
    } else if (kind === 'mutation') {
      if (!MUTATIONS[value]) return;
    } else if (kind === 'mode') {
      if (!MODES.includes(value) || !this.modeVoteOpen()) return;
    } else if (kind === 'supers') {
      if (value !== 'on' && value !== 'off') return;
    } else if (kind === 'curator') {
      const target = this.players.get(value);
      if (value !== 'random' && (!target || target.isBot)) return;
    }
    if (this.votes[kind][playerId] === value) delete this.votes[kind][playerId];
    else this.votes[kind][playerId] = value;
    this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId, votes: this.votes, modeVoteOpen: this.modeVoteOpen() });
  },
  bossSize(playerId, size) {
    if (this.bossActive && this.players.get(playerId)?.isBoss) Boss.setSize(this, playerId, size, this.clock());
  },
  bossCrouch(playerId, on) {
    if (this.bossActive && this.players.get(playerId)?.isBoss) Boss.setCrouch(this, playerId, on);
  },
  setBoss(requesterId, on, bossId) {
    if (this.phase !== 'lobby' || requesterId !== this.hostId || this.isDefault) return;
    this.bossOn = Boolean(on);
    this.bossId = bossId && bossId !== 'random' && this.players.has(bossId) ? bossId : null;
    this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId, bossOn: this.bossOn, bossId: this.bossId });
  },
  superSummary() {
    return { supersMode: this.supersMode, superIds: [...this.superIds] };
  },
  setSupers(requesterId, mode, ids) {
    if (this.phase !== 'lobby' || requesterId !== this.hostId || this.isDefault) return;
    this.supersMode = ['off', 'all', 'some'].includes(mode) ? mode : 'off';
    const humans = new Set([...this.players.entries()].filter(([, p]) => !p.isBot).map(([id]) => id));
    this.superIds = new Set((Array.isArray(ids) ? ids : []).filter((id) => humans.has(id)));
    this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId, ...this.superSummary() });
  },
  setSuperPref(playerId, on) {
    if (this.phase !== 'lobby' || !this.isDefault || !this.players.has(playerId) || this.players.get(playerId).isBot) return;
    if (on) this.superIds.add(playerId); else this.superIds.delete(playerId);
    this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId, ...this.superSummary() });
  },
  modeVoteOpen() {
    return (this.matchCount + 1) % 4 === 0;
  },
  setMode(requesterId, mode, secondId) {
    if (this.phase !== 'lobby' || requesterId !== this.hostId || this.isDefault || !MODES.includes(mode)) return;
    this.mode = mode;
    this.secondCuratorId = mode === 'dual' && secondId && secondId !== 'random' && this.players.has(secondId) ? secondId : null;
    this.secondCuratorRandom = mode === 'dual' && (!secondId || secondId === 'random');
    this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId, mode: this.mode, secondCuratorId: this.secondCuratorId, secondCuratorRandom: Boolean(this.secondCuratorRandom) });
  },
  clearSecondCurator() {
    for (const p of this.players.values()) {
      if (p.isSecondCurator) { p.isAsymRole = false; p.isSecondCurator = false; }
      p.curatorMult = 1;
      p.curatorSpeed = 1;
    }
  },
  applyMode() {
    this.clearSecondCurator();
    this.sharedHp = null;
    this.modeStart = this.clock();
    this.infectionInit = false;
    this.infectionLms = false;
    this.lastGravityFactor = 1;
    if (this.mode !== 'dual') return;
    const main = [...this.players.entries()].find(([, p]) => p.isAsymRole);
    if (!main) return;
    let second = this.secondCuratorId && this.secondCuratorId !== main[0] && this.players.has(this.secondCuratorId) ? this.secondCuratorId : null;
    if (!second) {
      const cands = [...this.players.entries()].filter(([id, p]) => id !== main[0] && !p.isBot).map(([id]) => id);
      const bots = [...this.players.entries()].filter(([id, p]) => id !== main[0] && p.isBot).map(([id]) => id);
      const list = cands.length ? cands : bots;
      second = list.length ? list[Math.floor(Math.random() * list.length)] : null;
    }
    if (!second) { this.mode = 'normal'; return; }
    const sp = this.players.get(second);
    sp.isAsymRole = true;
    sp.isSecondCurator = true;
    if (!sp.characterId) sp.characterId = Characters.DEFAULT_CHARACTER_ID;
    main[1].curatorMult = 1.3; main[1].curatorSpeed = 0.88;
    sp.curatorMult = 0.7; sp.curatorSpeed = 1.12;
  },
  modeGravityFactor(now) {
    if (this.mode !== 'gravity' || this.phase !== 'action') return 1;
    if (this.gameState.lms) return 0.45;
    const t = (((now - (this.modeStart || now)) / 1000) % 60 + 60) % 60;
    return t < 25 ? 1 : t < 40 ? 0.45 : t < 45 ? 1 : 1.6;
  },
  tickGravityMode(now) {
    const f = this.modeGravityFactor(now);
    if (f === this.lastGravityFactor) return;
    this.lastGravityFactor = f;
    this.broadcast(MessageType.MODE_EVENT, { kind: 'gravity', factor: f });
  },
  tickInfection(now, dt) {
    const gs = this.gameState;
    const pats = Object.entries(gs.patients).filter(([, p]) => p.status === 'alive');
    if (!this.infectionInit && pats.length) {
      this.infectionInit = true;
      const [, first] = pats[Math.floor(Math.random() * pats.length)];
      first.infected = true;
    }
    if (gs.lms && !this.infectionLms) {
      this.infectionLms = true;
      for (const [, p] of pats) p.infected = true;
    }
    const infected = pats.filter(([, p]) => p.infected);
    for (const [, p] of infected) p.hp = Math.max(PATIENT_HP_MIN + 1, p.hp - 0.5 * this.hpDt(dt));
    for (const [id, p] of pats) {
      if (p.infected) continue;
      const e = gs.entities[id];
      if (!e) continue;
      const near = infected.some(([iid]) => gs.entities[iid] && distanceBetween(e, gs.entities[iid]) < 2.5);
      p.contagion = near ? (p.contagion || 0) + dt : Math.max(0, (p.contagion || 0) - dt);
      if (p.contagion >= 4) { p.infected = true; p.contagion = 0; }
    }
  },
  sendHeartbeats() {
    const gs = this.gameState;
    const curators = [...this.players.entries()].filter(([, p]) => p.isAsymRole).map(([id]) => gs.entities[id]).filter(Boolean);
    for (const [id, p] of this.players) {
      if (p.isBot || p.isAsymRole) continue;
      const patient = gs.patients[id];
      const entity = gs.entities[id];
      if (!patient || patient.status !== 'alive' || !entity) continue;
      let d = Infinity;
      for (const c of curators) d = Math.min(d, distanceBetween(entity, c));
      const level = d >= HEART_RANGE ? 0 : Math.round((1 - d / HEART_RANGE) * 100) / 100;
      this.sendTo(id, MessageType.HEARTBEAT, { level });
    }
  },
  tickMode(now, dt = 0.05) {
    if (this.phase !== 'action') return;
    if (this.mode === 'infection') { this.tickInfection(now, dt); return; }
    if (this.mode === 'gravity') { this.tickGravityMode(now); return; }
    if (this.mode !== 'shared') return;
    const entries = Object.values(this.gameState.patients);
    const alive = entries.filter((p) => p.status === 'alive');
    if (!alive.length) return;
    const ended = entries.find((p) => p.status === 'eliminated' || p.status === 'self_won');
    if (ended) {
      for (const p of alive) {
        p.status = ended.status;
        p.hp = ended.hp;
        if (ended.status === 'eliminated') this.onPatientFullyCured();
      }
      this.checkGameEndConditions();
      return;
    }
    let shared = this.sharedHp == null ? alive[0].hp : this.sharedHp;
    let sum = 0;
    for (const p of alive) sum += p.hp - shared;
    shared = Math.max(PATIENT_HP_MIN, Math.min(alive[0].maxHp, shared + sum));
    for (const p of alive) p.hp = shared;
    this.sharedHp = shared;
    if (shared <= PATIENT_HP_MIN) for (const p of alive) p.status = 'self_won';
    else if (shared >= alive[0].maxHp) { for (const p of alive) { p.status = 'eliminated'; this.onPatientFullyCured(); } }
    else return;
    this.checkGameEndConditions();
  },
  voteWinner(kind) {
    const counts = new Map();
    for (const v of Object.values(this.votes[kind])) counts.set(v, (counts.get(v) || 0) + 1);
    if (!counts.size) return null;
    const top = Math.max(...counts.values());
    const tied = [...counts.entries()].filter(([, n]) => n === top).map(([v]) => v);
    return tied[Math.floor(Math.random() * tied.length)];
  },
  prepareMap() {
    this.mapChoice = this.mapId;
    if (this.mapId === 'random') {
      this.mapSeed = this.mapSeedWanted != null ? this.mapSeedWanted : Math.floor(Math.random() * 1000000000);
      this.mapId = GameMap.generateMap(this.mapSeed);
    }
  },
  restoreMap() {
    if (this.mapChoice) this.mapId = this.mapChoice;
    this.mapChoice = null;
  },
  applyVotes() {
    const map = this.voteWinner('map');
    if (map) this.mapId = map;
    const mutation = this.voteWinner('mutation');
    if (mutation) this.mutation = mutation;
    this.mode = this.modeVoteOpen() ? (this.voteWinner('mode') || 'normal') : 'normal';
    const bots = this.voteWinner('bots');
    if (bots !== null && !this.tutorial) {
      for (const [id, p] of [...this.players.entries()]) if (p.isBot) this.removePlayer(id);
      const humans = this.players.size;
      const target = Math.min(bots, 20 - humans);
      for (let i = 0; i < target; i++) {
        this.botCounter = (this.botCounter || 0) + 1;
        const botId = `bot-${this.botCounter}`;
        this.addPlayer(botId, { readyState: 0, send() {} }, `Bot ${this.botCounter}`);
        this.players.get(botId).isBot = true;
      }
    }
    let curator = this.voteWinner('curator');
    const humanIds = [...this.players.entries()].filter(([, p]) => !p.isBot).map(([id]) => id);
    if (curator === 'random' && humanIds.length) curator = humanIds[Math.floor(Math.random() * humanIds.length)];
    if (this.bossOn && this.bossId && curator === this.bossId) {
      const others = [...this.players.entries()].filter(([id]) => id !== this.bossId);
      const humansLeft = others.filter(([, p]) => !p.isBot);
      const pool = humansLeft.length ? humansLeft : others;
      if (pool.length) curator = pool[Math.floor(Math.random() * pool.length)][0];
    }
    if (curator && this.players.has(curator)) {
      for (const [id, p] of this.players) {
        const was = p.isAsymRole;
        p.isAsymRole = id === curator;
        if (p.isAsymRole && !was && !p.characterId) p.characterId = Characters.DEFAULT_CHARACTER_ID;
      }
    }
    this.votes = { bots: {}, map: {}, mutation: {}, curator: {}, mode: {}, supers: {} };
  },
  setMutation(requesterId, id) {
    if (this.phase !== 'lobby' || requesterId !== this.hostId || this.isDefault || !MUTATIONS[id]) return;
    this.mutation = id;
    this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId, mutation: this.mutation });
  },
  setMap(requesterId, mapId, loaded, seed) {
    if (!loaded && !GameMap.MAPS[mapId] && typeof mapId === 'string' && mapId.startsWith('c_')) {
      require('./community').ensureMap(mapId).then(() => this.setMap(requesterId, mapId, true)).catch(() => this.sendTo(requesterId, MessageType.ERROR, { message: 'Ese mapa no existe, pe.' }));
      return;
    }
    if (this.phase !== 'lobby') {
      this.sendTo(requesterId, MessageType.ERROR, { message: 'Solo se puede cambiar el mapa antes de iniciar la partida. Ni modo.' });
      return;
    }
    if (requesterId !== this.hostId || this.isDefault) {
      this.sendTo(requesterId, MessageType.ERROR, { message: this.isDefault ? 'En las salas predeterminadas el mapa se vota' : 'Solo el host elige el mapa, calma.' });
      return;
    }
    if (!GameMap.MAPS[mapId]) {
      this.sendTo(requesterId, MessageType.ERROR, { message: 'Ese mapa no existe, pe.' });
      return;
    }
    this.mapId = mapId;
    const n = Math.floor(Number(seed));
    this.mapSeedWanted = mapId === 'random' && Number.isFinite(n) && n >= 0 && n < 1e9 ? n : null;
    this.broadcast(MessageType.ROOM_UPDATE, {
      players: this.getPlayersSummary(),
      hostId: this.hostId,
      mapId: this.mapId,
      mapSeedWanted: this.mapSeedWanted,
    });
  },
  handleChatMessage(playerId, rawText) {
    const player = this.players.get(playerId);
    if (!player) return;
    if (typeof rawText !== 'string' || rawText.trim().length === 0) return;

    const now = this.clock();
    const lastSent = this.lastChatAt.get(playerId) || 0;
    if (now - lastSent < CHAT_RATE_LIMIT_MS) return;
    this.lastChatAt.set(playerId, now);

    const text = Security.cleanText(rawText, CHAT_MAX_LENGTH);
    if (!text) return;
    const entry = { playerId, playerName: player.name, text, timestamp: now };

    if (this.isGhost(playerId)) {
      const ghostEntry = { ...entry, ghost: true };
      for (const id of this.players.keys()) if (this.isGhost(id)) this.sendTo(id, MessageType.CHAT_BROADCAST, ghostEntry);
      return;
    }

    this.chatHistory.push(entry);
    if (this.chatHistory.length > CHAT_HISTORY_LIMIT) this.chatHistory.shift();

    this.broadcast(MessageType.CHAT_BROADCAST, entry);
  }
};
