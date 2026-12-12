'use strict';

const { MessageType, GameMap, Towers, Hitbox, MODULE_MIN_DIST, SERUM_ACTIVE_MS, SERUM_RECHARGE_MS, SERUM_PATIENT_PER_SEC, SERUM_PATIENT_CAP, SERUM_CURATOR_PER_SEC, groundAt, distanceBetween, ASTRAL, MUTATIONS, TRAP_RADIUS, MODULE_CARRY_RADIUS, MODULE_HANDOFF_RADIUS, MODULE_DROP_MIN_DIST, TRAP_PEAK_LIFE, RIMAC_CURADOR_FLOJERA_DRAIN_PER_SEC, RIMAC_PUDDLE_RATES, RIMAC_PUDDLE_CAP, RIMAC_DOT_PER_SEC, Status, FIELD_KINDS } = require('./RoomShared');

module.exports = {
  zoneDistance(entity, zone) {
    if (Math.abs((entity.y || 0) - (zone.y || 0)) > 1.6) return Infinity;
    const reach = Hitbox.extentOf(entity).half;
    return Math.max(0, Math.abs(entity.x - zone.x) - reach, Math.abs(entity.z - zone.z) - reach);
  },
  addZone(zone) {
    const owner = this.gameState.entities[zone.ownerId];
    const platforms = this.phase === 'action' ? this.allPlatforms() : [];
    zone.y = groundAt(platforms, zone.x, zone.z, owner ? owner.y || 0 : 0, 2);
    this.gameState.zones.push({ id: `z${this.zoneCounter = (this.zoneCounter || 0) + 1}`, ...zone });
  },
  startAstral(playerId, entity, card, now) {
    const cfg = card.astral;
    entity.astral = { card, cfg, startedAt: now, x0: entity.x, z0: entity.z, fastMs: 0, charge: 0, state: 'charging', readyAt: 0, hp: (this.gameState.patients[playerId] || {}).hp, slot: entity.hand.findIndex((sl) => sl && sl.chosen === card.id) };
    if (cfg.holdMs > 0) Status.apply(entity, 'slow', cfg.holdMs, now, { tag: 'endlag', level: 3 });
  },
  exitAstral(entity, now) {
    if (entity.astral && entity.astral.state === 'charging') {
      this.readyAstral(entity, now);
      Status.apply(entity, 'slow', ASTRAL.CANCEL_ENDLAG_MS, now, { tag: 'endlag', level: 2 });
    }
  },
  readyAstral(entity, now) {
    const a = entity.astral;
    a.charge = Math.min(1, (now - a.startedAt) / Math.max(1, a.cfg.chargeMs));
    a.state = 'ready';
    a.readyAt = now + a.cfg.fireDelayMs;
    if (a.slot >= 0) entity.cardCooldowns[a.slot] = a.readyAt;
    Status.clear(entity, 'slow');
    const pid = Object.keys(this.gameState.entities).find((k) => this.gameState.entities[k] === entity);
    if (pid && a.slot >= 0) this.broadcast(MessageType.CARD_RESULT, { playerId: pid, slot: a.slot, cardId: a.card.id, cooldownUntil: a.readyAt, hitRadius: null, center: null, boxes: [], silent: true });
  },
  fireAstral(playerId, entity, slotIndex, now) {
    const a = entity.astral;
    const cfg = a.cfg;
    const card = a.card;
    const len = Math.hypot(entity.faceX || 0, entity.faceZ || 0) || 1;
    const dx = (entity.faceX || 0) / len;
    const dz = (entity.faceZ || 1) / len;
    const el = entity.aim || 0;
    const hz = Math.cos(el);
    this.addZone({ kind: 'astral', cardId: card.id, x: entity.x + dx * hz, z: entity.z + dz * hz, radius: cfg.radius * (0.4 + 0.6 * a.charge), ownerId: playerId, dx: dx * hz, dz: dz * hz, dy: Math.sin(el), h: (entity.y || 0) + 1.3 + Math.sin(el), charge: a.charge, speed: cfg.speed, hitR: cfg.hit, card, until: now + cfg.flyMs });
    const fired = this.gameState.zones[this.gameState.zones.length - 1];
    fired.y = fired.h - 1.2;
    entity.astral = null;
    entity.cardCooldowns[slotIndex] = now + card.cooldownMs;
    this.endlagSlow(entity, now, cfg.throwEndlagMs);
  },
  tickAstral(now, dt) {
    for (const [id, entity] of Object.entries(this.gameState.entities)) {
      const a = entity.astral;
      if (!a || a.state !== 'charging') continue;
      const pt = this.gameState.patients[id];
      const healed = Boolean(pt) && a.hp !== undefined && pt.hp > a.hp + 1e-6;
      if (pt) a.hp = Math.min(a.hp === undefined ? pt.hp : a.hp, pt.hp);
      a.fastMs = (entity.speedNow || 0) > ASTRAL.EXIT_SPEED ? a.fastMs + dt * 1000 : 0;
      const jumped = !entity.onGround && (entity.velocityY || 0) > 0.5;
      const moved = Math.hypot(entity.x - a.x0, entity.z - a.z0) > ASTRAL.MOVE_LIMIT;
      if (healed || jumped || moved || a.fastMs >= ASTRAL.EXIT_FAST_MS) this.exitAstral(entity, now);
      else if (now - a.startedAt >= Math.max(a.cfg.holdMs, a.cfg.chargeMs)) this.readyAstral(entity, now);
    }
    const half = this.getCurrentArea().halfSize;
    let platformsNow = null;
    for (const claw of this.gameState.zones) {
      if (claw.kind !== 'astral' || now >= claw.until) continue;
      const step = claw.speed * dt;
      claw.x += claw.dx * step;
      claw.z += claw.dz * step;
      claw.h += claw.dy * step;
      claw.y = claw.h - 1.2;
      if (Math.abs(claw.x) > half + 2 || Math.abs(claw.z) > half + 2 || claw.h > 80) { claw.until = now; continue; }
      if (!platformsNow) platformsNow = this.allPlatforms();
      if (claw.h < groundAt(platformsNow, claw.x, claw.z, claw.h, 0.2) + 0.15) { claw.until = now; continue; }
      for (const [curatorId, p] of this.players) {
        if (!p.isAsymRole) continue;
        const target = this.gameState.entities[curatorId];
        if (!target || target.gone) continue;
        if (Math.hypot(target.x - claw.x, target.z - claw.z) > claw.hitR + claw.radius) continue;
        if (Math.abs((target.y || 0) + 1 - claw.h) > 1.1 + claw.radius) continue;
        const card = claw.card;
        const k = Math.max(ASTRAL.MIN_FRACTION, claw.charge);
        if (card.stunMs) this.stun(curatorId, target, Math.round(card.stunMs * k), now, 0);
        if (card.ragdollMs) this.ragdoll(curatorId, target, Math.round(card.ragdollMs * k), now);
        if (card.slowMs) Status.apply(target, 'slow', Math.round(card.slowMs * k), now, { level: card.slowLevel || 2 });
        if (card.revealHealerMs) Status.apply(target, 'reveal', card.revealHealerMs, now);
        if (card.knockback) {
          const ddx = target.x - claw.x;
          const ddz = target.z - claw.z;
          const l = Math.hypot(ddx, ddz) || 1;
          Status.push(target, ddx / l, ddz / l, card.knockback * k, 400, now);
        }
        if (card.curatorHpLoss) { this.dmgBy = claw.ownerId; this.adjustCuratorHp(-card.curatorHpLoss * k); this.dmgBy = null; this.checkGameEndConditions(); }
        const owner = this.gameState.entities[claw.ownerId];
        if (owner) this.gainExacerbacion(owner, now);
        claw.until = now;
        break;
      }
    }
  },
  tickSerum(zone, now, dt) {
    if (zone.armedAt !== undefined && now >= zone.armedAt) {
      zone.armedAt = undefined;
      zone.activeUntil = now + SERUM_ACTIVE_MS;
    }
    if (zone.armedAt !== undefined) return;
    if (now >= zone.activeUntil) {
      zone.armedAt = now + SERUM_RECHARGE_MS;
      return;
    }
    for (const [playerId, patient] of Object.entries(this.gameState.patients)) {
      if (patient.status !== 'alive') continue;
      const entity = this.gameState.entities[playerId];
      if (!entity || this.zoneDistance(entity, zone) > zone.radius) continue;
      const cap = patient.maxHp * SERUM_PATIENT_CAP;
      if (patient.hp < cap) {
        patient.hp = Math.min(cap, patient.hp + SERUM_PATIENT_PER_SEC * this.hpDt(dt) * MUTATIONS[this.mutation].heal);
        this.exitAstral(entity, now);
      }
    }
    const curator = this.gameState.curator;
    if (!curator) return;
    for (const [playerId, player] of this.players) {
      if (!player.isAsymRole) continue;
      const entity = this.gameState.entities[playerId];
      if (!entity || this.zoneDistance(entity, zone) > zone.radius) continue;
      const target = curator.max / 2;
      const diff = target - curator.hp;
      const step = Math.min(Math.abs(diff), SERUM_CURATOR_PER_SEC * dt);
      if (step > 0) this.adjustCuratorHp(Math.sign(diff) * step);
    }
  },
  separateModules(now) {
    if (GameMap.allowsModuleOverlap(this.mapId)) return;
    const pos = this.gameState.selfDamageObjectPositions;
    const carry = this.gameState.moduleCarry || {};
    const minD = Math.min(MODULE_MIN_DIST, this.getCurrentArea().halfSize * 0.15) * 0.6;
    const ids = Object.keys(pos);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = pos[ids[i]];
        const b = pos[ids[j]];
        const close = Math.hypot(a.x - b.x, a.z - b.z) < (Math.abs((a.y || 0) - (b.y || 0)) < 3 ? minD : 2.5);
        if (!close) continue;
        const mover = carry[ids[j]] ? ids[i] : ids[j];
        if (carry[mover]) continue;
        const spot = this.pickModuleSpot(this.selfDamageCandidates(), mover);
        if (spot) pos[mover] = { x: spot.x, y: spot.y, z: spot.z };
      }
    }
  },
  tickModuleRelocations(now) {
    if (!this.nextSeparateAt || now >= this.nextSeparateAt) {
      this.nextSeparateAt = now + 1000;
      this.separateModules(now);
    }
    const rel = this.gameState.moduleRelocate;
    if (!rel) return;
    for (const [id, at] of Object.entries(rel)) {
      if (now < at) continue;
      delete rel[id];
      const newPos = this.pickModuleSpot(this.selfDamageCandidates(), id);
      if (newPos) this.gameState.selfDamageObjectPositions[id] = { x: newPos.x, y: newPos.y, z: newPos.z };
      this.gameState.selfDamageTypes[id] = this.randomMinigame(id);
    }
  },
  tickZones(now, dt) {
    this.tickModuleRelocations(now);
    this.tickMode(now, dt);
    if (this.phase === 'action' && !this.tutorial && (!this.nextHeartAt || now >= this.nextHeartAt)) {
      this.nextHeartAt = now + 250;
      this.sendHeartbeats();
    }
    let statusChanged = false;
    for (const entity of Object.values(this.gameState.entities)) {
      if (entity.sedate && now >= entity.sedate.at) {
        Status.apply(entity, 'stun', entity.sedate.ms, now);
        entity.sedate = null;
      }
    }
    for (const [playerId, entity] of Object.entries(this.gameState.entities)) {
      const dot = entity.rimacDot;
      if (!dot) continue;
      const patient = this.gameState.patients[playerId];
      if (now >= dot.until || !patient || patient.status !== 'alive') { entity.rimacDot = null; continue; }
      const before = patient.status;
      this.damagePatient(playerId, RIMAC_DOT_PER_SEC * dt);
      if (patient.status !== before) statusChanged = true;
    }
    const remaining = [];
    for (const zone of this.gameState.zones) {
      if (now >= zone.until) {
        if (zone.onExpire) zone.onExpire(zone);
        continue;
      }
      remaining.push(zone);

      if (zone.kind === 'serum') {
        this.tickSerum(zone, now, dt);
        continue;
      }
      if (FIELD_KINDS.has(zone.kind)) {
        if (this.tickFieldZone(zone, now, dt)) statusChanged = true;
        continue;
      }
      if (zone.kind === 'rimac') {
        const frac = Math.min(1, (now - zone.placedAt) / (zone.until - zone.placedAt));
        zone.level = frac < 1 / 3 ? 3 : frac < 2 / 3 ? 2 : 1;
      }
      if (zone.kind === 'rimac' || zone.kind === 'puddle') {
        for (const [playerId, patient] of Object.entries(this.gameState.patients)) {
          if (patient.status !== 'alive') continue;
          const entity = this.gameState.entities[playerId];
          if (!entity || this.zoneDistance(entity, zone) > zone.radius) continue;
          const before = patient.status;
          if (zone.kind === 'rimac') {
            zone.inside = zone.inside || {};
            zone.inside[playerId] = (zone.inside[playerId] || 0) + dt;
            zone.dealt = zone.dealt || {};
            const rate = RIMAC_PUDDLE_RATES[zone.level || 3];
            const left = Math.max(0, RIMAC_PUDDLE_CAP - (zone.dealt[playerId] || 0));
            const amount = Math.min(rate * dt, left);
            if (amount > 0) {
              zone.dealt[playerId] = (zone.dealt[playerId] || 0) + amount;
              this.damagePatient(playerId, amount);
            }
          }
          else this.healPatient(playerId, zone.perSecond * dt);
          if (patient.status !== before) statusChanged = true;
        }
        if (zone.kind === 'puddle') {
          for (const [playerId, player] of this.players) {
            if (!player.isAsymRole) continue;
            const entity = this.gameState.entities[playerId];
            if (entity && this.zoneDistance(entity, zone) <= zone.radius) {
              this.adjustCuratorHp(PUDDLE_CURATOR_PER_SEC * dt);
            }
          }
        }
        if (zone.kind === 'rimac') {
          for (const [playerId, player] of this.players) {
            if (!player.isAsymRole) continue;
            const entity = this.gameState.entities[playerId];
            if (!entity || this.zoneDistance(entity, zone) > zone.radius) continue;
            entity.flojera = Math.max(0, entity.flojera - RIMAC_CURADOR_FLOJERA_DRAIN_PER_SEC * dt);
            const curator = this.gameState.curator;
            this.adjustCuratorHp((curator.hp < curator.max / 2 ? -1 : 1) * zone.perSecond * dt);
            Status.apply(entity, 'slow', 300, now);
          }
        }
      } else if (zone.kind === 'spear') {
        const cfg = zone.card.spear;
        zone.hp = Math.min(cfg.maxHp, zone.hp + cfg.regenPerSec * dt);
        if (zone.hp >= cfg.maxHp) { zone.until = now; remaining.pop(); continue; }
        zone.level = zone.hp >= cfg.maxHp * 2 / 3 ? 1 : zone.hp >= cfg.maxHp / 3 ? 2 : 3;
        const count = this.gameState.zones.filter((z) => z.kind === 'spear' && now < z.until).length;
        const f = cfg.levelScale[zone.level] / (1 + cfg.nerf * Math.max(0, count - 1));
        if (now >= zone.nextAt) {
          for (const [playerId, player] of this.players) {
            if (!player.isAsymRole) continue;
            const entity = this.gameState.entities[playerId];
            if (!entity || this.zoneDistance(entity, zone) > zone.radius) continue;
            const dx = zone.x - entity.x;
            const dz = zone.z - entity.z;
            const l = Math.hypot(dx, dz) || 1;
            const fp = f * (cfg.power || 1);
            entity.flojera = Math.max(0, entity.flojera - cfg.steal * fp);
            if (zone.mode === 'pull') {
              Status.push(entity, dx / l, dz / l, 5.5 * fp, 350, now);
              this.endlagSlow(entity, now, Math.round(650 * fp));
            } else {
              Status.push(entity, -dx / l, -dz / l, 1.6 * fp, 200, now);
              this.endlagSlow(entity, now, Math.round(180 * fp));
            }
            zone.nextAt = now + cfg.tickMs;
            const owner = this.gameState.entities[zone.ownerId];
            if (owner) this.award(zone.ownerId, 1, 'Lanza');
          }
        }
      } else if (zone.kind === 'trap' && now >= zone.armedAt) {
        const age = (now - zone.placedAt) / 1000 + (zone.healBonus || 0);
        const life = 1 + age;
        zone.level = life >= TRAP_PEAK_LIFE ? 1 : life >= 31 ? 2 : 3;
        if (life >= TRAP_PEAK_LIFE) zone.charges = 0;
        if (zone.charges > 0 && now >= zone.cooldownUntil) {
          const stunMs = [0, 1500, 2200, 3000][zone.level];
          const heal = [0, 8, 14, 20][zone.level];
          zone.spent = zone.spent || {};
          for (const [playerId, player] of this.players) {
            if (zone.charges <= 0) break;
            const entity = this.gameState.entities[playerId];
            if (!entity) continue;
            if (this.zoneDistance(entity, zone) > TRAP_RADIUS) {
              delete zone.spent[playerId];
              continue;
            }
            if (zone.spent[playerId]) continue;
            const isOwner = playerId === zone.ownerId && !player.isAsymRole;
            if (!player.isAsymRole && !(isOwner && now >= zone.ownerArmedAt && this.gameState.patients[playerId]?.status === 'alive')) continue;
            this.ragdoll(playerId, entity, stunMs, now);
            if (player.isAsymRole) this.adjustCuratorHp(heal);
            else if (isOwner) this.award(playerId, 1, 'Tropezaste');
            if (player.isAsymRole) this.award(zone.ownerId, 8, 'Cáscara de plátano');
            zone.charges -= 1;
            zone.spent[playerId] = true;
            zone.cooldownUntil = now + 1500;
          }
        }
        if (zone.charges <= 0) remaining.pop();
      }
    }
    this.gameState.zones = remaining;
    if (statusChanged) this.checkGameEndConditions();
  },
  pickModuleSpot(allPositions, movingId) {
    const positions = this.gameState.selfDamageObjectPositions;
    const cur = positions[movingId];
    const minD = Math.min(MODULE_MIN_DIST, this.getCurrentArea().halfSize * 0.15);
    const free = allPositions.filter((c) => {
      if (cur && Math.hypot(c.x - cur.x, c.z - cur.z) < 0.5) return false;
      if (GameMap.allowsModuleOverlap(this.mapId)) return true;
      for (const [id, pos] of Object.entries(positions)) {
        if (id === movingId) continue;
        const d = Math.hypot(c.x - pos.x, c.z - pos.z);
        if (d < (Math.abs((c.y || 0) - (pos.y || 0)) < 3 ? minD : 5)) return false;
      }
      return true;
    });
    return free.length ? free[Math.floor(Math.random() * free.length)] : null;
  },
  carryOf(playerId) {
    const map = this.gameState.moduleCarry || {};
    return Object.keys(map).find((id) => map[id] === playerId) || null;
  },
  takeOverModule(objectId, newUserId, now) {
    for (const [id, e] of Object.entries(this.gameState.entities)) {
      if (id === newUserId || !e.selfDmg || e.selfDmg.objectId !== objectId) continue;
      e.selfDmg = null;
      const patient = this.gameState.patients[id];
      this.sendTo(id, MessageType.SELF_DAMAGE_RESULT, { playerId: id, newHp: patient ? patient.hp : 0, status: patient ? patient.status : 'alive', objectId, objectNewPosition: this.gameState.selfDamageObjectPositions[objectId], damage: 0, hits: 0, perfect: false, failed: true, stolen: true });
    }
  },
  carryModule(playerId) {
    const now = this.clock();
    const entity = this.gameState.entities[playerId];
    const patient = this.gameState.patients[playerId];
    if (!entity || !patient || patient.status !== 'alive' || this.gameState.gameOver) return;
    if (Status.blocksSkills(entity, now) || entity.selfDmg || entity.eating) return;
    if (entity.carryTower) {
      Towers.drop(this, playerId, entity);
      return;
    }
    const mine = this.carryOf(playerId);
    if (mine) {
      let best = null;
      let bestD = MODULE_HANDOFF_RADIUS;
      for (const [id, e] of Object.entries(this.gameState.entities)) {
        const pt = this.gameState.patients[id];
        if (id === playerId || !pt || pt.status !== 'alive' || e.carry) continue;
        const d = distanceBetween(entity, e);
        if (d < bestD) { bestD = d; best = id; }
      }
      if (!best) {
        this.sendTo(playerId, MessageType.ERROR, { message: 'Ni un compañero a la vista (suelta el Módulo con la tecla de soltar)' });
        return;
      }
      this.gameState.moduleCarry[mine] = best;
      this.gameState.moduleHandler[mine] = playerId;
      entity.carry = null;
      this.gameState.entities[best].carry = mine;
      return;
    }
    let target = null;
    let bestD = MODULE_CARRY_RADIUS;
    for (const [id, pos] of Object.entries(this.gameState.selfDamageObjectPositions)) {
      const d = distanceBetween(entity, pos);
      if (d < bestD) { bestD = d; target = id; }
    }
    if (Towers.pick(this, playerId, entity, target ? bestD : Infinity)) return;
    if (!target) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Ni un Módulo a la vista' });
      return;
    }
    const holder = this.gameState.moduleCarry[target];
    if (holder && this.gameState.entities[holder]) this.gameState.entities[holder].carry = null;
    this.takeOverModule(target, playerId, now);
    this.gameState.moduleCarry[target] = playerId;
    entity.carry = target;
  },
  dropModule(playerId) {
    const entity = this.gameState.entities[playerId];
    if (entity && entity.carryTower) {
      Towers.drop(this, playerId, entity);
      return;
    }
    const id = this.carryOf(playerId);
    if (!entity || !id) return;
    const spot = { x: entity.x + (entity.faceX || 0) * 0.9, y: entity.y, z: entity.z + (entity.faceZ || 1) * 0.9 };
    const minD = GameMap.allowsModuleOverlap(this.mapId) ? 0 : MODULE_DROP_MIN_DIST;
    for (const [oid, pos] of Object.entries(this.gameState.selfDamageObjectPositions)) {
      if (oid !== id && Math.hypot(spot.x - pos.x, spot.z - pos.z) < minD && Math.abs(spot.y - (pos.y || 0)) < 3) {
        this.sendTo(playerId, MessageType.ERROR, { message: 'Muy cerca de otro Módulo' });
        return;
      }
    }
    this.gameState.selfDamageObjectPositions[id] = spot;
    delete this.gameState.moduleCarry[id];
    this.gameState.moduleHandler[id] = playerId;
    entity.carry = null;
  },
  tickCarry() {
    const map = this.gameState.moduleCarry;
    if (!map) return;
    for (const id of Object.keys(map)) {
      const carrier = this.gameState.entities[map[id]];
      const patient = this.gameState.patients[map[id]];
      if (!carrier || !patient || patient.status !== 'alive') {
        if (carrier) carrier.carry = null;
        delete map[id];
        continue;
      }
      this.gameState.selfDamageObjectPositions[id] = { x: carrier.x + (carrier.faceX || 0) * 0.8, y: carrier.y, z: carrier.z + (carrier.faceZ || 1) * 0.8 };
    }
  },
  relocateSelfDamageObjects(now) {
    this.lastRelocateAt = now;
    const allPositions = this.selfDamageCandidates();
    const ids = Object.keys(this.gameState.selfDamageObjectPositions).sort(() => Math.random() - 0.5);
    for (const objectId of ids) {
      if (this.gameState.moduleCarry[objectId]) continue;
      const newPos = this.pickModuleSpot(allPositions, objectId);
      if (!newPos) continue;
      this.gameState.selfDamageObjectPositions[objectId] = { x: newPos.x, y: newPos.y, z: newPos.z };
    }
  }
};
