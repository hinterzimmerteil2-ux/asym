'use strict';

const { MessageType, GameMap, Hitbox, distanceBetween, euclid, GAME_DURATION_MS, MOVE_SPEED, GROUND_Y, INTERACTION_RADIUS, BotBrain, Status, EMOTES, EMOTE_COOLDOWN_MS, LOBBY_EMOTES, lobbyGrid, lobbySpot, NAV_SHARED, NAV_RECENT, NAV_SHARED_MAX, Pathfinding, Boss } = require('./RoomShared');

module.exports = {
  addBot(requesterId, tutorial) {
    if (this.phase !== 'lobby' || requesterId !== this.hostId) return;
    if (this.isDefault && tutorial !== true) return;
    this.tutorial = tutorial === true;
    if (tutorial === true && [...this.players.values()].some((p) => p.isBot)) return;
    if (this.isFull()) return;
    this.botCounter = (this.botCounter || 0) + 1;
    const botId = `bot-${this.botCounter}`;
    this.addPlayer(botId, { readyState: 0, send() {} }, `Bot ${this.botCounter}`);
    this.players.get(botId).isBot = true;
    this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId });
  },
  humanCurator() {
    for (const p of this.players.values()) if (p.isAsymRole && !p.isBot && !p.isBoss) return true;
    return false;
  },
  removeBot(requesterId) {
    if (this.phase !== 'lobby' || requesterId !== this.hostId || this.isDefault) return;
    const botIds = [...this.players.entries()].filter(([, p]) => p.isBot).map(([id]) => id);
    if (!botIds.length) return;
    this.tutorial = false;
    this.removePlayer(botIds[botIds.length - 1]);
    this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId });
  },
  navigation(curator = false) {
    const glitch = this.gameState.glitchIds || {};
    const nowMs = this.clock();
    for (const id of Object.keys(glitch)) if (glitch[id] <= nowMs) delete glitch[id];
    const hidden = (this.gameState.hiddenPlatforms || []).filter((id) => !glitch[id]).sort();
    const gates = this.phase === 'action' ? this.gatesState() : null;
    const key = `${this.mapId}|${hidden.join(',')}|${gates || ''}`;
    if (!this.navCache) this.navCache = new Map();
    let entry = this.navCache.get(key);
    if (!entry) {
      if (this.navCache.size > 3) this.navCache.clear();
      const area = GameMap.areaFor(this.mapId);
      const source = GameMap.resolvePlatforms(this.mapId, area);
      let shared = NAV_SHARED.get(source);
      if (!shared) NAV_SHARED.set(source, (shared = new Map()));
      const subKey = `${hidden.join(',')}|${gates || ''}`;
      entry = shared.get(subKey);
      if (!entry) {
        const objects = GameMap.resolveCollisionObjects(this.mapId, area);
        const all = source.filter((p) => !hidden.includes(p.id));
        const cur = gates === 'lock' ? all : all.filter((p) => p.kind !== 'gate');
        const pat = (gates === 'open' ? cur : all).filter((p) => p.kind !== 'pgate');
        const grid = Pathfinding.buildGrid(area.halfSize, objects, pat);
        const sameSides = !all.some((p) => p.kind === 'gate' || p.kind === 'pgate');
        entry = { grid, gridCur: sameSides ? grid : Pathfinding.buildGrid(area.halfSize, objects, cur) };
        shared.set(subKey, entry);
        NAV_RECENT.push({ shared, subKey });
        if (NAV_RECENT.length > NAV_SHARED_MAX) {
          const old = NAV_RECENT.shift();
          old.shared.delete(old.subKey);
        }
      }
      this.navCache.set(key, entry);
    }
    this.nav = entry;
    return curator ? entry.gridCur : entry.grid;
  },
  allPlatforms() {
    const base = GameMap.resolvePlatforms(this.mapId, GameMap.areaFor(this.mapId));
    const dyn = this.gameState.dyn;
    if (!dyn || !dyn.length) return base;
    if (this.dynCache && this.dynCache.base === base && this.dynCache.ver === this.gameState.dynVer) return this.dynCache.list;
    const list = base.concat(dyn.filter((d) => d.solid));
    this.dynCache = { base, ver: this.gameState.dynVer, list };
    return list;
  },
  selfDamageCandidates() {
    const area = GameMap.areaFor(this.mapId);
    const all = GameMap.resolveSelfDamagePositions(this.mapId, area);
    const grid = this.navigation();
    if (!this.nav.seen) this.nav.seen = Pathfinding.reachableFrom(grid, GameMap.getCuratorSpawn(this.mapId, 0));
    const objects = GameMap.resolveCollisionObjects(this.mapId, area);
    const platforms = GameMap.resolvePlatforms(this.mapId, area);
    const ok = all
      .filter((p) => !objects.some((o) => o.height > 0.5 && (typeof p.y !== 'number' || p.y < 0.5) && Math.abs(p.x - o.x) <= o.radius + 0.6 && Math.abs(p.z - o.z) <= o.radius + 0.6))
      .filter((p) => Pathfinding.isReachableNear(grid, this.nav.seen, p.x, p.z, 2, p.y))
      .map((p) => {
        let top = Hitbox.baseAt(platforms, p.x, p.z);
        for (const pl of platforms) {
          const t = Hitbox.platformTop(pl, p.x, p.z);
          if (t !== null && t > top) top = t;
        }
        return { ...p, y: typeof p.y === 'number' ? p.y : top };
      });
    return ok.length ? ok : all.map((p) => ({ ...p, y: GROUND_Y }));
  },
  botSteer(player, entity, goal, now, stopDist = 0.3) {
    const st = player.nav || (player.nav = { path: [], goal: null, repathAt: 0, lastX: entity.x, lastZ: entity.z, lastCheck: now, stuck: 0 });
    const grid = this.botGrids && (!player.isAsymRole || this.botGrids.cur) ? (player.isAsymRole ? this.botGrids.cur : this.botGrids.pat) : this.navigation(Boolean(player.isAsymRole));
    if (now - st.lastCheck > 700) {
      const moved = Math.hypot(entity.x - st.lastX, entity.z - st.lastZ);
      st.stuck = moved < 0.15 && (entity.input.moveX || entity.input.moveZ) ? st.stuck + 1 : 0;
      st.lastX = entity.x;
      st.lastZ = entity.z;
      st.lastCheck = now;
      if (st.stuck >= 1) st.repathAt = 0;
    }
    if (st.gridRef !== grid) { st.gridRef = grid; st.repathAt = 0; }
    if (st.job && Math.hypot(goal.x - st.job.to.x, goal.z - st.job.to.z) > 3) { Pathfinding.cancelPath(st.job); st.job = null; }
    const goalMoved = !st.goal || Math.hypot(goal.x - st.goal.x, goal.z - st.goal.z) > 3 || Math.abs((goal.y || 0) - (st.goal.y || 0)) > 1;
    const wantPath = goalMoved || now >= st.repathAt || !st.path.length;
    if (wantPath && !st.job && (this.pathBudget > 0 || !st.path.length && !st.everPathed) && Pathfinding.pendingPaths() < 12) {
      this.pathBudget -= 1;
      st.everPathed = true;
      const jitter = st.stuck >= 2 ? { x: (Math.random() - 0.5) * 3, z: (Math.random() - 0.5) * 3 } : { x: 0, z: 0 };
      const to = { x: goal.x, z: goal.z, y: goal.y };
      const calm = !goalMoved && st.stuck === 0 && st.path.length > 0;
      const farMs = Math.min(2500, Math.hypot(goal.x - entity.x, goal.z - entity.z) * 80);
      st.job = Pathfinding.requestPath(grid, { x: entity.x + jitter.x, z: entity.z + jitter.z, y: entity.y || 0 }, to, (path) => {
        st.job = null;
        st.path = path;
        st.goal = to;
        st.repathAt = now + (calm && path.length > 0 ? 9000 + Math.random() * 6000 : 1500 + farMs * 0.5 + Math.random() * 1000);
      });
      if (!st.path.length) st.path = [to];
    }
    while (st.path.length > 1 && Math.hypot(st.path[0].x - entity.x, st.path[0].z - entity.z) < 0.6 && Math.abs((st.path[0].y ?? entity.y) - (entity.y || 0)) < 1.2) st.path.shift();
    if (!st.path.length) {
      entity.input.moveX = 0;
      entity.input.moveZ = 0;
      return false;
    }
    const wp = st.path[0];
    const dx = wp.x - entity.x;
    const dz = wp.z - entity.z;
    const len = Math.hypot(dx, dz);
    if (len < stopDist) {
      entity.input.moveX = 0;
      entity.input.moveZ = 0;
      return false;
    }
    entity.input.moveX = dx / len;
    entity.input.moveZ = dz / len;
    return true;
  },
  botCurator(botId, player, now) {
    const entity = this.gameState.entities[botId];
    if (!entity) return;
    let target = null;
    let targetDist = Infinity;
    let kept = null;
    for (const [patientId, patient] of Object.entries(this.gameState.patients)) {
      if (patient.status !== 'alive') continue;
      const other = this.gameState.entities[patientId];
      if (!other || this.isInvisible(other, now)) continue;
      const d = distanceBetween(entity, other);
      if (patientId === player.curTarget) kept = { id: patientId, entity: other, d };
      if (d < targetDist) { targetDist = d; target = { id: patientId, entity: other }; }
    }
    const mind = player.mind || (player.mind = BotBrain.createMind());
    const prog = player.curProgress;
    if (kept && prog && prog.id === kept.id) {
      const hpNow = this.gameState.patients[kept.id].hp;
      if (hpNow > prog.hp + 0.5) { prog.hp = hpNow; prog.at = now; mind.confidence = Math.min(1, mind.confidence + 0.08); mind.frustration = Math.max(0, mind.frustration - 0.1); }
      else if (now - prog.at > 1800 + 2500 * mind.patience) { mind.frustration = Math.min(1, mind.frustration + 0.35); prog.at = now; kept = null; }
    }
    if (kept && kept.d <= targetDist * (1.1 + 0.6 * mind.patience) + 2) { target = { id: kept.id, entity: kept.entity }; targetDist = kept.d; }
    if (target && (!prog || prog.id !== target.id)) player.curProgress = { id: target.id, hp: this.gameState.patients[target.id].hp, at: now };
    mind.frustration = Math.max(0, mind.frustration - 0.004);
    mind.anger = Math.min(1, mind.anger + (mind.frustration * (0.4 + mind.temper) - mind.anger) * 0.08);
    mind.joy = Math.max(0, Math.min(1, mind.joy + (mind.confidence > 0.7 ? 0.01 : 0) - 0.004));
    mind.fear = Math.max(0, mind.fear - 0.01);
    mind.grief = 0;
    entity.mood = (() => {
      if (mind.anger > 0.5 && mind.anger >= mind.joy) return 'anger';
      if (mind.joy > 0.5) return 'joy';
      return null;
    })();
    player.curTarget = target ? target.id : null;
    this.botEmote(botId, player, entity, mind, now, targetDist, 'curator');
    if (!target) {
      entity.input.moveX = 0;
      entity.input.moveZ = 0;
      return;
    }
    if (targetDist > INTERACTION_RADIUS - 0.5) {
      const lead = target.entity.input ? 0.4 * MOVE_SPEED : 0;
      const goal = {
        x: target.entity.x + (target.entity.input?.moveX || 0) * lead,
        z: target.entity.z + (target.entity.input?.moveZ || 0) * lead,
        y: target.entity.y || 0,
      };
      for (const z of this.gameState.zones) {
        if ((z.kind !== 'spear' && z.kind !== 'trap') || now >= z.until) continue;
        if (z.kind === 'trap' && (now < z.armedAt || !(z.charges > 0))) continue;
        const zr = z.kind === 'trap' ? (z.radius || 1) : z.radius;
        const sx = z.x - entity.x;
        const sz = z.z - entity.z;
        const sd = Math.hypot(sx, sz);
        if (Math.hypot(z.x - target.entity.x, z.z - target.entity.z) <= zr + 1) {
          if (sd > 1.6) { goal.x = z.x; goal.z = z.z; }
          if (sd <= zr && now > (player.nextBotHeal || 0)) {
            player.nextBotHeal = now + 550;
            this.healSpears(entity, 0, zr, true, now);
          }
          break;
        }
        if (sd > zr + 0.8 || sd < 0.01) continue;
        const gx = goal.x - entity.x;
        const gz = goal.z - entity.z;
        const side = sx * gz - sz * gx >= 0 ? 1 : -1;
        goal.x += (sz / sd) * side * 1.5;
        goal.z += (-sx / sd) * side * 1.5;
        break;
      }
      this.botSteer(player, entity, goal, now, 0.15);
      entity.input.slow = entity.flojera < 12;
    } else {
      entity.input.moveX = 0;
      entity.input.moveZ = 0;
    }
    if (now > (player.nextBotAct || 0) && targetDist <= INTERACTION_RADIUS) {
      const fl = Math.hypot(target.entity.x - entity.x, target.entity.z - entity.z) || 1;
      entity.faceX = (target.entity.x - entity.x) / fl;
      entity.faceZ = (target.entity.z - entity.z) / fl;
      this.applyCure(botId);
      player.nextBotAct = now + 550;
    }
    if (now > (player.nextBotCard || 0)) {
      player.nextBotCard = now + 900 + 1300 * (1 - mind.bravery) + 600 * mind.frustration + Math.random() * 1500;
      const bl = Math.hypot(target.entity.x - entity.x, target.entity.z - entity.z) || 1;
      entity.faceX = (target.entity.x - entity.x) / bl;
      entity.faceZ = (target.entity.z - entity.z) / bl;
      const skillIndex = targetDist <= 2.5 && Math.random() < 0.2 + 0.4 * mind.bravery ? 'melee' : Math.floor(Math.random() * 4);
      this.applyCuratorPulse(botId, skillIndex);
    }
  },
  botBoss(botId, player, now) {
    const entity = this.gameState.entities[botId];
    if (!entity || entity.down || this.gameState.gameOver) return;
    let best = null;
    let bd = Infinity;
    for (const [id, e] of Object.entries(this.gameState.entities)) {
      if (id === botId || e.down || e.gone || e.corpse) continue;
      const d = Math.hypot(e.x - entity.x, e.z - entity.z);
      if (d < bd) { bd = d; best = e; }
    }
    if (!best) { entity.input.moveX = 0; entity.input.moveZ = 0; return; }
    this.botSteer(player, entity, { x: best.x, z: best.z }, now, 0.15);
    if (bd < Boss.reachOf(entity.size || 1) * 0.9) Boss.strike(this, botId, now);
    if (!entity.tpMark && bd < 10 && Math.random() < 0.03) Boss.ability(this, botId, 1, now);
    else if (entity.tpMark && Math.hypot(entity.tpMark.x - entity.x, entity.tpMark.z - entity.z) > 12 && Math.random() < 0.3) Boss.ability(this, botId, 1, now);
    if (bd < 14 && Math.random() < 0.03) Boss.ability(this, botId, 0, now);
    if (entity.sp <= Boss.SP_ULT) Boss.ability(this, botId, 8, now);
    else if (Math.random() < 0.05) Boss.ability(this, botId, 2 + Math.floor(Math.random() * 6), now);
  },
  fleeBoss(botId, player, entity, now) {
    let be = null;
    for (const [otherId, other] of this.players) {
      if (other.isBoss) be = this.gameState.entities[otherId];
    }
    if (!be || be.down || be.gone) return false;
    const bd = euclid(entity, be);
    const range = Math.min(48, 20 + 12 * (be.size || 1));
    if (bd > range) return false;
    if (now > (player.fightUntil || 0) && now > (player.fightRoll || 0)) {
      player.fightRoll = now + 9000;
      if (Math.random() < 0.35) player.fightUntil = now + 6000;
    }
    if (now < (player.fightUntil || 0) && bd > 9) return false;
    const half = this.getCurrentArea().halfSize - 3;
    const ax = entity.x - be.x;
    const az = entity.z - be.z;
    const al = Math.hypot(ax, az) || 1;
    const side = player.dodgeSide || (player.dodgeSide = Math.random() < 0.5 ? 1 : -1);
    const gx = Math.max(-half, Math.min(half, entity.x + (ax / al) * 14 + (-az / al) * side * 6));
    const gz = Math.max(-half, Math.min(half, entity.z + (az / al) * 14 + (ax / al) * side * 6));
    this.botSteer(player, entity, { x: gx, z: gz }, now, 0.5);
    if (!entity.input.moveX && !entity.input.moveZ) {
      entity.input.moveX = ax / al;
      entity.input.moveZ = az / al;
    }
    entity.input.slow = false;
    if (bd < 6) {
      const rollSlot = entity.hand.findIndex((sl) => sl && sl.chosen === 'rodar');
      if (rollSlot >= 0) this.useCard(botId, rollSlot);
    }
    player.nextThink = now + 120;
    return true;
  },
  lobbyEmote(entity, emoteId, now) {
    const ms = EMOTES[emoteId];
    if (!ms || entity.emote || now < (entity.emoteCdUntil || 0)) return false;
    entity.emote = { id: emoteId, until: now + ms };
    entity.emoteCdUntil = now + ms + EMOTE_COOLDOWN_MS;
    Status.apply(entity, 'emote', ms, now);
    return true;
  },
  botLobby(now) {
    if (now - (this.lastLobbyThink || 0) < 100) return;
    this.lastLobbyThink = now;
    const bots = [];
    const humans = [];
    for (const [id, pl] of this.players) {
      const e = this.gameState.entities[id];
      if (!e) continue;
      if (pl.isBot) bots.push([id, pl, e]);
      else if (pl.ws && pl.ws.readyState === 1) humans.push([id, pl, e]);
    }
    if (!bots.length || !humans.length) return;
    this.pathBudget = 3;
    this.botGrids = { pat: lobbyGrid(), cur: lobbyGrid() };
    this.tickLobbyTag(now, bots);
    for (const bot of bots) this.lobbyBot(bot, now, bots, humans);
    this.botGrids = null;
    Pathfinding.pumpPaths(2);
  },
  tickLobbyTag(now, bots) {
    const tag = this.lobbyTag;
    if (!tag) {
      if (!this.lobbyTagNext) this.lobbyTagNext = now + 12000 + Math.random() * 15000;
      if (bots.length >= 3 && now >= this.lobbyTagNext) {
        this.lobbyTag = { it: bots[Math.floor(Math.random() * bots.length)][0], until: now + 16000, freeze: now + 1500 };
      }
      return;
    }
    const it = bots.find((b) => b[0] === tag.it);
    if (now >= tag.until || !it || bots.length < 3) {
      this.lobbyTag = null;
      this.lobbyTagNext = now + 20000 + Math.random() * 25000;
      return;
    }
    if (now < tag.freeze) return;
    for (const [id, , e] of bots) {
      if (id === tag.it || Math.hypot(e.x - it[2].x, e.z - it[2].z) > 1.5) continue;
      this.lobbyEmote(it[2], 'schadenfreude', now);
      this.lobbyEmote(e, 'fue_el', now);
      tag.it = id;
      tag.freeze = now + 1800;
      break;
    }
  },
  pickLobbyMode(L, now, selfId, bots, humans) {
    const r = Math.random();
    L.mood = null;
    L.target = null;
    if (r < 0.5) {
      L.mode = 'wander';
      L.goal = lobbySpot();
      L.until = now + 14000;
    } else if (r < 0.64) {
      L.mode = 'dance';
      L.until = now + 3500 + Math.random() * 3500;
      L.nextHop = now + 400;
      L.mood = 'joy';
    } else if (r < 0.78) {
      const others = bots.filter((b) => b[0] !== selfId);
      const pool = humans.length && (Math.random() < 0.6 || !others.length) ? humans : others;
      L.mode = 'follow';
      L.target = pool[Math.floor(Math.random() * pool.length)][0];
      L.until = now + 6000 + Math.random() * 5000;
    } else if (r < 0.9) {
      L.mode = 'hop';
      L.goal = lobbySpot();
      L.until = now + 9000;
      L.nextHop = now;
      L.mood = 'joy';
    } else {
      L.mode = 'idle';
      L.until = now + 1500 + Math.random() * 2500;
    }
  },
  lobbyBot([id, pl, e], now, bots, humans) {
    const L = pl.lob || (pl.lob = { mode: 'idle', until: 0, goal: null, target: null, mood: null, nextHop: 0, nextEmote: 0 });
    if (e.emote && now >= e.emote.until) e.emote = null;
    e.input.jump = false;
    if (e.emote) {
      e.input.moveX = 0;
      e.input.moveZ = 0;
      return;
    }
    const tag = this.lobbyTag;
    if (tag && now < tag.until) {
      const isIt = id === tag.it;
      e.mood = isIt ? 'anger' : 'fear';
      if (isIt) {
        if (now < tag.freeze) {
          e.input.moveX = 0;
          e.input.moveZ = 0;
          return;
        }
        let best = null;
        let bestD = Infinity;
        for (const [oid, , oe] of bots) {
          if (oid === id) continue;
          const d = Math.hypot(oe.x - e.x, oe.z - e.z);
          if (d < bestD) { bestD = d; best = oe; }
        }
        if (best) this.botSteer(pl, e, { x: best.x, z: best.z, y: GROUND_Y }, now, 0.3);
        return;
      }
      const itEntity = bots.find((b) => b[0] === tag.it)[2];
      const dx = e.x - itEntity.x;
      const dz = e.z - itEntity.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > 11) {
        e.input.moveX = 0;
        e.input.moveZ = 0;
        return;
      }
      const goal = {
        x: Math.max(-21, Math.min(21, e.x + (dx / d) * 9)),
        z: Math.max(-21, Math.min(21, e.z + (dz / d) * 9)),
        y: GROUND_Y,
      };
      this.botSteer(pl, e, goal, now, 0.5);
      if (d < 4 && e.onGround && now > L.nextHop) {
        e.input.jump = true;
        L.nextHop = now + 900;
      }
      return;
    }
    if (now >= L.until) this.pickLobbyMode(L, now, id, bots, humans);
    e.mood = L.mood;
    if (L.mode === 'wander' || L.mode === 'hop') {
      const moving = this.botSteer(pl, e, L.goal, now, 1.0);
      if (!moving || Math.hypot(L.goal.x - e.x, L.goal.z - e.z) < 1.4) {
        L.mode = 'idle';
        L.mood = null;
        L.until = now + 1200 + Math.random() * 2400;
      } else if (L.mode === 'hop' && e.onGround && now > L.nextHop) {
        e.input.jump = true;
        L.nextHop = now + 650 + Math.random() * 500;
      }
      return;
    }
    e.input.moveX = 0;
    e.input.moveZ = 0;
    if (L.mode === 'follow') {
      const t = this.gameState.entities[L.target];
      if (!t) { L.until = 0; return; }
      const d = Math.hypot(t.x - e.x, t.z - e.z);
      if (d > 3) this.botSteer(pl, e, { x: t.x, z: t.z, y: GROUND_Y }, now, 2.4);
      else if (now > L.nextEmote) {
        L.nextEmote = now + 2500 + Math.random() * 2500;
        this.lobbyEmote(e, LOBBY_EMOTES[Math.floor(Math.random() * LOBBY_EMOTES.length)], now);
      }
      return;
    }
    if (L.mode === 'dance') {
      if (now > L.nextEmote) {
        L.nextEmote = now + 2600;
        this.lobbyEmote(e, LOBBY_EMOTES[Math.floor(Math.random() * LOBBY_EMOTES.length)], now);
      } else if (e.onGround && now > L.nextHop) {
        e.input.jump = true;
        L.nextHop = now + 700 + Math.random() * 900;
      }
      return;
    }
    if (now > L.nextEmote && Math.random() < 0.3) {
      L.nextEmote = now + 4000;
      this.lobbyEmote(e, LOBBY_EMOTES[Math.floor(Math.random() * LOBBY_EMOTES.length)], now);
    }
  },
  botThink(now) {
    if (now - (this.lastBotThink || 0) < 100) return;
    this.lastBotThink = now;
    let humansOnline = false;
    for (const other of this.players.values()) {
      if (!other.isBot && other.ws && other.ws.readyState === 1) { humansOnline = true; break; }
    }
    if (!humansOnline) return;
    this.pathBudget = 4;
    const ents = this.gameState.entities;
    const pats = this.gameState.patients;
    let tickCurator = null;
    let curatorIsBot = false;
    const tickBosses = [];
    const tickHumans = [];
    const tickAlive = [];
    for (const [id, pl] of this.players) {
      const ce = ents[id];
      if (!ce) continue;
      if (pl.isAsymRole) { tickCurator = ce; curatorIsBot = Boolean(pl.isBot); }
      if (this.bossActive && pl.isBoss) tickBosses.push(ce);
      if (!pl.isBot) tickHumans.push(ce);
      else if (!pl.isBoss && !pl.isAsymRole && pats[id] && pats[id].status === 'alive') tickAlive.push(ce);
    }
    let tickFallen = 0;
    let tickTotal = 0;
    for (const id in pats) { tickTotal++; if (pats[id].status !== 'alive') tickFallen++; }
    const tickSd = Object.entries(this.gameState.selfDamageObjectPositions);
    const tickUrgency = 1 - Math.max(0, Math.min(1, this.gameState.timeRemainingMs / GAME_DURATION_MS));
    this.botGrids = { pat: this.navigation(false), cur: curatorIsBot ? this.navigation(true) : null };
    for (const [botId, player] of this.players) {
      if (!player.isBot) continue;
      if (player.isBoss) {
        this.botBoss(botId, player, now);
        continue;
      }
      if (player.isAsymRole) {
        this.botCurator(botId, player, now);
        continue;
      }
      if (now < (player.nextThink || 0)) continue;
      const entity = ents[botId];
      const patient = pats[botId];
      let lod = 1;
      if (entity && tickHumans.length) {
        let nh = Infinity;
        for (const he of tickHumans) { const dx = he.x - entity.x; const dz = he.z - entity.z; const dd = dx * dx + dz * dz; if (dd < nh) nh = dd; }
        if (nh > 3600 && !(tickCurator && euclid(entity, tickCurator) < 25)) lod = 2;
      }
      player.nextThink = now + (160 + Math.random() * 120) * lod;
      if (!entity || !patient || patient.status !== 'alive') {
        if (entity) { entity.input.moveX = 0; entity.input.moveZ = 0; entity.mood = null; }
        continue;
      }
      if (!entity.role && entity.hand[0] && !entity.hand[0].chosen && now > (player.nextBotPick || 0)) {
        const picks = ['none', 'loquito', 'hincha', 'cobrador'];
        this.selectRole(botId, picks[Math.floor(Math.random() * picks.length)]);
        player.nextBotPick = now + 800;
      }
      const openSlot = entity.hand.find((slot) => !slot.chosen);
      if (openSlot && openSlot.options.length && now > (player.nextBotPick || 0)) {
        this.chooseCard(botId, 0, openSlot.options[Math.floor(Math.random() * openSlot.options.length)]);
        player.nextBotPick = now + 800;
      }
      let curatorEntity = tickCurator;
      let curatorDist = tickCurator ? euclid(entity, tickCurator) : Infinity;
      let dodged = false;
      if (tickBosses.length) {
        for (const be of tickBosses) {
          const bd = euclid(entity, be);
          if (bd < curatorDist) { curatorEntity = be; curatorDist = bd; }
          const fx = be.bfx;
          if (fx && now - fx.t < 1100 && (fx.k === 2 || fx.k === 3 || fx.k === 8 || fx.k === 'm1') && bd < 40) {
            const ax = entity.x - be.x;
            const az = entity.z - be.z;
            const al = Math.hypot(ax, az) || 1;
            const side = (player.dodgeSide || (player.dodgeSide = Math.random() < 0.5 ? 1 : -1));
            entity.input.moveX = (-az / al) * side * 0.8 + (ax / al) * 0.4;
            entity.input.moveZ = (ax / al) * side * 0.8 + (az / al) * 0.4;
            player.nextThink = now + 120;
            dodged = true;
          }
        }
      }
      if (dodged) continue;
      if (this.bossActive && this.fleeBoss(botId, player, entity, now)) continue;
      const mind = player.mind || (player.mind = BotBrain.createMind());
      const fctx = player.fctx || (player.fctx = { dist: 0, hp: 0, fallen: 0 });
      fctx.dist = curatorDist;
      fctx.hp = patient.hp;
      fctx.fallen = tickFallen;
      BotBrain.feel(mind, fctx, now);
      entity.mood = mind.mood || null;
      this.botEmote(botId, player, entity, mind, now, curatorDist, 'patient');
      let crowd = 0;
      for (const ae of tickAlive) {
        if (ae === entity) continue;
        const dx = ae.x - entity.x;
        const dz = ae.z - entity.z;
        if (dx * dx + dz * dz < 144) crowd++;
      }
      const tctx = player.tctx || (player.tctx = { dist: 0, hpFrac: 0, flo: 0, crowd: 0, allyFrac: 1, timeFrac: 0 });
      tctx.dist = curatorDist;
      tctx.hpFrac = patient.hp / (patient.maxHp || 100);
      tctx.flo = entity.flojera / (entity.flojeraMax || 100);
      tctx.crowd = crowd;
      tctx.allyFrac = tickTotal ? 1 - tickFallen / tickTotal : 1;
      tctx.timeFrac = tickUrgency;
      const [wantWork, wantEvade, wantRest] = BotBrain.think(mind, tctx);
      let best = null;
      let bestDist = Infinity;
      let bestScore = Infinity;
      let keptTarget = null;
      for (let si = 0; si < tickSd.length; si++) {
        const objectId = tickSd[si][0];
        const pos = tickSd[si][1];
        const d = distanceBetween(entity, pos);
        const danger = curatorEntity ? Math.max(0, 14 - euclid(curatorEntity, pos)) : 0;
        const score = d + danger * (0.6 + 1.8 * mind.caution);
        if (objectId === player.sdTarget) keptTarget = { objectId, pos, d, score };
        if (score < bestScore) { bestScore = score; bestDist = d; best = { objectId, pos }; }
      }
      if (keptTarget && keptTarget.score <= bestScore * 1.3 + 2) {
        best = { objectId: keptTarget.objectId, pos: keptTarget.pos };
        bestDist = keptTarget.d;
      }
      if (!best) continue;
      player.sdTarget = best.objectId;
      if (wantRest > 0.55 && curatorDist > 8 && bestDist > INTERACTION_RADIUS) {
        entity.input.moveX = 0;
        entity.input.moveZ = 0;
        entity.input.slow = true;
        continue;
      }
      if (bestDist <= INTERACTION_RADIUS - 0.3 && !(wantEvade > 0.7 && curatorDist < 5 && !entity.selfDmg)) {
        entity.input.moveX = 0;
        entity.input.moveZ = 0;
        const sg = entity.selfDmg;
        if (sg) {
          const t = now - sg.startedAt;
          if (sg.type === 'rhythm') {
            if (sg.beats.some((b, i) => !sg.scored.includes(i) && Math.abs(t - b) <= 60) && Math.random() < 0.92) this.applySelfDamage(botId, best.objectId);
          } else if (sg.type === 'meter') {
            if (Math.abs(this.needlePos(sg, now) - 0.5) <= 0.1 && Math.random() < 0.5) this.applySelfDamage(botId, best.objectId);
          } else if (sg.type === 'needle') {
            if (Math.abs(this.needlePos(sg, now) - sg.zones[sg.stage]) <= 0.12 && Math.random() < 0.6) this.applySelfDamage(botId, best.objectId);
          } else if (now > (player.nextBotAct || 0)) {
            this.applySelfDamage(botId, best.objectId);
            player.nextBotAct = now + 200;
          }
        } else if (now > (player.nextBotAct || 0)) {
          this.applySelfDamage(botId, best.objectId);
          player.nextBotAct = now + 700;
        }
      } else {
        this.botSteer(player, entity, best.pos, now, 0.15);
        const fleeRange = 3 + 7 * wantEvade;
        if (curatorEntity && curatorDist < fleeRange) {
          const ax = entity.x - curatorEntity.x;
          const az = entity.z - curatorEntity.z;
          const al = Math.hypot(ax, az) || 1;
          const w = (0.6 + 1.6 * wantEvade) * (1 - curatorDist / fleeRange);
          const mx = entity.input.moveX + (ax / al) * w;
          const mz = entity.input.moveZ + (az / al) * w;
          const ml = Math.hypot(mx, mz) || 1;
          entity.input.moveX = mx / ml;
          entity.input.moveZ = mz / ml;
        }
        entity.input.slow = curatorDist > 9 && (entity.flojera < 20 || entity.flojeraLockedUntil > now);
      }
      if (mind.fear > 0.75 && (entity.input.moveX || entity.input.moveZ) && Math.random() < 0.35) {
        const jx = (Math.random() - 0.5) * 1.4;
        const jz = (Math.random() - 0.5) * 1.4;
        const jl = Math.hypot(entity.input.moveX + jx, entity.input.moveZ + jz) || 1;
        entity.input.moveX = (entity.input.moveX + jx) / jl;
        entity.input.moveZ = (entity.input.moveZ + jz) / jl;
      }
      const moodK = BotBrain.moodSpeed(mind);
      if (moodK !== 1) {
        entity.input.moveX *= moodK;
        entity.input.moveZ *= moodK;
      }
      if (curatorEntity && curatorDist < 2 + 2.5 * mind.fear) {
        const rollSlot = entity.hand.findIndex((sl) => sl && sl.chosen === 'rodar');
        if (rollSlot >= 0) this.useCard(botId, rollSlot);
      }
      if (now > (player.nextBotCard || 0)) {
        player.nextBotCard = now + (2200 + 2500 * (1 - mind.confidence)) + Math.random() * 3500;
        const slotIndex = Math.floor(Math.random() * entity.hand.length);
        if (entity.hand[slotIndex]?.chosen && !['niche_tower', 'oi_ojo'].includes(entity.hand[slotIndex].chosen)) this.useCard(botId, slotIndex);
      }
    }
    this.botGrids = null;
    Pathfinding.pumpPaths(2);
  }
};
