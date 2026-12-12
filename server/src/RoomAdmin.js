'use strict';

const { MessageType, Characters, CustomCards, Cards, SuperAbilities, RAGDOLL_POP, Status, ADMIN_MAX_CARD_SLOTS, ADMIN_MAX_SKILL_SLOTS } = require('./RoomShared');

module.exports = {
  isOp(playerId) {
    return Boolean(playerId) && (playerId === this.hostId || this.ops.has(playerId));
  },
  curatorSkillList(player) {
    const base = Characters.withOverride(Characters.getCharacter(player.characterId), CustomCards.healerSkills(this.mapId));
    const over = player.skillOverride;
    if (!over) return base;
    const out = base.map((s, i) => over[i] || s);
    for (let i = base.length; i < over.length; i++) if (over[i]) out.push(over[i]);
    return out;
  },
  curatorSkillsPublic(player, characterData) {
    return this.curatorSkillList(player).map((s) => ({ id: s.id, name: s.name, description: s.description, keywords: s.keywords, cooldownMs: s.cooldownMs }));
  },
  setOp(requesterId, targetId, on) {
    if (requesterId !== this.hostId || this.isDefault) return;
    const target = this.players.get(targetId);
    if (!target || target.isBot || targetId === this.hostId) return;
    if (on) this.ops.add(targetId); else this.ops.delete(targetId);
    this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId });
  },
  markAdmin() {
    this.gameState.adminUsed = true;
    this.gameState.desgracias = {};
    this.gameState.dgMem = null;
  },
  adminTargets(targets, requesterId) {
    return targets === 'all' ? [...this.players.keys()] : (Array.isArray(targets) ? targets.filter((id) => this.players.has(id)) : [requesterId]);
  },
  adminStatus(requesterId, kind, ms, targets, remove, level) {
    if (!this.isOp(requesterId) || this.isDefault || this.phase !== 'action' || this.gameState.gameOver) return;
    if (!['stun', 'ragdoll', 'slow', 'reveal', 'queue'].includes(kind)) return;
    const now = this.clock();
    const dur = Math.max(0, Math.min(1e10, Number(ms) || 0));
    const lv = Math.max(1, Math.min(3, Math.round(Number(level) || 1)));
    this.markAdmin();
    for (const id of this.adminTargets(targets, requesterId)) {
      const entity = this.gameState.entities[id];
      if (!entity || this.gameState.patients[id]?.status === 'dead') continue;
      if (remove) { Status.clear(entity, kind); continue; }
      if (kind === 'ragdoll' && entity.onGround) {
        entity.onGround = false;
        entity.velocityY = RAGDOLL_POP;
        entity.peakY = entity.y;
      }
      if (!entity.fx) entity.fx = {};
      entity.fx[kind] = { until: now + dur, level: kind === 'slow' ? lv : 1, tag: 'admin' };
      if (kind === 'stun' || kind === 'ragdoll') {
        delete entity.fx.emote;
        entity.emote = null;
      }
    }
  },
  adminTime(requesterId, seconds, infinite) {
    if (!this.isOp(requesterId) || this.isDefault || this.phase !== 'action' || this.gameState.gameOver) return;
    this.markAdmin();
    if (infinite) {
      this.gameState.timeFrozen = true;
      return;
    }
    const sec = Math.max(1, Math.min(86400, Number(seconds) || 0));
    this.gameState.timeFrozen = false;
    this.gameState.timeScale = 1;
    this.gameState.timeRemainingMs = Math.round(sec * 1000);
  },
  adminScale(requesterId, scale, cd) {
    if (!this.isOp(requesterId) || this.isDefault || this.phase !== 'action' || this.gameState.gameOver) return;
    this.markAdmin();
    if (scale !== undefined) this.gameState.timeScale = Math.max(0.01, Math.min(50, Number(scale) || 1));
    if (cd !== undefined) this.gameState.cdMult = Math.max(0.01, Math.min(50, Number(cd) || 1));
  },
  adminAttr(requesterId, kind, value, targets) {
    if (!this.isOp(requesterId) || this.isDefault || this.phase !== 'action' || this.gameState.gameOver) return;
    if (!['speed', 'jump', 'heal', 'flojera', 'hp', 'maxhp', 'floval', 'flomax'].includes(kind)) return;
    this.markAdmin();
    if (kind === 'floval' || kind === 'flomax') {
      const amount = Math.max(1, Math.min(1000000000, Math.round(Number(value) || 0)));
      for (const id of this.adminTargets(targets, requesterId)) {
        const entity = this.gameState.entities[id];
        if (!entity || typeof entity.flojeraMax !== 'number') continue;
        if (kind === 'flomax') {
          entity.flojeraMax = amount;
          entity.flojera = Math.min(entity.flojera, amount);
        } else entity.flojera = Math.min(amount, entity.flojeraMax);
      }
      return;
    }
    if (kind === 'hp' || kind === 'maxhp') {
      const amount = Math.max(1, Math.min(1000000000, Math.round(Number(value) || 0)));
      for (const id of this.adminTargets(targets, requesterId)) {
        if (this.players.get(id)?.isAsymRole) {
          const cur = this.gameState.curator;
          if (!cur) continue;
          if (kind === 'maxhp') { cur.max = amount; cur.hp = Math.min(cur.hp, cur.max); } else cur.hp = Math.min(amount, cur.max);
          continue;
        }
        const patient = this.gameState.patients[id];
        if (!patient || patient.status !== 'alive') continue;
        if (kind === 'maxhp') {
          patient.maxHp = Math.max(2, amount);
          patient.hp = Math.min(patient.hp, patient.maxHp - 1);
        } else patient.hp = Math.max(1, Math.min(amount, patient.maxHp - 1));
      }
      return;
    }
    const v = Math.max(0.1, Math.min(20, Number(value) || 1));
    for (const id of this.adminTargets(targets, requesterId)) {
      const entity = this.gameState.entities[id];
      const patient = this.gameState.patients[id];
      if (!entity) continue;
      if (kind === 'speed') entity.adminSpeed = v === 1 ? null : v;
      else if (kind === 'jump') entity.adminJump = v === 1 ? null : v;
      else if (kind === 'flojera') entity.flojera = entity.flojeraMax;
      else if (kind === 'heal') {
        if (this.players.get(id)?.isAsymRole) {
          const cur = this.gameState.curator;
          if (cur) cur.hp = cur.max;
        } else if (patient && patient.status === 'alive') patient.hp = patient.maxHp;
      }
    }
  },
  adminGrant(requesterId, kind, id, slot, targets) {
    if (!this.isOp(requesterId) || this.isDefault || this.phase !== 'action' || this.gameState.gameOver) return;
    this.markAdmin();
    const ids = this.adminTargets(targets, requesterId);
    const idx = Number(slot);
    let done = 0;
    if (kind === 'card') {
      const card = Cards.getCard(id);
      if (!card || !Number.isInteger(idx) || idx < 0 || idx >= ADMIN_MAX_CARD_SLOTS) return;
      for (const t of ids) {
        const player = this.players.get(t);
        const entity = this.gameState.entities[t];
        if (!player || !entity || player.isAsymRole || player.isBoss) continue;
        if (this.gameState.patients[t]?.status !== 'alive') continue;
        if (!entity.role) entity.role = 'none';
        while (entity.hand.length < 2) entity.hand.push({ options: [], chosen: null });
        const isSuperSlot = (sl) => Boolean(sl && sl.chosen && Cards.getCard(sl.chosen)?.super);
        if (card.super && card.superId) {
          const held = entity.hand.findIndex(isSuperSlot);
          const at = held >= 0 ? held : Math.min(idx, entity.hand.length);
          SuperAbilities.grant(entity, card.superId, this.superTune);
          entity.hand[at] = { options: [id], chosen: null };
          this.finalizeChoice(t, at, id);
          delete entity.cardCooldowns[at];
        } else {
          const at = Math.min(idx, entity.hand.length);
          if (isSuperSlot(entity.hand[at])) SuperAbilities.grant(entity, null);
          entity.hand[at] = { options: [id], chosen: null };
          this.finalizeChoice(t, at, id);
          delete entity.cardCooldowns[at];
        }
        entity.draftEndsAt = 0;
        this.sendCardOffer(t, entity);
        done++;
      }
    } else if (kind === 'skill') {
      let skill = null;
      for (const c of Object.values(Characters.CHARACTERS)) for (const s of c.skills) if (s.id === id) skill = s;
      if (!skill || !Number.isInteger(idx) || idx < 0 || idx >= ADMIN_MAX_SKILL_SLOTS) return;
      for (const t of ids) {
        const player = this.players.get(t);
        const entity = this.gameState.entities[t];
        if (!player || !entity || !player.isAsymRole) continue;
        if (!player.skillOverride) player.skillOverride = [];
        const at = Math.min(idx, this.curatorSkillList(player).length);
        player.skillOverride[at] = skill;
        entity.skillCooldowns[at] = 0;
        done++;
      }
      if (done) this.broadcast(MessageType.ROOM_UPDATE, { players: this.getPlayersSummary(), hostId: this.hostId });
    }
    if (!done) this.sendTo(requesterId, MessageType.ERROR, { message: kind === 'skill' ? 'Las habilidades del Curador solo se dan al Curador' : 'Nadie recibió la carta (elige jugadores vivos que no sean el Curador)' });
  }
};
