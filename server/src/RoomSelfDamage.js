'use strict';

const { MessageType, Towers, SuperAbilities, distanceBetween, PATIENT_HP_MIN, SD_MAX_DAMAGE, SD_BEATS, SD_TOLERANCE_MS, INTERACTION_RADIUS, Status, SD_VARIANTS, Boss, MODULE_RELOCATE_MS, LOCK_DAMAGE, KEYS_PARTS, KEYS_LEN } = require('./RoomShared');

module.exports = {
  /**
   * Uso de objeto de auto-daño. Misma naturaleza de hitbox que applyCure:
   * validación de distancia puntual contra la posición REAL del objeto
   * (this.gameState.selfDamageObjectPositions, que sí cambia, a
   * diferencia de los objetos de colisión, que son estáticos).
   */
  applySelfDamage(playerId, objectId, dir) {
    if (this.gameState.gameOver) return;

    const patient = this.gameState.patients[playerId];
    if (!patient || patient.status !== 'alive') {
      this.sendTo(playerId, MessageType.ERROR, { message: 'No eres un Paciente activo' });
      return;
    }
    const playerEntity = this.gameState.entities[playerId];
    if (!playerEntity) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Posición no validada, algo no cuadra' });
      return;
    }
    const now = this.clock();
    const game = playerEntity.selfDmg;
    if (game) {
      this.pressSelfDamage(playerId, playerEntity, patient, game, now, dir);
      return;
    }

    if (this.gameState.moduleCarry && this.gameState.moduleCarry[objectId]) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Ese Módulo ya lo lleva otro' });
      return;
    }
    const objectPos = this.gameState.selfDamageObjectPositions[objectId];
    if (!objectPos) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Ese objeto no existe, pe.' });
      return;
    }
    if (distanceBetween(playerEntity, objectPos) > INTERACTION_RADIUS) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Estás lejísimos de ese objeto, acércate.' });
      return;
    }
    if (Status.blocksSkills(playerEntity, now)) return;
    const lock = this.gameState.moduleLock;
    if (this.bossActive && Boss.censored(this, playerEntity, now)) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Zona censurada' });
      return;
    }
    if (lock && now < lock.until && Math.hypot(objectPos.x - lock.x, objectPos.z - lock.z) <= lock.r) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Módulo recién desinfectado, aguanta un ratito' });
      return;
    }
    if (playerEntity.carry || playerEntity.carryTower) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Suelta tu Módulo si quieres usar este' });
      return;
    }
    if (this.gameState.moduleRelocate && this.gameState.moduleRelocate[objectId]) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Ese Módulo sigue reiniciando, calma' });
      return;
    }
    this.takeOverModule(objectId, playerId, now);
    const variantId = this.gameState.selfDamageTypes[objectId] || 'rhythm';
    const vr = SD_VARIANTS[variantId] || SD_VARIANTS.rhythm;
    const type = vr.base;
    if ((type === 'lock' || type === 'keys') && this.players.get(playerId)?.isBot) return;
    const tol = Math.round(SD_TOLERANCE_MS * (vr.tol || 1));
    const extra = { tol, scale: vr.scale || 1, kindId: variantId };
    if (type === 'rhythm') {
      const beats = [];
      const double = vr.double || (!vr.beats && Math.random() < 0.35);
      const count = vr.beats || (double ? SD_BEATS + 1 : SD_BEATS);
      let at = 1000 + Math.random() * 200;
      for (let i = 0; i < count; i++) {
        beats.push(Math.round(at));
        at += (double ? 675 : 765) + Math.random() * 360;
      }
      playerEntity.selfDmg = { type, objectId, ...extra, variant: double ? 'doble' : 'normal', startedAt: now, endsAt: now + beats[beats.length - 1] + tol + 150, beats, scored: [], hits: 0 };
    } else if (type === 'meter') {
      playerEntity.selfDmg = { type, objectId, ...extra, div: vr.div || 0.27, startedAt: now, endsAt: now + 7000, period: vr.period || 2000, score: 0, hits: 0 };
    } else if (type === 'needle') {
      playerEntity.selfDmg = { type, objectId, ...extra, startedAt: now, endsAt: now + 10000, period: 2340, stage: 0, hits: 0, zones: Array.from({ length: vr.stages || 3 }, () => 0.2 + Math.random() * 0.6), width: vr.width || 0.17 };
    } else if (type === 'lock') {
      const pins = [2200, 1800, 1500].map((period) => ({ period, zone: 0.2 + Math.random() * 0.6 }));
      playerEntity.selfDmg = { type, objectId, startedAt: now, endsAt: now + 18000, pins, stage: 0, pinAt: now, width: 0.11, phase: 'pins', handUntil: 0, done: false, hits: 0 };
    } else if (type === 'keys') {
      this.endlagSlow(playerEntity, now, 700);
      playerEntity.selfDmg = { type, objectId, startedAt: now, endsAt: now + 90000, phase: 'connect', phaseUntil: now + 900, round: 0, fails: 0, dealt: 0, seq: [], idx: 0, hits: 0 };
    } else {
      playerEntity.selfDmg = { type: 'mash', objectId, ...extra, startedAt: now, endsAt: now + (vr.ms || 1900), count: 0, target: vr.target || 6, hits: 0 };
    }
  },
  needlePos(game, now) {
    const ph = (((now - game.startedAt) / game.period) % 1 + 1) % 1;
    return ph < 0.5 ? ph * 2 : 2 - ph * 2;
  },
  sdView(game, now) {
    const base = { type: game.type, kindId: game.kindId, objectId: game.objectId, elapsed: now - game.startedAt, total: game.endsAt - game.startedAt };
    if (game.type === 'rhythm') return { ...base, variant: game.variant, beats: game.beats, scored: game.scored, tolerance: game.tol || SD_TOLERANCE_MS, kindId: game.kindId };
    if (game.type === 'needle') return { ...base, period: game.period, zone: game.zones[game.stage], width: game.width, stage: game.stage, stages: game.zones.length };
    if (game.type === 'lock') {
      const pin = game.pins[Math.min(game.stage, game.pins.length - 1)];
      return { ...base, phase: game.phase, period: pin.period, zone: pin.zone, width: game.width, stage: game.stage, stages: game.pins.length, pinElapsed: now - game.pinAt, handMs: game.phase === 'hand' ? Math.max(0, game.handUntil - now) : 0 };
    }
    if (game.type === 'keys') {
      return { ...base, phase: game.phase, phaseMs: Math.max(0, game.phaseUntil - now), round: game.round, rounds: KEYS_PARTS.length, fails: game.fails, maxFails: 3, len: game.seq.length, idx: game.idx, seq: game.phase === 'show' ? game.seq : null, pool: game.phase === 'input' ? game.pool : null, dealt: game.dealt };
    }
    if (game.type === 'meter') return { ...base, period: game.period };
    return { ...base, count: game.count, target: game.target };
  },
  sdHp(playerId, patient, delta, now) {
    const max = patient.maxHp || patient.hp;
    patient.hp = delta < 0 ? Math.max(PATIENT_HP_MIN, patient.hp + delta) : Math.min(max, patient.hp + delta);
    if (patient.hp <= PATIENT_HP_MIN && patient.status === 'alive') patient.status = 'self_won';
  },
  keysNewRound(game, now) {
    const len = KEYS_LEN[Math.min(game.round, KEYS_LEN.length - 1)];
    const deck = [0, 1, 2, 3, 4, 5].sort(() => Math.random() - 0.5);
    game.seq = deck.slice(0, len);
    game.pool = [...game.seq].sort(() => Math.random() - 0.5);
    if (game.pool.every((v, i) => v === game.seq[i])) game.pool.reverse();
    game.idx = 0;
    game.phase = 'show';
    game.phaseUntil = now + 1000 + len * 350;
  },
  keysFail(playerId, entity, patient, game, now) {
    game.fails += 1;
    this.sdHp(playerId, patient, 1, now);
    if (game.fails > 3) {
      this.sdHp(playerId, patient, 6, now);
      this.finishSelfDamage(playerId, entity, now, true);
      return;
    }
    this.keysNewRound(game, now);
  },
  pressSelfDamage(playerId, entity, patient, game, now, dir) {
    if (game.type === 'lock') {
      if (game.phase === 'hand') {
        if (now <= game.handUntil) {
          game.done = true;
          game.hits = 3;
          this.finishSelfDamage(playerId, entity, now);
        }
        return;
      }
      const pin = game.pins[game.stage];
      const ph = (((now - game.pinAt) / pin.period) % 1 + 1) % 1;
      const pos = ph < 0.5 ? ph * 2 : 2 - ph * 2;
      if (Math.abs(pos - pin.zone) <= game.width) {
        game.stage += 1;
        game.pinAt = now;
        this.award(playerId, 1, 'Auto-daño');
        if (game.stage >= game.pins.length) {
          game.phase = 'hand';
          game.handUntil = now + 1800;
          game.endsAt = game.handUntil;
        }
      } else {
        game.stage = 0;
        game.pinAt = now;
      }
      return;
    }
    if (game.type === 'keys') {
      if (game.phase !== 'input' || !Array.isArray(dir) || dir.length !== game.seq.length) return;
      if (!dir.every((v, i) => v === game.seq[i])) { this.keysFail(playerId, entity, patient, game, now); return; }
      const dmg = KEYS_PARTS[game.round];
      game.dealt += dmg;
      game.hits += 1;
      this.sdHp(playerId, patient, -dmg, now);
      this.award(playerId, 1, 'Auto-daño');
      game.round += 1;
      if (patient.status !== 'alive' || game.round >= KEYS_PARTS.length) { this.finishSelfDamage(playerId, entity, now); return; }
      this.keysNewRound(game, now);
      return;
    }
    if (game.type === 'mash') {
      game.count += 1;
      game.hits = game.count;
      this.award(playerId, 0, 'Auto-daño');
      if (game.count >= game.target) this.finishSelfDamage(playerId, entity, now);
      return;
    }
    if (game.type === 'meter') {
      const pos = this.needlePos(game, now);
      game.score = Math.max(0, 1 - Math.abs(pos - 0.5) / (game.div || 0.27));
      if (game.score > 0.85) this.award(playerId, 1, 'Auto-daño');
      this.finishSelfDamage(playerId, entity, now);
      return;
    }
    if (game.type === 'needle') {
      const pos = this.needlePos(game, now);
      if (Math.abs(pos - game.zones[game.stage]) <= game.width) {
        game.hits += 1;
        game.stage += 1;
        this.award(playerId, 1, 'Auto-daño');
        if (game.stage >= game.zones.length) this.finishSelfDamage(playerId, entity, now);
      }
      return;
    }
    const t = now - game.startedAt;
    let bestIdx = -1;
    let bestGap = Infinity;
    game.beats.forEach((b, i) => {
      if (game.scored.includes(i)) return;
      const gap = Math.abs(t - b);
      if (gap < bestGap) { bestGap = gap; bestIdx = i; }
    });
    if (bestIdx >= 0 && bestGap <= (game.tol || SD_TOLERANCE_MS)) {
      game.scored.push(bestIdx);
      game.hits += 1;
      this.award(playerId, 1, 'Auto-daño');
      if (game.hits >= game.beats.length) this.finishSelfDamage(playerId, entity, now);
    }
  },
  tickSelfDamage(playerId, entity, now) {
    const game = entity.selfDmg;
    const pos = this.gameState.selfDamageObjectPositions[game.objectId];
    const patient = this.gameState.patients[playerId];
    if (!pos || !patient || patient.status !== 'alive' || Status.blocksMove(entity, now) || distanceBetween(entity, pos) > INTERACTION_RADIUS + 0.4) {
      entity.selfDmg = null;
      return;
    }
    if (game.type === 'keys') {
      if (game.phase === 'connect' && now >= game.phaseUntil) this.keysNewRound(game, now);
      else if (game.phase === 'show' && now >= game.phaseUntil) { game.phase = 'input'; game.phaseUntil = now + 3200 + game.seq.length * 550; }
      else if (game.phase === 'input' && now >= game.phaseUntil) this.keysFail(playerId, entity, patient, game, now);
      return;
    }
    if (game.type === 'rhythm') {
      const t = now - game.startedAt;
      const missed = game.beats.some((b, i) => !game.scored.includes(i) && t > b + (game.tol || SD_TOLERANCE_MS));
      if (missed || now >= game.endsAt) this.finishSelfDamage(playerId, entity, now);
    } else if (now >= game.endsAt) {
      this.finishSelfDamage(playerId, entity, now);
    }
  },
  sdDamage(game) {
    if (game.type === 'lock') return game.done ? LOCK_DAMAGE : 0;
    if (game.type === 'keys') return game.dealt;
    let d;
    if (game.type === 'mash') d = Math.min(SD_MAX_DAMAGE, (game.count / game.target) * SD_MAX_DAMAGE);
    else if (game.type === 'needle') d = (game.hits / game.zones.length) * SD_MAX_DAMAGE;
    else if (game.type === 'meter') d = game.score * SD_MAX_DAMAGE;
    else d = (game.hits / game.beats.length) * SD_MAX_DAMAGE;
    return Math.round(d * (game.scale || 1));
  },
  finishSelfDamage(playerId, entity, now, failed = false) {
    const game = entity.selfDmg;
    entity.selfDmg = null;
    const patient = this.gameState.patients[playerId];
    if (!game || !patient || (patient.status !== 'alive' && game.type !== 'keys')) return;
    const damage = this.sdDamage(game);
    const perfect = game.type === 'keys' ? game.round >= KEYS_PARTS.length : damage >= Math.round(SD_MAX_DAMAGE * (game.scale || 1));
    if (perfect) this.award(playerId, 4, 'Auto-daño perfecto');
    const handler = this.gameState.moduleHandler && this.gameState.moduleHandler[game.objectId];
    if (damage > 0 && handler && handler !== playerId) {
      this.award(handler, perfect ? 6 : 3, 'Módulo entregado');
      delete this.gameState.moduleHandler[game.objectId];
    }
    if (damage > 0) SuperAbilities.onModule(entity);
    if (damage > 0) Towers.onModule(this, playerId, entity);
    if (damage > 0) {
      if (game.type !== 'keys') {
        patient.hp = Math.max(PATIENT_HP_MIN, patient.hp - damage);
        if (patient.hp <= PATIENT_HP_MIN) patient.status = 'self_won';
      }
      if (!this.gameState.moduleRelocate) this.gameState.moduleRelocate = {};
      this.gameState.moduleRelocate[game.objectId] = now + MODULE_RELOCATE_MS;
    }
    this.sendTo(playerId, MessageType.SELF_DAMAGE_RESULT, {
      playerId,
      newHp: patient.hp,
      status: patient.status,
      objectId: game.objectId,
      objectNewPosition: this.gameState.selfDamageObjectPositions[game.objectId],
      damage,
      hits: game.hits,
      perfect,
      failed: failed && damage === 0,
    });
    this.checkGameEndConditions();
  }
};
