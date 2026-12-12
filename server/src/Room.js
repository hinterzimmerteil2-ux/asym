const { MessageType, encode, Delta, GameMap, Characters, Cards, Roles, Resources, Towers, Stats, Oi, SuperAbilities, CardEffects, Hitbox, SERUM_RADIUS, SERUM_ACTIVE_MS, groundAt, blockedAt, distanceBetween, euclid, reachPoint, handBox, handHit, MAX_PLAYERS, TICK_RATE_MS, PATIENT_HP_START, PATIENT_HP_MAX, PATIENT_HP_MIN, TUTORIAL_PATIENT_HP_MAX, CURE_AMOUNT, M1_REACH, M1_RADIUS, M1_WINDOW_MS, GAME_DURATION_MS, TIME_BONUS_MAX_MS, LMS_TIMER_RESET_MS, MOVE_SPEED, CURATOR_SPEED_BONUS, CURATOR_DRAIN_FACTOR, JUMP_VELOCITY, STEP_UP, DASH_STEP_UP, STEP_DOWN, FALL_ENDLAG_MIN, FALL_ENDLAG_MS, GRAVITY, MUTATIONS, RAGDOLL_POP, GETUP_ENDLAG_MS, LOBBY_GRAVITY_FACTOR, GROUND_Y, INTERACTION_RADIUS, FAST_MULTIPLIER, SPRINT_CARD_MULTIPLIER, RELOCATE_INTERVAL_MS, CURATOR_HP_START, CURATOR_HP_MAX, MODULE_CARRY_SLOW, ROLL_PUSH_SPEED, ROLL_PUSH_MS, ROLL_KNOCKBACK_SPEED, ROLL_KNOCKBACK_MS, ROLL_RAGDOLL_MS, CHANNEL_MS, CHANNEL_BEAT_MS, CHANNEL_BEATS, CHANNEL_SLOW, ROLL_HIT_WIDTH, PEREZA_SPEED_PER_LEVEL, ACETIL_ALLY_RADIUS, ACETIL_ALLY_STEP, ALLY_BOOST_MAX_LEVEL, ACETIL_FATIGUE_FACTOR, CURATOR_SPAWN_DELAY_MS, CURATOR_FLOJERA_BONUS, ROLL_EXHAUST_RAGDOLL_MS, HIT_WINDOW_MS, GHOST_REVEAL_MS, GHOST_REVEAL_COOLDOWN_MS, GHOST_REVEAL_MAX_USES, FLOJERA_MAX, FLOJERA_DRAIN_PER_SEC, FLOJERA_REGEN_PER_SEC, REST_DELAY_MS, REST_REGEN_FACTOR, RUN_STREAK_RAMP, RUN_STREAK_MAX, EXHAUST_REGEN_BLOCK_MS, FLOJERA_SLOW_MULTIPLIER, FLOJERA_EXHAUST_LOCKOUT_MS, PLAYER_HALF, PLAYER_HEIGHT, PARAGUAY_HIT_END_MS, PARAGUAY_END_MS, PARAGUAY_DRAIN_FACTOR, ACETIL_DRAIN_FACTOR, LOBBY_WAIT_MS, Status, EMOTES, EMOTE_COOLDOWN_MS, LMS_GIMMICKS, ownHidden, RagdollBody, clampUnit, DESGRACIA_AXES, DG_DOUBLE_CURE_MS, SD_EASY, SD_NORMAL, Boss, AIR_DRAG, DEAD_WS, GRACE_LOBBY_MS, GRACE_ACTION_MS, HP_SCALE_SHARE, TIME_KEY, COOLDOWN_SCALE_SHARE } = require('./RoomShared');
const RoomBots = require('./RoomBots');
const RoomAdmin = require('./RoomAdmin');
const RoomLobby = require('./RoomLobby');
const RoomZones = require('./RoomZones');
const RoomCards = require('./RoomCards');
const RoomSelfDamage = require('./RoomSelfDamage');

class Room {
  constructor(roomId) {
    this.roomId = roomId;
    this.players = new Map();
    this.hostId = null;
    this.ops = new Set();
    this.isDefault = false;
    this.startAt = null;
    this.votes = { bots: {}, map: {}, mutation: {}, curator: {}, mode: {}, supers: {} };
    this.phase = 'lobby';
    this.hitWindows = [];
    this.tickInterval = null;
    this.tickCount = 0;
    this.mutation = 'none';
    this.mode = 'normal';
    this.bossOn = false;
    this.supersMode = 'off';
    this.superIds = new Set();
    this.superSet = new Set();
    this.bossId = null;
    this.bossActive = false;
    this.secondCuratorId = null;
    this.matchCount = 0;
    this.sharedHp = null;
    this.mapId = GameMap.DEFAULT_MAP_ID; // qué mapa usa esta sala, hoy siempre 'default', preparado para elegir otro cuando exista el creador

    this.chatHistory = [];
    this.lastChatAt = new Map();

    this.gameState = {
      entities: {},
      patients: {},
      patientsInitialCount: 0,
      timeRemainingMs: GAME_DURATION_MS,
      gameOver: false,
      selfDamageObjectPositions: {},
      ghosts: {},
      zones: [],
      curator: { hp: CURATOR_HP_START, max: CURATOR_HP_MAX },
      dyn: [],
      dynVer: 0,
    };
  }

  isFull() {
    return this.players.size >= MAX_PLAYERS;
  }

  playerCount() {
    let n = 0;
    for (const pl of this.players.values()) if (!pl.isBot) n++;
    return n;
  }

  isEmpty() {
    return this.players.size === 0;
  }

  addPlayer(playerId, ws, name) {
    const isFirst = this.players.size === 0;
    this.players.set(playerId, {
      ws,
      name,
      isAsymRole: isFirst,
      characterId: isFirst ? Characters.DEFAULT_CHARACTER_ID : null,
    });
    if (isFirst) this.hostId = playerId;

    const spawnIndex = this.players.size - 1;
    const spawnAngle = (spawnIndex * (2 * Math.PI)) / MAX_PLAYERS;
    const spawnRadius = GameMap.LOBBY_AREA.spawnRadius;
    this.gameState.entities[playerId] = {
      x: Math.cos(spawnAngle) * spawnRadius,
      y: GROUND_Y,
      z: Math.sin(spawnAngle) * spawnRadius,
      velocityY: 0,
      onGround: true,
      input: { moveX: 0, moveZ: 0, jump: false, slow: false },
      skillCooldowns: {},
      noDrainUntil: 0,
      cureBoostUntil: 0,
      cureBoostFactor: 1,
      flojera: FLOJERA_MAX,
      flojeraMax: FLOJERA_MAX,
      flojeraLockedUntil: 0,
      hand: [],
      draftEndsAt: 0,
      cardCooldowns: {},
      sprintUntil: 0,
      exacerbacionLevel: 0,
      exacerbacionUntil: 0,
      perezaUntil: 0,
      rag: null,
      dashUntil: 0,
      dashVX: 0,
      dashVZ: 0,
      dashExhausted: false,
      kbUntil: 0,
      fx: {},
      kbX: 0,
      kbZ: 0,
      channel: null,
      selfDmg: null,
      faceX: 0,
      faceZ: 1,
      perezaLevel: 0,
      acetilUntil: 0,
      paraFrom: 0,
      paraUntil: 0,
      paraOn: false,
      respiroUntil: 0,
      regenBlockedUntil: 0,
      fatigueUntil: 0,
      allyBoostUntil: 0,
      allyBoostLevel: 0,
      baseCooldownUntil: 0,
    };

    this.startTickLoop();
  }

