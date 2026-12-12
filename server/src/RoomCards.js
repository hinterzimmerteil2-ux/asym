'use strict';

const { MessageType, GameMap, Cards, Roles, Towers, Oi, SuperAbilities, CardEffects, distanceBetween, reachPoint, handBox, handHit, PATIENT_HP_MAX, GAME_DURATION_MS, ASTRAL, MAX_HP_MINIMUM, EXACERBACION_MAX_LEVEL, EXACERBACION_MS, EXACERBACION_STEP, ENDLAG_MIN_MS, ENDLAG_MAX_MS, FLOJERA_MAX_MINIMUM, Status, BOSS_DG_MUL, DG_TICK_MS, DG_COMBO_MS, DG_MILESTONES, Boss } = require('./RoomShared');

module.exports = {
  scaleCure(targetEntity, rawAmount, now) {
    if (this.bossActive && Boss.cureBlocked(this, targetEntity, now)) return 0;
    const lms = this.gameState.lms;
    const amount = lms && lms.gimmick === 'escudo' && this.gameState.entities[lms.survivorId] === targetEntity ? rawAmount * 0.5 : rawAmount;
    if (targetEntity.exacerbacionUntil <= now || !targetEntity.exacerbacionLevel) return amount;
    return amount * Math.max(0.4, 1 - EXACERBACION_STEP * targetEntity.exacerbacionLevel);
  },
  advanceDraft(playerId, entity) {
    const next = entity.hand.findIndex((slot) => !slot.chosen);
    if (next === -1) {
      entity.draftEndsAt = 0;
      return;
    }
    if (entity.hand[next].options.length === 0) {
      const chosenIds = entity.hand.filter((slot) => slot.chosen).map((slot) => slot.chosen);
      entity.hand[next] = Cards.dealSlot(chosenIds, GameMap.getCustomCards(this.mapId));
      entity.draftEndsAt = this.clock() + Cards.DRAFT_DURATION_MS;
      this.sendCardOffer(playerId, entity);
    }
  },
  sendCardOffer(playerId, entity) {
    this.sendTo(playerId, MessageType.CARD_OFFER, {
      slots: entity.hand.map((slot) => ({
        options: (slot.options || []).map((id) => Cards.getCard(id)),
        chosen: slot.chosen ? Cards.getCard(slot.chosen) : null,
      })),
      draftEndsAt: entity.draftEndsAt,
      rerolls: entity.rerolls || 0,
    });
  },
  autoPickExpiredDrafts(now) {
    for (const [playerId, entity] of Object.entries(this.gameState.entities)) {
      if (!entity.hand.length || entity.draftEndsAt === 0 || now < entity.draftEndsAt) continue;
      for (let guard = 0; guard < entity.hand.length; guard++) {
        const index = entity.hand.findIndex((slot) => !slot.chosen);
        if (index === -1) break;
        const first = (entity.hand[index].options || [])[0];
        if (!first) break;
        this.takeCard(playerId, entity, index, first);
      }
      entity.draftEndsAt = 0;
    }
  },
  finalizeChoice(playerId, slotIndex, cardId) {
    const entity = this.gameState.entities[playerId];
    const slot = entity.hand[slotIndex];
    slot.chosen = cardId;
    const chosenCard = Cards.getCard(cardId);
    if (chosenCard && chosenCard.maxMode !== 'use') this.applyMaxCosts(playerId, entity, chosenCard, false);
    this.sendTo(playerId, MessageType.CARD_CHOSEN, { slot: slotIndex, card: Cards.getCard(cardId) });
  },
  selectRole(playerId, roleId) {
    if (this.phase !== 'action' || this.gameState.gameOver) return;
    const player = this.players.get(playerId);
    const entity = this.gameState.entities[playerId];
    if (!player || player.isAsymRole || !entity || entity.role) return;
    if (this.gameState.patients[playerId]?.status !== 'alive') return;
    if (!entity.hand[0] || entity.hand[0].chosen) return;
    if (roleId === 'none') {
      entity.role = 'none';
      this.sendTo(playerId, MessageType.ROLE_SELECTED, { roleId: 'none' });
      return;
    }
    if (typeof roleId === 'string' && roleId.startsWith('super:')) {
      const supId = roleId.slice(6);
      const cardId = Roles.SUPER_CARD[supId];
      if (!this.superSet.has(playerId) || !cardId || !this.superEnabled(supId)) return;
      entity.role = roleId;
      SuperAbilities.grant(entity, supId, this.superTune);
      entity.hand[0] = { options: [cardId], chosen: null };
      this.finalizeChoice(playerId, 0, cardId);
      entity.hand[1] = Cards.dealSlot([cardId], GameMap.getCustomCards(this.mapId));
      entity.draftEndsAt = this.clock() + Cards.DRAFT_DURATION_MS;
      this.sendTo(playerId, MessageType.ROLE_SELECTED, { roleId });
      this.sendCardOffer(playerId, entity);
      return;
    }
    if (this.superSet.has(playerId)) return;
    const role = Roles.getRole(roleId);
    if (!role) return;
    entity.role = role.id;
    SuperAbilities.grant(entity, null);
    entity.hand[0] = { options: [role.card], chosen: null };
    this.finalizeChoice(playerId, 0, role.card);
    entity.hand[1] = { options: Roles.secondOptions(role, Cards.OPTIONS_PER_SLOT), chosen: null };
    entity.draftEndsAt = this.clock() + Cards.DRAFT_DURATION_MS;
    this.sendTo(playerId, MessageType.ROLE_SELECTED, { roleId: role.id });
    this.sendCardOffer(playerId, entity);
  },
  chooseCard(playerId, slotIndex, cardId) {
    if (this.phase !== 'action' || this.gameState.gameOver) return;
    const player = this.players.get(playerId);
    const entity = this.gameState.entities[playerId];
    if (!player || player.isAsymRole || !entity) return;
    if (this.gameState.patients[playerId]?.status !== 'alive') return;

    const index = entity.hand.findIndex((sl) => !sl.chosen);
    if (index === -1) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Ya elegiste tus dos cartas' });
      return;
    }
    if (!entity.hand[index].options.includes(cardId)) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Esa carta no te tocó, no te pases.' });
      return;
    }
    this.takeCard(playerId, entity, index, cardId);
  },
  takeCard(playerId, entity, index, cardId) {
    const picked = Cards.getCard(cardId);
    if (picked && picked.super && picked.superId) {
      SuperAbilities.grant(entity, picked.superId, this.superTune);
      if (this.tutorial) SuperAbilities.gainMana(entity, 80);
      this.finalizeChoice(playerId, index, cardId);
      for (const sl of entity.hand) if (!sl.chosen && sl.options) sl.options = sl.options.filter((id) => id !== cardId && !Cards.getCard(id)?.super);
      if (entity.hand.every((sl) => sl.chosen)) entity.draftEndsAt = 0;
      this.sendCardOffer(playerId, entity);
      return;
    }
    this.finalizeChoice(playerId, index, cardId);
    for (const sl of entity.hand) if (!sl.chosen && sl.options) sl.options = sl.options.filter((id) => id !== cardId);
    if (entity.hand.every((sl) => sl.chosen)) entity.draftEndsAt = 0;
    this.sendCardOffer(playerId, entity);
  },
  rerollCard(playerId, cardId) {
    if (this.phase !== 'action' || this.gameState.gameOver) return;
    const player = this.players.get(playerId);
    const entity = this.gameState.entities[playerId];
    if (!player || player.isAsymRole || !entity) return;
    if (!(entity.rerolls > 0)) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'No te quedan renovaciones' });
      return;
    }
    const open = entity.hand.filter((sl) => !sl.chosen);
    if (!open.length || !open[0].options.includes(cardId)) return;
    if (Cards.getCard(cardId)?.super) return;
    const chosenIds = entity.hand.filter((sl) => sl.chosen).map((sl) => sl.chosen);
    const fresh = Cards.dealPool(GameMap.getCustomCards(this.mapId), [...open[0].options, ...chosenIds])[0];
    if (!fresh) return;
    entity.rerolls--;
    for (const sl of open) sl.options = sl.options.map((id) => (id === cardId ? fresh : id));
    this.sendCardOffer(playerId, entity);
  },
  towerAction(playerId, op, x, z, pitch) {
    const entity = this.gameState.entities[playerId];
    if (!entity) return;
    const now = this.clock();
    if (op === 'sit') Towers.sit(this, playerId, entity, now);
    else if (op === 'aim') Towers.aim(this, playerId, Number(x), Number(z), pitch === undefined ? NaN : Number(pitch));
    else if (op === 'fire') Towers.fire(this, playerId, now);
  },
  superAction(playerId, mode, face, aim, ay) {
    if (this.phase !== 'action' || this.gameState.gameOver || this.gameState.frozen) return;
    const e = this.gameState.entities[playerId];
    if (e && face && Number.isFinite(face.x) && Number.isFinite(face.z)) {
      const fl = Math.hypot(face.x, face.z);
      if (fl > 0.01) {
        e.faceX = face.x / fl;
        e.faceZ = face.z / fl;
      }
    }
    if (e && e.sup && Number.isFinite(ay)) e.sup.ay = { v: ay, at: this.clock() };
    if (e && e.sup) e.sup.aim = aim && Number.isFinite(aim.x) && Number.isFinite(aim.z) ? { x: aim.x, z: aim.z, at: this.clock() } : null;
    SuperAbilities.use(this, playerId, mode, this.clock());
  },
  superPreview(playerId, mode, face, aim, ay) {
    if (this.phase !== 'action' || this.gameState.gameOver) return;
    const e = this.gameState.entities[playerId];
    if (!e || !e.sup || e.sup.id !== 'minceraft') return;
    if (face && Number.isFinite(face.x) && Number.isFinite(face.z)) {
      const fl = Math.hypot(face.x, face.z);
      if (fl > 0.01) {
        e.faceX = face.x / fl;
        e.faceZ = face.z / fl;
      }
    }
    if (Number.isFinite(ay)) e.sup.ay = { v: ay, at: this.clock() };
    e.sup.aim = aim && Number.isFinite(aim.x) && Number.isFinite(aim.z) ? { x: aim.x, z: aim.z, at: this.clock() } : null;
    e.sup.prev = ['andamio', 'telarana', 'redstone', 'slime', 'piston', 'pegajoso', 'polvo', 'tnt', 'miel'].includes(mode) ? { mode, until: this.clock() + 600 } : null;
  },
  useCard(playerId, slotIndex, variant) {
    if (this.gameState.gameOver || this.gameState.frozen) return;

    const player = this.players.get(playerId);
    if (!player || player.isAsymRole) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Solo los Pacientes usan cartas, no te metas.' });
      return;
    }
    if (this.gameState.patients[playerId]?.status !== 'alive') return;

    const entity = this.gameState.entities[playerId];
    if (!entity) return;
    if (Status.blocksSkills(entity, this.clock())) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Estás en Diligencia' });
      return;
    }

    const slot = entity.hand[slotIndex];
    if (!slot || !slot.chosen) {
      this.sendTo(playerId, MessageType.ERROR, { message: 'Primero elige una carta para ese slot, causa.' });
      return;
    }

    const card = Cards.getCard(slot.chosen);
    if (card && card.super) return;
    const now = this.clock();
    if (card.astral && entity.astral && entity.astral.card.id === card.id) {
      if (entity.astral.state === 'charging') {
        if (now - entity.astral.startedAt < 600) return;
        const early = now - entity.astral.startedAt < entity.astral.cfg.chargeMs;
        this.readyAstral(entity, now);
        if (early) Status.apply(entity, 'slow', ASTRAL.CANCEL_ENDLAG_MS, now, { tag: 'endlag', level: 2 });
        return;
      }
      if (entity.astral.state === 'ready' && now >= entity.astral.readyAt) {
        this.fireAstral(playerId, entity, slotIndex, now);
        this.broadcast(MessageType.CARD_RESULT, { playerId, slot: slotIndex, cardId: card.id, cooldownUntil: entity.cardCooldowns[slotIndex], hitRadius: null, center: null, boxes: [] });
      }
      return;
    }
    if (card.spear) {
      const own = this.gameState.zones.find((z) => z.kind === 'spear' && z.ownerId === playerId && now >= (z.toggleAt || 0) && this.zoneDistance(entity, { ...z, y: z.y }) <= card.spear.toggleRadius);
      if (own) {
        own.mode = own.mode === 'pull' ? 'push' : 'pull';
        own.toggleAt = now + 400;
        return;
      }
    }
    const cooldownUntil = entity.cardCooldowns[slotIndex] || 0;
    if (cooldownUntil > now) {
      this.sendTo(playerId, MessageType.ERROR, {
        message: `${card.displayName} en recarga (${Math.ceil((cooldownUntil - now) / 1000)}s)`,
      });
      return;
    }

    if (card.eat) {
      this.startEating(playerId, entity, slotIndex, card, now);
      return;
    }
    if (card.tower) {
      const pick = card.tower.variants.includes(variant) ? variant : null;
      const why = pick ? Towers.blocked(this, pick) : 'Elige láser o rifle';
      entity.towerVariant = pick;
      if (why) {
        this.sendTo(playerId, MessageType.ERROR, { message: why });
        return;
      }
    }
    if (card.oi) {
      const why = Oi.blocked(entity, now);
      if (why) {
        this.sendTo(playerId, MessageType.ERROR, { message: why });
        return;
      }
    }
    if (card.tiger) {
      const why = entity.tigerLeap ? 'En el aire' : CardEffects.tigerBlocked(entity, card, now);
      if (why) {
        this.sendTo(playerId, MessageType.ERROR, { message: why });
        return;
      }
    }
    entity.cardCooldowns[slotIndex] = now + card.cooldownMs;
    this.dmgBy = playerId;
    this.applyCardEffect(playerId, entity, card, now);
    this.dmgBy = null;
    if (card.astral) entity.cardCooldowns[slotIndex] = now + 1500;

    this.broadcast(MessageType.CARD_RESULT, {
      playerId,
      slot: slotIndex,
      cardId: card.id,
      cooldownUntil: entity.cardCooldowns[slotIndex],
      hitRadius: card.hitRadius || null,
      center: card.reach ? (({ x, z }) => ({ x, z }))(reachPoint(entity, card.reach * (card.id === 'red_mist' && entity.redMistWide ? card.combo.heavyReachMult : 1))) : null,
      boxes: card.reach && !(card.id === 'red_mist' && entity.redMistWide) ? [handBox(entity, card.reach, card.hitRadius)] : CardEffects.areaOf(card, entity),
    });
  },
  startEating(playerId, entity, slotIndex, card, now) {
    if (entity.eating) return;
    const patient = this.gameState.patients[playerId];
    entity.eating = { cardId: card.id, slot: slotIndex, endsAt: now + card.eat.ms, x: entity.x, z: entity.z, hp: patient ? patient.hp : 0, limit: card.eat.moveLimit };
    entity.cardCooldowns[slotIndex] = now + card.eat.ms;
    Status.apply(entity, 'slow', card.eat.ms, now, { tag: 'endlag', level: 2 });
    this.broadcast(MessageType.CARD_RESULT, { playerId, slot: slotIndex, cardId: card.id, cooldownUntil: entity.cardCooldowns[slotIndex], hitRadius: null, center: null, boxes: [] });
  },
  tickEating(now) {
    for (const [playerId, entity] of Object.entries(this.gameState.entities)) {
      const e = entity.eating;
      if (!e) continue;
      const patient = this.gameState.patients[playerId];
      const card = Cards.getCard(e.cardId);
      const healed = !patient || patient.status !== 'alive' || patient.hp > e.hp + 1e-6;
      if (patient) e.hp = Math.min(e.hp, patient.hp);
      const moved = Math.hypot(entity.x - e.x, entity.z - e.z) > e.limit;
      if (healed || moved) {
        entity.eating = null;
        entity.cardCooldowns[e.slot] = now + 1000;
        Status.apply(entity, 'slow', 1000, now, { tag: 'endlag', level: 2 });
        this.broadcast(MessageType.CARD_RESULT, { playerId, slot: e.slot, cardId: card.id, cooldownUntil: entity.cardCooldowns[e.slot], hitRadius: null, center: null, boxes: [], silent: true });
        continue;
      }
      if (now < e.endsAt) continue;
      entity.eating = null;
      entity.cardCooldowns[e.slot] = now + card.cooldownMs;
      this.applyCardEffect(playerId, entity, card, now);
      this.broadcast(MessageType.CARD_RESULT, { playerId, slot: e.slot, cardId: card.id, cooldownUntil: entity.cardCooldowns[e.slot], hitRadius: null, center: null, boxes: [], silent: true });
    }
  },
  alliesNear(playerId, entity, radius) {
    const result = [];
    for (const [otherId, patient] of Object.entries(this.gameState.patients)) {
      if (otherId === playerId || patient.status !== 'alive') continue;
      const other = this.gameState.entities[otherId];
      if (other && distanceBetween(entity, other) <= radius) result.push(otherId);
    }
    return result;
  },
  curatorInRange(entity, radius, reach = 0) {
    for (const [otherId, other] of this.players) {
      if (!other.isAsymRole) continue;
      const otherEntity = this.gameState.entities[otherId];
      if (!otherEntity) continue;
      if (reach ? handHit(entity, otherEntity, reach, radius) : distanceBetween(entity, otherEntity) <= radius) return true;
    }
    return false;
  },
  get superTune() {
    return GameMap.getSupers(this.mapId);
  },
  superEnabled(id) {
    const c = this.superTune;
    return !c || !c.enabled || c.enabled[id] !== false;
  },
  isPractice() {
    for (const p of this.players.values()) if (p.isBot) return true;
    return Boolean(GameMap.MAPS[this.mapId] && GameMap.MAPS[this.mapId].custom);
  },
  tickDesgracias(now) {
    const gs = this.gameState;
    if (this.bossActive) gs.bossMatch = true;
    if (this.tutorial || !gs.desgracias) return;
    const elapsed = GAME_DURATION_MS - gs.timeRemainingMs;
    if (!gs.dgNext) {
      gs.dgNext = now + DG_TICK_MS;
      gs.dgMile = 0;
    }
    const alive = () => Object.entries(gs.patients).filter(([, pt]) => pt.status === 'alive');
    if (now >= gs.dgNext) {
      gs.dgNext = now + DG_TICK_MS;
      for (const [id] of alive()) this.award(id, 2, 'Tiempo vivo');
    }
    while (gs.dgMile < DG_MILESTONES.length && elapsed >= DG_MILESTONES[gs.dgMile][0]) {
      const amount = DG_MILESTONES[gs.dgMile][1];
      gs.dgMile += 1;
      for (const [id] of alive()) this.award(id, amount, 'Resistencia');
    }
  },
  award(playerId, amount, reason) {
    const player = this.players.get(playerId);
    if (!player || player.isBot || this.tutorial || !this.gameState.desgracias || this.gameState.adminUsed) return;
    const lms = this.gameState.lms;
    if (lms && lms.gimmick === 'codicia' && (lms.survivorId === playerId || lms.curatorId === playerId)) amount *= 2;
    if (this.gameState.bossMatch) amount *= BOSS_DG_MUL;
    const book = this.gameState.desgracias[playerId] || (this.gameState.desgracias[playerId] = {});
    book[reason] = (book[reason] || 0) + amount;
  },
  gainExacerbacion(entity, now) {
    for (const [id, e] of Object.entries(this.gameState.entities)) {
      if (e !== entity) continue;
      this.award(id, 5, 'Golpe al Curador');
      const mem = this.gameState.dgMem || (this.gameState.dgMem = { hit: {}, firstHit: false, cure: 0 });
      if (!mem.firstHit) {
        mem.firstHit = true;
        this.award(id, 10, 'Primer golpe');
      }
      if (mem.hit[id] && now - mem.hit[id] < DG_COMBO_MS) this.award(id, 3, 'Combo al Curador');
      mem.hit[id] = now;
    }
    const active = entity.exacerbacionUntil > now;
    entity.exacerbacionLevel = Math.min(EXACERBACION_MAX_LEVEL, (active ? entity.exacerbacionLevel : 0) + 1);
    entity.exacerbacionUntil = now + EXACERBACION_MS;
  },
  endlag(playerId, entity, now, fixedMs, forcedLevel) {
    const missing = 1 - Math.max(0, Math.min(1, entity.flojera / entity.flojeraMax));
    const ms = fixedMs || ENDLAG_MIN_MS + (ENDLAG_MAX_MS - ENDLAG_MIN_MS) * missing;
    if (ms <= 0) return;
    Status.apply(entity, 'slow', ms, now, { chain: true, tag: 'endlag', level: forcedLevel || 1 + Math.min(2, Math.floor(missing * 3)) });
  },
  cardInRange(entity, card) {
    if (card.id === 'red_mist' && entity.redMistWide) {
      return CardEffects.redMistLine(entity, card).some((o) => this.curatorInRange(o, card.hitRadius, 0));
    }
    return this.curatorInRange(entity, card.hitRadius, card.reach || 0);
  },
  applyCardEffect(playerId, entity, card, now) {
    if (card.combo) CardEffects.comboPress(entity, card, now);
    if (card.fx) CardEffects.runFx(this, playerId, entity, card.fx, 'use', null, now);
    if (card.window) {
      this.hitWindows.push({ kind: 'card', playerId, card, endsAt: now + card.window });
      if (card.maxMode === 'use') this.applyMaxCosts(playerId, entity, card, true);
      this.tickHitWindows(now);
      return;
    }
    const hit = card.hitRadius ? this.cardInRange(entity, card) : null;
    CardEffects.apply(this, playerId, entity, card, now);
    if (hit === true) {
      this.gainExacerbacion(entity, now);
      if (card.fx) CardEffects.runFx(this, playerId, entity, card.fx, 'hit', null, now);
    } else if (hit === false) {
      this.endlag(playerId, entity, now);
      if (card.fx) CardEffects.runFx(this, playerId, entity, card.fx, 'miss', null, now);
    }
    if (card.maxMode === 'use') this.applyMaxCosts(playerId, entity, card, true);
  },
  applyMaxCosts(playerId, entity, card, perUse) {
    const patient = this.gameState.patients[playerId];
    if (patient && patient.status === 'alive' && (card.maxHpSet || card.maxHpDelta)) {
      const delta = card.maxHpSet ? card.maxHpSet - PATIENT_HP_MAX : card.maxHpDelta;
      const target = patient.maxHp + delta;
      if (perUse) {
        patient.maxHp = Math.max(1, target);
        if (patient.hp >= patient.maxHp) {
          patient.hp = patient.maxHp;
          patient.status = 'eliminated';
          this.onPatientFullyCured();
        }
      } else {
        patient.maxHp = Math.max(MAX_HP_MINIMUM, target);
        patient.hp = Math.min(patient.hp, patient.maxHp - 1);
      }
    }
    if (card.flojeraMaxDelta) {
      entity.flojeraMax = Math.max(FLOJERA_MAX_MINIMUM, entity.flojeraMax + card.flojeraMaxDelta);
      entity.flojera = Math.min(entity.flojera, entity.flojeraMax);
    }
  }
};