  detachPlayer(playerId, ws, onExpire) {
    const p = this.players.get(playerId);
    if (!p || p.isBot || p.ws !== ws) return false;
    p.ws = DEAD_WS;
    p.detachedAt = this.clock();
    if (p.graceTimer) clearTimeout(p.graceTimer);
    p.graceTimer = setTimeout(() => {
      const cur = this.players.get(playerId);
      if (!cur || cur.ws !== DEAD_WS) return;
      cur.graceTimer = null;
      onExpire();
    }, this.phase === 'lobby' ? GRACE_LOBBY_MS : GRACE_ACTION_MS);
    const entity = this.gameState.entities[playerId];
    if (entity && entity.input) {
      entity.input.moveX = 0;
      entity.input.moveZ = 0;
      entity.input.jump = false;
    }
    this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId });
    return true;
  }

  canResume(playerId) {
    const p = this.players.get(playerId);
    return Boolean(p) && !p.isBot;
  }

  reattachPlayer(playerId, ws) {
    const p = this.players.get(playerId);
    if (!p) return false;
    if (p.graceTimer) {
      clearTimeout(p.graceTimer);
      p.graceTimer = null;
    }
    const old = p.ws;
    p.ws = ws;
    p.detachedAt = 0;
    if (old && old !== DEAD_WS && old !== ws) {
      try { old.close(); } catch (e) {}
    }
    return true;
  }

  gameStartedPayload() {
    return {
      phase: 'action',
      resumed: true,
      mapSeed: this.mapChoice === 'random' ? this.mapSeed : null,
      state: this.gameState,
      collisionObjects: GameMap.resolveCollisionObjects(this.mapId, GameMap.areaFor(this.mapId)),
      platforms: GameMap.resolvePlatforms(this.mapId, GameMap.areaFor(this.mapId)),
      halfSize: GameMap.areaFor(this.mapId).halfSize,
      roles: Roles.list(Cards),
      superRoles: this.superSet && this.superSet.size ? Roles.supers(Cards).filter((r) => this.superEnabled(r.id.slice(6))) : [],
      superIds: this.superSet ? [...this.superSet] : [],
      hitbox: { half: PLAYER_HALF, height: PLAYER_HEIGHT, interact: INTERACTION_RADIUS },
    };
  }

  resumeFor(playerId) {
    if (this.phase !== 'action') return;
    this.sendTo(playerId, MessageType.GAME_STARTED, this.gameStartedPayload());
    const entity = this.gameState.entities[playerId];
    if (entity && entity.hand && entity.hand.length) this.sendCardOffer(playerId, entity);
  }

  removePlayer(playerId) {
    const wasAsymRole = this.players.get(playerId)?.isAsymRole;
    this.players.delete(playerId);
    this.superIds.delete(playerId);
    this.ops.delete(playerId);
    for (const kind of Object.keys(this.votes)) {
      delete this.votes[kind][playerId];
      for (const [voter, v] of Object.entries(this.votes[kind])) if (v === playerId) delete this.votes[kind][voter];
    }
    delete this.gameState.entities[playerId];
    delete this.gameState.patients[playerId];
    this.lastChatAt.delete(playerId);
    if (this.hostId === playerId) {
      const next = this.players.keys().next();
      this.hostId = next.done ? null : next.value;
    }
    // Si el Curador se desconecta en el lobby, la sala se queda sin nadie
    // en ese rol. Se lo reasignamos a otro jugador para que la partida
    // siga siendo iniciable, igual que pasa al entrar el primer jugador.
    if (wasAsymRole && this.phase === 'lobby' && this.players.size > 0) {
      const next = this.players.keys().next().value;
      const nextPlayer = this.players.get(next);
      nextPlayer.isAsymRole = true;
      if (!nextPlayer.characterId) nextPlayer.characterId = Characters.DEFAULT_CHARACTER_ID;
    }
    const humansLeft = [...this.players.values()].some((p) => !p.isBot);
    if (!humansLeft) {
      for (const id of [...this.players.keys()]) {
        this.players.delete(id);
        delete this.gameState.entities[id];
        delete this.gameState.patients[id];
      }
    }
    if (this.isEmpty()) this.stopTickLoop();
  }

  getPlayersSummary() {
    return Array.from(this.players.entries()).map(([id, p]) => {
      const characterData = p.isAsymRole ? Characters.getCharacter(p.characterId) : null;
      return {
        id,
        name: p.name,
        isAsymRole: p.isAsymRole,
        isBot: Boolean(p.isBot),
        offline: Boolean(p.detachedAt),
        op: this.isOp(id),
        cosmetics: p.cosmetics || {},
        characterId: p.isAsymRole ? (p.characterId || Characters.DEFAULT_CHARACTER_ID) : null,
        character: characterData
          ? { displayName: characterData.displayName, weaponName: characterData.weaponName, skills: this.curatorSkillsPublic(p, characterData) }
          : null,
      };
    });
  }

  isGhost(playerId) {
    if (this.phase !== 'action') return false;
    const patient = this.gameState.patients[playerId];
    return Boolean(patient) && patient.status !== 'alive';
  }

  broadcast(type, payload, excludePlayerId = null) {
    const msg = encode(type, this.outgoing(payload));
    for (const [id, p] of this.players) {
      if (id === excludePlayerId) continue;
      if (p.ws.readyState === 1) p.ws.send(msg);
    }
  }

  sendTo(playerId, type, payload) {
    const p = this.players.get(playerId);
    if (p && p.ws.readyState === 1) p.ws.send(encode(type, this.outgoing(payload)));
  }

  getCurrentArea() {
    return this.phase === 'action' ? GameMap.areaFor(this.mapId) : GameMap.LOBBY_AREA;
  }

  startTickLoop() {
    if (this.tickInterval) return;
    this.lastTickAt = this.clock();
    this.tickInterval = setInterval(() => this.tick(), TICK_RATE_MS);
  }

  stopTickLoop() {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  initGameState() {
    this.gameState.patients = {};
    this.gameState.curatorReleaseAt = this.clock() + CURATOR_SPAWN_DELAY_MS;
    this.gameState.gameOver = false;
    this.gameState.frozen = false;

    const patientIds = [];
    for (const [playerId, player] of this.players) {
      if (!player.isAsymRole && !player.isBoss) patientIds.push(playerId);
    }
    const patientSpawns = GameMap.getPatientSpawnPositions(patientIds.length, GameMap.areaFor(this.mapId), this.mapId);
    const curatorSpawn = GameMap.getCuratorSpawn(this.mapId);

    let patientIndex = 0;
    for (const [playerId, player] of this.players) {
      const entity = this.gameState.entities[playerId];
      if (!entity) continue;

      if (player.isBoss) {
        const half = GameMap.areaFor(this.mapId).halfSize * 0.95;
        let cx = 0;
        let cz = 0;
        for (const sp of patientSpawns) { cx += sp.x; cz += sp.z; }
        const n = Math.max(1, patientSpawns.length);
        cx = cx / n - curatorSpawn.x;
        cz = cz / n - curatorSpawn.z;
        let len = Math.hypot(cx, cz);
        if (len < 4) { cx = 0; cz = -1; len = 1; }
        const spot = Boss.freeSpot(this, curatorSpawn, -cx / len, -cz / len, half);
        entity.x = spot.x;
        entity.z = spot.z;
      } else if (player.isAsymRole) {
        entity.x = curatorSpawn.x;
        entity.z = curatorSpawn.z;
      } else {
        const spawn = patientSpawns[patientIndex];
        entity.x = spawn.x;
        entity.z = spawn.z;
        patientIndex++;
        this.gameState.patients[playerId] = this.tutorial && !this.humanCurator()
          ? { hp: PATIENT_HP_START, status: 'alive', maxHp: TUTORIAL_PATIENT_HP_MAX }
          : { hp: PATIENT_HP_START, status: 'alive', maxHp: PATIENT_HP_MAX };
      }
      entity.y = GROUND_Y;
      entity.velocityY = 0;
      entity.onGround = true;
      entity.skillCooldowns = {};
      entity.noDrainUntil = 0;
      entity.cureBoostUntil = 0;
      entity.cureBoostFactor = 1;
      entity.flojeraMax = FLOJERA_MAX + (player.isAsymRole ? CURATOR_FLOJERA_BONUS : 0);
      entity.flojera = entity.flojeraMax;
      entity.sprintFactor = SPRINT_CARD_MULTIPLIER;
      entity.flojeraLockedUntil = 0;
      entity.cardCooldowns = {};
      entity.redMist = null;
      entity.redMistWide = false;
      entity.tiger = null;
      entity.tigerLeap = null;
      Towers.entityReset(entity);
      entity.sprintUntil = 0;
      entity.exacerbacionLevel = 0;
      entity.exacerbacionUntil = 0;
      entity.perezaUntil = 0;
      entity.dashUntil = 0;
      entity.kbUntil = 0;
      entity.channel = null;
      entity.astral = null;
      entity.eating = null;
      entity.selfDmg = null;
      entity.carry = null;
      entity.perezaLevel = 0;
      entity.acetilUntil = 0;
      entity.paraFrom = 0;
      entity.paraUntil = 0;
      entity.paraOn = false;
      entity.respiroUntil = 0;
      entity.regenBlockedUntil = 0;
      entity.fatigueUntil = 0;
      entity.allyBoostUntil = 0;
      entity.allyBoostLevel = 0;
      entity.fx = {};
      entity.corpse = false;
      entity.gone = false;
      entity.sup = null;
      entity.hitScale = 1;
      entity.ntf = null;
      entity.emote = null;
      entity.emoteCdUntil = 0;
      entity.kbSoft = false;
      this.gameState.ghosts = {};
      entity.hand = player.isAsymRole || player.isBoss ? [] : Cards.dealSlots(GameMap.getCustomCards(this.mapId));
      entity.role = null;
      entity.rerolls = Cards.REROLLS;
      entity.draftEndsAt = player.isAsymRole || player.isBoss ? 0 : this.clock() + Cards.DRAFT_DURATION_MS;
    }

    this.gameState.patientsInitialCount = patientIds.length;
    this.gameState.timeRemainingMs = GAME_DURATION_MS;
    this.gameState.gameOver = false;
    this.gameState.desgracias = {};
    this.gameState.dgMem = null;
    this.gameState.adminUsed = false;
    this.gameState.timeFrozen = false;
    this.gameState.timeScale = 1;
    this.gameState.cdMult = 1;
    this.clockOffset = 0;
    this.gameState.lastStanding = false;
    this.gameState.lms = null;

    this.lastRelocateAt = this.clock();
    this.gameState.zones = [];
    this.gameState.dyn = [];
    Towers.reset(this);
    for (const pl of this.players.values()) pl.skillOverride = null;
    this.gameState.dynVer += 1;
    SuperAbilities.resetMatch(this);
    for (const sr of GameMap.resolveSerums(this.mapId, GameMap.areaFor(this.mapId))) {
      this.gameState.zones.push({ id: `sr_${sr.id}`, kind: 'serum', x: sr.x, z: sr.z, y: sr.y, radius: SERUM_RADIUS, ownerId: null, until: Infinity, activeUntil: this.clock() + SERUM_ACTIVE_MS, armedAt: undefined });
    }
    this.gameState.curator = { hp: CURATOR_HP_START, max: CURATOR_HP_MAX };
    this.gameState.curatorDown = false;
    Boss.setup(this);
    this.gameState.selfDamageObjectPositions = {};
    this.gameState.selfDamageTypes = {};
    const selfDamagePositions = this.selfDamageCandidates();
    this.fixedMinigames = {};
    for (const o of GameMap.resolveSelfDamagePositions(this.mapId, GameMap.areaFor(this.mapId))) if (o.minigame) this.fixedMinigames[o.id] = o.minigame;
    this.gameState.eventsFired = {};
    this.gameState.eventsView = [];
    this.gameState.hiddenPlatforms = [];
    this.gameState.moduleCarry = {};
    this.gameState.moduleHandler = {};
    this.gameState.plankHp = {};
    this.gameState.plankBroken = {};
    this.gameState.blockHp = {};
    this.gameState.blockBroken = {};
    for (const bp of GameMap.resolvePlatforms(this.mapId, GameMap.areaFor(this.mapId))) {
      if (bp.blockMax > 0) this.gameState.blockHp[bp.id] = Math.round(bp.blockMax * 0.35);
    }
    for (const obj of selfDamagePositions) {
      this.gameState.selfDamageObjectPositions[obj.id] = { x: obj.x, y: obj.y, z: obj.z };
      this.gameState.selfDamageTypes[obj.id] = this.randomMinigame(obj.id);
    }
  }

  eventPhases() {
    const elapsed = GAME_DURATION_MS - this.gameState.timeRemainingMs;
    const out = [];
    for (const ev of GameMap.getEvents(this.mapId)) {
      if (ev.permanent) {
        const t0 = ev.startSec * 1000;
        if (elapsed >= t0) out.push({ ev, phase: 'active', k: 0, msLeft: 0 });
        else if (elapsed >= t0 - ev.warnSec * 1000) out.push({ ev, phase: 'warn', k: 0, msTo: t0 - elapsed });
        continue;
      }
      let n = 0;
      if (ev.repeatSec > 0 && elapsed > ev.startSec * 1000 + ev.durSec * 1000) {
        n = Math.floor((elapsed - ev.startSec * 1000) / (ev.repeatSec * 1000));
      }
      let found = null;
      for (const k of [n, n + 1]) {
        if (k > 0 && ev.repeatSec <= 0) continue;
        const t0 = ev.startSec * 1000 + k * ev.repeatSec * 1000;
        if (elapsed >= t0 && elapsed < t0 + ev.durSec * 1000) found = { ev, phase: 'active', k, msLeft: t0 + ev.durSec * 1000 - elapsed };
        else if (elapsed < t0 && elapsed >= t0 - ev.warnSec * 1000) found = found || { ev, phase: 'warn', k, msTo: t0 - elapsed };
      }
      if (found) out.push(found);
    }
    return out;
  }

  isInvisible(entity, now) {
    return Boolean(entity) && entity.paraUntil > now && entity.paraFrom <= now;
  }

  breakParaguay(playerId, now) {
    const entity = this.gameState.entities[playerId];
    if (!entity || !this.isInvisible(entity, now)) return;
    entity.paraUntil = 0;
    entity.paraFrom = 0;
    entity.paraOn = false;
    Status.apply(entity, 'slow', PARAGUAY_HIT_END_MS, now, { tag: 'endlag', level: 3 });
  }

  tickEvents(now) {
    const phases = this.eventPhases();
    this.gameState.eventsView = phases;
    const hidden = [];
    for (const ev of GameMap.getEvents(this.mapId)) {
      if (!ev.targetId) continue;
      const active = phases.some((p) => p.ev === ev && p.phase === 'active');
      if ((ev.kind === 'collapse' && active) || (ev.kind === 'appear' && !active)) hidden.push(ev.targetId);
    }
    for (const id of Object.keys(this.gameState.blockBroken || {})) hidden.push(id);
    const broken = this.gameState.plankBroken || {};
    for (const id of Object.keys(broken)) {
      if (broken[id] <= now) {
        delete broken[id];
        delete this.gameState.plankHp[id];
      } else hidden.push(id);
    }
    const prev = this.gameState.hiddenPlatforms || [];
    this.gameState.hiddenPlatforms = [...new Set(hidden)];
    const nowHidden = new Set(this.gameState.hiddenPlatforms);
    const appeared = prev.filter((id) => !nowHidden.has(id));
    if (appeared.length) this.liftFromAppeared(appeared);
    this.gameState.eventsFired = this.gameState.eventsFired || {};
    for (const p of phases) {
      if (p.phase !== 'active') continue;
      const key = `${p.ev.id}:${p.k}`;
      if (p.ev.kind === 'alarm') {
        for (const [id, patient] of Object.entries(this.gameState.patients)) {
          const ent = this.gameState.entities[id];
          if (patient.status === 'alive' && ent && !this.isInvisible(ent, now)) Status.apply(ent, 'reveal', 400, now);
        }
      }
      if (p.ev.kind === 'shuffle' && !this.gameState.eventsFired[key]) {
        this.gameState.eventsFired[key] = true;
        this.relocateSelfDamageObjects(now);
        this.gameState.selfDamageTypes = {};
        for (const id of Object.keys(this.gameState.selfDamageObjectPositions)) this.gameState.selfDamageTypes[id] = this.randomMinigame(id);
      }
    }
  }

  blockNear(px, pz, y, radius) {
    const out = [];
    for (const p of GameMap.resolvePlatforms(this.mapId, GameMap.areaFor(this.mapId))) {
      if (!(p.blockMax > 0)) continue;
      const y0 = p.y0 || 0;
      if (y > y0 + p.h + 0.6 || y + 2 < y0) continue;
      const nx = Math.max(p.x - p.hx, Math.min(p.x + p.hx, px));
      const nz = Math.max(p.z - p.hz, Math.min(p.z + p.hz, pz));
      if (Math.hypot(nx - px, nz - pz) <= radius) out.push(p);
    }
    return out;
  }

  healBlocks(owner, reach, radius, around, now) {
    const gs = this.gameState;
    if (!gs.blockHp) return;
    const px = around ? owner.x : owner.x + (owner.faceX || 0) * reach;
    const pz = around ? owner.z : owner.z + (owner.faceX || owner.faceZ ? owner.faceZ || 0 : 1) * reach;
    const amount = CURE_AMOUNT * (owner.cureBoostUntil > now ? owner.cureBoostFactor : 1);
    for (const p of this.blockNear(px, pz, owner.y || 0, radius + 0.3)) {
      if (gs.blockBroken[p.id]) continue;
      gs.blockHp[p.id] = Math.min(p.blockMax, (gs.blockHp[p.id] ?? 0) + amount);
      if (gs.blockHp[p.id] >= p.blockMax) {
        gs.blockBroken[p.id] = true;
        gs.hiddenPlatforms = [...new Set([...(gs.hiddenPlatforms || []), p.id])];
        this.navCache = null;
      }
    }
  }

  repairBlock(playerId) {
    const gs = this.gameState;
    const entity = gs.entities[playerId];
    const patient = gs.patients[playerId];
    if (!entity || !patient || patient.status !== 'alive' || this.players.get(playerId)?.isAsymRole) return;
    const now = this.clock();
    if (now < (entity.nextRepairAt || 0)) return;
    const near = this.blockNear(entity.x, entity.z, entity.y || 0, 2.2);
    if (!near.length) return;
    entity.nextRepairAt = now + 300;
    const p = near[0];
    gs.blockHp[p.id] = Math.max(0, (gs.blockHp[p.id] ?? 0) - 9);
    if (gs.blockBroken[p.id] && gs.blockHp[p.id] <= p.blockMax * 0.5) {
      delete gs.blockBroken[p.id];
      gs.hiddenPlatforms = (gs.hiddenPlatforms || []).filter((id) => id !== p.id);
      this.liftFromAppeared([p.id]);
      this.navCache = null;
    }
  }

  healSpears(owner, reach, radius, around, now) {
    const px = around ? owner.x : owner.x + (owner.faceX || 0) * reach;
    const pz = around ? owner.z : owner.z + (owner.faceX || owner.faceZ ? owner.faceZ || 0 : 1) * reach;
    for (const z of this.gameState.zones) {
      if ((z.kind !== 'spear' && z.kind !== 'trap') || now >= z.until) continue;
      if (Math.abs((owner.y || 0) - (z.y || 0)) > 1.6) continue;
      if (Math.hypot(z.x - px, z.z - pz) > radius + 0.8) continue;
      const amount = CURE_AMOUNT * (owner.cureBoostUntil > now ? owner.cureBoostFactor : 1);
      if (z.kind === 'trap') z.healBonus = (z.healBonus || 0) + amount;
      else z.hp += amount;
    }
  }

  hitPlanks(owner, reach, radius, around, now) {
    const planks = GameMap.resolvePlatforms(this.mapId, GameMap.areaFor(this.mapId)).filter((p) => p.hp > 0 && !(this.gameState.plankBroken || {})[p.id]);
    if (!planks.length) return;
    const fx = owner.faceX || 0;
    const fz = owner.faceX || owner.faceZ ? owner.faceZ || 0 : 1;
    const px = around ? owner.x : owner.x + fx * reach;
    const pz = around ? owner.z : owner.z + fz * reach;
    for (const p of planks) {
      const y0 = p.y0 || 0;
      if (owner.y > y0 + p.h + 0.6 || owner.y + 2 < y0) continue;
      const nx = Math.max(p.x - p.hx, Math.min(p.x + p.hx, px));
      const nz = Math.max(p.z - p.hz, Math.min(p.z + p.hz, pz));
      if (Math.hypot(nx - px, nz - pz) > radius + 0.3) continue;
      const left = (this.gameState.plankHp[p.id] === undefined ? p.hp : this.gameState.plankHp[p.id]) - 1;
      if (left > 0) {
        this.gameState.plankHp[p.id] = left;
      } else {
        this.gameState.plankHp[p.id] = 0;
        this.gameState.plankBroken[p.id] = p.regenMs > 0 ? now + p.regenMs : Infinity;
        this.gameState.hiddenPlatforms = [...new Set([...(this.gameState.hiddenPlatforms || []), p.id])];
        this.navCache = null;
      }
    }
  }

  liftFromAppeared(ids) {
    const plats = GameMap.resolvePlatforms(this.mapId, GameMap.areaFor(this.mapId)).filter((p) => ids.includes(p.id));
    for (const ent of Object.values(this.gameState.entities)) {
      for (const pl of plats) {
        const top = Hitbox.platformTop(pl, ent.x, ent.z);
        if (top !== null && ent.y < top - 0.05) {
          ent.y = top;
          ent.vy = 0;
          ent.onGround = true;
        }
      }
    }
  }

  gatesState() {
    let mode = null;
    for (const p of this.gameState.eventsView || []) {
      if (p.phase === 'active' && p.ev.kind === 'gates') mode = p.ev.mode;
    }
    return mode;
  }

  eventsFor() {
    return (this.gameState.eventsView || []).map((p) => ({
      id: p.ev.id,
      target: p.ev.targetId || null,
      permanent: Boolean(p.ev.permanent),
      kind: p.ev.kind,
      mode: p.ev.mode,
      phase: p.phase,
      ms: p.phase === 'warn' ? p.msTo : p.msLeft,
      warnMs: p.ev.warnSec * 1000,
      durMs: p.ev.durSec * 1000,
      x: p.ev.xFrac * GameMap.areaFor(this.mapId).halfSize,
      z: p.ev.zFrac * GameMap.areaFor(this.mapId).halfSize,
      r: p.ev.rFrac * GameMap.areaFor(this.mapId).halfSize,
      yMin: p.ev.yMin,
      yMax: p.ev.yMax,
    }));
  }

  randomMinigame(objectId) {
    const fixed = objectId && this.fixedMinigames && this.fixedMinigames[objectId];
    if (fixed) return fixed;
    const used = Object.entries(this.gameState.selfDamageTypes || {}).filter(([id]) => id !== objectId).map(([, t]) => t);
    const count = (list) => used.filter((t) => list.includes(t)).length;
    const hard = ['lock', 'keys'];
    const roll = Math.random();
    let pool = roll < 0.1 ? hard : roll < 0.3 ? SD_EASY : SD_NORMAL;
    if (pool === hard && count(hard) >= 2) pool = SD_NORMAL;
    if (pool === SD_EASY && count(SD_EASY) >= 2) pool = SD_NORMAL;
    let free = pool.filter((t) => !used.includes(t));
    if (!free.length) free = [...SD_NORMAL, ...SD_EASY].filter((t) => !used.includes(t));
    if (!free.length) free = pool;
    return free[Math.floor(Math.random() * free.length)];
  }

  startMatch() {
    if (this.isDefault) this.applyVotes();
    this.superSet = new Set();
    if (!this.tutorial) {
      for (const [id, p] of this.players) {
        if (p.isBot) continue;
        const has = this.isDefault ? this.superIds.has(id) : this.supersMode === 'all' || (this.supersMode === 'some' && this.superIds.has(id));
        if (has) this.superSet.add(id);
      }
    }
    this.matchCount += 1;
    this.applyMode();
    Boss.prepare(this);
    this.prepareMap();
    this.switchPhase('action', 'inicio de partida');
    this.startAt = null;
    const started = this.gameStartedPayload();
    delete started.resumed;
    this.broadcast(MessageType.GAME_STARTED, started);
  }

  tickLobbyTimer(now) {
    const humans = this.playerCount();
    if (humans === 0 || this.tutorial) {
      if (this.startAt) {
        this.startAt = null;
        this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId, startAt: null });
      }
      return;
    }
    if (!this.startAt) {
      this.startAt = now + LOBBY_WAIT_MS;
      this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId, startAt: this.startAt });
      return;
    }
    if (now < this.startAt) return;
    const wouldBe = this.players.size + (this.voteWinner('bots') || 0);
    if (wouldBe < 2) {
      this.startAt = now + LOBBY_WAIT_MS;
      this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId, startAt: this.startAt });
      return;
    }
    this.startMatch();
  }

  clock() {
    return Date.now() + (this.clockOffset || 0);
  }

  timeRate() {
    return this.gameState && this.gameState.timeScale || 1;
  }

  cdRate() {
    return Math.pow(this.timeRate(), 1 - COOLDOWN_SCALE_SHARE) * (this.gameState && this.gameState.cdMult || 1);
  }

  toRealAt(t, cd) {
    if (!Number.isFinite(t) || !(t > 0)) return t;
    const rate = cd ? this.cdRate() : this.timeRate();
    return Math.round(Date.now() + (t - this.clock()) / rate);
  }

  clientTimes(value, key, cd) {
    if (typeof value === 'number') {
      return TIME_KEY.test(key) || cd ? this.toRealAt(value, cd || /cooldown/i.test(key)) : value;
    }
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map((v) => this.clientTimes(v, key, cd));
    const out = {};
    const cdHere = cd || key === 'cooldowns';
    for (const k of Object.keys(value)) out[k] = this.clientTimes(value[k], k, cdHere);
    return out;
  }

  outgoing(payload) {
    if (!this.clockOffset && this.timeRate() === 1 && !(this.gameState && this.gameState.cdMult > 0 && this.gameState.cdMult !== 1)) return payload;
    return this.clientTimes(payload, '', false);
  }

  hpDt(dt) {
    const sc = this.gameState && this.gameState.timeScale || 1;
    if (sc === 1) return dt;
    return dt * (1 + (sc - 1) * HP_SCALE_SHARE) / sc;
  }

  tick() {
    this.tickCount++;
    const realNow = Date.now();
    const sc = this.phase === 'action' ? (this.gameState.timeScale || 1) : 1;
    if (this.lastRealTick && sc !== 1) this.clockOffset = (this.clockOffset || 0) + (realNow - this.lastRealTick) * (sc - 1);
    this.lastRealTick = realNow;
    const now = realNow + (this.clockOffset || 0);
    if (this.isDefault && this.phase === 'lobby') this.tickLobbyTimer(now);
    const elapsedMs = now - (this.lastTickAt || now);
    const dt = Math.min(elapsedMs, 100) / 1000;
    this.lastTickAt = now;

    if (this.phase === 'action' && !this.gameState.gameOver) {
      if (!this.gameState.timeFrozen) this.gameState.timeRemainingMs = Math.max(0, this.gameState.timeRemainingMs - elapsedMs);
      if (this.gameState.timeRemainingMs === 0) this.endGame('timeout');
    }

    if (this.phase === 'action' && !this.gameState.gameOver) {
      this.tickEvents(now);
      this.checkLastStanding();
    }
    if (this.phase === 'lobby') this.botLobby(now);
    this.stepPhysics(dt);
    this.tickGhosts(dt);
    this.tickPereza(now, dt);
    this.tickCooldownScale(now, dt * 1000);
    if (this.phase === 'action' && !this.gameState.gameOver) {
      this.botThink(now);
      this.autoPickExpiredDrafts(now);
      this.tickZones(now, dt);
      Boss.tick(this, now, dt);
      this.tickDesgracias(now);
      SuperAbilities.tick(this, now);
      Towers.tick(this, now);
      Oi.tick(this, now);
      this.tickAstral(now, dt);
      this.tickEating(now);
      this.tickCarry();
      if (now - this.lastRelocateAt >= RELOCATE_INTERVAL_MS) this.relocateSelfDamageObjects(now);
    }

    const publicEntities = {};
    for (const entityPlayerId in this.gameState.entities) {
      const entity = this.gameState.entities[entityPlayerId];
      const pe = {};
      let v;
      pe.x = Math.round(entity.x * 100) / 100;
      pe.y = Math.round(entity.y * 100) / 100;
      pe.z = Math.round(entity.z * 100) / 100;
      pe.corpse = Boolean(entity.corpse);
      pe.gone = Boolean(entity.gone);
      pe.invis = this.isInvisible(entity, now);
      v = entity.carry || undefined;
      if (v !== undefined) pe.carry = v;
      v = this.players.get(entityPlayerId)?.isBoss || undefined;
      if (v !== undefined) pe.boss = v;
      v = entity.size && entity.size !== 1 ? entity.size : undefined;
      if (v !== undefined) pe.size = v;
      v = entity.strikeAt || undefined;
      if (v !== undefined) pe.sk = v;
      v = entity.hp !== undefined ? entity.hp : undefined;
      if (v !== undefined) pe.bhp = v;
      v = entity.hpMax || undefined;
      if (v !== undefined) pe.bmax = v;
      v = entity.bfx || undefined;
      if (v !== undefined) pe.bfx = v;
      v = entity.shadow ? { x: Math.round(entity.shadow.x * 10) / 10, z: Math.round(entity.shadow.z * 10) / 10 } : undefined;
      if (v !== undefined) pe.shadow = v;
      v = (entity.liveUntil || 0) > now || undefined;
      if (v !== undefined) pe.live = v;
      v = (entity.scanUntil || 0) > now || undefined;
      if (v !== undefined) pe.scn = v;
      v = entity.holdUntil && entity.holdUntil > now ? Math.ceil((entity.holdUntil - now) / 1000) : undefined;
      if (v !== undefined) pe.bhold = v;
      v = (entity.drunkUntil || 0) > now || undefined;
      if (v !== undefined) pe.blue = v;
      v = entity.crouch || undefined;
      if (v !== undefined) pe.cr = v;
      v = entity.tpAt ? true : undefined;
      if (v !== undefined) pe.dark = v;
      v = (entity.censorUntil || 0) > now || undefined;
      if (v !== undefined) pe.cen = v;
      v = (entity.redUntil || 0) > now ? entity.redKind : undefined;
      if (v !== undefined) pe.red = v;
      v = entity.ultAt || undefined;
      if (v !== undefined) pe.ult = v;
      v = entity.vmode;
      if (v !== undefined) pe.vm = v;
      v = entity.bcdPub;
      if (v !== undefined) pe.bcd = v;
      v = entity.sup && entity.sup.id === 'town_level' ? 0.6 : undefined;
      if (v !== undefined) pe.scl = v;
      v = entity.sup && entity.sup.dome > now ? 1 : undefined;
      if (v !== undefined) pe.bar = v;
      v = SuperAbilities.wpnActive(entity, now) || undefined;
      if (v !== undefined) pe.wpn = v;
      v = entity.sup && entity.sup.charging ? 1 : undefined;
      if (v !== undefined) pe.chg = v;
      v = entity.sup && entity.sup.decoy ? { x: Math.round(entity.sup.decoy.x * 10) / 10, y: Math.round(entity.sup.decoy.y * 10) / 10, z: Math.round(entity.sup.decoy.z * 10) / 10 } : undefined;
      if (v !== undefined) pe.dec = v;
      v = entity.sup && entity.sup.glide ? 1 : undefined;
      if (v !== undefined) pe.gld = v;
      v = entity.sup && entity.sup.id === 'town_level' ? (entity.sup.slideUntil > now ? 2 : entity.sup.reload ? 1 : undefined) : undefined;
      if (v !== undefined) pe.tla = v;
      v = entity.sup && entity.sup.pv ? entity.sup.pv : undefined;
      if (v !== undefined) pe.mcv = v;
      v = entity.tigerLeap ? 1 : undefined;
      if (v !== undefined) pe.tgl = v;
      v = entity.sup && entity.sup.id === 'platinum_star' ? 1 : undefined;
      if (v !== undefined) pe.psd = v;
      v = entity.sup && entity.sup.id === 'platinum_star' ? (entity.sup.barrage ? 1 : entity.sup.poke ? 2 : entity.sup.grab ? 3 : entity.sup.poseUntil > now ? 4 : 0) || undefined : undefined;
      if (v !== undefined) pe.psa = v;
      v = entity.sup && entity.sup.id === 'platinum_star' && entity.sup.form ? 1 : undefined;
      if (v !== undefined) pe.psf = v;
      v = entity.sup && entity.sup.id === 'platinum_star' && entity.sup.rhythm >= 30 && now >= entity.sup.cd.react ? 1 : undefined;
      if (v !== undefined) pe.psr = v;
      v = entity.sup && SuperAbilities.DEFS[entity.sup.id] && SuperAbilities.DEFS[entity.sup.id].wig ? 1 : undefined;
      if (v !== undefined) pe.wig = v;
      v = entity.ntf && entity.ntf.until > now ? entity.ntf.until - now : undefined;
      if (v !== undefined) pe.ntf = v;
      v = entity.tpMark ? { x: Math.round(entity.tpMark.x * 10) / 10, z: Math.round(entity.tpMark.z * 10) / 10 } : undefined;
      if (v !== undefined) pe.tpMark = v;
      v = entity.fatiga ? Math.round(entity.fatiga * 10) / 10 : undefined;
      if (v !== undefined) pe.fat = v;
      v = entity.debt ? Math.round(entity.debt * 10) / 10 : undefined;
      if (v !== undefined) pe.debt = v;
      v = entity.down || undefined;
      if (v !== undefined) pe.down = v;
      v = entity.sp !== undefined ? Math.round(entity.sp) : undefined;
      if (v !== undefined) pe.sp = v;
      v = entity.spPub;
      if (v !== undefined) pe.spe = v;
      v = entity.bossHalf ? Math.round(entity.bossHalf * 100) / 100 : undefined;
      if (v !== undefined) pe.hh = v;
      v = entity.bossH ? Math.round(entity.bossH * 100) / 100 : undefined;
      if (v !== undefined) pe.hv = v;
      v = entity.sig && entity.sig.until > this.clock() ? entity.sig.m : undefined;
      if (v !== undefined) pe.sg = v;
      v = entity.temblor ? Math.round(entity.temblor) : undefined;
      if (v !== undefined) pe.tem = v;
      v = entity.emote && Status.active(entity, 'emote', now) ? { id: entity.emote.id } : undefined;
      if (v !== undefined) pe.emote = v;
      v = entity.mood || undefined;
      if (v !== undefined) pe.mo = v;
      v = entity.astral ? (entity.astral.state === 'charging' ? 'claw' : 'claw_ready') : entity.eating ? `eat_${entity.eating.cardId}` : entity.channel && entity.channel.endsAt > now ? 'horn' : entity.carry ? 'module' : undefined;
      if (v !== undefined) pe.hold = v;
      pe.rag = entity.rag ? { p: RagdollBody.serialize(entity.rag, entity) } : null;
      publicEntities[entityPlayerId] = pe;
    }
    const ghostsFor = (viewerId) => {
      const out = {};
      for (const [ghostId, ghost] of Object.entries(this.gameState.ghosts)) {
        const own = ghostId === viewerId;
        const visible = ghost.visibleUntil > now;
        if (!own && !visible) continue;
        out[ghostId] = { x: Math.round(ghost.x * 100) / 100, y: Math.round(ghost.y * 100) / 100, z: Math.round(ghost.z * 100) / 100, faceX: Math.round(ghost.faceX * 100) / 100, faceZ: Math.round(ghost.faceZ * 100) / 100, own, visible, uses: ghost.uses, maxUses: GHOST_REVEAL_MAX_USES, visibleMs: visible ? ghost.visibleUntil - now : 0, cooldownMs: Math.max(0, ghost.cooldownUntil - now) };
      }
      return out;
    };
    const zones = this.gameState.zones.map((z) => ({ id: z.id, kind: z.kind, y: z.y || 0, level: z.level || 0, cardId: z.cardId || null, x: z.x, z: z.z, radius: z.radius, mode: z.mode || null, dx: z.dx || 0, dz: z.dz || 0, armed: z.armedAt === undefined || now >= z.armedAt }));

    let flojeraBase = null;
    let towersView = null;
    let eventsView = null;
    let dynView;
    Delta.beginTick();
    for (const [playerId, player] of this.players) {
      if (player.isBot || player.ws.readyState !== 1) continue;
      const own = this.gameState.entities[playerId];
      if (!flojeraBase) {
        flojeraBase = {};
        for (const entityPlayerId in this.gameState.entities) {
          const entity = this.gameState.entities[entityPlayerId];
          flojeraBase[entityPlayerId] = { stunned: Status.active(entity, 'stun', now), ragdoll: Status.active(entity, 'ragdoll', now) };
        }
        towersView = Towers.view(this, now);
        eventsView = this.eventsFor();
        dynView = this.gameState.dyn.length ? SuperAbilities.minceraftView(this, now) : undefined;
      }
      const flojera = { ...flojeraBase };
      if (own) {
        flojera[playerId] = {
          value: own.flojera,
          max: own.flojeraMax,
          locked: own.flojeraLockedUntil > now,
          mode: own.acetilUntil > now ? (own.flojera <= 0 ? 'acetil_walk' : 'acetil') : (own.input.slow || own.flojeraLockedUntil > now ? 'walk' : 'run'),
          sprinting: own.sprintUntil > now,
          stunned: Status.active(own, 'stun', now),
          ragdoll: Status.active(own, 'ragdoll', now),
          statuses: this.buildStatuses(own, now),
          channel: own.channel ? { elapsed: now - own.channel.startedAt, total: CHANNEL_MS, beatMs: CHANNEL_BEAT_MS, beats: CHANNEL_BEATS, hits: own.channel.hits, scored: Object.keys(own.channel.scored).map(Number), slot: own.channel.slot } : null,
          sdGame: own.selfDmg ? this.sdView(own.selfDmg, now) : null,
          astral: own.astral ? { state: own.astral.state, charge: own.astral.state === 'charging' ? Math.min(1, (now - own.astral.startedAt) / own.astral.cfg.chargeMs) : own.astral.charge, readyMs: Math.max(0, own.astral.readyAt - now), slot: own.astral.slot } : null,
          cooldowns: { cards: own.cardCooldowns, skills: own.skillCooldowns },
          sup: SuperAbilities.view(own, now),
          res: Resources.build(own, SuperAbilities.view(own, now), now, this, playerId),
        };
      }
      const snapFull = {
        flojera,
        dyn: dynView,
        towers: towersView,
        tick: this.tickCount,
        entities: ownHidden(playerId, player, publicEntities, this, now),
        ghosts: ghostsFor(playerId),
        timeRemainingMs: this.gameState.timeRemainingMs,
        timeFrozen: Boolean(this.gameState.timeFrozen),
        timeScale: this.gameState.timeScale || 1,
        cdMult: this.gameState.cdMult || 1,
        patients: this.visiblePatients(playerId),
        selfDamageObjects: this.gameState.selfDamageObjectPositions,
        selfDamageTypes: this.gameState.selfDamageTypes,
        curator: player.isAsymRole ? this.gameState.curator : null,
        events: eventsView,
        hiddenPlatforms: this.gameState.hiddenPlatforms || [],
        plankHp: this.gameState.plankHp || {},
        blockHp: this.gameState.blockHp || {},
        blockBroken: this.gameState.blockBroken || {},
        spawnMs: player.isAsymRole ? Math.max(0, (this.gameState.curatorReleaseAt || 0) - now) : 0,
        zones: player.isAsymRole ? zones.map((z) => (z.mode ? { ...z, mode: null } : z)) : zones,
        revealed: player.isAsymRole ? Object.entries(this.gameState.entities).filter(([, e]) => Status.active(e, 'reveal', now) && !this.isInvisible(e, now)).map(([id]) => id) : [],
      };
      this.sendTo(playerId, MessageType.STATE_SNAPSHOT, Delta.diff(player, snapFull, this.tickCount));
    }
    Delta.endTick();
  }

  tickGhosts(dt) {
    const half = this.getCurrentArea().halfSize;
    const hiddenIds = this.gameState.hiddenPlatforms || [];
    const platforms = this.phase === 'action' ? this.allPlatforms().filter((p) => !hiddenIds.includes(p.id)) : [];
    for (const [ghostId, ghost] of Object.entries(this.gameState.ghosts)) {
      const owner = this.gameState.entities[ghostId];
      if (!owner) continue;
      const { moveX, moveZ } = owner.input;
      if (owner.input.jump && ghost.onGround) {
        ghost.vy = JUMP_VELOCITY;
        ghost.onGround = false;
      }
      let ground = groundAt(platforms, ghost.x, ghost.z, ghost.y, STEP_UP);
      if (ghost.onGround && ghost.y - ground > STEP_DOWN) ghost.onGround = false;
      if (ghost.onGround) {
        ghost.y = ground;
        ghost.vy = 0;
      } else {
        ghost.vy += GRAVITY * dt;
        ghost.y += ghost.vy * dt;
        ground = groundAt(platforms, ghost.x, ghost.z, ghost.y - ghost.vy * dt);
        if (ghost.y <= ground) {
          ghost.y = ground;
          ghost.vy = 0;
          ghost.onGround = true;
        }
      }
      const len = Math.hypot(moveX, moveZ);
      if (len > 0) {
        const speed = MOVE_SPEED * FAST_MULTIPLIER * Math.min(1, len);
        ghost.x = Math.max(-half, Math.min(half, ghost.x + (moveX / len) * speed * dt));
        ghost.z = Math.max(-half, Math.min(half, ghost.z + (moveZ / len) * speed * dt));
        ghost.faceX = moveX / len;
        ghost.faceZ = moveZ / len;
      }
    }
  }

  revealGhost(playerId) {
    const ghost = this.gameState.ghosts[playerId];
    const now = this.clock();
    if (!ghost || ghost.uses >= GHOST_REVEAL_MAX_USES || now < ghost.cooldownUntil) return;
    ghost.uses += 1;
    ghost.visibleUntil = now + GHOST_REVEAL_MS;
    ghost.cooldownUntil = now + GHOST_REVEAL_COOLDOWN_MS;
  }

  visiblePatients(playerId) {
    const player = this.players.get(playerId);
    if (player && player.isAsymRole) return this.gameState.patients;
    const own = this.gameState.patients[playerId];
    return own ? { [playerId]: own } : {};
  }

  tickCooldownScale(now, dtMs) {
    const sc = this.phase === 'action' && this.gameState.timeScale || 1;
    const mult = this.gameState.cdMult || 1;
    if (sc === 1 && mult === 1) return;
    const shift = dtMs * (Math.pow(sc, -COOLDOWN_SCALE_SHARE) * mult - 1);
    for (const entity of Object.values(this.gameState.entities)) {
      const lists = [entity.cardCooldowns, entity.skillCooldowns, entity.sup && entity.sup.cd];
      for (const list of lists) {
        if (!list) continue;
        for (const key of Object.keys(list)) if (list[key] > now) list[key] = Math.max(now, list[key] - shift);
      }
    }
  }

  tickPereza(now, dt) {
    for (const [entityId, entity] of Object.entries(this.gameState.entities)) {
      let extra = 0;
      if (entity.perezaUntil > now) extra += dt * 1000 * PEREZA_SPEED_PER_LEVEL * (entity.perezaLevel || 1);
      if (extra <= 0) continue;
      for (const key of Object.keys(entity.cardCooldowns)) if (entity.cardCooldowns[key] > now) entity.cardCooldowns[key] -= extra;
      for (const key of Object.keys(entity.skillCooldowns)) if (entity.skillCooldowns[key] > now) entity.skillCooldowns[key] -= extra;
    }
  }

  buildStatuses(entity, now) {
    const list = [];
    const add = (id, level, until) => { if (until > now) list.push({ id, level, ms: until - now }); };
    if (entity.exacerbacionLevel) add('exacerbacion', entity.exacerbacionLevel, entity.exacerbacionUntil);
    add('pereza', entity.perezaLevel || 1, entity.perezaUntil);
    if (entity.respiro) add('respiro', 1, now + 300);
    if (this.isInvisible(entity, now)) add('paraguayizador', 1, entity.paraUntil);
    add('acetilcolina', 1, entity.acetilUntil);
    if (entity.acetilUntil <= now) add('fatiga', 1, entity.fatigueUntil);
    add('impulso', entity.allyBoostLevel || 1, entity.allyBoostUntil);
    if (entity.acetilUntil > now || entity.regenBlockedUntil > now) add('ayuno', 1, Math.max(entity.acetilUntil, entity.regenBlockedUntil));
    list.push(...Status.list(entity, now));
    return list;
  }

  stepPhysics(dt) {
    if (this.gameState.frozen) return;
    this.tickHitWindows(this.clock());
    const area = this.getCurrentArea();
    const collisionObjects =
      this.phase === 'action' ? GameMap.resolveCollisionObjects(this.mapId, GameMap.areaFor(this.mapId)) : [];
    const hiddenIds = this.gameState.hiddenPlatforms || [];
    const allPlatforms =
      this.phase === 'action' ? this.allPlatforms().filter((p) => !hiddenIds.includes(p.id)) : this.phase === 'lobby' ? GameMap.LOBBY_PLATFORMS : [];
    const gates = this.gatesState();
    const curPlatforms = gates === 'lock' ? allPlatforms : allPlatforms.filter((p) => p.kind !== 'gate');
    const patPlatforms = (gates === 'open' ? curPlatforms : allPlatforms).filter((p) => p.kind !== 'pgate');

    const now = this.clock();
    const allyCounts = {};
    for (const [sourceId, source] of Object.entries(this.gameState.entities)) {
      if (source.acetilUntil <= now) continue;
      for (const [otherId, patient] of Object.entries(this.gameState.patients)) {
        const other = this.gameState.entities[otherId];
        if (otherId === sourceId || patient.status !== 'alive' || !other) continue;
        if (distanceBetween(source, other) <= ACETIL_ALLY_RADIUS) allyCounts[otherId] = (allyCounts[otherId] || 0) + 1;
      }
    }
    const bodies = Object.entries(this.gameState.entities);
    for (const [, entity] of bodies) {
      entity.speedNow = entity.prevX === undefined ? 0 : Math.hypot(entity.x - entity.prevX, entity.z - entity.prevZ) / dt;
      entity.prevX = entity.x;
      entity.prevZ = entity.z;
    }
    for (const [rid, ragEntity] of bodies) {
      if (!Status.active(ragEntity, 'ragdoll', now) || !ragEntity.rag || ragEntity.corpse) continue;
      for (const [oid, other] of bodies) {
        if (oid === rid || Status.blocksMove(other, now) || other.speedNow < 0.5) continue;
        const patient = this.gameState.patients[oid];
        if (patient && patient.status !== 'alive') continue;
        if (distanceBetween(other, ragEntity) > 0.2) continue;
        const dx = ragEntity.x - other.x;
        const dz = ragEntity.z - other.z;
        const len = Math.hypot(dx, dz) || 1;
        const speed = Math.min(14, other.speedNow * 0.9 + 2);
        Status.push(ragEntity, dx / len, dz / len, speed, 300, now);
        RagdollBody.impulse(ragEntity.rag, dx / len, dz / len, speed * 0.5);
      }
    }
    for (const [entityPlayerId, entity] of Object.entries(this.gameState.entities)) {
      const { input } = entity;
      const platforms = this.players.get(entityPlayerId)?.isAsymRole ? curPlatforms : patPlatforms;
      const inAction = this.phase === 'action';
      const resolved = this.gameState.patients[entityPlayerId] && this.gameState.patients[entityPlayerId].status !== 'alive';
      const heldAtSpawn = this.players.get(entityPlayerId)?.isAsymRole && inAction && now < (this.gameState.curatorReleaseAt || 0);
      if (resolved && !entity.corpse) {
        entity.corpse = true;
        entity.gone = false;
        Status.apply(entity, 'ragdoll', 3600000, now);
        this.gameState.ghosts[entityPlayerId] = { x: entity.x, y: entity.y || 0, z: entity.z, faceX: entity.faceX || 0, faceZ: entity.faceZ || 1, visibleUntil: 0, uses: 0, cooldownUntil: 0, vy: 0, onGround: true };
      }
      if (entity.channel && entity.channel.endsAt <= now) entity.channel = null;
      if (entity.selfDmg) this.tickSelfDamage(entityPlayerId, entity, now);
      if (Status.active(entity, 'ragdoll', now)) {
        if (!entity.rag) entity.rag = RagdollBody.create(entity, now);
        if (!RagdollBody.step(entity.rag, entity, (gx, gz, gy) => Math.min(groundAt(platforms, gx, gz, gy, 0.3), (entity.y || 0) + 4), dt)) entity.rag = RagdollBody.create(entity, now);
      } else {
        if (entity.rag && !resolved && inAction) this.endlagSlow(entity, now, GETUP_ENDLAG_MS);
        entity.rag = null;
      }
      if (entity.paraUntil) {
        if (now >= entity.paraUntil) {
          entity.paraUntil = 0;
          entity.paraFrom = 0;
          entity.paraOn = false;
          Status.apply(entity, 'slow', PARAGUAY_END_MS, now, { tag: 'endlag', level: 2 });
        } else if (now >= entity.paraFrom && !entity.paraOn) {
          entity.paraOn = true;
          Status.clear(entity, 'reveal');
        }
      }
      const invisible = this.isInvisible(entity, now);
      if (entity.acetilUntil > now) entity.acetilOn = true;
      else if (entity.acetilOn) {
        entity.acetilOn = false;
        if (entity.flojera <= 0) this.endlag(entityPlayerId, entity, now);
      }
      const rolling = entity.dashUntil > now;
      const stunned = Status.blocksMove(entity, now) || Boolean(resolved) || Boolean(heldAtSpawn);
      const isMoving = !stunned && (input.moveX !== 0 || input.moveZ !== 0);
      const sprinting = entity.sprintUntil > now;
      const locked = entity.flojeraLockedUntil > now;
      const wantsSlow = !sprinting && (Boolean(input.slow) || (inAction && locked));

      let speedMultiplier = FAST_MULTIPLIER;
      if (sprinting) {
        const walkingNow = entity.flojera <= 0 || Boolean(input.slow) || (inAction && locked);
        const base = walkingNow ? FLOJERA_SLOW_MULTIPLIER : FAST_MULTIPLIER;
        speedMultiplier = base * (entity.sprintFactor || SPRINT_CARD_MULTIPLIER);
      } else if (wantsSlow) {
        speedMultiplier = FLOJERA_SLOW_MULTIPLIER;
      }
      speedMultiplier *= Status.speedFactor(entity, now) * Boss.speedFactor(this, this.players.get(entityPlayerId), entity);
      if (!this.players.get(entityPlayerId)?.isAsymRole) speedMultiplier *= MUTATIONS[this.mutation].speed;
      else speedMultiplier *= this.players.get(entityPlayerId)?.curatorSpeed || 1;
      if (entity.sup && entity.sup.glide) speedMultiplier = Math.max(speedMultiplier, FAST_MULTIPLIER) * 1.15;
      if (entity.sup) speedMultiplier *= SuperAbilities.speedBonus(entity);
      if (entity.channel || entity.selfDmg) speedMultiplier *= CHANNEL_SLOW;
      if (entity.carry || entity.carryTower) speedMultiplier *= MODULE_CARRY_SLOW;
      if (entity.acetilUntil <= now && entity.fatigueUntil > now) speedMultiplier *= ACETIL_FATIGUE_FACTOR;
      if (allyCounts[entityPlayerId]) {
        entity.allyBoostUntil = now + 2000;
        entity.allyBoostLevel = Math.min(ALLY_BOOST_MAX_LEVEL, allyCounts[entityPlayerId]);
      }
      if (entity.allyBoostUntil > now) speedMultiplier *= 1 + ACETIL_ALLY_STEP * (entity.allyBoostLevel || 1);
      if (this.players.get(entityPlayerId)?.isAsymRole) speedMultiplier *= CURATOR_SPEED_BONUS;
      if (entity.adminSpeed) speedMultiplier *= entity.adminSpeed;
      if (stunned) speedMultiplier = 0;
      if (!isMoving && !rolling) entity.curMult = Math.min(entity.curMult || 1, FLOJERA_SLOW_MULTIPLIER);
      const prevMult = entity.curMult ?? speedMultiplier;
      entity.curMult = speedMultiplier > prevMult ? prevMult + (speedMultiplier - prevMult) * Math.min(1, dt * 6) : speedMultiplier;
      speedMultiplier = entity.curMult;

      const resting = inAction && !isMoving && !stunned && !entity.channel && !rolling;
      if (resting) {
        if (!entity.idleSince) entity.idleSince = now;
      } else {
        entity.idleSince = 0;
      }
      entity.respiro = (resting && now - entity.idleSince >= REST_DELAY_MS) || entity.respiroUntil > now;
      if (entity.respiro && entity.flojeraLockedUntil > now) entity.flojeraLockedUntil -= dt * 1000;

      if (inAction && entity.acetilUntil > now) {
        if (isMoving && entity.flojera > 0 && !input.slow) {
          entity.flojera = Math.max(0, entity.flojera - FLOJERA_DRAIN_PER_SEC * ACETIL_DRAIN_FACTOR * Oi.drainMult(entity) * dt);
          if (entity.flojera <= 0) entity.flojeraLockedUntil = now + FLOJERA_EXHAUST_LOCKOUT_MS;
        }
      } else if (inAction && !rolling) {
        if (sprinting || wantsSlow || !isMoving) {
          entity.runStreak = Math.max(0, (entity.runStreak || 0) - dt * 1.5);
          if (!sprinting && !invisible && entity.regenBlockedUntil <= now) {
            entity.flojera = Math.min(entity.flojeraMax, entity.flojera + FLOJERA_REGEN_PER_SEC * (entity.respiro ? REST_REGEN_FACTOR : 1) * (entity.sp < 0 ? 1 + 2 * (-entity.sp / 45) : 1) * dt);
          }
        } else if (entity.noDrainUntil <= now) {
          const before = entity.flojera;
          entity.runStreak = (entity.runStreak || 0) + dt;
          const drainFactor = (1 + Math.min(RUN_STREAK_MAX, entity.runStreak * RUN_STREAK_RAMP)) * (this.players.get(entityPlayerId)?.isAsymRole ? CURATOR_DRAIN_FACTOR : 1) * (invisible ? PARAGUAY_DRAIN_FACTOR : 1);
          entity.flojera = Math.max(0, entity.flojera - FLOJERA_DRAIN_PER_SEC * drainFactor * Oi.drainMult(entity) * dt);
          if (entity.flojera <= 0) {
            entity.flojeraLockedUntil = now + FLOJERA_EXHAUST_LOCKOUT_MS;
            entity.regenBlockedUntil = Math.max(entity.regenBlockedUntil || 0, now + EXHAUST_REGEN_BLOCK_MS);
            entity.runStreak = 0;
            if (before > 0) this.endlag(entityPlayerId, entity, now);
          }
        }
      }

      const prevX = entity.x;
      const prevZ = entity.z;
      const dashing = entity.dashUntil > now;
      const stepUp = dashing ? DASH_STEP_UP : STEP_UP;
      if (!dashing && entity.dashUntil) {
        entity.dashUntil = 0;
        if (entity.dashExhausted) this.ragdoll(entityPlayerId, entity, ROLL_EXHAUST_RAGDOLL_MS, now);
        entity.dashExhausted = false;
      }
      let velX = dashing ? entity.dashVX : input.moveX * MOVE_SPEED * speedMultiplier;
      let velZ = dashing ? entity.dashVZ : input.moveZ * MOVE_SPEED * speedMultiplier;
      if (this.bossActive && !dashing) [velX, velZ] = Boss.steer(entity, velX, velZ, now);
      if (entity.kbUntil > now) {
        velX += entity.kbX;
        velZ += entity.kbZ;
        const decay = Math.pow(entity.kbSoft ? 0.18 : 0.05, dt);
        entity.kbX *= decay;
        entity.kbZ *= decay;
      }
      if (dashing && !entity.tigerLeap && !(entity.oiStep > now)) {
        const speed = Math.hypot(entity.dashVX, entity.dashVZ) || 1;
        const dx = entity.dashVX / speed;
        const dz = entity.dashVZ / speed;
        for (const [otherId, other] of this.players) {
          const isAlly = !other.isAsymRole;
          if (isAlly && (otherId === entityPlayerId || this.gameState.patients[otherId]?.status !== 'alive')) continue;
          const target = this.gameState.entities[otherId];
          if (!target) continue;
          const relX = target.x - entity.x;
          const relZ = target.z - entity.z;
          const along = relX * dx + relZ * dz;
          const sideways = Math.abs(relX * dz - relZ * dx);
          if (along < -0.6 || along > 1.8 || sideways > ROLL_HIT_WIDTH || Math.abs(target.y - entity.y) > 1.8) continue;
          if (isAlly) {
            Status.push(target, dx, dz, ROLL_PUSH_SPEED * 0.6, ROLL_PUSH_MS, now);
            continue;
          }
          Status.push(target, dx, dz, ROLL_KNOCKBACK_SPEED, ROLL_KNOCKBACK_MS, now);
          this.ragdoll(otherId, target, ROLL_RAGDOLL_MS, now);
          entity.x = target.x;
          entity.z = target.z;
          entity.dashUntil = now - 1;
          velX = 0;
          velZ = 0;
          break;
        }
      }
      const bs = Boss.collision(this.players.get(entityPlayerId), entity);
      const plats = bs.noclip ? [] : platforms;
      const gPlats = bs.noclip ? platforms.filter((p) => p.kind === 'pit') : platforms;
      const gS = bs.noclip ? 1 : bs.s;
      const stepUpB = bs.s > 1 ? Math.max(stepUp, bs.h * 0.25) : stepUp;
      if (entity.sup && entity.sup.id === 'minceraft' && input.slow && entity.onGround && (velX || velZ) && groundAt(gPlats, entity.x + velX * dt, entity.z + velZ * dt, entity.y, stepUpB, gS) < entity.y - 0.35) {
        velX = 0;
        velZ = 0;
      }
      const nextX = entity.x + velX * dt;
      const nextZ = entity.z + velZ * dt;
      if (!blockedAt(plats, nextX, nextZ, entity.y, stepUpB, bs.s, bs.h) || blockedAt(plats, prevX, prevZ, entity.y, stepUpB, bs.s, bs.h)) {
        entity.x = nextX;
        entity.z = nextZ;
      } else if (!blockedAt(plats, nextX, prevZ, entity.y, stepUpB, bs.s, bs.h)) {
        entity.x = nextX;
      } else if (!blockedAt(plats, prevX, nextZ, entity.y, stepUpB, bs.s, bs.h)) {
        entity.z = nextZ;
      }

      for (const obj of bs.noclip ? [] : collisionObjects) {
        if (entity.y >= obj.height) continue;
        const reach = obj.radius + PLAYER_HALF * bs.s;
        const dx = entity.x - obj.x;
        const dz = entity.z - obj.z;
        const overX = reach - Math.abs(dx);
        const overZ = reach - Math.abs(dz);
        if (overX <= 0 || overZ <= 0) continue;
        if (overX < overZ) entity.x = obj.x + (dx < 0 ? -reach : reach);
        else entity.z = obj.z + (dz < 0 ? -reach : reach);
      }

      entity.x = Math.max(-area.halfSize, Math.min(area.halfSize, entity.x));
      entity.z = Math.max(-area.halfSize, Math.min(area.halfSize, entity.z));

      if (entity.sup) SuperAbilities.glide(this, entity, this.clock(), dt);
      if (input.jump && entity.onGround && !stunned) {
        entity.velocityY = (entity.sup && entity.sup.id === 'minceraft' ? SuperAbilities.MC.jumpV : JUMP_VELOCITY) * (entity.adminJump || 1);
        entity.onGround = false;
        entity.peakY = entity.y;
      }
      let ground = groundAt(gPlats, entity.x, entity.z, entity.y, stepUpB, gS);
      if (entity.onGround && entity.y > ground && entity.y - ground <= STEP_DOWN) entity.y = ground;
      if (entity.onGround && entity.y - ground > STEP_DOWN) {
        entity.onGround = false;
        entity.peakY = entity.y;
      }
      if (entity.onGround) {
        if (entity.sup && entity.sup.airShots) entity.sup.airShots = 0;
        entity.velocityY = 0;
        entity.y = Math.max(entity.y, ground);
      } else {
        const v0 = entity.velocityY;
        entity.velocityY += GRAVITY * (this.phase === 'lobby' ? LOBBY_GRAVITY_FACTOR : MUTATIONS[this.mutation].gravity * this.modeGravityFactor(this.clock())) * dt;
        entity.velocityY -= AIR_DRAG * entity.velocityY * Math.abs(entity.velocityY) * dt;
        if (entity.sup) SuperAbilities.glide(this, entity, this.clock(), dt);
        SuperAbilities.climb(this, entity, input);
        const stepDy = (v0 + entity.velocityY) / 2 * dt;
        entity.y += stepDy;
        entity.peakY = Math.max(entity.peakY || entity.y, entity.y);
        ground = groundAt(gPlats, entity.x, entity.z, entity.y - stepDy, STEP_UP, gS);
        if (entity.y <= ground) {
          const fall = (entity.peakY || ground) - ground;
          entity.y = ground;
          entity.velocityY = 0;
          entity.onGround = true;
          if (entity.tigerLeap) CardEffects.tigerLand(this, entityPlayerId, entity, now);
          const fallingPlayer = this.players.get(entityPlayerId);
          if (fallingPlayer && fall > FALL_ENDLAG_MIN && inAction && !(entity.sup && entity.sup.id === 'minceraft')) {
            this.endlagSlow(entity, now, FALL_ENDLAG_MS);
          }
        }
      }
    }
    this.separateBodies(now, patPlatforms, curPlatforms);
  }

  separateBodies(now, patPlatforms, curPlatforms) {
    const list = [];
    for (const [id, e] of Object.entries(this.gameState.entities)) {
      if (!e.input || e.corpse || e.gone || e.down) continue;
      const patient = this.gameState.patients[id];
      if (patient && patient.status !== 'alive') continue;
      if (e.dashUntil > now || e.tigerLeap || e.oiStep > now || Status.active(e, 'ragdoll', now)) continue;
      list.push([id, e]);
    }
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [ida, a] = list[i];
        const [idb, b] = list[j];
        const ea = Hitbox.extentOf(a);
        const eb = Hitbox.extentOf(b);
        if (Math.abs((a.y || 0) - (b.y || 0)) >= Math.min(ea.height, eb.height)) continue;
        const reach = ea.half + eb.half;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const ox = reach - Math.abs(dx);
        const oz = reach - Math.abs(dz);
        if (ox <= 0.001 || oz <= 0.001) continue;
        let mx = 0;
        let mz = 0;
        if (ox < oz) mx = Math.min(0.5, ox / 2) * (dx === 0 ? (i % 2 ? 1 : -1) : Math.sign(dx));
        else mz = Math.min(0.5, oz / 2) * (dz === 0 ? (i % 2 ? 1 : -1) : Math.sign(dz));
        const half = this.gameState.area ? this.gameState.area.halfSize : Infinity;
        for (const [id, e, k] of [[ida, a, -1], [idb, b, 1]]) {
          const plats = this.players.get(id)?.isAsymRole ? curPlatforms : patPlatforms;
          const nx = Math.max(-half, Math.min(half, e.x + mx * k));
          const nz = Math.max(-half, Math.min(half, e.z + mz * k));
          if (!blockedAt(plats, nx, nz, e.y || 0, STEP_UP)) { e.x = nx; e.z = nz; }
        }
      }
    }
  }

  applyPlayerInput(playerId, input) {
    const entity = this.gameState.entities[playerId];
    if (!entity) return;
    if (entity.temblor > 40 && Math.random() < entity.temblor / 700) return;
    entity.input.moveX = clampUnit(input.moveX);
    entity.input.moveZ = clampUnit(input.moveZ);
    entity.input.jump = Boolean(input.jump);
    if (entity.input.jump && entity.emote) { Status.clear(entity, 'emote'); entity.emote = null; }
    entity.input.slow = Boolean(input.slow);
    const aim = Number(input.aim);
    entity.aim = Number.isFinite(aim) ? Math.max(-1.1, Math.min(1.1, aim)) : 0;
    const len = Math.hypot(entity.input.moveX, entity.input.moveZ);
    if (len > 0) {
      entity.faceX = entity.input.moveX / len;
      entity.faceZ = entity.input.moveZ / len;
    }
    const face = input.face;
    if (face && Number.isFinite(face.x) && Number.isFinite(face.z)) {
      const fl = Math.hypot(face.x, face.z);
      if (fl > 0.01) {
        entity.faceX = face.x / fl;
        entity.faceZ = face.z / fl;
      }
    }
  }

  endlagSlow(entity, now, ms) {
    Status.apply(entity, 'slow', ms, now, { tag: 'endlag' });
  }

  ragdoll(playerId, entity, ms, now) {
    if (entity.onGround && !Status.active(entity, 'ragdoll', now)) {
      entity.onGround = false;
      entity.velocityY = RAGDOLL_POP;
      entity.peakY = entity.y;
    }
    Status.apply(entity, 'ragdoll', ms, now);
  }

  applyCuratorPulse(playerId, skillIndex) {
    if (this.gameState.gameOver || this.gameState.frozen) return;

    const curador = this.players.get(playerId);
    if (curador && curador.isBoss) {
      if (Number.isInteger(skillIndex) && skillIndex >= 0 && skillIndex <= 9) Boss.ability(this, playerId, skillIndex, this.clock());
      return;
    }
    if (!curador || !curador.isAsymRole) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Solo el Curador usa habilidades, tú no, causa.' });
      return;
    }

    const curadorEntity = this.gameState.entities[playerId];
    if (!curadorEntity) return;

    const now = this.clock();
    if (now < (this.gameState.curatorReleaseAt || 0)) return;
    if (Status.blocksSkills(curadorEntity, now)) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Estás en Diligencia' });
      return;
    }

    const skills = this.curatorSkillList(curador);
    const index = skillIndex === 'melee' ? 'melee' : Number.isInteger(skillIndex) ? skillIndex : 0;
    const skill = index === 'melee' ? Characters.GENERIC_MELEE : skills[index];
    if (!skill) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Esa habilidad no existe, pe.' });
      return;
    }

    const cooldownUntil = curadorEntity.skillCooldowns[index] || 0;
    if (cooldownUntil > now) {
      this.sendTo(playerId, MessageType.ERROR, {
        message: `${skill.name} en recarga (${Math.ceil((cooldownUntil - now) / 1000)}s)`,
      });
      return;
    }
    curadorEntity.skillCooldowns[index] = now + skill.cooldownMs * (curadorEntity.ntf && curadorEntity.ntf.until > now ? 1.25 : 1);
    if (curadorEntity.ntf && curadorEntity.ntf.until > now) curadorEntity.ntf.debt = (curadorEntity.ntf.debt || 0) + 1;
    if (skill.fx) CardEffects.runFx(this, playerId, curadorEntity, skill.fx, 'use', null, now);
    Towers.onCuratorSkill(this, curadorEntity, skill, now);

    const affectedPlayerIds = [];
    let healedAny = false;

    if (skill.type === 'boost') {
      if (skill.factor > 1) {
        curadorEntity.cureBoostUntil = now + skill.durationMs;
        curadorEntity.cureBoostFactor = skill.factor;
      }
      if (skill.sprintFactor) {
        curadorEntity.sprintUntil = now + skill.durationMs;
        curadorEntity.sprintFactor = skill.sprintFactor;
      }
      if (skill.selfHeal) this.adjustCuratorHp(skill.selfHeal);
      if (skill.slowMs) Status.apply(curadorEntity, 'slow', skill.slowMs, now, { level: skill.slowLevel || 1 });
    } else if (skill.type === 'zone' || skill.type === 'gas' || skill.type === 'root' || skill.type === 'dart' || skill.type === 'gurney') {
      this.castFieldSkill(playerId, curadorEntity, skill, now, affectedPlayerIds);
      healedAny = affectedPlayerIds.length > 0 && skill.type === 'zone';
    } else if (skill.type === 'stun' || skill.type === 'pull' || skill.type === 'mark') {
      this.hitWindows.push({ kind: 'area', playerId, skill, index, endsAt: now + (skill.windowMs || HIT_WINDOW_MS) });
    } else if (skill.type === 'melee_stun') {
      this.hitWindows.push({ kind: 'melee', playerId, skill, index, endsAt: now + (skill.windowMs || HIT_WINDOW_MS) });
      this.broadcast(MessageType.HIT_FX, { playerId, boxes: [handBox(curadorEntity, skill.reach || 0, skill.radius)] });
      this.broadcastPulse({ playerId, skillIndex: index, skillId: skill.id, skillName: skill.name, skillType: skill.type, radius: 0, center: null, cooldownUntil: curadorEntity.skillCooldowns[index], healedPlayerIds: [], affectedPlayerIds: [] });
    } else {
      for (const [targetPlayerId, patient] of Object.entries(this.gameState.patients)) {
        if (patient.status !== 'alive') continue;
        const targetEntity = this.gameState.entities[targetPlayerId];
        if (!targetEntity) continue;
        const dist = distanceBetween(curadorEntity, targetEntity);
        if (dist > skill.radius) continue;
        if (skill.type === 'pulse') {
          if (Oi.evadePulse(this, curadorEntity, targetPlayerId, targetEntity, skill.radius, now)) continue;
          Oi.onHit(this, targetPlayerId, now);
        }

        if (skill.type === 'pulse') {
          patient.hp = Math.min(patient.maxHp, patient.hp + this.scaleCure(targetEntity, skill.cureAmount * (this.players.get(playerId)?.curatorMult || 1), now));
          if (patient.infected && !(this.gameState.lms && this.mode === 'infection')) { patient.infected = false; patient.contagion = 0; }
          if (targetEntity) this.exitAstral(targetEntity, now);
          if (patient.hp >= patient.maxHp) {
            patient.status = 'eliminated';
            this.onPatientFullyCured();
          }
          healedAny = true;
        } else if (skill.type === 'purge') {
          targetEntity.sprintUntil = 0;
          targetEntity.exacerbacionLevel = 0;
          targetEntity.noDrainUntil = 0;
          Status.clear(targetEntity, 'slow');
          targetEntity.flojera = Math.max(0, targetEntity.flojera - skill.flojeraDrain);
        }
        if (skill.stunMs) this.stun(targetPlayerId, targetEntity, skill.stunMs, now, 0);
        if (skill.slowMs) Status.apply(targetEntity, 'slow', skill.slowMs, now, { level: skill.slowLevel || 2 });
        this.breakParaguay(targetPlayerId, now);
        affectedPlayerIds.push(targetPlayerId);
      }
    }

    if (skill.fx && (skill.type === 'pulse' || skill.type === 'purge')) {
      CardEffects.runFx(this, playerId, curadorEntity, skill.fx, affectedPlayerIds.length ? 'hit' : 'miss', { enemyIds: affectedPlayerIds }, now);
    }
    if (affectedPlayerIds.length >= 2) this.award(playerId, 4, 'Pulso certero');
    else if (affectedPlayerIds.length === 1) this.award(playerId, 2, 'Habilidad certera');
    if (skill.revealMs) {
      for (const [targetPlayerId, patient] of Object.entries(this.gameState.patients)) {
        const targetEntity = this.gameState.entities[targetPlayerId];
        if (patient.status === 'alive' && targetEntity && !this.isInvisible(targetEntity, now)) Status.apply(targetEntity, 'reveal', skill.revealMs, now);
      }
    }

    if (skill.lockMs) this.gameState.moduleLock = { until: now + skill.lockMs, x: curadorEntity.x, z: curadorEntity.z, r: skill.radius };
    const fieldTypes = ['zone', 'gas', 'root', 'dart', 'gurney'];
    if (skill.type !== 'boost' && skill.type !== 'melee_stun' && skill.type !== 'stun' && skill.type !== 'pull' && skill.type !== 'mark' && !fieldTypes.includes(skill.type) && affectedPlayerIds.length === 0) this.endlag(playerId, curadorEntity, now);

    if (skill.type === 'pulse' && skill.selfHeal) this.adjustCuratorHp(skill.selfHeal * affectedPlayerIds.length);

    const pulseResult = {
      playerId,
      skillIndex: index,
      skillId: skill.id,
      skillName: skill.name,
      skillType: skill.type,
      radius: skill.radius || 0,
      center: skill.reach ? (({ x, z }) => ({ x, z }))(reachPoint(curadorEntity, skill.reach)) : null,
      cooldownUntil: curadorEntity.skillCooldowns[index],
      healedPlayerIds: healedAny ? affectedPlayerIds : [],
      affectedPlayerIds,
    };
    this.broadcastPulse(pulseResult);
    if (healedAny) this.checkGameEndConditions();
    if (skill.type === 'melee_stun' || skill.type === 'stun' || skill.type === 'pull' || skill.type === 'mark') this.tickHitWindows(now);
  }

  pulseHeal(playerId, targetId, amount, now) {
    const patient = this.gameState.patients[targetId];
    const targetEntity = this.gameState.entities[targetId];
    if (!patient || !targetEntity || patient.status !== 'alive') return false;
    patient.hp = Math.min(patient.maxHp, patient.hp + this.scaleCure(targetEntity, amount * (this.players.get(playerId)?.curatorMult || 1), now));
    if (patient.infected && !(this.gameState.lms && this.mode === 'infection')) { patient.infected = false; patient.contagion = 0; }
    this.exitAstral(targetEntity, now);
    if (patient.hp >= patient.maxHp) {
      patient.status = 'eliminated';
      this.onPatientFullyCured();
    }
    return true;
  }

  castFieldSkill(playerId, owner, skill, now, affected) {
    const fx = owner.faceX || 0;
    const fz = owner.faceZ || 0;
    const fl = Math.hypot(fx, fz) || 1;
    const dx = fx / fl;
    const dz = fz === 0 && fx === 0 ? 1 : fz / fl;
    const half = this.getCurrentArea().halfSize;
    const clamp = (v) => Math.max(-half + 1, Math.min(half - 1, v));
    if (skill.type === 'zone') {
      this.addZone({ kind: skill.zoneKind, skillId: skill.id, x: owner.x, z: owner.z, radius: skill.radius, ownerId: playerId, perSecond: skill.perSecond || 0, slowMs: skill.slowMs || 0, slowLevel: skill.slowLevel || 1, placedAt: now, until: now + skill.durationMs });
      if (skill.cureAmount) {
        for (const [id, patient] of Object.entries(this.gameState.patients)) {
          const e = this.gameState.entities[id];
          if (patient.status !== 'alive' || !e || distanceBetween(owner, e) > (skill.burstRadius || skill.radius)) continue;
          if (this.pulseHeal(playerId, id, skill.cureAmount, now)) { this.breakParaguay(id, now); affected.push(id); }
        }
      }
    } else if (skill.type === 'gas') {
      this.addZone({ kind: 'gas', skillId: skill.id, x: clamp(owner.x + dx * skill.reach), z: clamp(owner.z + dz * skill.reach), radius: skill.radius, ownerId: playerId, sleepAfterMs: skill.sleepAfterMs, stunMs: skill.stunMs, inside: {}, slept: {}, placedAt: now, until: now + skill.durationMs });
    } else {
      this.addZone({ kind: skill.type === 'root' ? 'rootshot' : skill.type === 'dart' ? 'dart' : 'gurney', skillId: skill.id, x: owner.x + dx * 0.8, z: owner.z + dz * 0.8, radius: skill.radius, ownerId: playerId, dx, dz, speed: skill.speed, left: skill.range, h: (owner.y || 0) + 0.9, skill, carried: {}, placedAt: now, until: now + (skill.range / skill.speed) * 1000 + 200 });
    }
    this.award(playerId, 1, skill.name);
  }

  tickFieldZone(zone, now, dt) {
    let changed = false;
    const owner = this.gameState.entities[zone.ownerId];
    if (zone.kind === 'herbs' || zone.kind === 'drip') {
      for (const [id, patient] of Object.entries(this.gameState.patients)) {
        if (patient.status !== 'alive') continue;
        const e = this.gameState.entities[id];
        if (!e || this.zoneDistance(e, zone) > zone.radius) continue;
        if (!this.isInvisible(e, now)) Status.apply(e, 'reveal', 700, now);
        if (zone.slowMs) Status.apply(e, 'slow', zone.slowMs, now, { level: zone.slowLevel || 1 });
        if (zone.perSecond > 0 && this.pulseHeal(zone.ownerId, id, zone.perSecond * dt, now)) changed = true;
      }
    } else if (zone.kind === 'gas') {
      for (const [id, patient] of Object.entries(this.gameState.patients)) {
        if (patient.status !== 'alive') continue;
        const e = this.gameState.entities[id];
        if (!e || this.zoneDistance(e, zone) > zone.radius) continue;
        Status.apply(e, 'slow', 350, now, { level: 2 });
        zone.inside[id] = (zone.inside[id] || 0) + dt * 1000;
        if (!zone.slept[id] && zone.inside[id] >= zone.sleepAfterMs) {
          zone.slept[id] = true;
          this.breakParaguay(id, now);
          Status.apply(e, 'stun', zone.stunMs, now);
        }
      }
    } else {
      const step = zone.speed * dt;
      zone.x += zone.dx * step;
      zone.z += zone.dz * step;
      zone.left -= step;
      zone.h += 0;
      const half = this.getCurrentArea().halfSize;
      const platforms = this.allPlatforms();
      const ground = groundAt(platforms, zone.x, zone.z, zone.h, 0.2);
      if (zone.left <= 0 || Math.abs(zone.x) > half || Math.abs(zone.z) > half || zone.h < ground + 0.15) { zone.until = now; return false; }
      zone.y = Math.max(0, ground);
      for (const [id, patient] of Object.entries(this.gameState.patients)) {
        if (patient.status !== 'alive') continue;
        const e = this.gameState.entities[id];
        if (!e) continue;
        const d = Math.hypot(e.x - zone.x, e.z - zone.z);
        if (zone.kind === 'gurney') {
          if (!zone.carried[id] && d <= zone.radius + 0.4 && Math.abs((e.y || 0) - zone.y) < 1.6) zone.carried[id] = true;
          if (zone.carried[id] && d <= zone.radius * 1.8) {
            const nx = e.x + zone.dx * step;
            const nz = e.z + zone.dz * step;
            if (groundAt(platforms, nx, nz, e.y || 0, 0.7) <= (e.y || 0) + 0.7) { e.x = nx; e.z = nz; }
            this.breakParaguay(id, now);
          }
          continue;
        }
        if (d > zone.radius + 0.45 || Math.abs((e.y || 0) + 0.9 - zone.h) > 1.6) continue;
        const s = zone.skill;
        this.breakParaguay(id, now);
        if (zone.kind === 'rootshot') {
          const ox = owner ? owner.x - e.x : 0;
          const oz = owner ? owner.z - e.z : 0;
          const ol = Math.hypot(ox, oz) || 1;
          Status.push(e, ox / ol, oz / ol, s.pullStrength, 450, now);
          Status.apply(e, 'stun', s.stunMs, now);
        } else {
          Status.apply(e, 'slow', s.slowMs, now, { level: 3 });
          e.sedate = { at: now + s.sleepMs, ms: s.stunMs };
        }
        this.award(zone.ownerId, 3, s.name);
        zone.until = now;
        break;
      }
    }
    return changed;
  }

  useEmote(playerId, emoteId) {
    const entity = this.gameState.entities[playerId];
    if (!entity || this.gameState.gameOver) return;
    if (!emoteId) {
      if (entity.emote) { Status.clear(entity, 'emote'); entity.emote = null; }
      return;
    }
    this.startEmote(playerId, entity, emoteId, this.clock());
  }

  startEmote(playerId, entity, emoteId, now) {
    const ms = EMOTES[emoteId];
    const player = this.players.get(playerId);
    if (entity.emote && now >= entity.emote.until) entity.emote = null;
    if (!ms || !player || entity.emote) return false;
    if (emoteId === 'pulso' && !player.isAsymRole) return false;
    const patient = this.gameState.patients[playerId];
    if (!player.isAsymRole && (!patient || patient.status !== 'alive')) return false;
    if (now < (entity.emoteCdUntil || 0)) return false;
    if (Status.blocksMove(entity, now) || Status.blocksSkills(entity, now)) return false;
    if (entity.eating || entity.astral || entity.selfDmg || entity.channel) return false;
    entity.emote = { id: emoteId, until: now + ms };
    entity.emoteCdUntil = now + ms + EMOTE_COOLDOWN_MS;
    Status.apply(entity, 'emote', ms, now);
    return true;
  }

  botEmote(botId, player, entity, mind, now, dist, role) {
    const dt = mind.pressAt ? Math.min(0.5, (now - mind.pressAt) / 1000) : 0.1;
    mind.pressAt = now;
    const near = dist < 6;
    mind.pressure = Math.max(0, Math.min(1.5, (mind.pressure || 0) + (near ? (1 - dist / 6) * 0.5 : -0.25) * dt));
    if (entity.emote && now >= entity.emote.until) entity.emote = null;
    if (entity.emote || now < (entity.emoteCdUntil || 0) || now < (player.nextEmoteTry || 0)) return;
    player.nextEmoteTry = now + 700;
    const calm = dist > 12 && mind.confidence > 0.6 && Math.random() < 0.012;
    const moody = Boolean(mind.mood) && Math.random() < 0.02;
    if (!calm && !moody && Math.random() >= mind.pressure * (0.04 + 0.08 * (1 - mind.patience))) return;
    let pool;
    if (mind.mood === 'joy' && Math.random() < 0.6) pool = ['costenas', 'yo_me_encargo', 'schadenfreude'];
    else if (mind.mood === 'grief') pool = ['ni_idea', 'ya_pues'];
    else if (mind.mood === 'anger' && Math.random() < 0.6) pool = ['fue_el', 'ni_me_mires', 'ya_pues'];
    else if (calm) pool = ['costenas'];
    else if (mind.fear > 0.6) pool = ['ya_pues', 'ni_me_mires'];
    else if (mind.type === 'valiente') pool = ['schadenfreude', 'yo_me_encargo', 'fue_el'];
    else if (mind.type === 'temerario') pool = ['schadenfreude', 'fue_el', 'costenas'];
    else if (mind.type === 'miedoso') pool = ['ya_pues', 'ni_me_mires', 'ni_idea'];
    else if (mind.type === 'calculador') pool = [role === 'curator' ? 'pulso' : 'su_majestad', 'ni_idea'];
    else pool = ['ni_idea', 'fue_el', 'ya_pues'];
    if (role === 'curator' && Math.random() < 0.3) pool = ['pulso', 'su_majestad', 'schadenfreude'];
    if (this.startEmote(botId, entity, pool[Math.floor(Math.random() * pool.length)], now)) mind.pressure *= 0.4;
  }

  broadcastPulse(pulseResult) {
    this.lastPulse = { radius: pulseResult.radius, type: pulseResult.skillType, at: this.clock() };
    const onlyFor = (ids, viewerId) => (this.players.get(viewerId)?.isAsymRole ? ids : ids.filter((id) => id === viewerId));
    for (const targetId of this.players.keys()) {
      this.sendTo(targetId, MessageType.CURATOR_PULSE_RESULT, {
        ...pulseResult,
        healedPlayerIds: onlyFor(pulseResult.healedPlayerIds, targetId),
        affectedPlayerIds: onlyFor(pulseResult.affectedPlayerIds, targetId),
        patients: this.visiblePatients(targetId),
      });
    }
  }

  tickHitWindows(now) {
    if (!this.hitWindows.length) return;
    const keep = [];
    for (const win of this.hitWindows) {
      this.dmgBy = win.playerId;
      const owner = this.gameState.entities[win.playerId];
      if (!owner || this.phase !== 'action' || this.gameState.gameOver || Status.blocksSkills(owner, now)) continue;
      if (!win.planked) {
        win.planked = true;
        if (this.players.get(win.playerId)?.isAsymRole) {
          if (win.kind === 'm1') { this.healSpears(owner, M1_REACH, M1_RADIUS, false, now); this.healBlocks(owner, M1_REACH, M1_RADIUS, false, now); }
          else if (win.kind === 'melee') { this.healSpears(owner, win.skill.reach || 0, win.skill.radius || 0.5, false, now); this.healBlocks(owner, win.skill.reach || 0, win.skill.radius || 0.5, false, now); }
          else if (win.kind === 'area') { this.healSpears(owner, 0, win.skill.radius || 1, true, now); this.healBlocks(owner, 0, win.skill.radius || 1, true, now); }
        }
        if (this.bossActive && !this.players.get(win.playerId)?.isBoss) Boss.hurt(this, owner, win, now);
        if (win.kind === 'm1') this.hitPlanks(owner, M1_REACH, M1_RADIUS, false, now);
        else if (win.kind === 'melee') this.hitPlanks(owner, win.skill.reach || 0, win.skill.radius || 0.5, false, now);
        else if (win.kind === 'area') this.hitPlanks(owner, 0, win.skill.radius || 1, true, now);
        else if (win.kind === 'card') this.hitPlanks(owner, win.card.reach || 0, win.card.hitRadius || 0.8, false, now);
      }
      if (this.players.get(win.playerId)?.isAsymRole && (win.kind === 'm1' || win.kind === 'melee' || win.kind === 'area')) Oi.predict(this, win, owner, now);
      if (win.kind === 'm1') {
        let hitId = null;
        let hitDist = Infinity;
        for (const [targetPlayerId, patient] of Object.entries(this.gameState.patients)) {
          if (patient.status !== 'alive' || (win.dodge && win.dodge.has(targetPlayerId))) continue;
          const targetEntity = this.gameState.entities[targetPlayerId];
          if (!targetEntity || !handHit(owner, targetEntity, M1_REACH, M1_RADIUS)) continue;
          const dist = euclid(owner, targetEntity);
          if (dist < hitDist) { hitDist = dist; hitId = targetPlayerId; }
        }
        if (hitId) {
          Oi.onHit(this, hitId, now);
          this.resolveCure(win.playerId, owner, hitId, now);
          continue;
        }
        if (win.endsAt <= now) { SuperAbilities.evade(this, win.playerId, now); continue; }
      } else if (win.kind === 'area') {
        const skill = win.skill;
        const ids = [];
        for (const [targetPlayerId, patient] of Object.entries(this.gameState.patients)) {
          if (patient.status !== 'alive' || (win.dodge && win.dodge.has(targetPlayerId))) continue;
          const targetEntity = this.gameState.entities[targetPlayerId];
          if (!targetEntity || distanceBetween(owner, targetEntity) > skill.radius) continue;
          Oi.onHit(this, targetPlayerId, now);
          this.breakParaguay(targetPlayerId, now);
          this.award(win.playerId, skill.type === 'stun' ? 3 : 2, 'Habilidad certera');
          if (skill.type === 'stun') {
            Status.apply(targetEntity, 'stun', skill.durationMs, now);
          } else if (skill.type === 'mark') {
            if (!this.isInvisible(targetEntity, now)) Status.apply(targetEntity, 'reveal', skill.durationMs, now);
            targetEntity.mark = { until: now + skill.durationMs, factor: skill.factor, by: win.playerId };
          } else if (skill.push) {
            const flat = euclid(owner, targetEntity) || 1;
            const half = this.getCurrentArea().halfSize - 1;
            const nx = targetEntity.x + ((targetEntity.x - owner.x) / flat) * skill.strength;
            const nz = targetEntity.z + ((targetEntity.z - owner.z) / flat) * skill.strength;
            targetEntity.x = Math.max(-half, Math.min(half, nx));
            targetEntity.z = Math.max(-half, Math.min(half, nz));
          } else {
            const flat = euclid(owner, targetEntity);
            const travel = Math.min(skill.strength, Math.max(0, flat - 1));
            if (flat > 0) {
              targetEntity.x += ((owner.x - targetEntity.x) / flat) * travel;
              targetEntity.z += ((owner.z - targetEntity.z) / flat) * travel;
            }
          }
          ids.push(targetPlayerId);
        }
        if (ids.length) {
          if (skill.fx) CardEffects.runFx(this, win.playerId, owner, skill.fx, 'hit', { enemyIds: ids }, now);
          this.broadcastPulse({
            playerId: win.playerId,
            skillIndex: win.index,
            skillId: skill.id,
            skillName: skill.name,
            skillType: skill.type,
            radius: skill.radius || 0,
            center: null,
            cooldownUntil: owner.skillCooldowns[win.index],
            healedPlayerIds: [],
            affectedPlayerIds: ids,
          });
          continue;
        }
        if (win.endsAt <= now) {
          SuperAbilities.evade(this, win.playerId, now);
          this.endlag(win.playerId, owner, now);
          if (skill.fx) CardEffects.runFx(this, win.playerId, owner, skill.fx, 'miss', { enemyIds: [] }, now);
          continue;
        }
      } else if (win.kind === 'melee') {
        const skill = win.skill;
        let nearestId = null;
        let nearestDist = Infinity;
        for (const [targetPlayerId, patient] of Object.entries(this.gameState.patients)) {
          if (patient.status !== 'alive' || (win.dodge && win.dodge.has(targetPlayerId))) continue;
          const targetEntity = this.gameState.entities[targetPlayerId];
          if (!targetEntity || !handHit(owner, targetEntity, skill.reach || 0, skill.radius)) continue;
          const dist = euclid(owner, targetEntity);
          if (dist <= nearestDist) {
            nearestDist = dist;
            nearestId = targetPlayerId;
          }
        }
        if (nearestId) {
          Oi.onHit(this, nearestId, now);
          const hitEntity = this.gameState.entities[nearestId];
          const moving = hitEntity && hitEntity.input && Math.hypot(hitEntity.input.moveX, hitEntity.input.moveZ) > 0.3 && !hitEntity.input.slow;
          this.resolveCure(win.playerId, owner, nearestId, now);
          if (moving && this.gameState.patients[nearestId] && this.gameState.patients[nearestId].status === 'alive') {
            this.award(win.playerId, 3, 'Aturdiste a un Paciente');
            Status.apply(hitEntity, 'stun', skill.durationMs, now);
          }
          owner.sprintUntil = now + skill.hitBoostMs;
          owner.sprintFactor = skill.hitBoostFactor;
          this.broadcastPulse({
            playerId: win.playerId,
            skillIndex: win.index,
            skillId: skill.id,
            skillName: skill.name,
            skillType: skill.type,
            radius: skill.radius || 0,
            center: null,
            cooldownUntil: owner.skillCooldowns[win.index],
            healedPlayerIds: [nearestId],
            affectedPlayerIds: moving ? [nearestId] : [],
            silent: true,
          });
          continue;
        }
        if (win.endsAt <= now) {
          SuperAbilities.evade(this, win.playerId, now);
          this.endlag(win.playerId, owner, now, win.skill.missEndlagMs, 1);
          continue;
        }
      } else {
        const card = win.card;
        if (this.cardInRange(owner, card)) {
          CardEffects.apply(this, win.playerId, owner, card, now);
          this.gainExacerbacion(owner, now);
          if (card.fx) CardEffects.runFx(this, win.playerId, owner, card.fx, 'hit', null, now);
          continue;
        }
        if (win.endsAt <= now) {
          SuperAbilities.evade(this, win.playerId, now);
          this.endlag(win.playerId, owner, now);
          if (card.fx) CardEffects.runFx(this, win.playerId, owner, card.fx, 'miss', null, now);
          SuperAbilities.miss(owner);
          continue;
        }
      }
      keep.push(win);
    }
    this.hitWindows = keep;
    this.dmgBy = null;
  }

  stun(playerId, entity, ms, now, hpLoss = 0) {
    Status.apply(entity, 'stun', SuperAbilities.scaleStun(ms), now);
    const player = this.players.get(playerId);
    if (player && player.isAsymRole && hpLoss > 0) this.adjustCuratorHp(-hpLoss);
  }

  adjustCuratorHp(delta) {
    const curator = this.gameState.curator;
    if (!curator || this.gameState.gameOver) return;
    if (this.gameState.lms && this.gameState.lms.gimmick === 'escudo') delta *= 0.5;
    const hpBefore = curator.hp;
    curator.hp = Math.max(0, Math.min(curator.max, curator.hp + delta));
    if (this.dmgBy && curator.hp < hpBefore) CardEffects.tigerCredit(this, this.dmgBy, hpBefore - curator.hp, this.clock());
    if (this.bossActive) {
      if (curator.hp <= 0 || curator.hp >= curator.max) {
        this.gameState.curatorDown = true;
        const cid = [...this.players.entries()].find(([, p]) => p.isAsymRole)?.[0];
        const ce = cid && this.gameState.entities[cid];
        if (ce && !ce.down) { ce.down = true; ce.fatiga = 100; Status.apply(ce, 'stun', 3600000, this.clock()); Status.apply(ce, 'ragdoll', 3600000, this.clock()); }
        this.checkGameEndConditions();
      }
      return;
    }
    if (curator.hp <= 0) this.endGame('curator_depleted', true);
    else if (curator.hp >= curator.max) this.endGame('curator_overhealed', true);
  }

  damagePatient(playerId, amount, floor = 0) {
    const patient = this.gameState.patients[playerId];
    if (!patient || patient.status !== 'alive') return false;
    const target = Math.max(floor, patient.hp - amount);
    if (target >= patient.hp) return false;
    patient.hp = target;
    if (patient.hp <= PATIENT_HP_MIN) {
      patient.hp = PATIENT_HP_MIN;
      patient.status = 'self_won';
    }
    return true;
  }

  healPatient(playerId, amount) {
    const patient = this.gameState.patients[playerId];
    if (!patient || patient.status !== 'alive') return false;
    amount = SuperAbilities.absorbHeal(this.gameState.entities[playerId], amount * MUTATIONS[this.mutation].heal) / MUTATIONS[this.mutation].heal;
    patient.hp = Math.min(patient.maxHp, patient.hp + amount * MUTATIONS[this.mutation].heal);
    const healed = this.gameState.entities[playerId];
    if (healed && amount > 0) this.exitAstral(healed, this.clock());
    if (patient.hp >= patient.maxHp) {
      patient.status = 'eliminated';
      this.onPatientFullyCured();
    }
    return true;
  }

  /**
   * M1 del Curador. Reconstruido tras la pérdida del sandbox, esta es
   * la "hitbox de interacción" que se pidió: no es una zona de colisión
   * continua, es una validación de distancia puntual en el instante del
   * click (confirmado explícitamente que es lo que se quería, no algo
   * nuevo tipo trigger automático).
   */
  applyCure(curadorId) {
    if (this.gameState.gameOver) return;
    const curador = this.players.get(curadorId);
    if (curador && curador.isBoss) {
      if (this.phase === 'action') Boss.strike(this, curadorId, this.clock());
      return;
    }
    if (!curador || !curador.isAsymRole) {
      this.sendTo(curadorId, MessageType.ERROR, { message: 'Curar es cosa del Curador, no tuya.' });
      return;
    }
    const now = this.clock();
    if (now < (this.gameState.curatorReleaseAt || 0)) return;
    const entity = this.gameState.entities[curadorId];
    if (!entity || entity.baseCooldownUntil > now || Status.blocksSkills(entity, now)) return;
    entity.baseCooldownUntil = now + (Characters.getCharacter(curador.characterId).baseCooldownMs || 900);
    this.hitWindows.push({ kind: 'm1', playerId: curadorId, endsAt: now + M1_WINDOW_MS });
    this.broadcast(MessageType.HIT_FX, { playerId: curadorId, boxes: [handBox(entity, M1_REACH, M1_RADIUS)] });
  }

  resolveCure(curadorId, curadorEntity, targetPlayerId, now) {
    this.breakParaguay(targetPlayerId, now);
    const hitE = this.gameState.entities[targetPlayerId];
    if (hitE && hitE.emote) { Status.clear(hitE, 'emote'); hitE.emote = null; }
    const patient = this.gameState.patients[targetPlayerId];
    const targetEntity = this.gameState.entities[targetPlayerId];
    let boost = curadorEntity.cureBoostUntil > now ? curadorEntity.cureBoostFactor : 1;
    if (targetEntity && targetEntity.mark) {
      if (targetEntity.mark.until > now && targetEntity.mark.by === curadorId) boost *= targetEntity.mark.factor;
      targetEntity.mark = null;
    }
    patient.hp = Math.min(patient.maxHp, patient.hp + this.scaleCure(targetEntity, CURE_AMOUNT * boost, now));
    if (targetEntity) this.exitAstral(targetEntity, now);
    this.award(curadorId, 3, 'Cura');
    const mem = this.gameState.dgMem || (this.gameState.dgMem = { hit: {}, firstHit: false, cure: 0 });
    if (mem.cure && now - mem.cure < DG_DOUBLE_CURE_MS) this.award(curadorId, 4, 'Cura doble');
    mem.cure = now;
    if (patient.hp >= patient.maxHp) {
      patient.status = 'eliminated';
      this.award(curadorId, 6, 'Golpe de gracia');
      this.onPatientFullyCured();
    }
    this.sendTo(curadorId, MessageType.CURE_RESULT, { targetPlayerId, newHp: patient.hp, status: patient.status });
    this.checkGameEndConditions();
  }

  checkLastStanding() {
    const gs = this.gameState;
    if (gs.lastStanding || this.tutorial || this.bossActive) return;
    const alive = Object.entries(gs.patients).filter(([, p]) => p.status === 'alive');
    if (alive.length !== 1) return;
    const survivorId = alive[0][0];
    gs.lastStanding = true;
    gs.timeRemainingMs = LMS_TIMER_RESET_MS;
    const gimmick = LMS_GIMMICKS[Math.floor(Math.random() * LMS_GIMMICKS.length)];
    const curatorId = [...this.players.entries()].find(([, p]) => p.isAsymRole)?.[0] || null;
    gs.lms = { survivorId, curatorId, gimmick, mode: this.mode };
    if (this.mode === 'dual') for (const pl of this.players.values()) if (pl.isAsymRole) { pl.curatorSpeed = 1; pl.curatorMult = 1; }
    const now = this.clock();
    for (const entity of [gs.entities[survivorId], curatorId ? gs.entities[curatorId] : null]) {
      if (!entity) continue;
      if (gimmick === 'adrenalina') {
        entity.allyBoostUntil = now + LMS_TIMER_RESET_MS + 5000;
        entity.allyBoostLevel = 3;
      }
      if (gimmick === 'reflejos') {
        entity.perezaUntil = now + LMS_TIMER_RESET_MS + 5000;
        entity.perezaLevel = 3;
      }
    }
    this.broadcast(MessageType.LAST_STANDING, { timeRemainingMs: gs.timeRemainingMs, survivorId, curatorId, gimmick });
  }

  onPatientFullyCured() {
    const patientsAlive = Object.values(this.gameState.patients).filter((p) => p.status === 'alive').length;
    const factor = (1 - (10 * patientsAlive) / 100) / 3;
    const rawBonusMs = this.gameState.patientsInitialCount * factor * 60 * 1000;
    const clampedBonusMs = Math.max(0, Math.min(TIME_BONUS_MAX_MS, rawBonusMs));
    this.gameState.timeRemainingMs += clampedBonusMs;
  }

  checkGameEndConditions() {
    if (this.gameState.gameOver) return;
    if (this.bossActive) {
      if (Boss.checkEnd(this)) this.endGame('boss_won', true);
      return;
    }
    const allResolved = Object.values(this.gameState.patients).every((p) => p.status !== 'alive');
    if (allResolved) this.endGame('all_resolved');
  }

  endGame(reason, curatorLost = false) {
    if (this.gameState.gameOver) return;
    this.gameState.gameOver = true;
    // OJO: antes esto dejaba this.phase === 'action' para siempre (el tick
    // loop se paraba pero la fase nunca volvía a 'lobby'), así que la sala
    // quedaba trabada: nadie podía iniciar una partida nueva, y con
    // gameOver=true pero phase='action' el estado era incoherente. No
    // tocamos this.phase acá, seguimos en 'action' mientras se muestra el
    // resultado, pero dejamos de simular movimiento/física mientras se ve
    // el cartel de fin de partida, ya que seguir corriendo por el mapa
    // después de terminado no tenía sentido.
    this.gameState.frozen = true;

    const patientResults = {};
    let eliminatedCount = 0;
    for (const [playerId, patient] of Object.entries(this.gameState.patients)) {
      let finalStatus = patient.status;
      if (finalStatus === 'alive') {
        finalStatus = patient.hp > patient.maxHp / 2 ? 'eliminated' : 'timeout';
      }
      patientResults[playerId] = { hp: patient.hp, status: finalStatus };
      if (finalStatus === 'eliminated') eliminatedCount++;
    }

    const majorityThreshold = Math.ceil(this.gameState.patientsInitialCount / 2);
    const curatorWon = curatorLost ? false : eliminatedCount >= majorityThreshold;

    const gsEnd = this.gameState;
    const bossMatch = Boolean(gsEnd.bossMatch);
    const lmsEnd = gsEnd.lms;
    for (const [playerId, player] of this.players) {
      if (player.isBot) continue;
      this.award(playerId, 5, 'Partida jugada');
      if (bossMatch) this.award(playerId, 10, 'Partida contra el Jefe');
      if (player.isBoss) {
        if (reason === 'boss_won') this.award(playerId, 40, 'Victoria del Jefe');
      } else if (player.isAsymRole) {
        if (curatorWon) this.award(playerId, 40, 'Victoria del Curador');
        if (eliminatedCount > 0) this.award(playerId, 6 * eliminatedCount, 'Pacientes eliminados');
        if (curatorWon && eliminatedCount >= gsEnd.patientsInitialCount) this.award(playerId, 20, 'Cura perfecta');
        if (curatorWon && gsEnd.timeRemainingMs > GAME_DURATION_MS * 0.4) this.award(playerId, 25, 'Mano rápida');
      } else {
        const status = patientResults[playerId]?.status;
        if (status === 'self_won') this.award(playerId, 40, 'Escapaste');
        else if (status === 'timeout') this.award(playerId, 15, 'Sobreviviste');
        const pt = gsEnd.patients[playerId];
        if (pt && (status === 'self_won' || status === 'timeout')) {
          const ratio = pt.hp / pt.maxHp;
          if (ratio <= 0.25) this.award(playerId, 10, 'Intacto');
          else if (ratio > 0.4) this.award(playerId, 12, 'Al filo');
        }
        if (lmsEnd && lmsEnd.survivorId === playerId && (status === 'self_won' || status === 'timeout')) this.award(playerId, 25, 'Último en pie');
        if (gsEnd.bossDefeated) this.award(playerId, 40, 'Jefe derrotado');
      }
    }
    this.broadcast(MessageType.GAME_OVER, { curatorWon, patientResults, reason });
    try {
      Stats.record(Stats.buildSummary(this, patientResults, curatorWon, reason)).catch((err) => console.warn('Stats: no se guardó la partida:', err.message));
    } catch (err) {
      console.warn('Stats: resumen inválido:', err.message);
    }
    for (const [playerId, book] of Object.entries(this.gameState.desgracias || {})) {
      const items = Object.entries(book).map(([label, amount]) => ({ label, amount, axis: DESGRACIA_AXES[label] || 'r' }));
      const total = items.reduce((sum, i) => sum + i.amount, 0);
      if (total > 0) this.sendTo(playerId, MessageType.DESGRACIAS_AWARD, { total, items, boss: Boolean(this.gameState.bossMatch) });
    }
    if (this.tutorial || this.gameState.adminUsed) {
      for (const [playerId, player] of this.players) if (!player.isBot) this.sendTo(playerId, MessageType.DESGRACIAS_AWARD, { total: 0, items: [], practice: true });
    }
  }

  /**
   * Vuelve la sala al lobby después de terminar una partida (o si el host
   * quiere cancelarla a mitad de camino). Esto es lo que faltaba: antes no
   * existía ningún camino de vuelta a 'lobby' una vez que se entraba a
   * 'action', por eso "se podía seguir jugando" después del game over -
   * en realidad era que la sala nunca salía de ese estado.
   */
  returnToLobby(requesterId) {
    if (requesterId !== this.hostId) {
      this.sendTo(requesterId, MessageType.ERROR, { message: 'Solo el host puede volver al lobby, pe' });
      return;
    }
    this.gameState.gameOver = false;
    this.gameState.frozen = false;
    this.gameState.patients = {};
    this.gameState.zones = [];
    this.gameState.dyn = [];
    Towers.reset(this);
    for (const pl of this.players.values()) pl.skillOverride = null;
    this.gameState.dynVer += 1;
    SuperAbilities.resetMatch(this);
    this.tutorial = false;
    this.clearSecondCurator();
    this.restoreMap();
    this.startAt = null;
    this.switchPhase('lobby', 'vuelta al lobby');
  }

  switchPhase(newPhase, reason = '') {
    this.phase = newPhase;
    if (newPhase === 'lobby') {
      this.navCache = null;
      this.nav = null;
      for (const pl of this.players.values()) if (pl.nav) pl.nav = null;
    }
    if (newPhase === 'action') {
      this.initGameState();
      for (const [playerId, player] of this.players) {
        if (player.isAsymRole || player.isBoss) continue;
        const entity = this.gameState.entities[playerId];
        if (!entity) continue;
        this.sendCardOffer(playerId, entity);
      }
    }
    this.broadcast(MessageType.PHASE_CHANGE, { newPhase, reason });
  }
}

Object.assign(Room.prototype, RoomBots, RoomAdmin, RoomLobby, RoomZones, RoomCards, RoomSelfDamage);

module.exports = { Room, MAX_PLAYERS };
