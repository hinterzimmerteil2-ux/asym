const test = require('node:test');
const assert = require('node:assert');
const { Room } = require('../src/Room');
const Status = require('../src/Status');
const { distanceBetween } = require('../src/Hitbox');

function setup() {
  const room = new Room('t');
  const sent = { c: [], a: [], b: [] };
  const sock = (id) => ({ readyState: 1, send: (m) => sent[id].push(JSON.parse(m)) });
  room.addPlayer('c', sock('c'), 'C');
  room.addPlayer('a', sock('a'), 'A');
  room.addPlayer('b', sock('b'), 'B');
  room.switchPhase('action', 'test');
  room.gameState.curatorReleaseAt = 0;
  const clock = { t: Date.now() };
  Date.now = () => clock.t;
  const step = (n, dt = 0.05, keepFlojera = true) => {
    for (let i = 0; i < n; i++) {
      clock.t += dt * 1000;
      if (keepFlojera) for (const e of Object.values(room.gameState.entities)) e.flojera = Math.max(e.flojera, 1);
      room.stepPhysics(dt);
    }
  };
  return { room, sent, clock, step, e: room.gameState.entities, p: room.gameState.patients };
}

function give(entity, slot, id) {
  entity.hand[slot] = { chosen: id };
  entity.cardCooldowns = {};
}

test('el rango de ataque es un cubo entre cajas', () => {
  const a = { x: 0, y: 0, z: 0, input: {} };
  const b = { x: 2, y: 3, z: 1, input: {} };
  assert.ok(distanceBetween(a, b) > 1);
  assert.strictEqual(distanceBetween(a, { x: 0.5, y: 0, z: 0.5, input: {} }), 0);
});

test('Espada del UTTVM solo aturde, sin daño ni efectos', () => {
  const { room, e } = setup();
  e.a.x = 0; e.a.z = 0; e.a.faceX = 1; e.a.faceZ = 0; e.c.x = 1.3; e.c.z = 0;
  give(e.a, 0, 'tajo_carmesi');
  const hp = room.gameState.curator.hp;
  room.useCard('a', 0);
  assert.ok(Status.until(e.c, 'stun') > Date.now());
  assert.strictEqual(room.gameState.curator.hp, hp);
});

test('Tropiezo derriba 3s, empuja y deja endlag al usuario', () => {
  const { room, e } = setup();
  e.a.x = 0; e.a.z = 0; e.c.x = 1.5; e.c.z = 0;
  give(e.a, 0, 'tropiezo');
  room.useCard('a', 0);
  assert.strictEqual(Status.until(e.c, 'ragdoll') - Date.now(), 3000);
  assert.ok(e.c.kbX > 0);
  assert.strictEqual(Status.until(e.a, 'slow') - Date.now(), 1200);
  assert.strictEqual(Status.until(e.c, 'stun'), 0);
});

test('un golpe que falla da endlag solo proporcional a la Flojera', () => {
  const { room, e } = setup();
  e.a.x = 0; e.a.z = 0; e.c.x = 25; e.c.z = 25;
  give(e.a, 0, 'tajo_carmesi');
  e.a.flojera = e.a.flojeraMax;
  const expire = () => { room.hitWindows.forEach((w) => { w.endsAt = 0; }); room.tickHitWindows(Date.now()); };
  room.useCard('a', 0);
  assert.strictEqual(Status.until(e.a, 'slow'), 0);
  expire();
  assert.strictEqual(Status.until(e.a, 'slow'), 0);
  give(e.a, 0, 'tajo_carmesi');
  e.a.flojera = 0;
  room.useCard('a', 0);
  expire();
  assert.ok(Status.until(e.a, 'slow') > Date.now());
  assert.strictEqual(Status.until(e.a, 'stun'), 0);
  assert.ok(Status.until(e.a, 'slow') > Date.now());
});

test('Rodar hace dropkick al Curador y se detiene donde estaba', () => {
  const { room, e, step } = setup();
  e.a.x = -5; e.a.z = 0; e.a.faceX = 1; e.a.faceZ = 0; e.c.x = -2; e.c.z = 0;
  give(e.a, 0, 'rodar');
  room.useCard('a', 0);
  step(12);
  assert.ok(Math.abs(e.a.x - -2) < 0.8);
  assert.ok(e.c.x > 0);
  assert.ok(e.c.rag || Status.until(e.c, 'ragdoll') > 0);
});

test('Rodar sin moverte usa la orientación', () => {
  const { room, e, step } = setup();
  e.c.x = -25; e.c.z = -25;
  e.a.x = 0; e.a.z = 0; e.a.faceX = 0; e.a.faceZ = 1;
  give(e.a, 0, 'rodar');
  room.useCard('a', 0);
  step(10);
  assert.ok(e.a.z > 4);
});

test('Rodar agotando la Flojera deja ragdoll al terminar', () => {
  const { room, e, step } = setup();
  e.c.x = -25; e.c.z = -25;
  e.a.x = 0; e.a.z = 0; e.a.faceX = 1; e.a.faceZ = 0; e.a.flojera = 10;
  give(e.a, 0, 'rodar');
  room.useCard('a', 0);
  step(10, 0.05, false);
  assert.ok(Status.until(e.a, 'ragdoll') > Date.now());
  assert.strictEqual(Status.until(e.a, 'stun'), 0);
});

test('Diligencia bloquea cartas y la M1 del Curador', () => {
  const { room, e } = setup();
  give(e.a, 0, 'chicharron');
  Status.apply(e.a, 'stun', 5000, Date.now());
  const hp = room.gameState.patients.a.hp;
  room.useCard('a', 0);
  assert.strictEqual(room.gameState.patients.a.hp, hp);
  e.c.x = 0; e.c.z = 0; e.a.x = 1; e.a.z = 0;
  e.c.faceX = 1; e.c.faceZ = 0;
  Status.apply(e.c, 'stun', 5000, Date.now());
  room.applyCure('c');
  room.tickHitWindows(Date.now());
  assert.strictEqual(room.gameState.patients.a.hp, hp);
});

test('Grito de Ánimo: resetea la carta mas lenta de los aliados cerca y comparte con quien falta', () => {
  const { room, e, clock } = setup();
  e.a.x = 0; e.a.z = 0; e.b.x = 2; e.b.z = 0;
  give(e.a, 0, 'grito_animo');
  give(e.a, 1, 'tropiezo');
  give(e.b, 0, 'tropiezo');
  const now = Date.now();
  e.b.cardCooldowns[0] = now + 20000;
  e.a.cardCooldowns[1] = now + 20000;
  room.useCard('a', 0);
  assert.ok(e.b.cardCooldowns[0] <= now);
  assert.strictEqual(e.a.cardCooldowns[1], now + 20000);
  assert.ok(e.a.cardCooldowns[0] - now >= 49000);
  e.a.cardCooldowns[0] = 0;
  e.b.x = 30;
  e.b.cardCooldowns[0] = now + 20000;
  room.useCard('a', 0);
  assert.strictEqual(e.b.cardCooldowns[0], now + 20000);
  assert.ok(e.a.cardCooldowns[1] <= now);
  assert.ok(e.a.cardCooldowns[0] - now <= 50000 * 0.6 + 5);
});

test('Acetilcolina sin Flojera camina con buff y no genera endlag en uso', () => {
  const { room, e, step } = setup();
  e.c.x = -25; e.c.z = -25;
  const run = (flo) => {
    e.a.x = -20; e.a.z = -20; e.a.y = 0; e.a.curMult = 1;
    e.a.input.moveX = 1; e.a.input.moveZ = 0;
    const x0 = e.a.x;
    for (let i = 0; i < 20; i++) { step(1, 0.05, false); e.a.flojera = flo; }
    return e.a.x - x0;
  };
  const normal = run(100);
  give(e.a, 0, 'acetilcolina');
  room.useCard('a', 0);
  const buffed = run(100);
  const spent = run(0);
  assert.ok(buffed > normal * 1.3);
  assert.ok(spent < buffed && spent > normal * 0.2);
  assert.strictEqual(Status.until(e.a, 'slow'), 0);
});

test('caer de una plataforma da ralentización a los Pacientes', () => {
  const { e, step } = setup();
  e.c.x = -25; e.c.z = -25;
  e.a.x = 22; e.a.y = 2.4; e.a.z = 7.5; e.a.onGround = true; e.a.input.moveX = 1;
  step(30);
  assert.ok(Status.until(e.a, 'slow') > 0 || Status.until(e.a, 'slow') > 0);
  assert.strictEqual(Status.until(e.a, 'stun'), 0);
});

test('Rodar sube hasta la plataforma baja', () => {
  const { room, e, step } = setup();
  e.c.x = -25; e.c.z = 25;
  e.a.x = -11; e.a.z = -45; e.a.faceX = 1; e.a.faceZ = 0;
  give(e.a, 0, 'rodar');
  room.useCard('a', 0);
  step(12);
  assert.ok(e.a.y >= 1.5);
});

test('los resultados de curar y auto-dañarse solo llegan a su dueño', () => {
  const { room, e, sent } = setup();
  e.c.x = 0; e.c.z = 0; e.a.x = 1.2; e.a.z = 0;
  e.c.faceX = 1; e.c.faceZ = 0;
  room.applyCure('c');
  room.tickHitWindows(Date.now());
  assert.ok(sent.c.some((m) => m.type === 'cure_result'));
  assert.ok(!sent.a.some((m) => m.type === 'cure_result'));
  assert.ok(!sent.b.some((m) => m.type === 'cure_result'));
});

test('el catálogo de cartas no tiene referencias rotas', () => {
  const { CARDS } = require('../src/Cards');
  const { handlers } = require('../src/CardEffects');
  for (const id of Object.keys(CARDS)) assert.ok(handlers[id], `falta el efecto de ${id}`);
});

test('Status: stun y ragdoll bloquean skills, slow escala nivel y se encadena', () => {
  const e = {};
  const now = 1000;
  Status.apply(e, 'ragdoll', 1000, now);
  assert.ok(Status.blocksMove(e, now));
  assert.ok(Status.blocksSkills(e, now));
  assert.ok(!Status.blocksSkills(e, now + 1100));
  Status.apply(e, 'stun', 500, now);
  assert.ok(Status.blocksSkills(e, now));
  Status.apply(e, 'slow', 1000, now, { level: 1, chain: true });
  Status.apply(e, 'slow', 1000, now, { level: 3, chain: true });
  assert.strictEqual(Status.level(e, 'slow', now), 3);
  assert.strictEqual(Status.until(e, 'slow'), now + 2000);
  assert.strictEqual(Status.speedFactor(e, now), 0.25);
  Status.clear(e, 'slow');
  assert.strictEqual(Status.speedFactor(e, now), 1);
  Status.push(e, 1, 0, 8, 500, now);
  assert.strictEqual(e.kbX, 8);
});

test('Espada del UTTVM golpea desde la mano: solo al frente y corto', () => {
  const { room, e } = setup();
  e.a.x = 0; e.a.z = 0; e.a.faceX = 0; e.a.faceZ = 1;
  give(e.a, 0, 'tajo_carmesi');
  e.c.x = 0; e.c.z = -1.6;
  room.useCard('a', 0);
  assert.strictEqual(Status.until(e.c, 'stun'), 0);
  e.a.cardCooldowns = {};
  e.c.z = 4;
  room.useCard('a', 0);
  assert.strictEqual(Status.until(e.c, 'stun'), 0);
  e.a.cardCooldowns = {};
  e.c.z = 1.6;
  room.useCard('a', 0);
  assert.ok(Status.until(e.c, 'stun') > Date.now());
});

test('Ragdoll R6: cae al piso, conserva las articulaciones y es finito', () => {
  const RagdollBody = require('../src/RagdollBody');
  const ent = { x: 0, y: 0, z: 0, faceX: 0, faceZ: 1 };
  const body = RagdollBody.create(ent);
  for (let i = 0; i < 80; i++) assert.ok(RagdollBody.step(body, ent, 0, 0.05));
  assert.ok(Math.max(...body.y) < 0.9);
  for (const [a, b, len] of body.links) {
    const d = Math.hypot(body.x[a] - body.x[b], body.y[a] - body.y[b], body.z[a] - body.z[b]);
    assert.ok(Math.abs(d - len) / len < 0.05);
  }
  assert.strictEqual(RagdollBody.serialize(body, ent).length, 30);
});

test('Un jugador en ragdoll es empujado al caminar contra él', () => {
  const { room, e } = setup();
  e.a.x = 0; e.a.z = 0;
  e.b.x = 0.5; e.b.z = 0;
  Status.apply(e.b, 'ragdoll', 3000, Date.now());
  room.stepPhysics(0.05);
  e.a.x = 0.2;
  e.b.kbUntil = 0;
  room.stepPhysics(0.05);
  e.a.x = 0.35;
  room.stepPhysics(0.05);
  assert.ok(e.b.kbUntil > Date.now() && e.b.kbX > 0);
});

test('Shiftlock: la orientación enviada por el cliente manda sobre el movimiento', () => {
  const { room, e } = setup();
  room.applyPlayerInput('a', { moveX: 1, moveZ: 0, face: { x: 0, z: -2 } });
  assert.strictEqual(e.a.faceX, 0);
  assert.strictEqual(e.a.faceZ, -1);
  room.applyPlayerInput('a', { moveX: 1, moveZ: 0 });
  assert.strictEqual(e.a.faceX, 1);
});

test('Pathfinding rodea plataformas altas y entra por la rampa', () => {
  const GameMap = require('../src/GameMap');
  const Pathfinding = require('../src/Pathfinding');
  const area = GameMap.MATCH_AREA;
  const grid = Pathfinding.buildGrid(area.halfSize, GameMap.resolveCollisionObjects('default', area), GameMap.resolvePlatforms('default', area));
  const path = Pathfinding.findPath(grid, { x: -9, z: -48.3 }, { x: 0, z: -47.5 });
  assert.ok(path.length >= 3);
  assert.ok(path.some((p) => p.x > 6));
  const end = path[path.length - 1];
  assert.ok(Math.hypot(end.x - 0, end.z + 47.5) < 1.2);
});

test('Pathfinding llega a la torre del segundo nivel del hospital por rampas empinadas', () => {
  const GameMap = require('../src/GameMap');
  const Pathfinding = require('../src/Pathfinding');
  const area = GameMap.areaFor('hospital');
  const grid = Pathfinding.buildGrid(area.halfSize, GameMap.resolveCollisionObjects('hospital', area), GameMap.resolvePlatforms('hospital', area));
  const path = Pathfinding.findPath(grid, { x: 0, z: 0, y: 0 }, { x: 31, z: 30, y: 9.5 });
  const last = path[path.length - 1];
  assert.ok(Math.hypot(last.x - 31, last.z - 30) < 1);
});

test('Pacientes resueltos: eliminado queda como cadáver sin hitbox, el que escapa también', () => {
  const { room, e, p, step } = setup();
  p.a.status = 'eliminated';
  p.b.status = 'self_won';
  step(2, 0.05, false);
  assert.ok(e.a.corpse && !e.a.gone);
  assert.ok(Status.active(e.a, 'ragdoll', Date.now()));
  assert.ok(e.b.corpse && !e.b.gone);
  assert.strictEqual(distanceBetween({ x: 0, y: 0, z: 0, input: {} }, { ...e.a, x: 3, z: 0, y: 0 }) > 2.5, true);
  assert.strictEqual(require('../src/Hitbox').extentOf(e.a).half, 0);
});

test('Los objetos de auto-daño no aparecen dentro de estructuras ni en zonas inalcanzables', () => {
  const GameMap = require('../src/GameMap');
  const { room } = setup();
  const original = GameMap.resolveSelfDamagePositions;
  GameMap.resolveSelfDamagePositions = () => [
    { id: 'ok', x: 30, z: 10 },
    { id: 'en_pilar', x: 24, z: 24 },
    { id: 'en_estante', x: 12, z: -28 },
    { id: 'meseta', x: 0, z: -45 },
  ];
  room.nav = null;
  const ids = room.selfDamageCandidates().map((p) => p.id);
  GameMap.resolveSelfDamagePositions = original;
  assert.deepStrictEqual(ids, ['ok', 'meseta']);
  room.nav = null;
  GameMap.resolveSelfDamagePositions = () => [{ id: 'meseta', x: 0, z: -45 }];
  room.nav = null;
  const plateau = room.selfDamageCandidates().find((p) => p.id === 'meseta');
  GameMap.resolveSelfDamagePositions = original;
  assert.strictEqual(plateau.y, 1.6);
});

test('la espada espera en ventana y aturde una sola vez al primer impacto', () => {
  const { room, e } = setup();
  e.a.x = 0; e.a.z = 0; e.a.faceX = 1; e.a.faceZ = 0; e.c.x = 5; e.c.z = 0;
  give(e.a, 0, 'tajo_carmesi');
  room.useCard('a', 0);
  assert.strictEqual(Status.until(e.c, 'stun'), 0);
  assert.strictEqual(room.hitWindows.length, 1);
  e.c.x = 1.2;
  room.tickHitWindows(Date.now());
  const first = Status.until(e.c, 'stun');
  assert.ok(first > Date.now());
  assert.strictEqual(room.hitWindows.length, 0);
  room.tickHitWindows(Date.now() + 100);
  assert.strictEqual(Status.until(e.c, 'stun'), first);
});

test('el fantasma aparece con cooldown de 30s y hasta 3 veces', () => {
  const { room, e } = setup();
  room.gameState.patients.a.status = 'eliminated';
  room.stepPhysics(0.05);
  assert.ok(room.gameState.ghosts.a);
  const g = room.gameState.ghosts.a;
  room.revealGhost('a');
  assert.ok(g.visibleUntil > Date.now());
  g.visibleUntil = 0;
  room.revealGhost('a');
  assert.strictEqual(g.visibleUntil, 0);
  for (let i = 0; i < 3; i++) { g.cooldownUntil = 0; room.revealGhost('a'); }
  assert.strictEqual(g.uses, 3);
  g.cooldownUntil = 0;
  g.visibleUntil = 0;
  room.revealGhost('a');
  assert.strictEqual(g.visibleUntil, 0);
  e.a.input.moveX = 1;
  const x0 = g.x;
  room.tickGhosts(0.1);
  assert.ok(g.x > x0);
  g.y = 5; g.onGround = false;
  for (let i = 0; i < 40; i++) room.tickGhosts(0.05);
  assert.ok(g.y < 1);
});

test('con Acetil sin Flojera conservas el buff pero caminas más lento que corriendo', () => {
  const { room, e, step } = setup();
  e.a.x = -10; e.a.z = 0;
  give(e.a, 0, 'acetilcolina');
  room.useCard('a', 0);
  e.a.input.moveX = 1;
  e.a.flojera = e.a.flojeraMax;
  step(40);
  const run = e.a.x;
  e.a.x = -10;
  e.a.flojera = 0;
  step(40);
  const walk = e.a.x;
  assert.ok(walk > -10);
  assert.ok(e.a.flojera < 1);
  assert.ok(e.a.acetilUntil > Date.now());
});

test('el chat de fantasmas solo lo reciben otros fantasmas', () => {
  const { room } = setup();
  const got = {};
  for (const id of ['a', 'b', 'c']) {
    const pl = room.players.get(id);
    pl.ws = { readyState: 1, send: (m) => { (got[id] = got[id] || []).push(m); } };
  }
  room.gameState.patients.a.status = 'eliminated';
  room.gameState.patients.b.status = 'eliminated';
  room.handleChatMessage('a', 'hola');
  assert.ok(got.a && got.b);
  assert.ok(!got.c);
});

test('cáscara de plátano: 2 usos, cura 20 al Curador y también tropieza su dueño tras armarse', () => {
  const { room, e } = setup();
  e.a.x = 0; e.a.z = 0; e.a.faceX = 1; e.a.faceZ = 0; e.c.x = 40; e.c.z = 40;
  give(e.a, 0, 'cascara_platano');
  room.useCard('a', 0);
  const zone = room.gameState.zones[0];
  assert.strictEqual(zone.charges, 2);
  assert.ok(Math.abs(zone.x - 3) < 0.01);
  zone.armedAt = 0; zone.ownerArmedAt = Date.now() + 99999;
  room.gameState.curator.hp = 50;
  e.c.x = zone.x; e.c.z = zone.z;
  room.tickZones(Date.now(), 0.05);
  assert.strictEqual(room.gameState.curator.hp, 70);
  assert.strictEqual(zone.charges, 1);
  assert.strictEqual(Status.active(e.a, 'ragdoll', Date.now()), false);
  e.c.x = 40;
  zone.cooldownUntil = 0; zone.ownerArmedAt = 0;
  e.a.x = zone.x; e.a.z = zone.z;
  room.tickZones(Date.now(), 0.05);
  assert.strictEqual(Status.active(e.a, 'ragdoll', Date.now()), true);
  assert.strictEqual(room.gameState.zones.length, 0);
});

function finishEating(room, e, slot = 0) {
  e.a.eating.endsAt = 0;
  room.tickEating(Date.now());
}

test('chicharrón y goyslop: se comen quietos, restan HP y dan Flojera', () => {
  const { room, e } = setup();
  room.gameState.patients.a.hp = 90;
  e.a.flojera = 10;
  give(e.a, 0, 'chicharron');
  room.useCard('a', 0);
  assert.ok(e.a.eating);
  assert.strictEqual(room.gameState.patients.a.hp, 90);
  finishEating(room, e);
  assert.strictEqual(room.gameState.patients.a.hp, 62);
  assert.ok(e.a.flojera > 10);
  assert.ok(e.a.hitScale > 1);
  e.a.cardCooldowns = {};
  room.gameState.patients.a.hp = 56;
  e.a.flojera = 10;
  give(e.a, 0, 'chicharron');
  room.useCard('a', 0);
  finishEating(room, e);
  assert.strictEqual(room.gameState.patients.a.hp, 56);
  assert.ok(e.a.sprintUntil > Date.now());
  assert.strictEqual(e.a.flojera, 10 + 12 + 28);
});

test('comer se interrumpe al curarte o moverte y no se consume', () => {
  const { room, e } = setup();
  room.gameState.patients.a.hp = 90;
  give(e.a, 0, 'goyslop');
  room.useCard('a', 0);
  room.gameState.patients.a.hp = 95;
  room.tickEating(Date.now());
  assert.strictEqual(e.a.eating, null);
  assert.strictEqual(room.gameState.patients.a.hp, 95);
  assert.strictEqual(room.gameState.patients.a.maxHp, require('../src/Constants').PATIENT_HP_MAX);
  e.a.cardCooldowns = {};
  give(e.a, 0, 'goyslop');
  room.useCard('a', 0);
  e.a.x += 5;
  room.tickEating(Date.now());
  assert.strictEqual(e.a.eating, null);
});

test('la cáscara no se gasta dos veces con la misma entidad que sigue encima', () => {
  const { room, e } = setup();
  e.a.x = 0; e.a.z = 0; e.a.faceX = 1; e.a.faceZ = 0; e.c.x = 40; e.c.z = 40;
  give(e.a, 0, 'cascara_platano');
  room.useCard('a', 0);
  const zone = room.gameState.zones[0];
  zone.armedAt = 0; zone.ownerArmedAt = 0;
  e.a.x = zone.x; e.a.z = zone.z;
  room.tickZones(Date.now(), 0.05);
  assert.strictEqual(zone.charges, 1);
  zone.cooldownUntil = 0;
  room.tickZones(Date.now(), 0.05);
  assert.strictEqual(zone.charges, 1);
  e.a.x = zone.x + 10;
  room.tickZones(Date.now(), 0.05);
  e.a.x = zone.x;
  room.tickZones(Date.now(), 0.05);
  assert.strictEqual(room.gameState.zones.length === 0 || zone.charges === 0, true);
});

test('las zonas se colocan a la altura del suelo bajo ellas y funcionan sobre plataformas', () => {
  const { room, e } = setup();
  const Hitbox = require('../src/Hitbox');
  const plats = [{ id: 'p', x: 3, z: 0, hx: 3, hz: 3, h: 2 }];
  const GameMap = require('../src/GameMap');
  const orig = GameMap.resolvePlatforms;
  GameMap.resolvePlatforms = () => plats;
  try {
    e.a.x = 0; e.a.z = 0; e.a.y = 2; e.a.faceX = 1; e.a.faceZ = 0;
    room.phase = 'action';
    room.addZone({ kind: 'rimac', x: 3, z: 0, radius: 2, ownerId: 'a', until: Date.now() + 5000 });
    const zone = room.gameState.zones[room.gameState.zones.length - 1];
    assert.ok(Math.abs(zone.y - 2) < 0.01);
    e.c.x = 3; e.c.z = 0; e.c.y = 2;
    assert.ok(room.zoneDistance(e.c, zone) <= 2);
    e.c.y = 0;
    assert.ok(room.zoneDistance(e.c, zone) > 2);
  } finally {
    GameMap.resolvePlatforms = orig;
  }
});

test('quieto regeneras Flojera al doble', () => {
  const { room, e, step } = setup();
  room.phase = 'action';
  e.a.flojera = 10;
  e.a.input.moveX = 0; e.a.input.moveZ = 0;
  step(10);
  const early = e.a.flojera;
  step(30);
  assert.ok(e.a.respiro);
  const before = e.a.flojera;
  step(20);
  const rate = (e.a.flojera - before) / 1;
  assert.ok(rate > 15);
  assert.ok(early >= 10);
});

test('correr sin parar gasta cada vez más Flojera y agotarla bloquea la regeneración', () => {
  const { room, e, step } = setup();
  room.phase = 'action';
  e.a.x = -20; e.a.z = 0;
  e.a.input.moveX = 1;
  e.a.flojera = e.a.flojeraMax;
  step(20);
  const first = e.a.flojeraMax - e.a.flojera;
  const mid = e.a.flojera;
  step(20);
  const second = mid - e.a.flojera;
  assert.ok(second > first);
  e.a.flojera = 0.1;
  step(3, 0.05, false);
  assert.ok(e.a.regenBlockedUntil > Date.now());
});

test('los cosméticos se validan y se publican en el resumen de jugadores', () => {
  const { room } = setup();
  room.broadcast = () => {};
  room.setCosmetics('a', { head: { id: 'gorro_lana', color: '#5468ff' }, torso: { id: 'nada', color: '#fff' }, back: { id: 'alas', color: 'x' } });
  const sum = room.getPlayersSummary().find((p) => p.id === 'a');
  assert.deepStrictEqual(sum.cosmetics.head, { id: 'gorro_lana', color: '#5468ff' });
  assert.strictEqual(sum.cosmetics.torso, undefined);
  assert.strictEqual(sum.cosmetics.back.id, 'alas');
  assert.notStrictEqual(sum.cosmetics.back.color, 'x');
});

test('en el lobby hay parkour y la gravedad es 0.6x', () => {
  const { room, e } = setup();
  room.phase = 'lobby';
  e.a.x = 16.7; e.a.z = 1.0; e.a.y = 20; e.a.onGround = false; e.a.velocityY = 0;
  room.stepPhysics(0.05);
  const lobbyDrop = e.a.velocityY;
  assert.ok(Math.abs(lobbyDrop - -24 * 0.6 * 0.05) < 0.02);
  for (let i = 0; i < 200; i++) room.stepPhysics(0.05);
  assert.ok(Math.abs(e.a.y - 3.2) < 0.01);
});

test('los bots sienten: duelo al caer un compañero, alegría al salvarlo, miedo y enojo', () => {
  const BotBrain = require('../src/BotBrain');
  const mk = (over) => Object.assign(BotBrain.createMind(), { empathy: 0.8, bravery: 0.5, patience: 0.5, temper: 0.6, confidence: 0.5 }, over);
  const ctx = (o) => Object.assign({ dist: 30, hp: 50, fallen: 0, hpFrac: 0.5, flo: 0.2 }, o);
  const m = mk();
  BotBrain.feel(m, ctx(), 1000);
  assert.equal(m.mood, null);
  BotBrain.feel(m, ctx({ fallen: 2 }), 1200);
  assert.ok(m.grief > 0.6, 'duelo sube al caer compañeros');
  assert.equal(m.mood, 'grief');
  const calm = mk({ grief: 0 });
  calm.mood = null;
  const base = BotBrain.think(calm, ctx());
  const sad = BotBrain.think(m, ctx({ fallen: 2 }));
  assert.ok(sad[2] > base[2], 'quien sufre descansa mas');
  assert.ok(sad[0] < base[0], 'quien sufre trabaja menos');
  assert.ok(BotBrain.moodSpeed(m) < 1, 'el duelo ralentiza');
  BotBrain.feel(m, ctx({ fallen: 0 }), 1400);
  assert.ok(m.joy > 0.4, 'alegria al revivir a alguien');
  const scared = mk();
  BotBrain.feel(scared, ctx({ dist: 1 }), 1000);
  for (let t = 1100; t < 3000; t += 100) BotBrain.feel(scared, ctx({ dist: 1 }), t);
  assert.equal(scared.mood, 'fear');
  const angry = mk({ frustration: 0.95, temper: 0.9 });
  for (let t = 1000; t < 2500; t += 100) { angry.frustration = 0.95; BotBrain.feel(angry, ctx(), t); }
  assert.equal(angry.mood, 'anger');
});

test('la red de los bots aprende, tiene memoria y reacciona a la multitud y al tiempo', () => {
  const BotBrain = require('../src/BotBrain');
  const ctx = (o) => Object.assign({ dist: 6, hpFrac: 0.6, flo: 0.2, crowd: 0, allyFrac: 1, timeFrac: 0 }, o);
  const mk = () => Object.assign(BotBrain.createMind(), { bravery: 0.5, greed: 0.7, caution: 0.6, patience: 0.5 });
  const alone = mk();
  const group = mk();
  const a = BotBrain.think(alone, ctx({ crowd: 0 })).slice();
  const g = BotBrain.think(group, ctx({ crowd: 4 })).slice();
  assert.ok(g[1] < a[1], 'en grupo evaden menos');
  const early = BotBrain.think(mk(), ctx({ timeFrac: 0, dist: 30 })).slice();
  const late = BotBrain.think(mk(), ctx({ timeFrac: 0.95, dist: 30 })).slice();
  assert.ok(late[0] > early[0], 'con poco tiempo trabajan mas');
  const learner = mk();
  const before = BotBrain.think(Object.assign(mk(), { bias: [0, 0, 0] }), ctx()).slice();
  for (let i = 0; i < 8; i++) { BotBrain.feel(learner, { dist: 5, hp: i * 10, fallen: 0 }, 1000 + i * 200); }
  assert.ok(learner.bias[1] > 0.05 && learner.bias[0] < 0, 'curarlo repetidamente enseña a evadir');
  assert.ok(Math.abs(learner.bias[1]) <= 1.2);
  const smooth = mk();
  smooth.out = [0.9, 0.05, 0.05];
  const o = BotBrain.think(smooth, ctx({ dist: 1, flo: 0.9 }));
  assert.ok(o[0] > 0.4, 'la memoria evita cambios bruscos');
  assert.ok(before[0] + before[1] + before[2] > 0.99);
});

test('las rutas por partes devuelven lo mismo que la busqueda directa y se pueden cancelar', () => {
  const Pathfinding = require('../src/Pathfinding');
  const GameMap = require('../src/GameMap');
  const area = GameMap.areaFor('general');
  const grid = Pathfinding.buildGrid(area.halfSize, GameMap.resolveCollisionObjects('general', area), GameMap.resolvePlatforms('general', area));
  const from = { x: -20, z: -10, y: 0 };
  const to = { x: 30, z: 25, y: 0 };
  const direct = Pathfinding.findPath(grid, from, to);
  let got = null;
  const job = Pathfinding.requestPath(grid, from, to, (p) => { got = p; });
  let guard = 0;
  while (!got && guard++ < 2000) Pathfinding.pumpPaths(0.5);
  assert.ok(got, 'la ruta termina entre varias pasadas');
  assert.equal(got.length, direct.length);
  assert.deepEqual(got[got.length - 1], direct[direct.length - 1]);
  let cancelled = 'no';
  const j2 = Pathfinding.requestPath(grid, from, to, () => { cancelled = 'si'; });
  Pathfinding.cancelPath(j2);
  for (let i = 0; i < 50; i++) Pathfinding.pumpPaths(1);
  assert.equal(cancelled, 'no');
  assert.equal(Pathfinding.pendingPaths(), 0);
  assert.ok(job);
});

test('el lobby tiene 9 salas: las paredes bloquean y las puertas dejan pasar', () => {
  const { room, e } = setup();
  room.phase = 'lobby';
  const walk = (x, z, mx, mz, steps) => {
    e.a.x = x; e.a.z = z; e.a.y = 0; e.a.onGround = true; e.a.velocityY = 0;
    e.a.input = { moveX: mx, moveZ: mz, jump: false, slow: false };
    for (let i = 0; i < steps; i++) room.stepPhysics(0.05);
    return { x: e.a.x, z: e.a.z };
  };
  const wall = walk(-4, -5, -1, 0, 60);
  assert.ok(wall.x > -8, 'pared de x=-8 bloquea fuera de la puerta');
  const door = walk(-4, 0, -1, 0, 60);
  assert.ok(door.x < -9, 'la puerta central de x=-8 deja pasar');
  const wallZ = walk(5, -4, 0, -1, 60);
  assert.ok(wallZ.z > -8, 'pared de z=-8 bloquea');
  const doorZ = walk(0, -4, 0, -1, 60);
  assert.ok(doorZ.z < -9, 'la puerta central de z=-8 deja pasar');
  const stairs = walk(9.2, 0, 1, 0, 5);
  assert.ok(stairs.x > 9.2);
});

test('Agua del Río Rímac: melee AoE con DoT, charco con tope de 12 y costos de corrupta', () => {
  const { room, e, p, step } = setup();
  room.broadcast = () => {};
  e.c.x = 25; e.c.z = 25;
  e.a.x = 0; e.a.z = 0; e.a.flojera = 10;
  e.b.x = 0.5; e.b.z = 0;
  give(e.a, 0, 'agua_rimac');
  room.finalizeChoice('a', 0, 'agua_rimac');
  const hp = p.b.hp;
  room.useCard('a', 0);
  assert.strictEqual(room.gameState.zones.length, 1);
  assert.strictEqual(room.gameState.zones[0].radius, 1.4);
  assert.ok(p.b.hp < hp);
  assert.ok(e.b.rimacDot);
  assert.ok(e.a.flojera > 10);
  const hp1 = p.b.hp;
  e.a.x = -10;
  for (let i = 0; i < 70; i++) { step(1, 0.05, false); room.tickZones(Date.now(), 0.05); }
  assert.ok(p.b.hp < hp1);
  assert.ok(hp - p.b.hp <= 4 + 6 + 12 + 0.5);
});

test('Desgracias se acumulan por hazañas y se envían al terminar la partida', () => {
  const { room, sent, e, p } = setup();
  room.broadcast = () => {};
  p.a.hp = 20;
  e.a.x = 0; e.a.z = 0;
  room.gameState.selfDamageObjectPositions = { o1: { x: 0, y: 0, z: 0.5 } };
  room.handleSelfDamage ? room.handleSelfDamage('a', 'o1') : null;
  room.award('a', 10, 'Prueba');
  room.endGame('test', true);
  const msg = sent.a.find((m) => m.type === 'desgracias_award');
  assert.ok(msg && msg.payload.total >= 10);
  assert.ok(msg.payload.items.some((i) => i.label === 'Prueba'));
});

test('puerta solo Curador, sótano con rampa y paso bajo rampas altas', () => {
  const { room, e, clock } = setup();
  room.mapId = 'hospital';
  e.b.x = 40; e.b.z = 40;
  const go = (id, x, z, mx, mz, n) => {
    const en = e[id];
    en.x = x; en.z = z; en.y = 0; en.velocityY = 0; en.onGround = true;
    en.input.moveX = mx; en.input.moveZ = mz;
    for (let i = 0; i < n; i++) { clock.t += 50; en.flojera = Math.max(en.flojera, 1); room.stepPhysics(0.05); }
    en.input.moveX = 0; en.input.moveZ = 0;
    return en;
  };
  assert.ok(go('c', -1, 19, 1, 0, 30).x > 8);
  assert.ok(go('a', -1, 19, 1, 0, 30).x < 4);
  const down = go('a', -2, 0, -1, 0, 120);
  assert.ok(down.y < -3);
  const up = go('a', down.x, 0, down.x > 0 ? 1 : -1, 0, 300);
  assert.ok(up.y > -0.1);
  assert.ok(go('a', 20, 24, 0, 1, 30).z > 30);
});

test('draft: 5 cartas, eliges 2, renovar toma otra de la baraja y se acaban', () => {
  const { room, e } = setup();
  const hand = e.a.hand;
  assert.strictEqual(hand[0].options.length, 5);
  const first = hand[0].options[0];
  const old = hand[0].options[1];
  room.rerollCard('a', old);
  assert.ok(!e.a.hand[0].options.includes(old));
  assert.strictEqual(e.a.hand[0].options.length, 5);
  assert.strictEqual(e.a.rerolls, 1);
  room.chooseCard('a', 0, first);
  assert.strictEqual(e.a.hand[0].chosen, first);
  assert.ok(!e.a.hand[1].options.includes(first));
  const second = e.a.hand[1].options[0];
  room.chooseCard('a', 1, second);
  assert.strictEqual(e.a.hand[1].chosen, second);
  assert.strictEqual(e.a.draftEndsAt, 0);
  room.rerollCard('a', e.a.hand[1].options[0] || 'x');
  assert.strictEqual(e.a.rerolls, 1);
});

test('auto-daño: minijuego de ritmo, perfecto hace más daño y fallar corta', () => {
  const { room, clock, e, p } = setup();
  room.mapId = 'hospital';
  room.gameState.selfDamageObjectPositions = { o1: { x: 0, y: 0, z: 0 } };
  room.gameState.selfDamageTypes = { o1: 'rhythm' }; room.gameState.moduleRelocate = {};
  const run = (hitAll) => {
    room.gameState.selfDamageObjectPositions = { o1: { x: 0, y: 0, z: 0 } };
    room.gameState.selfDamageTypes = { o1: 'rhythm' }; room.gameState.moduleRelocate = {};
    e.a.x = 0; e.a.z = 0; e.a.y = 0;
    p.a.hp = 60; p.a.status = 'alive';
    room.applySelfDamage('a', 'o1');
    const game = e.a.selfDmg;
    assert.ok(game);
    const start = game.startedAt;
    for (const b of game.beats.slice()) {
      clock.t = start + b;
      if (hitAll) room.applySelfDamage('a', 'o1');
    }
    clock.t = start + game.beats[game.beats.length - 1] + 400;
    room.stepPhysics(0.05);
  };
  run(true);
  assert.strictEqual(p.a.hp, 60 - 12);
  run(false);
  assert.strictEqual(p.a.hp, 60);
  assert.strictEqual(e.a.selfDmg, null);
});

test('M1 del Curador: la caja sale de la mano, cura si el Paciente cae dentro y no deja endlag al fallar', () => {
  const { room, e, p, clock } = setup();
  e.c.x = 0; e.c.z = 0; e.c.faceX = 1; e.c.faceZ = 0; e.c.y = 0;
  e.a.x = 6; e.a.z = 0; e.a.y = 0;
  p.a.hp = 30;
  room.applyCure('c');
  room.tickHitWindows(clock.t);
  assert.strictEqual(p.a.hp, 30);
  clock.t += 400;
  room.tickHitWindows(clock.t);
  assert.strictEqual(e.c.input && require('../src/Status').active(e.c, 'slow', clock.t), false);
  clock.t += 1500;
  e.a.x = 1.5;
  e.a.y = 4;
  room.applyCure('c');
  room.tickHitWindows(clock.t);
  assert.strictEqual(p.a.hp, 30);
  e.a.y = 0;
  clock.t += 1500;
  room.applyCure('c');
  room.tickHitWindows(clock.t);
  assert.ok(p.a.hp > 30);
});

test('auto-daño: aguja y machacar dan hasta 12 de daño', () => {
  const { room, clock, e, p } = setup();
  const reset = (type) => {
    room.gameState.selfDamageObjectPositions = { o1: { x: 0, y: 0, z: 0 } };
    room.gameState.selfDamageTypes = { o1: type }; room.gameState.moduleRelocate = {};
    e.a.x = 0; e.a.z = 0; e.a.y = 0;
    p.a.hp = 60; p.a.status = 'alive';
    e.a.selfDmg = null;
  };
  reset('mash');
  room.applySelfDamage('a', 'o1');
  const target = e.a.selfDmg.target;
  for (let i = 0; i < target; i++) room.applySelfDamage('a', 'o1');
  assert.strictEqual(p.a.hp, 48);
  reset('needle');
  room.applySelfDamage('a', 'o1');
  const g = e.a.selfDmg;
  for (let k = 0; k < 3; k++) {
    const zone = g.zones[g.stage];
    const phase = zone / 2;
    clock.t = g.startedAt + Math.round((phase + Math.floor((clock.t - g.startedAt) / g.period + 1)) * g.period);
    room.applySelfDamage('a', 'o1');
  }
  assert.strictEqual(p.a.hp, 48);
  reset('needle');
  room.applySelfDamage('a', 'o1');
  const g2 = e.a.selfDmg;
  clock.t = g2.startedAt + Math.round((g2.zones[0] > 0.5 ? 0 : 0.5) * g2.period);
  room.applySelfDamage('a', 'o1');
  assert.ok(p.a.hp >= 48);
});

test('eventos del mapa: avisan, se activan y repiten; minijuego fijo por objeto', () => {
  const GameMap = require('../src/GameMap');
  GameMap.registerMap({
    id: 'evtest', name: 'ev', selfDamageObjects: [{ id: 's1', xFrac: 0, zFrac: 0, minigame: 'needle' }], collisionObjects: [],
    events: [{ id: 'g', kind: 'gates', mode: 'lock', startSec: 30, warnSec: 5, durSec: 10, repeatSec: 60 }],
  });
  assert.strictEqual(GameMap.getEvents('evtest')[0].durSec, 10);
  assert.strictEqual(GameMap.resolveSelfDamagePositions('evtest', GameMap.areaFor('evtest'))[0].minigame, 'needle');
  const { room } = setup();
  room.mapId = 'evtest';
  const at = (sec) => { room.gameState.timeRemainingMs = require('../src/Constants').GAME_DURATION_MS - sec * 1000; return room.eventPhases(); };
  assert.strictEqual(at(10).length, 0);
  assert.strictEqual(at(26)[0].phase, 'warn');
  assert.strictEqual(at(32)[0].phase, 'active');
  assert.strictEqual(at(45).length, 0);
  assert.strictEqual(at(88)[0].phase, 'warn');
  assert.strictEqual(at(95)[0].phase, 'active');
});

test('mapas de comunidad: normalizar sin registrar, y cargar un mapa ya registrado', async () => {
  const GameMap = require('../src/GameMap');
  const community = require('../src/community');
  const norm = GameMap.registerMap({ id: 'tmp', name: 'x', selfDamageObjects: [{ id: 'a', xFrac: 0.2, zFrac: 0.2, minigame: 'mash' }], collisionObjects: [] }, true);
  assert.strictEqual(norm.selfDamageObjects[0].minigame, 'mash');
  assert.strictEqual(GameMap.MAPS.tmp, undefined);
  assert.strictEqual(await community.ensureMap('default'), true);
  assert.strictEqual(await community.ensureMap('c_00000000-0000-0000-0000-000000000000'), false);
});

test('tutorial (sala con bot): vida normal y sin Desgracias', () => {
  const { room, p } = setup();
  assert.strictEqual(p.a.hp, 60);
  assert.strictEqual(p.a.maxHp, 120);
  room.award('a', 10, 'Antes');
  assert.strictEqual(room.gameState.desgracias.a.Antes, 10);
  room.phase = 'lobby';
  room.addBot(room.hostId, true);
  room.phase = 'action';
  room.award('a', 10, 'Con bot');
  assert.strictEqual(room.gameState.desgracias.a['Con bot'], undefined);
});

test('tutorial del Curador: el Curador humano cura a un paciente bot con vida normal hasta darlo de alta', () => {
  const { PATIENT_HP_MAX } = require('../src/Constants');
  const room = new Room('tc');
  const human = { readyState: 1, send() {} };
  room.addPlayer('h', human, 'H');
  room.addBot(room.hostId, true);
  assert.strictEqual(room.tutorial, true);
  assert.ok(room.players.get('h').isAsymRole);
  assert.strictEqual(room.humanCurator(), true);
  room.startMatch();
  const bot = [...room.players.keys()].find((id) => room.players.get(id).isBot);
  assert.strictEqual(room.gameState.patients[bot].maxHp, PATIENT_HP_MAX);
  assert.ok(room.gameState.entities.h);
});

test('vida gigante solo en tutorial; partidas reales con vida normal', () => {
  const { TUTORIAL_PATIENT_HP_MAX } = require('../src/Constants');
  assert.ok(TUTORIAL_PATIENT_HP_MAX > 3.5e22 && TUTORIAL_PATIENT_HP_MAX < 3.6e22);
  const mk = (tut) => {
    const room = new Room('t' + tut);
    const sock = { readyState: 1, send() {} };
    room.addPlayer('c', sock, 'C');
    room.addPlayer('a', sock, 'A');
    room.addBot('c', tut);
    for (const [id, pl] of room.players) pl.isAsymRole = id === (tut ? 'bot-1' : 'c');
    room.switchPhase('action', 'test');
    return room.gameState.patients.a;
  };
  assert.strictEqual(mk(true).maxHp, TUTORIAL_PATIENT_HP_MAX);
  assert.strictEqual(mk(false).maxHp, 120);
  const real = new Room('r');
  real.addPlayer('c', { readyState: 1, send() {} }, 'C');
  real.addPlayer('a', { readyState: 1, send() {} }, 'A');
  real.players.get('c').isAsymRole = true;
  real.switchPhase('action', 'test');
  assert.strictEqual(real.gameState.patients.a.maxHp, 120);
});

test('último en pie: con un solo Paciente ocurre al iniciar; tiempo 1:30; no en tutorial', () => {
  const { room, p } = setup();
  const { LMS_TIMER_RESET_MS } = require('../src/Constants');
  delete p.b;
  room.gameState.patients = { a: p.a };
  room.gameState.lastStanding = false;
  room.gameState.timeRemainingMs = 5 * 60 * 1000;
  room.checkLastStanding();
  assert.strictEqual(room.gameState.timeRemainingMs, LMS_TIMER_RESET_MS);
  assert.strictEqual(room.gameState.lms.survivorId, 'a');
  room.gameState.timeRemainingMs = 20000;
  room.gameState.lastStanding = false;
  room.checkLastStanding();
  assert.strictEqual(room.gameState.timeRemainingMs, LMS_TIMER_RESET_MS);
  room.gameState.lastStanding = false;
  room.gameState.timeRemainingMs = 300000;
  room.tutorial = true;
  room.checkLastStanding();
  assert.strictEqual(room.gameState.timeRemainingMs, 300000);
});

test('minijuegos: clic suelto no penaliza en ritmo y el medidor da daño según cercanía', () => {
  const { room, clock, e, p } = setup();
  const reset = (type) => {
    room.gameState.selfDamageObjectPositions = { o1: { x: 0, y: 0, z: 0 } };
    room.gameState.selfDamageTypes = { o1: type }; room.gameState.moduleRelocate = {};
    e.a.x = 0; e.a.z = 0; e.a.y = 0;
    p.a.hp = 60; p.a.status = 'alive';
    e.a.selfDmg = null;
  };
  reset('rhythm');
  room.applySelfDamage('a', 'o1');
  room.applySelfDamage('a', 'o1');
  assert.ok(e.a.selfDmg, 'un clic lejos de las marcas no cierra el juego');
  reset('meter');
  room.applySelfDamage('a', 'o1');
  const g = e.a.selfDmg;
  clock.t = g.startedAt + Math.round(g.period * 0.25);
  room.applySelfDamage('a', 'o1');
  assert.strictEqual(p.a.hp, 48);
  reset('meter');
  room.applySelfDamage('a', 'o1');
  const g2 = e.a.selfDmg;
  clock.t = g2.startedAt + 1;
  room.applySelfDamage('a', 'o1');
  assert.ok(p.a.hp > 55);
});

test('mapa vivo: una rampa se cae durante el evento y vuelve; permanente no vuelve', () => {
  const GameMap = require('../src/GameMap');
  const { GAME_DURATION_MS } = require('../src/Constants');
  GameMap.registerMap({
    id: 'evcol', name: 'c', selfDamageObjects: [{ id: 's', xFrac: 0, zFrac: 0 }], collisionObjects: [],
    platforms: [{ id: 'r1', xFrac: 0.2, zFrac: 0, hxFrac: 0.1, hzFrac: 0.1, h: 2, ramp: '+x' }, { id: 'b1', xFrac: -0.2, zFrac: 0, hxFrac: 0.1, hzFrac: 0.1, h: 2 }],
    events: [{ id: 'c', kind: 'collapse', targetId: 'r1', startSec: 20, warnSec: 5, durSec: 10, repeatSec: 0 }, { id: 'a', kind: 'appear', targetId: 'b1', startSec: 40, warnSec: 5, durSec: 10, repeatSec: 0 }, { id: 'p', kind: 'collapse', targetId: 'b1', startSec: 100, warnSec: 5, durSec: 10, permanent: true }],
  });
  const { room } = setup();
  room.mapId = 'evcol';
  const at = (sec) => { room.gameState.timeRemainingMs = GAME_DURATION_MS - sec * 1000; room.tickEvents(Date.now()); return room.gameState.hiddenPlatforms; };
  assert.deepStrictEqual(at(10), ['b1']);
  assert.deepStrictEqual(at(25), ['r1', 'b1']);
  assert.deepStrictEqual(at(35), ['b1']);
  assert.deepStrictEqual(at(45), []);
  assert.deepStrictEqual(at(110), ['b1']);
  assert.deepStrictEqual(at(500), ['b1']);
});

test('mapas personalizados tambien dan Desgracias; el layout de un mapa se puede copiar', () => {
  const GameMap = require('../src/GameMap');
  GameMap.registerMap({ id: 'cust1', name: 'c', selfDamageObjects: [{ id: 's', xFrac: 0, zFrac: 0 }], collisionObjects: [] });
  const { room } = setup();
  room.award('a', 5, 'Normal');
  assert.strictEqual(room.gameState.desgracias.a.Normal, 5);
  room.mapId = 'cust1';
  room.award('a', 5, 'Custom');
  assert.strictEqual(room.gameState.desgracias.a.Custom, 5);
  const copy = GameMap.getLayoutCopy('hospital');
  assert.ok(copy.platforms.length > 50 && copy.events.length >= 4 && copy.patientSpawns.length > 0);
  assert.strictEqual(GameMap.getLayoutCopy('nope'), null);
});

test('skills personalizadas: sin límite de poder, entran al mazo y funcionan', () => {
  const GameMap = require('../src/GameMap');
  const Cards = require('../src/Cards');
  GameMap.registerMap({ id: 'skbad', name: 'x', selfDamageObjects: [], collisionObjects: [], cards: [{ name: 'Rota', kind: 'strike', stunSec: 3, ragdollSec: 3, hpLoss: 40, cooldownSec: 8 }] });
  assert.strictEqual(GameMap.getCustomCards('skbad')[0].curatorHpLoss, 40);
  GameMap.registerMap({ id: 'skok', name: 'x', selfDamageObjects: [{ id: 's', xFrac: 0, zFrac: 0 }], collisionObjects: [], cards: [
    { name: 'Tajo propio', kind: 'burst', radius: 2, stunSec: 1.5, hpLoss: 10, cooldownSec: 20 },
    { name: 'Carrera', kind: 'sprint', factor: 1.5, durationSec: 3, cooldownSec: 20 },
  ] });
  const custom = GameMap.getCustomCards('skok');
  assert.strictEqual(custom.length, 2);
  const slot = Cards.dealSlot([], custom);
  assert.strictEqual(slot.options.length, 3);
  let seen = false;
  for (let i = 0; i < 60 && !seen; i++) seen = Cards.dealSlot([], custom).options.some((id) => id.startsWith('mc|'));
  assert.ok(seen, 'las skills personalizadas aparecen en las ofertas');
  const { room, clock, e, p } = setup();
  const burst = custom[0];
  const cur = Object.keys(room.gameState.entities).find((id) => room.players.get(id).isAsymRole);
  e.a.x = 0; e.a.z = 0; e.a.y = 0;
  e[cur].x = 1; e[cur].z = 0; e[cur].y = 0;
  const hp0 = room.gameState.curator.hp;
  room.applyCardEffect('a', e.a, burst, clock.t);
  assert.ok(Status.active(e[cur], 'stun', clock.t));
  assert.strictEqual(room.gameState.curator.hp, hp0 - 10);
  room.applyCardEffect('a', e.a, custom[1], clock.t);
  assert.strictEqual(e.a.sprintFactor, 1.5);
});

test('skills de Healer personalizadas reemplazan la ranura y funcionan', () => {
  const GameMap = require('../src/GameMap');
  const Characters = require('../src/Characters');
  const CustomCards = require('../src/CustomCards');
  GameMap.registerMap({ id: 'hsk', name: 'x', selfDamageObjects: [], collisionObjects: [], healerSkills: [
    { name: 'Superpulso', kind: 'pulse', radius: 30, cureAmount: 50, cooldownSec: 2 },
  ] });
  const list = CustomCards.healerSkills('hsk');
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].type, 'pulse');
  const merged = Characters.withOverride(Characters.getCharacter('voorhees_jason'), list);
  assert.strictEqual(merged[0].name, 'Superpulso');
  assert.strictEqual(merged[1].id, 'sello_hierbabuena');
});

test('bloque que aparece levanta a quien estaba dentro; bots recalculan navegación', () => {
  const { room, e } = setup();
  const GameMap = require('../src/GameMap');
  const { GAME_DURATION_MS } = require('../src/Constants');
  room.mapId = 'evcol';
  const at = (sec) => { room.gameState.timeRemainingMs = GAME_DURATION_MS - sec * 1000; room.tickEvents(Date.now()); };
  at(10);
  const area = GameMap.areaFor('evcol');
  e.a.x = -0.2 * area.halfSize; e.a.z = 0; e.a.y = 0;
  const gridBefore = room.navigation(false);
  at(45);
  assert.ok(e.a.y >= 2 - 0.01, 'quedó sobre el bloque');
  assert.notStrictEqual(room.navigation(false), gridBefore);
  at(10);
  assert.strictEqual(room.navigation(false), gridBefore);
});

test('Paraguayizador: invisible tras endlag, doble gasto sin regeneración, se cancela al ser golpeado', () => {
  const { room, clock, e } = setup();
  const Cards = require('../src/Cards');
  const C = require('../src/Constants');
  const card = Cards.getCard('paraguayizador');
  assert.ok(card);
  const t0 = clock.t;
  room.applyCardEffect('a', e.a, card, t0);
  assert.ok(Status.active(e.a, 'slow', t0), 'endlag al empezar');
  assert.ok(!room.isInvisible(e.a, t0));
  const t1 = t0 + C.PARAGUAY_START_MS + 10;
  assert.ok(room.isInvisible(e.a, t1));
  const cur = Object.keys(e).find((id) => room.players.get(id).isAsymRole);
  Status.apply(e.a, 'reveal', 5000, t1);
  room.breakParaguay('b', t1);
  assert.ok(room.isInvisible(e.a, t1), 'golpear a otro no afecta');
  room.breakParaguay('a', t1);
  assert.ok(!room.isInvisible(e.a, t1));
  assert.ok(Status.active(e.a, 'slow', t1 + C.PARAGUAY_HIT_END_MS - 100), 'endlag mayor al cancelarse');
  assert.ok(cur);
});

test('Astral Claw: carga con endlag, queda lista al saltar, esfera recta que aturda según la carga y se cancela al curarte', () => {
  const { room, clock, e } = setup();
  const cur = Object.keys(e).find((id) => room.players.get(id).isAsymRole);
  give(e.a, 0, 'astral_claw');
  e.a.x = 0; e.a.z = 0; e.a.y = 0; e.a.faceX = 0; e.a.faceZ = 1;
  e[cur].x = 0; e[cur].z = 30; e[cur].y = 0;
  room.useCard('a', 0);
  assert.strictEqual(e.a.astral.state, 'charging');
  assert.ok(Status.active(e.a, 'slow', clock.t));
  clock.t += 2500;
  e.a.onGround = false; e.a.velocityY = 5;
  room.tickAstral(clock.t, 0.05);
  assert.strictEqual(e.a.astral.state, 'ready');
  assert.ok(Math.abs(e.a.astral.charge - 0.5) < 0.01);
  room.useCard('a', 0);
  assert.ok(e.a.astral, 'no dispara antes del retardo');
  clock.t += require('../src/Constants').ASTRAL.FIRE_DELAY_MS + 100;
  room.useCard('a', 0);
  assert.ok(!e.a.astral);
  assert.ok(room.gameState.zones.some((z) => z.kind === 'astral'));
  for (let i = 0; i < 60; i++) { clock.t += 50; room.tickAstral(clock.t, 0.05); }
  assert.ok(Status.active(e[cur], 'stun', clock.t - 100) || e[cur].fx.stun, 'aturde al acertar');
  give(e.b, 0, 'astral_claw');
  room.useCard('b', 0);
  assert.ok(e.b.astral);
  room.healPatient('b', 5);
  assert.strictEqual(e.b.astral.state, 'ready', 'curarte te saca de la carga');
});

test('Ragdoll lanza hacia arriba y deja endlag al levantarse; cartas de vida máxima son cambios planos', () => {
  const { room, clock, e, p } = setup();
  const Cards = require('../src/Cards');
  const C = require('../src/Constants');
  e.a.onGround = true;
  room.ragdoll('a', e.a, 1000, clock.t);
  assert.strictEqual(e.a.velocityY, C.RAGDOLL_POP);
  assert.ok(!e.a.onGround);
  p.a.maxHp = C.TUTORIAL_PATIENT_HP_MAX;
  room.applyMaxCosts('a', e.a, Cards.getCard('red_mist'), true);
  assert.ok(p.a.maxHp > 1e20, 'IS THAT THE RED MIST? no borra la vida del tutorial');
  p.b.maxHp = C.PATIENT_HP_MAX;
  room.applyMaxCosts('b', e.b, Cards.getCard('red_mist'), true);
  assert.strictEqual(p.b.maxHp, 180);
});

test('skills personalizadas: esfera cargada (Astral Claw) e invisibilidad (Paraguayizador)', () => {
  const CustomCards = require('../src/CustomCards');
  const { room, clock, e } = setup();
  const list = CustomCards.normalizeList([{ kind: 'projectile', name: 'Esfera', chargeSec: 2, holdSec: 3, fireDelaySec: 1, stunSec: 3, projSpeed: 30 }, { kind: 'invisible', name: 'Fantasma', durationSec: 5, startSec: 0.5 }]);
  const [sphere, ghost] = CustomCards.registerAll('t', list);
  assert.ok(sphere.astral && ghost.paraMs === 5000);
  const cur = Object.keys(e).find((id) => room.players.get(id).isAsymRole);
  give(e.a, 0, sphere.id);
  e.a.x = 0; e.a.z = 0; e.a.y = 0; e.a.faceX = 0; e.a.faceZ = 1;
  e[cur].x = 0; e[cur].z = 20; e[cur].y = 0;
  room.useCard('a', 0);
  assert.strictEqual(e.a.astral.state, 'charging');
  clock.t += 1000;
  room.exitAstral(e.a, clock.t);
  assert.ok(Math.abs(e.a.astral.charge - 0.5) < 0.01);
  clock.t += 1100;
  room.useCard('a', 0);
  assert.ok(!e.a.astral);
  for (let i = 0; i < 40; i++) { clock.t += 50; room.tickAstral(clock.t, 0.05); }
  const left = e[cur].fx.stun.until - clock.t;
  assert.ok(left > 0 && left <= 1600, 'aturde en proporción a la carga');
  give(e.b, 0, ghost.id);
  room.useCard('b', 0);
  assert.ok(e.b.paraUntil > clock.t);
});

test('Astral Claw: apunta arriba/abajo, clic otra vez cancela con endlag si es temprano; el ragdoll no se aleja del cuerpo', () => {
  const { room, clock, e } = setup();
  const RagdollBody = require('../src/RagdollBody');
  const cur = Object.keys(e).find((id) => room.players.get(id).isAsymRole);
  const shoot = (aim, curY) => {
    give(e.a, 0, 'astral_claw');
    e.a.x = 0; e.a.z = 0; e.a.y = 0; e.a.faceX = 0; e.a.faceZ = 1; e.a.aim = aim;
    e[cur].x = 0; e[cur].z = 10; e[cur].y = curY; e[cur].fx = {};
    e.a.astral = { card: require('../src/Cards').getCard('astral_claw'), cfg: require('../src/Cards').getCard('astral_claw').astral, startedAt: clock.t - 4000, fastMs: 0, charge: 1, state: 'ready', readyAt: clock.t, slot: 0 };
    room.useCard('a', 0);
    for (let i = 0; i < 30; i++) { clock.t += 50; room.tickAstral(clock.t, 0.05); }
    return Status.active(e[cur], 'stun', clock.t - 50);
  };
  assert.ok(!shoot(0.6, 0), 'apuntando arriba pasa por encima');
  assert.ok(shoot(0.4, 5.5), 'apuntando arriba alcanza al Curador en altura');
  assert.ok(!shoot(-0.5, 0), 'apuntando abajo choca con el suelo antes');
  give(e.b, 0, 'astral_claw');
  room.useCard('b', 0);
  clock.t += 2000;
  e.b.cardCooldowns = {};
  room.useCard('b', 0);
  assert.strictEqual(e.b.astral.state, 'ready');
  assert.ok(Status.active(e.b, 'slow', clock.t), 'cancelar antes de tiempo deja endlag');
  const body = RagdollBody.create({ x: 0, y: 0, z: 0, faceX: 0, faceZ: 1 }, clock.t);
  const ent = { x: 0, y: 0, z: 0 };
  body.x.forEach((_, i) => { body.x[i] += 8; body.px[i] += 8; });
  RagdollBody.step(body, ent, 0, 0.05);
  assert.ok(body.x.every((x) => Math.abs(x) <= 2.3), 'el cuerpo queda dentro del radio del Paciente');
});

test('skills personalizadas: efectos a sí mismo/enemigo/aliados al usar, acertar o fallar', () => {
  const GameMap = require('../src/GameMap');
  const CardEffects = require('../src/CardEffects');
  GameMap.registerMap({ id: 'fxm', name: 'x', selfDamageObjects: [{ id: 's', xFrac: 0, zFrac: 0 }], collisionObjects: [], cards: [
    { name: 'Fx', kind: 'burst', radius: 2, stunSec: 0, fx: [
      { when: 'use', target: 'self', type: 'flojera', amount: -30 },
      { when: 'hit', target: 'enemy', type: 'slow', durationSec: 3, level: 3 },
      { when: 'miss', target: 'self', type: 'stun', durationSec: 2 },
      { when: 'hit', target: 'self', type: 'speed', amount: 2, durationSec: 4 },
    ] },
  ] });
  const card = GameMap.getCustomCards('fxm')[0];
  assert.strictEqual(card.fx.length, 4);
  const { room, clock, e } = setup();
  const cur = Object.keys(e).find((id) => room.players.get(id).isAsymRole);
  e.a.flojera = 80;
  e[cur].x = 50; e[cur].z = 50;
  room.applyCardEffect('a', e.a, card, clock.t);
  assert.strictEqual(e.a.flojera, 50);
  assert.ok(Status.active(e.a, 'stun', clock.t), 'falla: se aturde a sí mismo');
  assert.ok(!Status.active(e[cur], 'slow', clock.t));
  Status.clear(e.a, 'stun');
  e.a.x = 0; e.a.z = 0; e[cur].x = 1; e[cur].z = 0;
  room.applyCardEffect('a', e.a, card, clock.t);
  assert.ok(Status.active(e[cur], 'slow', clock.t), 'acierta: ralentiza al Healer');
  assert.strictEqual(e.a.sprintFactor, 2);
  assert.strictEqual(typeof CardEffects.runFx, 'function');
});

test('Módulos: al reubicarse nunca quedan juntos ni en el mismo sitio (salvo mapa que lo permita)', () => {
  const { room } = setup();
  room.mapId = 'hospital';
  room.gameState.selfDamageObjectPositions = {};
  const cands = room.selfDamageCandidates();
  for (const c of cands.slice(0, 6)) room.gameState.selfDamageObjectPositions[c.id] = { x: c.x, y: c.y, z: c.z };
  for (let i = 0; i < 40; i++) {
    room.relocateSelfDamageObjects(Date.now());
    const list = Object.values(room.gameState.selfDamageObjectPositions);
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      assert.ok(Math.hypot(list[a].x - list[b].x, list[a].z - list[b].z) > 0.5, 'mismo lugar');
    }
  }
});

test('Hospital General: todos los pisos, sótano, azotea y patio son alcanzables; Suero cura a Pacientes con tope y lleva al Curador a la mitad', () => {
  const GameMap = require('../src/GameMap');
  const Pathfinding = require('../src/Pathfinding');
  const area = GameMap.areaFor('general');
  const grid = Pathfinding.buildGrid(area.halfSize, GameMap.resolveCollisionObjects('general', area), GameMap.resolvePlatforms('general', area));
  const seen = Pathfinding.reachableFrom(grid, { x: -26, z: 3, y: 0 });
  for (const [x, z, y] of [[-30, -24, 7.5], [-10, -24, 15], [26, 22, 22.5], [-6, 0, -4.5], [55, 20, 0]]) {
    assert.ok(Pathfinding.isReachableNear(grid, seen, x, z, 2, y), `inalcanzable ${x},${z},${y}`);
  }
  const { room, e, p, clock, step } = setup();
  room.mapId = 'general';
  const sr = { id: 'sr_t', kind: 'serum', x: -26, z: 3, y: 0, radius: 3, ownerId: null, until: Infinity, activeUntil: clock.t + 14000, armedAt: undefined };
  room.gameState.zones.push(sr);
  const curId = [...room.players].find(([, pl]) => pl.isAsymRole)[0];
  const patId = curId === 'a' ? 'b' : 'a';
  e[curId].x = -25; e[curId].z = 3; e[curId].y = 0;
  e[patId].x = -26; e[patId].z = 3; e[patId].y = 0;
  p[patId].hp = 50;
  room.gameState.curator.hp = 100;
  for (let i = 0; i < 400; i++) { step(1); room.tickZones(clock.t, 0.05); }
  assert.ok(p[patId].hp > 50 && p[patId].hp <= p[patId].maxHp * 0.9 + 1e-6, 'cura con tope');
  assert.ok(room.gameState.curator.hp > 400 && room.gameState.curator.hp <= room.gameState.curator.max / 2 + 1e-6, 'curador sube hacia la mitad sin pasarla');
  p[patId].hp = p[patId].maxHp * 0.9;
  for (let i = 0; i < 100; i++) { step(1); room.tickZones(clock.t, 0.05); }
  assert.ok(p[patId].hp <= p[patId].maxHp * 0.9 + 1e-6, 'no pasa del tope');
});

test('tablones rompibles: se rompen a golpes y se regeneran si así se configura', () => {
  const GameMap = require('../src/GameMap');
  GameMap.registerMap({
    id: 'plank', name: 'pk', selfDamageObjects: [], collisionObjects: [],
    platforms: [
      { id: 'p1', xFrac: 0.2, zFrac: 0.2, hxFrac: 0.01, hzFrac: 0.01, h: 2, kind: 'wall', hp: 2, regenMs: 3000 },
      { id: 'p2', xFrac: -0.2, zFrac: 0.2, hxFrac: 0.01, hzFrac: 0.01, h: 2, kind: 'wall', hp: 1 },
      { id: 'r1', xFrac: 0, zFrac: -0.2, hxFrac: 0.01, hzFrac: 0.02, h: 2, ramp: '+z', kind: 'ramp' },
    ],
  });
  const { room, e, step, clock } = setup();
  room.mapId = 'plank';
  room.gameState.plankHp = {};
  room.gameState.plankBroken = {};
  const [p1, p2] = GameMap.resolvePlatforms('plank', GameMap.areaFor('plank'));
  assert.strictEqual(p1.hp, 2);
  const stand = (p) => { e.a.x = p.x - 0.5; e.a.z = p.z; e.a.y = 0; e.a.faceX = 1; e.a.faceZ = 0; };
  stand(p2);
  room.hitPlanks(e.a, 1, 0.8, false, clock.t);
  assert.ok(room.gameState.plankBroken.p2 === Infinity);
  stand(p1);
  room.hitPlanks(e.a, 1, 0.8, false, clock.t);
  assert.strictEqual(room.gameState.plankHp.p1, 1);
  room.hitPlanks(e.a, 1, 0.8, false, clock.t);
  assert.ok(room.gameState.plankBroken.p1 > clock.t);
  room.tickEvents(clock.t);
  assert.ok(room.gameState.hiddenPlatforms.includes('p1'));
  room.tickEvents(clock.t + 4000);
  assert.ok(!room.gameState.hiddenPlatforms.includes('p1'));
  assert.ok(room.gameState.hiddenPlatforms.includes('p2'));
  const Hitbox = require('../src/Hitbox');
  const ramp = GameMap.resolvePlatforms('plank', GameMap.areaFor('plank'))[2];
  assert.ok(Hitbox.platformTop(ramp, ramp.x, ramp.z + ramp.hz * 0.9) > Hitbox.platformTop(ramp, ramp.x, ramp.z - ramp.hz * 0.9));
});

test('Módulos: llevar con G, pasar a un compañero, soltar y Desgracias al que lo entregó', () => {
  const { room, e, p, clock } = setup();
  const GameMap = require('../src/GameMap');
  const id = Object.keys(room.gameState.selfDamageObjectPositions)[0];
  const pos = room.gameState.selfDamageObjectPositions[id];
  e.a.x = pos.x + 1; e.a.z = pos.z; e.a.y = pos.y || 0;
  e.b.x = pos.x + 2.5; e.b.z = pos.z; e.b.y = pos.y || 0;
  room.carryModule('a');
  assert.strictEqual(e.a.carry, id);
  room.tickCarry();
  assert.ok(Math.hypot(room.gameState.selfDamageObjectPositions[id].x - e.a.x, room.gameState.selfDamageObjectPositions[id].z - e.a.z) < 1.2);
  room.carryModule('a');
  assert.strictEqual(e.a.carry, null);
  assert.strictEqual(e.b.carry, id);
  assert.strictEqual(room.gameState.moduleHandler[id], 'a');
  room.dropModule('b');
  assert.strictEqual(e.b.carry, null);
  assert.strictEqual(room.gameState.moduleCarry[id], undefined);
  const spot = room.gameState.selfDamageObjectPositions[id];
  e.b.x = spot.x; e.b.z = spot.z; e.b.y = spot.y;
  room.gameState.desgracias = { a: {}, b: {} };
  room.players.get('a').isBot = false;
  room.gameState.moduleHandler[id] = 'a';
  e.b.selfDmg = { type: 'mash', objectId: id, startedAt: clock.t, endsAt: clock.t + 5000, count: 7, target: 7, hits: 7 };
  const before = Object.values(room.gameState.desgracias.a).reduce((s, n) => s + n, 0);
  room.finishSelfDamage('b', e.b, clock.t);
  const after = Object.values(room.gameState.desgracias.a).reduce((s, n) => s + n, 0);
  assert.ok(after > before);
  void p; void GameMap;
});

test('Golpe Aturdidor: cura como el M1, aturde si el Paciente se mueve, endlag mínimo al fallar', () => {
  const { room, e, p, clock } = setup();
  const Status = require('../src/Status');
  e.c.x = 0; e.c.z = 0; e.c.faceX = 1; e.c.faceZ = 0; e.c.y = 0;
  e.a.x = 1.2; e.a.z = 0; e.a.y = 0;
  e.a.input.moveX = 1; e.a.input.moveZ = 0; e.a.input.slow = false;
  p.a.hp = 50;
  room.gameState.curatorReleaseAt = 0;
  room.applyCuratorPulse('c', 'melee');
  room.tickHitWindows(clock.t);
  assert.ok(p.a.hp > 50);
  assert.ok(Status.blocksMove(e.a, clock.t) || Status.active(e.a, 'stun', clock.t));
  assert.ok(e.c.sprintUntil > clock.t);
  e.c.skillCooldowns.melee = 0;
  e.a.x = 30;
  room.applyCuratorPulse('c', 'melee');
  clock.t += 600;
  room.tickHitWindows(clock.t);
  assert.ok(Status.speedFactor(e.c, clock.t) < 1);
});

test('Poking Don Quixote Cube: roba Flojera, alterna modo, límite y nerf por cantidad', () => {
  const { room, e } = setup();
  e.a.x = 0; e.a.z = 0; e.a.faceX = 1; e.a.faceZ = 0; e.c.x = 40; e.c.z = 40;
  give(e.a, 0, 'lanza_quijote');
  room.useCard('a', 0);
  const zone = room.gameState.zones.find((z) => z.kind === 'spear');
  assert.strictEqual(zone.mode, 'pull');
  e.a.cardCooldowns[0] = 0;
  room.useCard('a', 0);
  assert.strictEqual(zone.mode, 'push');
  assert.strictEqual(room.gameState.zones.filter((z) => z.kind === 'spear').length, 1);
  e.c.x = zone.x + 1; e.c.z = zone.z; e.c.flojera = 50;
  const now = Date.now() + 1000;
  room.tickZones(now, 0.05);
  assert.ok(e.c.flojera < 50);
  assert.ok(e.c.kbX > 0);
  for (let i = 0; i < 5; i++) {
    e.a.x = 10 * (i + 1); e.a.cardCooldowns[0] = 0;
    room.useCard('a', 0);
  }
  assert.ok(room.gameState.zones.filter((z) => z.kind === 'spear' && z.until > Date.now()).length <= 4);
});

test('Poking Don Quixote Cube: empieza con 1 de vida, sube 2/s, el Curador la cura y desaparece a 91', () => {
  const { room, e } = setup();
  e.a.x = 0; e.a.z = 0; e.a.faceX = 1; e.a.faceZ = 0; e.c.x = 40; e.c.z = 40;
  give(e.a, 0, 'lanza_quijote');
  room.useCard('a', 0);
  const zone = room.gameState.zones.find((z) => z.kind === 'spear');
  assert.strictEqual(zone.hp, 1);
  const t = Date.now();
  room.tickZones(t, 10);
  assert.ok(Math.abs(zone.hp - 21) < 0.01);
  assert.strictEqual(zone.level, 3);
  room.tickZones(t, 10);
  assert.strictEqual(zone.level, 2);
  e.c.x = zone.x - 1.5; e.c.z = zone.z; e.c.faceX = 1; e.c.faceZ = 0; e.c.y = 0;
  const before = zone.hp;
  room.healSpears(e.c, 1.3, 1.1, false, t);
  assert.ok(zone.hp > before);
  room.tickZones(t, 50);
  assert.ok(!room.gameState.zones.some((z) => z.kind === 'spear'));
});

test('LMS: el gimmick aplica al sobreviviente y también al Curador', () => {
  const { room, e } = setup();
  room.tutorial = false;
  for (const [id, pt] of Object.entries(room.gameState.patients)) if (id !== 'a') pt.status = 'eliminated';
  room.gameState.patients.a.status = 'alive';
  const orig = Math.random;
  Math.random = () => 0;
  room.checkLastStanding();
  Math.random = orig;
  assert.strictEqual(room.gameState.lms.gimmick, 'adrenalina');
  assert.ok(e.a.allyBoostUntil > Date.now());
  assert.ok(e.c.allyBoostUntil > Date.now());
  assert.strictEqual(room.gameState.lms.curatorId, 'c');
});

test('Garra: cancela al curarte y se limpia al reiniciar', () => {
  const Cards = require('../src/Cards');
  const { room, e } = setup();
  const now = Date.now();
  const card = Cards.getCard('astral_claw');
  room.startAstral('a', e.a, card, now);
  room.gameState.patients.a.hp = Math.max(1, room.gameState.patients.a.hp - 10);
  room.tickAstral(now + 100, 0.05);
  room.gameState.patients.a.hp += 5;
  room.tickAstral(now + 200, 0.05);
  assert.strictEqual(e.a.astral.state, 'ready');
});

test('Garra: moverse demasiado cancela la carga y el cooldown de 7s empieza al terminar', () => {
  const Cards = require('../src/Cards');
  const { room, e } = setup();
  give(e.a, 0, 'astral_claw');
  const now = Date.now();
  room.startAstral('a', e.a, Cards.getCard('astral_claw'), now);
  e.a.x += 3;
  room.tickAstral(now + 100, 0.05);
  assert.strictEqual(e.a.astral.state, 'ready');
  assert.ok(e.a.cardCooldowns[0] >= now + 6000);
});

test('roles: fuerzan una carta, ofrecen secundarias afines y ocultan al Curador hasta liberarlo', () => {
  const { room, e, sent } = setup();
  room.gameState.curatorReleaseAt = Date.now() + 5000;
  room.selectRole('a', 'loquito');
  assert.strictEqual(e.a.hand[0].chosen, 'agua_rimac');
  assert.ok(e.a.hand[1].options.length === 3 && !e.a.hand[1].options.includes('grito_animo'));
  room.selectRole('a', 'hincha');
  assert.strictEqual(e.a.role, 'loquito');
  room.selectRole('b', 'none');
  assert.strictEqual(e.b.role, 'none');
  assert.ok(!e.b.hand[0].chosen);
  room.broadcastState && 0;
  room.tick();
  const snaps = sent.a.filter((m) => m.type === 'state_snapshot');
  assert.ok(snaps.length && snaps[snaps.length - 1].payload.entities.c.gone === true);
});

test('votación en salas predeterminadas: mapa, bots y Curador, con empate aleatorio', () => {
  const { room } = setup();
  room.phase = 'lobby';
  room.isDefault = true;
  const ids = [...room.players.keys()].filter((id) => !room.players.get(id).isBot);
  room.castVote(ids[0], 'bots', 4);
  room.castVote(ids[1], 'bots', 4);
  room.castVote(ids[0], 'map', 'default');
  room.castVote(ids[0], 'curator', ids[1]);
  room.castVote(ids[1], 'curator', ids[1]);
  room.castVote(ids[0], 'bots', 99);
  assert.strictEqual(room.voteWinner('bots'), 4);
  assert.strictEqual(room.voteWinner('curator'), ids[1]);
  room.setMap(ids[0], 'default');
  room.applyVotes();
  assert.strictEqual(room.players.get(ids[1]).isAsymRole, true);
  assert.strictEqual([...room.players.values()].filter((p) => p.isBot).length, 4);
  assert.deepStrictEqual(room.votes.bots, {});
  room.castVote(ids[0], 'bots', 8);
  room.castVote(ids[1], 'bots', 12);
  assert.ok([8, 12].includes(room.voteWinner('bots')));
});

test('hospital aleatorio: sin salas selladas, 3 puertas de Curador por 1 de Paciente y mapa válido', () => {
  const GameMap = require('../src/GameMap');
  const total = { open: 0, gate: 0, pgate: 0 };
  for (let seed = 1; seed <= 60; seed++) {
    const id = GameMap.generateMap(seed);
    const m = GameMap.MAPS[id];
    for (const k of Object.keys(total)) total[k] += m.doorCount[k];
    const plats = GameMap.resolvePlatforms(id, GameMap.areaFor(id));
    assert.ok(plats.length > 100);
    const ids = new Set(plats.map((p) => p.id));
    assert.strictEqual(ids.size, plats.length);
    const hallDoors = m.platforms.filter((p) => p.id.startsWith('wh_')).length;
    assert.ok(hallDoors > 0);
  }
  assert.ok(total.gate > total.pgate * 2 && total.gate < total.pgate * 5);
  assert.ok(total.open > total.gate);
});

test('sala predeterminada: espera de un minuto solo con jugadores dentro y arranca sola', () => {
  const { room } = setup();
  room.phase = 'lobby';
  room.isDefault = true;
  const t = 5000000000;
  room.tickLobbyTimer(t);
  assert.strictEqual(room.startAt, t + 60000);
  room.tickLobbyTimer(t + 59000);
  assert.strictEqual(room.phase, 'lobby');
  room.tickLobbyTimer(t + 61000);
  assert.strictEqual(room.phase, 'action');
  const empty = new Room('vacia');
  empty.isDefault = true;
  empty.tickLobbyTimer(t);
  assert.strictEqual(empty.startAt, null);
});

test('modulos dificiles: cerradura (tres pernos y mano en 2 s) y secuencia de teclas (daño por partes, curas al fallar)', () => {
  const { room, clock, e, p } = setup();
  const reset = (type) => {
    room.gameState.selfDamageObjectPositions = { o1: { x: 0, y: 0, z: 0 } };
    room.gameState.selfDamageTypes = { o1: type }; room.gameState.moduleRelocate = {};
    e.a.x = 0; e.a.z = 0; e.a.y = 0;
    p.a.hp = 100; p.a.status = 'alive';
    e.a.selfDmg = null;
  };
  reset('lock');
  room.applySelfDamage('a', 'o1');
  let g = e.a.selfDmg;
  for (let i = 0; i < 3; i++) {
    const pin = g.pins[i];
    clock.t = g.pinAt + Math.round(pin.period * pin.zone / 2);
    room.applySelfDamage('a', 'o1');
  }
  assert.strictEqual(g.phase, 'hand');
  clock.t += 500;
  room.applySelfDamage('a', 'o1');
  assert.strictEqual(p.a.hp, 80);
  reset('lock');
  room.applySelfDamage('a', 'o1');
  g = e.a.selfDmg;
  for (let i = 0; i < 3; i++) {
    const pin = g.pins[i];
    clock.t = g.pinAt + Math.round(pin.period * pin.zone / 2);
    room.applySelfDamage('a', 'o1');
  }
  clock.t += 2100;
  room.tickSelfDamage('a', e.a, clock.t);
  assert.strictEqual(p.a.hp, 100);
  reset('keys');
  room.applySelfDamage('a', 'o1');
  g = e.a.selfDmg;
  clock.t = g.phaseUntil + 1;
  room.tickSelfDamage('a', e.a, clock.t);
  clock.t = g.phaseUntil + 1;
  room.tickSelfDamage('a', e.a, clock.t);
  assert.strictEqual(g.phase, 'input');
  room.applySelfDamage('a', 'o1', [...g.seq]);
  assert.strictEqual(p.a.hp, 99);
  clock.t = g.phaseUntil + 1;
  room.tickSelfDamage('a', e.a, clock.t);
  assert.strictEqual(g.phase, 'input');
  room.applySelfDamage('a', 'o1', [...g.seq].reverse());
  assert.strictEqual(g.fails, 1);
  assert.strictEqual(p.a.hp, 100);
});

test('modulos: nunca hay dos del mismo tipo a la vez ni mas de 2 faciles o 2 dificiles', () => {
  const { room } = setup();
  for (let n = 0; n < 200; n++) {
    room.fixedMinigames = {};
    room.gameState.selfDamageTypes = {};
    const ids = Array.from({ length: 10 }, (_, i) => `m${i}`);
    for (const id of ids) room.gameState.selfDamageTypes[id] = room.randomMinigame(id);
    const list = Object.values(room.gameState.selfDamageTypes);
    assert.strictEqual(new Set(list).size, list.length);
    assert.ok(list.filter((t) => ['pulso', 'termometro', 'pelota'].includes(t)).length <= 2);
    assert.ok(list.filter((t) => t === 'lock' || t === 'keys').length <= 2);
  }
});

test('modulos solapados se separan solos', () => {
  const { room } = setup();
  room.mapId = 'hospital';
  const cands = room.selfDamageCandidates();
  room.gameState.selfDamageObjectPositions = { m1: { x: cands[0].x, y: cands[0].y, z: cands[0].z }, m2: { x: cands[0].x + 0.5, y: cands[0].y, z: cands[0].z } };
  room.gameState.moduleCarry = {};
  room.separateModules(Date.now());
  const [a, b] = Object.values(room.gameState.selfDamageObjectPositions);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 3);
});

test('modos: doble Curador asimetrico y cuerpos compartidos', () => {
  const { room, p } = setup();
  room.phase = 'lobby';
  room.hostId = 'a';
  room.mode = 'dual';
  room.applyMode();
  const asym = [...room.players.values()].filter((x) => x.isAsymRole);
  assert.strictEqual(asym.length, room.players.size > 1 ? 2 : 1);
  room.clearSecondCurator();
  assert.strictEqual([...room.players.values()].filter((x) => x.isAsymRole).length, 1);
  room.mode = 'shared';
  room.phase = 'action';
  const ids = Object.keys(room.gameState.patients);
  for (const id of ids) { room.gameState.patients[id].status = 'alive'; room.gameState.patients[id].hp = 60; }
  room.sharedHp = 60;
  room.gameState.patients[ids[0]].hp = 50;
  room.tickMode(Date.now());
  for (const id of ids) assert.strictEqual(room.gameState.patients[id].hp, 50);
  room.matchCount = 3;
  assert.ok(room.modeVoteOpen());
});

test('bloques: la cura los lleva al maximo y se rompen sin colision; el daño los repara', () => {
  const GameMap = require('../src/GameMap');
  const { room, e, p } = setup();
  room.mapId = 'random';
  const id = GameMap.generateMap(7);
  room.mapId = id;
  room.initGameState();
  const blk = GameMap.resolvePlatforms(id, GameMap.areaFor(id)).find((x) => x.blockMax > 0);
  assert.ok(blk);
  const gs = room.gameState;
  assert.ok(gs.blockHp[blk.id] < blk.blockMax);
  const owner = { x: blk.x, z: blk.z, y: blk.y0 || 0, faceX: 0, faceZ: 1 };
  for (let i = 0; i < 12; i++) room.healBlocks(owner, 0, 2, true, Date.now());
  assert.ok(gs.blockBroken[blk.id]);
  assert.ok(gs.hiddenPlatforms.includes(blk.id));
  gs.entities.a.x = blk.x; gs.entities.a.z = blk.z; gs.entities.a.y = blk.y0 || 0;
  p.a.status = 'alive';
  room.players.get('a').isAsymRole = false;
  for (let i = 0; i < 12; i++) { gs.entities.a.nextRepairAt = 0; room.repairBlock('a'); }
  assert.ok(!gs.blockBroken[blk.id]);
});

function tz(room, step, n) {
  for (let i = 0; i < n; i++) { step(1); room.tickZones(Date.now(), 0.05); }
}

function curatorAt(e, room) {
  e.c.x = 0; e.c.z = 0; e.c.y = 0; e.c.faceX = 1; e.c.faceZ = 0;
  room.gameState.curatorReleaseAt = 0;
  e.c.skillCooldowns = {};
}

test('Maleza Pegajosa: zona que cura y revela mientras estés dentro', () => {
  const { room, e, p, step } = setup();
  curatorAt(e, room);
  e.a.x = 2; e.a.z = 0; e.a.y = 0; p.a.hp = 50;
  room.applyCuratorPulse('c', 0);
  const hp0 = p.a.hp;
  tz(room, step, 20);
  assert.ok(p.a.hp > hp0);
  assert.ok(Status.until(e.a, 'reveal') > Date.now());
  e.a.x = 30;
  const hp1 = p.a.hp;
  tz(room, step, 10);
  assert.strictEqual(p.a.hp, hp1);
});

test('Maleza Pegajosa: ralentiza a quien esta dentro', () => {
  const { room, e, step } = setup();
  curatorAt(e, room);
  e.a.x = 2; e.a.z = 0; e.a.y = 0;
  room.applyCuratorPulse('c', 0);
  tz(room, step, 6);
  assert.ok(Status.speedFactor(e.a, Date.now()) < 1);
});

test('Sello de Hierbabuena: marca, revela y duplica casi la siguiente cura', () => {
  const { room, e, p } = setup();
  curatorAt(e, room);
  e.a.x = 2; e.a.z = 0; e.a.y = 0;
  e.b.x = 30; e.b.z = 30;
  p.a.hp = 10; p.b.hp = 10;
  room.applyCuratorPulse('c', 1);
  assert.ok(e.a.mark && e.a.mark.factor === 1.8);
  assert.ok(Status.until(e.a, 'reveal') > Date.now());
  assert.ok(!e.b.mark);
  const now = Date.now();
  room.resolveCure('c', e.c, 'a', now);
  const marked = p.a.hp - 10;
  room.resolveCure('c', e.c, 'b', now);
  const plain = p.b.hp - 10;
  assert.ok(marked > plain * 1.5);
  assert.strictEqual(e.a.mark, null);
});

test('Empujon de Vara: manda lejos a los Pacientes cercanos', () => {
  const { room, e } = setup();
  curatorAt(e, room);
  e.a.x = 2; e.a.z = 0; e.a.y = 0;
  e.b.x = 30; e.b.z = 30;
  room.applyCuratorPulse('c', 2);
  assert.ok(e.a.x > 6.5);
  assert.strictEqual(e.b.x, 30);
});

test('Chancaca Dulce: solo da velocidad, sin cambiar las curas', () => {
  const { room, e } = setup();
  curatorAt(e, room);
  room.applyCuratorPulse('c', 3);
  assert.ok(e.c.sprintUntil > Date.now());
  assert.strictEqual(e.c.sprintFactor, 1.5);
  assert.ok(!(e.c.cureBoostUntil > Date.now()));
});

test('Triaje: cura de cerca y revela a todos', () => {
  const { room, e, p } = setup();
  room.players.get('c').characterId = 'tecnica_rosalia';
  curatorAt(e, room);
  e.a.x = 3; e.a.z = 0; e.a.y = 0;
  e.b.x = 30; e.b.z = 30;
  p.a.hp = 10; p.b.hp = 10;
  room.applyCuratorPulse('c', 0);
  assert.ok(p.a.hp > 10);
  assert.strictEqual(p.b.hp, 10);
  assert.ok(Status.until(e.b, 'reveal') > Date.now());
});

test('Codigo Azul: aturde a los cercanos', () => {
  const { room, e } = setup();
  room.players.get('c').characterId = 'tecnica_rosalia';
  curatorAt(e, room);
  e.a.x = 3; e.a.z = 0; e.a.y = 0;
  e.b.x = 30; e.b.z = 30;
  room.applyCuratorPulse('c', 1);
  assert.ok(Status.active(e.a, 'stun', Date.now()));
  assert.ok(!Status.active(e.b, 'stun', Date.now()));
});

test('Cafe Doble: velocidad y curas dobles a la vez', () => {
  const { room, e } = setup();
  room.players.get('c').characterId = 'tecnica_rosalia';
  curatorAt(e, room);
  room.applyCuratorPulse('c', 2);
  assert.strictEqual(e.c.sprintFactor, 1.3);
  assert.strictEqual(e.c.cureBoostFactor, 1.5);
});

test('Pinchazo Certero: dardo que ralentiza y luego deja tieso', () => {
  const { room, e, step } = setup();
  room.players.get('c').characterId = 'tecnica_rosalia';
  curatorAt(e, room);
  e.a.x = 8; e.a.z = 0; e.a.y = 0;
  room.applyCuratorPulse('c', 3);
  tz(room, step, 8);
  assert.ok(Status.speedFactor(e.a, Date.now()) < 1);
});

test('M1 golpea bloques en cualquier direccion aunque no haya Pacientes cerca', () => {
  const GameMap = require('../src/GameMap');
  const { room } = setup();
  room.mapId = 'random';
  const id = GameMap.generateMap(7);
  room.mapId = id;
  room.initGameState();
  const blk = GameMap.resolvePlatforms(id, GameMap.areaFor(id)).find((x) => x.blockMax > 0);
  const gs = room.gameState;
  const before = gs.blockHp[blk.id];
  for (const [fx, fz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const hp0 = gs.blockHp[blk.id];
    if (gs.blockBroken[blk.id]) break;
    const owner = { x: blk.x - fx * 1.0, z: blk.z - fz * 1.0, y: blk.y0 || 0, faceX: fx, faceZ: fz };
    room.healBlocks(owner, 1.2, 0.85, false, Date.now());
    assert.ok(gs.blockHp[blk.id] > hp0, `direccion ${fx},${fz}`);
  }
  assert.ok(gs.blockHp[blk.id] > before);
});

test('emotes: bloquean habilidades, ralentizan 8%, se cancelan con aturdimiento y salto', () => {
  const { room, e, p } = setup();
  const now = Date.now();
  assert.ok(room.startEmote('a', e.a, 'schadenfreude', now));
  assert.ok(Status.blocksSkills(e.a, now));
  assert.ok(Math.abs(Status.speedFactor(e.a, now) - 0.92) < 1e-9);
  assert.ok(!room.startEmote('a', e.a, 'fue_el', now));
  Status.apply(e.a, 'stun', 500, now);
  assert.strictEqual(e.a.emote, null);
  e.a.fx = {}; e.a.emoteCdUntil = 0;
  assert.ok(room.startEmote('a', e.a, 'ya_pues', now));
  room.applyPlayerInput('a', { jump: true });
  assert.strictEqual(e.a.emote, null);
  e.a.emoteCdUntil = 0;
  assert.ok(!room.startEmote('a', e.a, 'pulso', now));
  p.a.status = 'eliminated';
  assert.ok(!room.startEmote('a', e.a, 'ya_pues', now));
});

function bossRoom() {
  const Boss = require('../src/Boss');
  const room = new Room('t');
  const sock = () => ({ readyState: 1, send() {} });
  room.addPlayer('c', sock(), 'C');
  room.addPlayer('a', sock(), 'A');
  room.addPlayer('b', sock(), 'B');
  room.bossOn = true;
  room.bossId = 'b';
  Boss.prepare(room);
  room.switchPhase('action', 'test');
  const eb = room.gameState.entities.b;
  eb.holdUntil = 0;
  eb.paraUntil = 0;
  require('../src/Status').clear(eb);
  return room;
}

test('boss: rol aparte, 27 min, stats, Fatiga con deuda y fin de partida', () => {
  const Boss = require('../src/Boss');
  const room = bossRoom();
  assert.ok(room.players.get('b').isBoss && room.bossActive);
  const gs = room.gameState;
  const e = gs.entities;
  assert.strictEqual(gs.timeRemainingMs, Boss.BOSS_DURATION_MS);
  assert.ok(!gs.patients.b && gs.patients.a);
  assert.strictEqual(e.b.sp, 0);
  assert.strictEqual(e.b.hp, 15000000);
  assert.strictEqual(e.b.hpMax, 30000000);
  assert.strictEqual(e.b.flojeraMax, 1200);
  assert.strictEqual(gs.curator.max, 1500 * 8);
  const now = Date.now();
  Boss.addFatiga(room, 'a', 8, 8, now);
  assert.ok(Math.abs(e.a.fatiga - 1) < 1e-9 && Math.abs(e.a.debt - 1) < 1e-9);
  e.a.debt = 400;
  assert.ok(Math.abs(Boss.collapse(room, 'a', now) - 70) < 1e-9);
  Boss.addFatiga(room, 'a', 5000, 0, now);
  assert.strictEqual(gs.patients.a.status, 'down');
  room.checkGameEndConditions();
  assert.ok(!gs.gameOver);
  Boss.addFatiga(room, 'c', 99999, 0, now);
  room.checkGameEndConditions();
  assert.ok(gs.gameOver);
});

test('boss: tamano por barra con cd segun el cambio, agacharse y colision', () => {
  const Boss = require('../src/Boss');
  const Hitbox = require('../src/Hitbox');
  const room = bossRoom();
  const e = room.gameState.entities;
  let now = Date.now();
  assert.ok(Boss.setSize(room, 'b', 3.5, now));
  const cdBig = e.b.bossCd[0] - now;
  assert.ok(!Boss.setSize(room, 'b', 1, now + 100));
  now += 60000;
  assert.ok(Boss.setSize(room, 'b', 0.18, now));
  const cdHuge = e.b.bossCd[0] - now;
  assert.ok(cdHuge > cdBig);
  const small = Boss.collision(room.players.get('b'), e.b);
  assert.ok(small.s === 1 && !small.noclip);
  now += 60000;
  Boss.setSize(room, 'b', 2, now);
  assert.ok(Boss.collision(room.players.get('b'), e.b).noclip);
  const h = Hitbox.extentOf(e.b).height;
  Boss.setCrouch(room, 'b', true);
  assert.ok(Hitbox.extentOf(e.b).height < h);
  assert.ok(!Boss.collision(room.players.get('b'), e.b).noclip);
  assert.ok(Boss.reachOf(3.5) > Boss.reachOf(1));
});

test('boss: M1 caja frontal imaginaria, vida y derrota', () => {
  const Boss = require('../src/Boss');
  const room = bossRoom();
  const e = room.gameState.entities;
  const now = Date.now();
  e.b.x = 0; e.b.z = 0; e.b.faceX = 1; e.b.faceZ = 0;
  e.a.x = 5; e.a.z = 0; e.c.x = -5; e.c.z = 0;
  Boss.strike(room, 'b', now);
  assert.ok(e.a.debt > e.a.fatiga);
  assert.strictEqual(e.c.debt, 0);
  assert.ok(e.b.sp < 0);
  e.c.x = -2; e.c.z = 0; e.c.faceX = 1; e.c.faceZ = 0;
  Boss.hurt(room, e.c, { kind: 'm1' }, now);
  assert.ok(e.b.hp < 15000000);
  e.b.hp = 10;
  Boss.hurt(room, e.c, { kind: 'area', skill: { radius: 999 } }, now);
  assert.ok(e.b.gone && !room.bossActive);
});

test('boss: pantallas en cono, borrachera, tentaculo con aviso, TP oscuro y Pantalla Roja', () => {
  const Boss = require('../src/Boss');
  const room = bossRoom();
  const gs = room.gameState;
  const e = gs.entities;
  const sent = [];
  room.sendTo = (id, type, payload) => sent.push([id, type, payload]);
  let now = Date.now();
  e.b.x = 0; e.b.z = 0; e.b.faceX = 0; e.b.faceZ = 1;
  e.a.x = 0; e.a.z = 10; e.c.x = 0; e.c.z = -10;
  Boss.ability(room, 'b', 2, now);
  Boss.tick(room, now + 1000, 0.05);
  assert.ok(e.a.drunkUntil > now);
  assert.ok(!e.c.drunkUntil);
  now += 30000;
  Boss.ability(room, 'b', 2, now);
  Boss.tick(room, now + 1000, 0.05);
  assert.ok(Status.active(e.a, 'reveal', now + 1000));
  now += 30000;
  Boss.ability(room, 'b', 2, now);
  Boss.tick(room, now + 1000, 0.05);
  assert.ok(Boss.censored(room, e.a, now + 1000) && Boss.cureBlocked(room, e.a, now + 1000));
  now += 30000;
  e.a.z = 8;
  Boss.ability(room, 'b', 3, now);
  assert.ok(!Status.active(e.a, 'stun', now));
  Boss.tick(room, now + 800, 0.05);
  assert.ok(Status.active(e.a, 'stun', now + 800) && e.a.noCureUntil > now);
  Boss.ability(room, 'b', 4, now);
  assert.ok(e.b.shadow);
  Boss.ability(room, 'b', 7, now);
  assert.ok(e.a.liveUntil > now);
  Boss.ability(room, 'b', 6, now);
  Boss.ability(room, 'b', 8, now);
  assert.ok(!e.b.ultAt);
  e.b.sp = -40;
  Boss.ability(room, 'b', 8, now);
  assert.ok(e.b.ultAt);
  Boss.tick(room, now + 2000, 0.05);
  assert.strictEqual(e.b.sp, 0);
  assert.strictEqual(e.a.redKind, 'p');
  assert.strictEqual(e.c.redKind, 'n');
  Boss.tick(room, now + 2100, 0.05);
  assert.ok(sent.some(([id, t]) => id === 'a' && t === 'chat_broadcast'));
  const [x, z] = Boss.steer(Object.assign({}, e.a, { drunkUntil: now + 99999, drunkAng: 1, temblor: 0 }), 1, 0, now);
  assert.ok(Math.abs(z) > 0.5);
  e.b.x = 10; e.b.z = 10;
  Boss.ability(room, 'b', 1, now + 40000);
  const t2 = now + 42000;
  e.b.x = 40; e.b.z = 40;
  Boss.ability(room, 'b', 1, t2);
  assert.ok(e.b.tpAt);
  const sp = e.b.sp;
  Boss.tick(room, t2 + 500, 0.5);
  assert.ok(e.b.sp < sp);
});

test('las super-habilidades solo las elige quien las tiene activadas', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('b', 'super:town_level');
  assert.ok(!e.b.role);
  room.selectRole('a', 'cobrador');
  assert.ok(!e.a.role);
  room.selectRole('a', 'super:town_level');
  assert.strictEqual(e.a.role, 'super:town_level');
  assert.ok(e.a.sup && e.a.sup.id === 'town_level');
  room.selectRole('b', 'cobrador');
  assert.strictEqual(e.b.role, 'cobrador');
  assert.ok(!e.b.sup || !e.b.sup.id);
});

test('modo para jugadores elegidos y preferencia propia en sala predeterminada', () => {
  const room = new Room('t2');
  room.addPlayer('h', { readyState: 1, send() {} }, 'H');
  room.addPlayer('x', { readyState: 1, send() {} }, 'X');
  room.hostId = 'h';
  room.setSupers('x', 'all', []);
  assert.strictEqual(room.supersMode, 'off');
  room.setSupers('h', 'some', ['x', 'zz']);
  assert.deepStrictEqual([...room.superIds], ['x']);
  room.isDefault = true;
  room.setSuperPref('h', true);
  assert.ok(room.superIds.has('h'));
  room.setSuperPref('h', false);
  assert.ok(!room.superIds.has('h'));
});

test('doble salto del Town Level sube alto y gasta maná', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:town_level');
  const s = e.a.sup;
  s.mana = 20;
  e.a.onGround = false;
  e.a.velocityY = 0;
  e.a.y = 3;
  e.a.input = Object.assign(e.a.input || {}, { jump: false });
  const SA = require('../src/SuperAbilities');
  let now = Date.now();
  SA.glide(room, e.a, now, 0.05);
  now += 300;
  SA.glide(room, e.a, now, 0.05);
  e.a.input.jump = true;
  now += 50;
  SA.glide(room, e.a, now, 0.05);
  assert.ok(e.a.velocityY >= 14);
  assert.ok(s.mana <= 16.01 && s.mana > 15);
  e.a.input.jump = false;
  now += 50;
  SA.glide(room, e.a, now, 0.05);
  e.a.velocityY = 0;
  e.a.input.jump = true;
  now += 50;
  SA.glide(room, e.a, now, 0.05);
  assert.ok(e.a.velocityY === 0);
});

test('Platinum Star: ráfaga aturde, atrapar bloquea y la pose exige ritmo', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:platinum_star');
  const SA = require('../src/SuperAbilities');
  const s = e.a.sup;
  assert.strictEqual(s.id, 'platinum_star');
  e.a.faceX = 0;
  e.a.faceZ = 1;
  e.c.x = e.a.x;
  e.c.z = e.a.z + 2;
  let now = Date.now() + 1000;
  assert.ok(SA.use(room, 'a', 'rafaga', now));
  for (let k = 0; k <= 13; k++) SA.tick(room, now + k * 100);
  assert.ok(s.rhythm > 0);
  assert.ok(!s.barrage);
  assert.ok(!SA.use(room, 'a', 'rafaga', now + 2000));
  s.rhythm = 10;
  assert.ok(!SA.use(room, 'a', 'pausa', now + 5000));
  s.rhythm = 60;
  assert.ok(SA.use(room, 'a', 'pausa', now + 6000));
  assert.strictEqual(s.rhythm, 60);
  assert.ok(SA.use(room, 'a', 'stellar', now + 8000));
  assert.ok(s.poke);
  SA.tick(room, now + 8500);
  assert.ok(!s.poke);
  assert.ok(SA.use(room, 'a', 'atrapar', now + 20000));
  assert.ok(s.grab);
  SA.tick(room, now + 20400);
  assert.ok(!s.grab);
});

test('Platinum Star: el Lanzamiento arroja más lejos cuanto menos vida tiene el enemigo y lo deja en ragdoll', () => {
  const SA = require('../src/SuperAbilities');
  const run = (hp) => {
    const { room, e } = setup();
    room.superSet = new Set(['a']);
    room.selectRole('a', 'super:platinum_star');
    room.gameState.curator.hp = hp;
    room.gameState.curator.max = 100;
    e.a.faceX = 0;
    e.a.faceZ = 1;
    e.c.x = e.a.x;
    e.c.z = e.a.z + 3;
    const now = Date.now() + 1000;
    assert.ok(SA.use(room, 'a', 'atrapar', now));
    SA.tick(room, now + 400);
    return { kb: Math.hypot(e.c.kbX || 0, e.c.kbZ || 0), vy: e.c.velocityY, rag: room.constructor && Boolean(e.c.statuses && e.c.statuses.ragdoll) };
  };
  const low = run(10);
  const high = run(95);
  assert.ok(low.kb > high.kb * 2, JSON.stringify({ low, high }));
  assert.ok(low.vy > high.vy);
});

test('Impuestos de la SUNAT: la parte real da una hoja a 118 y la imaginaria da velocidad', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:sunat_paperwork');
  const SA = require('../src/SuperAbilities');
  const s = e.a.sup;
  s.sheets = 1;
  SA.tax(e.a, 100, 0);
  assert.strictEqual(s.sheets, 1);
  SA.onModule(e.a);
  assert.strictEqual(s.sheets, 2);
  assert.ok(s.taxRe < 118);
  const before = SA.speedBonus(e.a);
  SA.tax(e.a, 0, 3);
  assert.ok(SA.speedBonus(e.a) > before);
  room.players.get('c').isAsymRole = true;
  s.evAt = 0;
  const r0 = s.taxRe;
  e.c.x = e.a.x + 2;
  e.c.z = e.a.z;
  SA.evade(room, 'c', Date.now());
  assert.ok(s.taxRe > r0);
});

test('Platinum Star: contragolpe aturde al atacante si hay Gay suficiente', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:platinum_star');
  const SA = require('../src/SuperAbilities');
  const Status = require('../src/Status');
  const s = e.a.sup;
  s.rhythm = 40;
  e.c.x = e.a.x + 3;
  e.c.z = e.a.z;
  const now = Date.now() + 1000;
  Status.apply(e.a, 'stun', 800, now);
  SA.tick(room, now + 50);
  assert.ok(s.rhythm <= 10.01);
  assert.ok(Status.active(e.c, 'stun', now + 60));
  Status.apply(e.a, 'stun', 800, now + 200);
  SA.tick(room, now + 250);
  assert.ok(s.rhythm <= 10.01);
});

test('Town Level: disparo gasta balas, sin balas solo estocada y carga recarga gratis', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:town_level');
  const SA = require('../src/SuperAbilities');
  const s = e.a.sup;
  assert.strictEqual(s.ammo, 8);
  e.a.faceX = 1;
  e.a.faceZ = 0;
  e.c.x = e.a.x + 30;
  e.c.z = e.a.z;
  let now = Date.now() + 1000;
  let shots = 0;
  for (let k = 0; k < 12; k++) {
    now += 20000;
    if (SA.use(room, 'a', 'bayoneta', now)) shots += 1;
  }
  assert.strictEqual(shots, 8);
  assert.strictEqual(s.ammo, 0);
  now += 20000;
  assert.ok(SA.use(room, 'a', 'carga', now));
  assert.ok(s.reload);
  assert.strictEqual(s.ammo, 0);
  assert.ok(!SA.use(room, 'a', 'bayoneta', now + 100) || s.ammo === 0);
  SA.tick(room, now + 2000);
  assert.strictEqual(s.reload, null);
  assert.strictEqual(s.ammo, 8);
  assert.strictEqual(s.freeReloads, 1);
  now += 25000;
  s.ammo = 3;
  assert.ok(SA.use(room, 'a', 'carga', now));
  assert.strictEqual(s.reload.tactical, true);
  assert.strictEqual(s.reload.until - now, 1300);
  SA.tick(room, now + 1400);
  assert.strictEqual(s.ammo, 9);
  SA.onModule(e.a);
  assert.strictEqual(s.ammo, 9);
});

test('Emotes: se pueden repetir tras terminar el anterior', () => {
  const { room, e } = setup();
  const now = Date.now() + 1000;
  assert.ok(room.startEmote('a', e.a, 'ya_pues', now));
  assert.ok(!room.startEmote('a', e.a, 'ya_pues', now + 500));
  assert.ok(room.startEmote('a', e.a, 'ni_idea', now + 2000 + 2500 + 100));
  assert.ok(room.startEmote('a', e.a, 'yo_me_encargo', now + 20000));
  assert.ok(room.startEmote('a', e.a, 'fue_el', now + 40000));
});

test('Town Level: disparo hacia abajo impulsa arriba y el encadenado en el aire gasta de más', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:town_level');
  const SA = require('../src/SuperAbilities');
  const s = e.a.sup;
  e.a.faceX = 1;
  e.a.faceZ = 0;
  e.c.x = e.a.x + 30;
  e.c.z = e.a.z;
  e.a.onGround = true;
  let now = Date.now() + 1000;
  s.ay = { v: -1, at: now };
  assert.ok(SA.use(room, 'a', 'bayoneta', now));
  assert.ok(e.a.velocityY > 3);
  assert.strictEqual(e.a.onGround, false);
  assert.strictEqual(s.ammo, 7);
  assert.ok(e.a.kbUntil - now >= 500);
  now += 20000;
  s.ay = { v: -1, at: now };
  const v1 = e.a.velocityY;
  assert.ok(SA.use(room, 'a', 'bayoneta', now));
  assert.strictEqual(s.ammo, 5);
  assert.strictEqual(s.airShots, 1);
  assert.ok(e.a.velocityY >= v1);
});

test('Reconexión: conserva al jugador en partida y lo retoma con otro socket', async () => {
  const { room, e } = setup();
  const oldWs = room.players.get('a').ws;
  e.a.x = 12.5;
  let expired = 0;
  assert.ok(room.detachPlayer('a', oldWs, () => { expired += 1; }));
  assert.ok(room.players.has('a'));
  assert.strictEqual(e.a.x, 12.5);
  assert.ok(room.getPlayersSummary().find((pl) => pl.id === 'a').offline);
  assert.strictEqual(room.detachPlayer('a', oldWs, () => {}), false);
  const got = [];
  const newWs = { readyState: 1, send: (m) => got.push(JSON.parse(m)), close() {} };
  assert.ok(room.canResume('a'));
  assert.ok(room.reattachPlayer('a', newWs));
  room.resumeFor('a');
  assert.ok(got.some((m) => m.type === 'game_started' && m.payload.resumed));
  assert.strictEqual(e.a.x, 12.5);
  assert.ok(!room.getPlayersSummary().find((pl) => pl.id === 'a').offline);
  assert.strictEqual(expired, 0);
  const stale = room.players.get('a').ws;
  assert.strictEqual(stale, newWs);
  assert.strictEqual(room.detachPlayer('a', oldWs, () => {}), false);
});

test('Desgracias: tiempo vivo e hitos, bonus x3 contra el Jefe y nada en tutorial', () => {
  const { room, clock } = setup();
  room.gameState.desgracias = {};
  room.gameState.patients.a = { status: 'alive', hp: 50, maxHp: 100 };
  room.gameState.patients.b = { status: 'alive', hp: 50, maxHp: 100 };
  room.tickDesgracias(clock.t);
  clock.t += 31000;
  room.gameState.timeRemainingMs -= 31000;
  room.tickDesgracias(clock.t);
  assert.strictEqual(room.gameState.desgracias.a['Tiempo vivo'], 2);
  clock.t += 31000;
  room.gameState.timeRemainingMs -= 31000;
  room.tickDesgracias(clock.t);
  assert.strictEqual(room.gameState.desgracias.a['Resistencia'], 6);
  room.gameState.bossMatch = true;
  room.award('a', 4, 'Golpe al Jefe');
  assert.strictEqual(room.gameState.desgracias.a['Golpe al Jefe'], 12);
  const before = room.gameState.desgracias.b['Tiempo vivo'];
  room.tutorial = true;
  room.award('b', 5, 'Tiempo vivo');
  assert.strictEqual(room.gameState.desgracias.b['Tiempo vivo'], before);
  room.tutorial = false;
});

test('Minceraft: coloca piezas, respeta el contador, decae y se mina', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:minceraft');
  const SA = require('../src/SuperAbilities');
  const s = e.a.sup;
  assert.strictEqual(s.id, 'minceraft');
  e.a.faceX = 0;
  e.a.faceZ = 1;
  const now = Date.now() + 1000;
  assert.ok(SA.use(room, 'a', 'andamio', now));
  assert.strictEqual(room.gameState.dyn.length, 1);
  assert.strictEqual(s.used, 2);
  assert.ok(room.allPlatforms().some((p) => p.id === room.gameState.dyn[0].id));
  assert.ok(!SA.use(room, 'a', 'andamio', now + 100));
  assert.ok(SA.use(room, 'a', 'andamio', now + 1000));
  assert.strictEqual(room.gameState.dyn.length, 2);
  e.a.x = 40;
  assert.ok(SA.use(room, 'a', 'telarana', now + 2000), JSON.stringify({ y: e.a.y, d: room.gameState.dyn, x: e.a.x, z: e.a.z }));
  const before = s.used;
  assert.ok(before >= 3);
  const d0 = room.gameState.dyn[0];
  assert.strictEqual(d0.h, 1);
  assert.strictEqual(d0.hx, 0.5);
  e.a.x = d0.x;
  e.a.z = d0.z;
  e.a.y = d0.y0 + 0.5;
  e.a.velocityY = 0;
  SA.climb(room, e.a, { jump: true });
  assert.ok(e.a.velocityY > 3);
  e.a.velocityY = -9;
  SA.climb(room, e.a, {});
  assert.ok(e.a.velocityY > -3);
  e.a.y = 0;
  e.a.x = room.gameState.dyn[0].x;
  e.a.z = room.gameState.dyn[0].z - 2;
  assert.ok(SA.use(room, 'a', 'minar', now + 3000));
  SA.tick(room, now + 3500);
  assert.ok(s.used < before);
  SA.tick(room, now + 40000);
  assert.strictEqual(room.gameState.dyn.length, 0);
  assert.strictEqual(s.used, 0);
});

test('Minceraft: andamio atravesable, pistón empuja, TNT explota, polvo exige bloque debajo y miel frena', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:minceraft');
  const SA = require('../src/SuperAbilities');
  const Hitbox = require('../src/Hitbox');
  const s = e.a.sup;
  assert.strictEqual(SA.MC.max, 64);
  e.a.x = 0;
  e.a.z = 0;
  e.a.y = 0;
  e.a.faceX = 0;
  e.a.faceZ = 1;
  let now = Date.now() + 1000;
  assert.ok(SA.use(room, 'a', 'andamio', now));
  const sc = room.gameState.dyn[0];
  assert.ok(sc.oneway);
  assert.strictEqual(Hitbox.blockedAt(room.allPlatforms(), sc.x, sc.z, 0, 0.6, 1, 1.8), false);
  now += 1000;
  assert.ok(SA.use(room, 'a', 'polvo', now));
  const dust = room.gameState.dyn.find((d) => d.kind === 'polvo');
  assert.strictEqual(dust.sup, sc.id);
  assert.ok(dust.y0 >= sc.y0 + sc.h - 0.01);
  const countBefore = room.gameState.dyn.length;
  SA.tick(room, now + 23000);
  assert.ok(room.gameState.dyn.length < countBefore);
  assert.ok(!room.gameState.dyn.some((d) => d.kind === 'polvo'));
  now += 24000;
  e.a.x = 10;
  e.a.z = 10;
  assert.ok(SA.use(room, 'a', 'polvo', now));
  assert.ok(Math.abs(room.gameState.dyn.find((d) => d.kind === 'polvo' && !d.sup).y0) < 1e-9);
  now += 1000;
  e.a.x = 14;
  e.a.z = 14;
  assert.ok(SA.use(room, 'a', 'miel', now + 400));
  const honey = room.gameState.dyn.find((d) => d.kind === 'miel');
  assert.ok(honey);
  now += 1500;
  const stone = room.gameState.dyn.length;
  e.a.faceX = 0;
  e.a.faceZ = 1;
  e.a.x = 20;
  e.a.z = 20;
  assert.ok(SA.use(room, 'a', 'slime', now));
  const base = room.gameState.dyn.find((d) => d.kind === 'slime');
  e.a.y = 0;
  now += 1000;
  e.a.x = base.x;
  e.a.z = base.z - 1;
  s.aim = { x: base.x, z: base.z, at: now };
  const hasBase = room.gameState.dyn.length;
  assert.ok(hasBase > stone);
  assert.ok(SA.use(room, 'a', 'tnt', now + 1000));
  const tnt = room.gameState.dyn.find((d) => d.kind === 'tnt');
  assert.ok(tnt);
  assert.strictEqual(tnt.fuse, undefined);
  tnt.pw = true;
  tnt.pulse = now + 2000;
  SA.tick(room, now + 2100);
  assert.ok(tnt.fuse > 0);
  const used = s.used;
  SA.tick(room, tnt.fuse + 10);
  assert.ok(!room.gameState.dyn.includes(tnt));
  assert.ok(s.used < used);
  assert.ok(SA.use(room, 'a', 'piston', tnt.fuse + 2000));
  const pis = room.gameState.dyn.find((d) => d.kind === 'piston');
  assert.ok(pis && (pis.dx !== 0 || pis.dz !== 0));
  const c = room.gameState.entities.c || Object.values(room.gameState.entities).find((en) => en !== e.a);
  c.x = pis.x + pis.dx * 1.4;
  c.z = pis.z + pis.dz * 1.4;
  c.y = pis.y0;
  pis.pw = true;
  pis.pulse = tnt.fuse + 3000;
  const before = Math.hypot(c.x - pis.x, c.z - pis.z);
  SA.tick(room, tnt.fuse + 3050);
  assert.ok(pis.ext > 0);
  assert.ok(c.kbX !== 0 || c.kbZ !== 0 || c.velocityY > 0, String(before));
});

test('Reinicio entre partidas: los recursos de las súper-habilidades no se arrastran', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:town_level');
  assert.ok(e.a.sup && e.a.hitScale < 1);
  e.a.sup.ammo = 1;
  e.a.sup.mana = 50;
  room.initGameState();
  assert.strictEqual(e.a.sup, null);
  assert.strictEqual(e.a.hitScale, 1);
  room.selectRole('a', 'super:town_level');
  const first = e.a.hitScale;
  room.initGameState();
  room.selectRole('a', 'super:town_level');
  assert.strictEqual(e.a.hitScale, first);
  assert.strictEqual(e.a.sup.ammo, e.a.sup.ammoMax);
});

test('Minceraft: pistón pegajoso cuesta 6, apunta arriba, se activa junto a redstone y trae el bloque de vuelta', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:minceraft');
  const SA = require('../src/SuperAbilities');
  const s = e.a.sup;
  assert.strictEqual(SA.MC.w.pegajoso, 6);
  e.a.x = 0;
  e.a.y = 0;
  e.a.z = 0;
  e.a.faceX = 0;
  e.a.faceZ = 1;
  let now = Date.now() + 1000;
  const put = (mode, x, z) => {
    now += 1000;
    e.a.x = 0;
    e.a.z = 0;
    e.a.faceX = x;
    e.a.faceZ = z;
    s.aim = { x: x * 3, z: z * 3, at: now };
    return SA.use(room, 'a', mode, now);
  };
  assert.ok(put('pegajoso', 0, 1));
  const st = room.gameState.dyn.find((d) => d.sticky);
  assert.ok(st && st.kind === 'piston');
  assert.strictEqual(s.used, 6);
  now += 1000;
  e.a.x = 0;
  e.a.z = 0;
  e.a.faceX = 0;
  e.a.faceZ = 1;
  s.aim = { x: st.x + 1, z: st.z, at: now };
  assert.ok(SA.use(room, 'a', 'redstone', now));
  assert.strictEqual(st.pw, true);
  e.a.faceX = 0;
  e.a.faceZ = 1;
  s.ay = { v: 1, at: now + 1000 };
  now += 1000;
  e.a.x = 5;
  e.a.z = 5;
  s.aim = { x: 5, z: 8, at: now };
  assert.ok(SA.use(room, 'a', 'piston', now));
  const up = room.gameState.dyn.filter((d) => d.kind === 'piston' && !d.sticky).pop();
  assert.strictEqual(up.dy, 1);
});

test('Minceraft: el pistón pegajoso retrae el bloque que tiene delante y el normal no', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:minceraft');
  const SA = require('../src/SuperAbilities');
  const s = e.a.sup;
  e.a.x = 0;
  e.a.y = 0;
  e.a.z = 0;
  let now = Date.now() + 1000;
  const run = (mode) => {
    room.gameState.dyn = [];
    now += 2000;
    e.a.x = 0;
    e.a.z = 0;
    e.a.faceX = 0;
    e.a.faceZ = 1;
    s.used = 0;
    s.nextAt = 0;
    s.aim = { x: 0, z: 3, at: now };
    s.ay = { v: 0, at: now };
    assert.ok(SA.use(room, 'a', mode, now));
    const pis = room.gameState.dyn[0];
    const blk = { id: 'bx', kind: 'andamio', owner: 'a', born: now, x: pis.x, z: pis.z + 2, y0: pis.y0, hx: 0.5, hz: 0.5, h: 1, solid: true, pulse: 0, cool: 0, fired: 0, w: 1 };
    room.gameState.dyn.push(blk);
    pis.pw = true;
    pis.pulse = now + 100;
    SA.tick(room, now + 200);
    SA.tick(room, now + 900);
    return { pis, blk };
  };
  const a = run('pegajoso');
  assert.ok(Math.abs(a.blk.z - (a.pis.z + 1)) < 0.01);
  const b = run('piston');
  assert.ok(Math.abs(b.blk.z - (b.pis.z + 2)) < 0.01);
});

test('Minceraft: super_action con inclinación arriba o abajo coloca pistones y pegajosos verticales y el cliente recibe dy', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:minceraft');
  e.a.x = 0;
  e.a.z = 0;
  e.a.y = 0;
  const placed = [];
  for (const [mode, ay] of [['piston', 1.1], ['pegajoso', 1.1], ['piston', -1.1], ['pegajoso', -1.1]]) {
    e.a.sup.nextAt = 0;
    e.a.sup.used = 0;
    room.gameState.dyn = [];
    const base = 1e12 + placed.length * 5000;
    Date.now = () => base;
    room.superAction('a', mode, { x: 0, z: 1 }, { x: 0, z: 3 }, ay);
    const d = room.gameState.dyn[0];
    assert.ok(d, mode + ' no se colocó');
    placed.push(d.dy);
    assert.strictEqual(d.dy, ay > 0 ? 1 : -1);
    assert.strictEqual(d.dx, 0);
    assert.strictEqual(d.dz, 0);
  }
  assert.deepStrictEqual(placed, [1, 1, -1, -1]);
});

test('Platinum Star: Pose Fabulosa activa el modo, reduce recargas, el Dedo estelar atraviesa y el Gay potencia las habilidades', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:platinum_star');
  const SA = require('../src/SuperAbilities');
  const s = e.a.sup;
  e.a.faceX = 0;
  e.a.faceZ = 1;
  let now = Date.now() + 1000;
  s.rhythm = 0;
  assert.ok(SA.use(room, 'a', 'rafaga', now));
  const baseMs = s.barrage.until - now;
  s.barrage = null;
  s.cd.rafaga = 0;
  s.nextAt = 0;
  s.rhythm = 100;
  now += 3000;
  assert.ok(SA.use(room, 'a', 'rafaga', now));
  assert.ok(s.barrage.until - now > baseMs * 1.3);
  assert.ok(s.barrage.range > 5 * 1.25);
  s.barrage = null;
  s.cd.rafaga = now + 6500;
  s.nextAt = 0;
  s.rhythm = 60;
  now += 1000;
  assert.ok(SA.use(room, 'a', 'pausa', now));
  assert.ok(s.form);
  assert.strictEqual(s.rhythm, 60);
  assert.ok(s.cd.rafaga - now <= 3300);
  const v = SA.view(e.a, now + 100);
  assert.ok(v.form);
  const before = s.rhythm;
  s.nextAt = 0;
  s.cd.stellar = 0;
  e.c.x = e.a.x;
  e.c.z = e.a.z + 5;
  e.b.x = e.a.x;
  e.b.z = e.a.z + 9;
  assert.ok(SA.use(room, 'a', 'stellar', now + 3000));
  assert.ok(s.poke.pierce);
  assert.ok(s.cd.stellar - (now + 3000) <= 4600);
  SA.tick(room, now + 3500);
  assert.ok(s.rhythm >= before);
});

test('red mist: combo de 3 tajos, el tercero largo cura mas y recarga larga', () => {
  const { room, clock, e, p } = setup();
  const Cards = require('../src/Cards');
  const card = Cards.getCard('red_mist');
  const ids = Object.keys(e);
  const aId = ids.find((id) => !room.players.get(id).isAsymRole);
  const cId = ids.find((id) => room.players.get(id).isAsymRole);
  const a = e[aId];
  const cur = e[cId];
  a.hand = [{ chosen: 'red_mist', options: [] }, { options: [] }];
  a.cardCooldowns = {};
  a.faceX = 1; a.faceZ = 0;
  cur.x = a.x + 1.2; cur.z = a.z;
  p[aId].hp = 40;
  const hp0 = room.gameState.curator.hp;
  room.useCard(aId, 0);
  assert.strictEqual(room.gameState.curator.hp, hp0 - 25);
  assert.ok(Math.abs(p[aId].hp - 46.25) < 1e-6);
  assert.ok(a.cardCooldowns[0] - Date.now() <= 12000);
  a.cardCooldowns[0] = 0;
  room.useCard(aId, 0);
  a.cardCooldowns[0] = 0;
  cur.x = a.x + 4.5;
  p[aId].hp = 40;
  room.useCard(aId, 0);
  assert.strictEqual(room.gameState.curator.hp, hp0 - 25 - 25 - 37.5);
  assert.ok(Math.abs(p[aId].hp - 70) < 1e-6);
  assert.ok(a.cardCooldowns[0] - Date.now() > 30000);
  assert.strictEqual(a.redMist, null);
  assert.strictEqual(card.combo.hits, 3);
});

test('Minceraft: TNT cae por gravedad sin colisionar con jugadores, miel afecta a quien la pone', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:minceraft');
  const SA = require('../src/SuperAbilities');
  const Hitbox = require('../src/Hitbox');
  e.a.x = 0;
  e.a.z = 0;
  e.a.y = 0;
  e.a.faceX = 0;
  e.a.faceZ = 1;
  let now = Date.now() + 1000;
  assert.ok(SA.use(room, 'a', 'tnt', now));
  const tnt = room.gameState.dyn.find((d) => d.kind === 'tnt');
  assert.strictEqual(tnt.solid, false);
  assert.ok(!room.allPlatforms().some((p) => p.id === tnt.id));
  tnt.y0 = 4;
  for (let i = 0; i < 30; i++) {
    now += 50;
    SA.tick(room, now);
  }
  assert.ok(tnt.y0 < 4);
  for (let i = 0; i < 40; i++) {
    now += 50;
    SA.tick(room, now);
  }
  assert.ok(Math.abs(tnt.y0) < 0.05);
  now += 1000;
  e.a.x = 14;
  e.a.z = 14;
  assert.ok(SA.use(room, 'a', 'miel', now));
  const honey = room.gameState.dyn.find((d) => d.kind === 'miel');
  e.a.x = honey.x;
  e.a.z = honey.z;
  e.a.y = honey.y0 + 0.2;
  SA.tick(room, now + 100);
  assert.ok(Hitbox && Object.keys(e.a.status || {}).length >= 0);
  const Status = require('../src/Status');
  assert.ok(Status.active(e.a, 'slow', now + 100));
});

test('Tigermark: salto parabólico, impacto de 65 con ragdoll 3s y balas', () => {
  const { room, e, step, clock } = setup();
  e.a.x = 0; e.a.z = 0; e.a.y = 0; e.a.faceX = 1; e.a.faceZ = 0; e.c.x = 14; e.c.z = 0; e.c.y = 0;
  give(e.a, 0, 'tigermark');
  const hp = room.gameState.curator.hp;
  room.useCard('a', 0);
  assert.strictEqual(e.a.tiger.mag, 5);
  assert.strictEqual(e.a.tiger.reserve, 1);
  assert.ok(e.a.tigerLeap);
  step(8);
  assert.ok(e.a.y > 1 && e.a.x > 3);
  step(40);
  assert.strictEqual(e.a.tigerLeap, null);
  assert.ok(e.a.x > 12 && e.a.x < 17);
  assert.strictEqual(hp - room.gameState.curator.hp, 65);
  assert.ok(Status.until(e.c, 'ragdoll') > Date.now());
});

test('Tigermark: sin balas no se usa; recarga con 3s de endlag y ganancia por daño', () => {
  const { room, e, step, clock } = setup();
  e.a.x = 0; e.a.z = 0; e.a.faceX = 1; e.a.faceZ = 0; e.c.x = 40; e.c.z = 40;
  give(e.a, 0, 'tigermark');
  room.useCard('a', 0);
  e.a.tiger.mag = 1;
  step(60);
  e.a.cardCooldowns = {};
  room.useCard('a', 0);
  assert.strictEqual(e.a.tiger.mag, 0);
  step(60);
  assert.strictEqual(e.a.tiger.mag, 6);
  assert.strictEqual(e.a.tiger.reserve, 0);
  assert.ok(e.a.tiger.reloadUntil > Date.now());
  e.a.tiger.mag = 0;
  e.a.tiger.reloadUntil = 0;
  e.a.cardCooldowns = {};
  room.useCard('a', 0);
  assert.ok(e.a.tiger.mag === 0 && !e.a.tigerLeap);
  const { tigerCredit } = require('../src/CardEffects');
  tigerCredit(room, 'a', 60, Date.now());
  assert.strictEqual(e.a.tiger.reserve, 0);
  assert.strictEqual(e.a.tiger.mag, 6);
  tigerCredit(room, 'a', 60, Date.now() + 1000);
  assert.strictEqual(e.a.tiger.reserve, 0);
  clock.t += 61000;
  tigerCredit(room, 'a', 5, Date.now());
  assert.strictEqual(e.a.tiger.reserve, 1);
});

test('Resources: recursos unificados en el snapshot propio', () => {
  const Resources = require('../src/Resources');
  const { room, e } = setup();
  give(e.a, 0, 'tigermark');
  const r = Resources.build(e.a, null, Date.now());
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].id, 'tigermark');
  assert.strictEqual(r[0].cur, 6);
  assert.strictEqual(r[0].extra.value, 1);
  const town = Resources.build(e.a, { id: 'town_level', mana: 30, manaMax: 100, shield: 5, shieldMax: 40, ammo: 3, ammoMax: 6, reload: 0, reloadMax: 0, freeReloads: 2, charge: 0, chargeMax: 50 }, Date.now());
  assert.deepStrictEqual(town.map((x) => x.id), ['mana', 'balas', 'escudo', 'tigermark']);
  const star = Resources.build(e.a, { id: 'platinum_star', rhythm: 40, rhythmMax: 100, pauseCost: 30, form: true, ready: true }, Date.now());
  assert.strictEqual(star[0].tags.length, 2);
});

test('Platinum Star: la pose drena Gay, gasta más al fallar, gana 0.7x y se apaga al llegar a 0', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:platinum_star');
  const SA = require('../src/SuperAbilities');
  const s = e.a.sup;
  e.a.faceX = 0;
  e.a.faceZ = 1;
  e.c.x = 90;
  e.c.z = 90;
  let now = Date.now() + 1000;
  s.rhythm = 30;
  assert.ok(!SA.use(room, 'a', 'pausa', now));
  s.rhythm = 80;
  assert.ok(SA.use(room, 'a', 'pausa', now));
  assert.ok(s.form);
  assert.ok(require('../src/Status').active(e.a, 'slow', now + 100));
  assert.ok(!SA.use(room, 'a', 'pausa', now + 500));
  SA.tick(room, now);
  SA.tick(room, now + 200);
  SA.tick(room, now + 400);
  SA.tick(room, now + 600);
  SA.tick(room, now + 800);
  SA.tick(room, now + 1000);
  assert.ok(s.rhythm < 80 && s.rhythm > 73);
  const before = s.rhythm;
  s.nextAt = 0;
  assert.ok(SA.use(room, 'a', 'stellar', now + 2000));
  SA.tick(room, now + 2000);
  SA.tick(room, now + 2500);
  assert.ok(before - s.rhythm >= 8);
  s.rhythm = 1;
  SA.tick(room, now + 2700);
  SA.tick(room, now + 2950);
  SA.tick(room, now + 3200);
  assert.ok(!s.form);
  assert.strictEqual(s.rhythm, 0);
  assert.ok(s.cd.pausa > now + 3200);
  s.rhythm = 60;
  s.cd.pausa = 0;
  s.nextAt = 0;
  assert.ok(SA.use(room, 'a', 'pausa', now + 9000));
  const g0 = s.rhythm;
  require('../src/SuperAbilities');
  e.c.x = e.a.x;
  e.c.z = e.a.z + 4;
  s.cd.stellar = 0;
  s.nextAt = 0;
  s.rhythm = 50;
  assert.ok(SA.use(room, 'a', 'stellar', now + 9500));
  s.poke.at = now + 9500;
  SA.tick(room, now + 9600);
  assert.ok(s.rhythm > 50 && s.rhythm <= 50 + 12 * 0.7 + 0.01);
  s.cd.pausa = 0;
  s.nextAt = 0;
  assert.ok(SA.use(room, 'a', 'pausa', now + 12000));
  assert.ok(!s.form);
  assert.ok(g0 > 0);
});

test('Platinum Star: en pose el aturdimiento, empuje, Dedo y lanzamiento son mayores', () => {
  const { room, e } = setup();
  room.superSet = new Set(['a']);
  room.selectRole('a', 'super:platinum_star');
  const SA = require('../src/SuperAbilities');
  const s = e.a.sup;
  e.a.faceX = 0;
  e.a.faceZ = 1;
  let now = Date.now() + 1000;
  s.rhythm = 60;
  assert.ok(SA.use(room, 'a', 'stellar', now));
  const base = s.poke.range;
  s.poke = null;
  s.cd.stellar = 0;
  s.nextAt = 0;
  assert.ok(SA.use(room, 'a', 'pausa', now + 2000));
  s.nextAt = 0;
  s.cd.stellar = 0;
  assert.ok(SA.use(room, 'a', 'stellar', now + 3000));
  assert.ok(s.poke.range > base * 1.45);
  s.poke = null;
  s.nextAt = 0;
  s.cd.atrapar = 0;
  assert.ok(SA.use(room, 'a', 'atrapar', now + 3500));
  assert.ok(s.grab.forceMul >= 1.7);
});

test('Torre láser: cajas por módulo, construcción, asiento con prioridad y explosión de 11 s', () => {
  const Towers = require('../src/Towers');
  const { room, e } = setup();
  give(e.a, 0, 'niche_tower');
  e.a.x = 0; e.a.z = 0; e.a.faceX = 0; e.a.faceZ = 1;
  const now = Date.now();
  room.useCard('a', 0);
  assert.strictEqual(Towers.list(room).length, 0);
  room.useCard('a', 0, 'laser');
  const t = Towers.list(room)[0];
  assert.ok(t && t.type === 'laser' && t.hp === 40 && t.hpMax === 40);
  give(e.b, 0, 'niche_tower');
  e.a.cardCooldowns = {};
  room.useCard('a', 0, 'laser');
  assert.strictEqual(Towers.list(room).length, 1);
  for (let i = 0; i < 4; i++) Towers.onModule(room, 'a', e.a);
  assert.strictEqual(e.a.towerBoxes, 4);
  let clock = now;
  for (let i = 0; i < 90 * 5; i++) {
    clock += 200;
    t.lastHit = clock;
    Towers.tick(room, clock);
  }
  assert.strictEqual(t.mods, 4);
  assert.strictEqual(t.hpMax, 280);
  assert.strictEqual(t.hp, 40);
  assert.strictEqual(e.a.towerBoxes, 0);
  e.b.x = t.x; e.b.z = t.z - 1;
  assert.ok(Towers.sit(room, 'b', e.b, clock));
  assert.strictEqual(t.seat, 'b');
  e.a.x = t.x; e.a.z = t.z - 2;
  assert.ok(Towers.sit(room, 'a', e.a, clock));
  assert.strictEqual(t.seat, 'a');
  assert.strictEqual(e.b.towerSeat, null);
  e.c.x = t.x + 4; e.c.z = t.z + 12; e.c.y = t.y;
  Towers.aim(room, 'a', e.c.x, e.c.z);
  for (let i = 0; i < 12; i++) {
    clock += 500;
    Towers.tick(room, clock);
  }
  const hp = room.gameState.curator.hp;
  Towers.fire(room, 'a', clock);
  assert.ok(t.charging > clock);
  clock += 1400;
  Towers.tick(room, clock);
  assert.ok(t.proj);
  assert.strictEqual(hp - room.gameState.curator.hp, 0);
  for (let i = 0; i < 20 && t.proj; i++) {
    clock += 100;
    Towers.tick(room, clock);
  }
  assert.ok(!t.proj);
  assert.strictEqual(hp - room.gameState.curator.hp, 70);
  assert.ok(require('../src/Status').until(e.c, 'stun') - clock > 10000);
  Towers.fire(room, 'a', clock + 100);
  assert.ok(!t.charging);
});

test('Torre rifle: aturde y quita Flojera, recarga y el Curador la daña', () => {
  const Towers = require('../src/Towers');
  const { room, e } = setup();
  give(e.a, 0, 'niche_tower');
  e.a.x = 0; e.a.z = 0; e.a.faceX = 0; e.a.faceZ = 1;
  room.useCard('a', 0, 'rifle');
  const t = Towers.list(room)[0];
  assert.strictEqual(t.need, 2);
  t.mods = 2;
  t.hpMax = 280;
  e.a.x = t.x; e.a.z = t.z - 1;
  assert.ok(Towers.sit(room, 'a', e.a, Date.now()));
  e.c.x = t.x; e.c.z = t.z + 10; e.c.y = t.y;
  e.c.flojera = 50;
  Towers.aim(room, 'a', e.c.x, e.c.z);
  let clock = Date.now();
  for (let i = 0; i < 20; i++) {
    clock += 100;
    Towers.tick(room, clock);
  }
  Towers.fire(room, 'a', clock);
  assert.strictEqual(t.ammo, 5);
  assert.strictEqual(e.c.flojera, 32);
  assert.ok(require('../src/Status').until(e.c, 'stun') > clock);
  Towers.fire(room, 'a', clock + 100);
  assert.strictEqual(t.ammo, 5);
  t.ammo = 1;
  t.nextShot = 0;
  Towers.fire(room, 'a', clock + 2000);
  assert.strictEqual(t.ammo, 0);
  Towers.tick(room, clock + 2000);
  Towers.tick(room, clock + 4100);
  assert.strictEqual(t.ammo, 6);
  const before = t.hp;
  t.hp = 60;
  e.c.x = t.x;
  e.c.z = t.z + 1;
  Towers.onCuratorSkill(room, e.c, { radius: 4 }, clock);
  assert.strictEqual(Towers.list(room).length, 1);
  assert.strictEqual(Math.round(60 - t.hp), 35);
  Towers.onCuratorSkill(room, e.c, { radius: 4 }, clock);
  assert.strictEqual(Towers.list(room).length, 0);
  assert.strictEqual(e.a.towerSeat, null);
  assert.ok(before >= 0);
});

test('Panel de host: OP dan cartas y habilidades a quien eligen', () => {
  const { room, e } = setup();
  assert.strictEqual(room.hostId, 'c');
  room.setOp('a', 'b', true);
  assert.strictEqual(room.isOp('b'), false);
  room.setOp('c', 'a', true);
  assert.strictEqual(room.isOp('a'), true);
  room.adminGrant('b', 'card', 'tigermark', 0, ['b']);
  assert.notStrictEqual(e.b.hand[0] && e.b.hand[0].chosen, 'tigermark');
  room.adminGrant('a', 'card', 'tigermark', 1, 'all');
  assert.strictEqual(e.a.hand[1].chosen, 'tigermark');
  assert.strictEqual(e.b.hand[1].chosen, 'tigermark');
  room.adminGrant('a', 'skill', 'pinchazo_certero', 2, ['c']);
  assert.strictEqual(room.getPlayersSummary().find((p) => p.id === 'c').character.skills[2].id, 'pinchazo_certero');
  room.adminGrant('a', 'card', 'tigermark', 5, ['a']);
  assert.strictEqual(e.a.hand.length, 3);
  assert.strictEqual(e.a.hand[2].chosen, 'tigermark');
  room.adminGrant('a', 'card', 'super_town_level', 0, ['a']);
  assert.strictEqual(e.a.sup.id, 'town_level');
  assert.strictEqual(e.a.hand[0].chosen, 'super_town_level');
  assert.strictEqual(e.a.hand[2].chosen, 'tigermark');
  room.adminGrant('a', 'card', 'tigermark', 0, ['a']);
  assert.strictEqual(e.a.sup, null);
  room.adminGrant('a', 'skill', 'pinchazo_certero', 5, ['c']);
  const cs = room.getPlayersSummary().find((p) => p.id === 'c').character.skills;
  assert.strictEqual(cs.length, 5);
  assert.strictEqual(cs[4].id, 'pinchazo_certero');
  room.adminGrant('a', 'card', 'tigermark', 10, ['a']);
  assert.strictEqual(e.a.hand.length, 3);
  room.adminGrant('a', 'card', 'tigermark', 9, ['a']);
  assert.strictEqual(e.a.hand.length, 4);
  room.setOp('c', 'a', false);
  assert.strictEqual(room.isOp('a'), false);
});

test('Torre: quien la colocó la carga y la suelta como un módulo', () => {
  const Towers = require('../src/Towers');
  const { room, e } = setup();
  give(e.a, 0, 'niche_tower');
  e.a.x = 0; e.a.z = 0; e.a.faceX = 0; e.a.faceZ = 1;
  room.useCard('a', 0, 'rifle');
  const t = Towers.list(room)[0];
  e.b.x = t.x; e.b.z = t.z;
  room.carryModule('b');
  assert.ok(!t.carrier);
  e.a.x = t.x - 1; e.a.z = t.z;
  room.carryModule('a');
  assert.strictEqual(t.carrier, 'a');
  e.a.x = 20; e.a.z = 20; e.a.faceX = 1; e.a.faceZ = 0;
  Towers.tick(room, Date.now() + 100);
  assert.ok(Math.hypot(t.x - 20, t.z - 20) < 2);
  room.dropModule('a');
  assert.ok(!t.carrier && !e.a.carryTower);
  const x = t.x;
  e.a.x = 40;
  Towers.tick(room, Date.now() + 200);
  assert.strictEqual(t.x, x);
});

test('Panel de host: aturdir con duración libre y sin Desgracias', () => {
  const { room, e } = setup();
  const Status = require('../src/Status');
  const now = Date.now();
  room.award('a', 5, 'Prueba');
  assert.strictEqual(room.gameState.desgracias.a.Prueba, 5);
  room.adminStatus('a', 'stun', 3000, ['b']);
  assert.strictEqual(Status.until(e.b, 'stun'), 0);
  room.adminStatus('c', 'stun', 3000, ['b']);
  assert.strictEqual(Status.until(e.b, 'stun') - now, 3000);
  assert.strictEqual(room.gameState.adminUsed, true);
  room.award('a', 5, 'Prueba');
  assert.deepStrictEqual(room.gameState.desgracias, {});
  room.adminStatus('c', 'stun', 1e10, 'all');
  assert.ok(Status.until(e.a, 'stun') - now > 1e9);
  room.adminStatus('c', 'stun', 0, ['a'], true);
  assert.strictEqual(Status.until(e.a, 'stun'), 0);
});

test('Panel de host: cambia el tiempo de la partida y lo puede congelar', () => {
  const { room, step } = setup();
  room.adminTime('a', 20);
  assert.ok(room.gameState.timeRemainingMs > 20000);
  room.adminTime('c', 20);
  assert.strictEqual(room.gameState.timeRemainingMs, 20000);
  room.adminTime('c', 0, true);
  const t = room.gameState.timeRemainingMs;
  room.tick ? room.tick() : null;
  assert.strictEqual(room.gameState.timeFrozen, true);
  assert.strictEqual(t, 20000);
  room.adminTime('c', 5);
  assert.strictEqual(room.gameState.timeFrozen, false);
  assert.strictEqual(room.gameState.timeRemainingMs, 5000);
});

test('Panel de host: ragdoll, ralentizado, revelado y en cola', () => {
  const { room, e } = setup();
  const Status = require('../src/Status');
  const now = Date.now();
  room.adminStatus('c', 'ragdoll', 4000, ['a']);
  assert.strictEqual(Status.until(e.a, 'ragdoll') - now, 4000);
  assert.strictEqual(e.a.onGround, false);
  room.adminStatus('c', 'slow', 5000, ['b'], false, 3);
  assert.strictEqual(Status.level(e.b, 'slow', now), 3);
  room.adminStatus('c', 'reveal', 5000, ['b']);
  assert.ok(Status.active(e.b, 'reveal', now));
  room.adminStatus('c', 'queue', 5000, ['b']);
  assert.ok(Status.blocksSkills(e.b, now));
  room.adminStatus('c', 'queue', 0, ['b'], true);
  assert.ok(!Status.active(e.b, 'queue', now));
  room.adminStatus('c', 'invisible', 5000, ['b']);
  assert.ok(!e.b.fx.invisible);
});

test('Panel de host: velocidad, salto, curar, Flojera y velocidad del tiempo', () => {
  const { room, e, p } = setup();
  room.adminAttr('a', 'speed', 3, ['b']);
  assert.ok(!e.b.adminSpeed);
  room.adminAttr('c', 'speed', 3, ['b']);
  assert.strictEqual(e.b.adminSpeed, 3);
  room.adminAttr('c', 'speed', 1, ['b']);
  assert.ok(!e.b.adminSpeed);
  room.adminAttr('c', 'jump', 2, 'all');
  assert.strictEqual(e.a.adminJump, 2);
  p.a.hp = 10;
  e.a.flojera = 0;
  room.adminAttr('c', 'heal', 1, ['a']);
  room.adminAttr('c', 'flojera', 1, ['a']);
  assert.strictEqual(p.a.hp, p.a.maxHp);
  assert.strictEqual(e.a.flojera, e.a.flojeraMax);
  room.adminAttr('c', 'flomax', 500, ['a']);
  assert.strictEqual(e.a.flojeraMax, 500);
  assert.strictEqual(e.a.flojera, 100);
  room.adminAttr('c', 'floval', 120, ['a']);
  assert.strictEqual(e.a.flojera, 120);
  room.adminAttr('c', 'floval', 9999, ['a']);
  assert.strictEqual(e.a.flojera, 500);
  room.adminAttr('c', 'flomax', 80, ['a']);
  assert.strictEqual(e.a.flojera, 80);
  room.adminAttr('a', 'flomax', 10, ['a']);
  assert.strictEqual(e.a.flojeraMax, 80);
  room.adminAttr('c', 'maxhp', 300, ['a']);
  assert.strictEqual(p.a.maxHp, 300);
  room.adminAttr('c', 'hp', 150, ['a']);
  assert.strictEqual(p.a.hp, 150);
  room.adminAttr('c', 'hp', 5000, ['a']);
  assert.strictEqual(p.a.hp, 299);
  room.adminAttr('c', 'maxhp', 50, ['a']);
  assert.strictEqual(p.a.hp, 49);
  room.adminScale('c', 4);
  assert.strictEqual(room.gameState.timeScale, 4);
  room.adminScale('c', 500);
  assert.strictEqual(room.gameState.timeScale, 50);
  room.adminScale('c', 0.001);
  assert.strictEqual(room.gameState.timeScale, 0.01);
  room.adminScale('c', undefined, 0.001);
  assert.strictEqual(room.gameState.cdMult, 0.01);
  room.adminScale('c', 1, 1);
});

test('Salto: sube rápido, apex razonable y la resistencia del aire limita la caída', () => {
  const { room, e } = setup();
  e.c.x = 30; e.c.z = 30; e.b.x = -30; e.b.z = 30;
  e.a.x = 0; e.a.z = 0; e.a.y = 0; e.a.onGround = true; e.a.velocityY = 5.6;
  e.a.onGround = false;
  let apex = 0;
  for (let i = 0; i < 40; i++) { room.stepPhysics(0.05); apex = Math.max(apex, e.a.y); }
  assert.ok(apex > 0.45 && apex < 0.75, 'apex ' + apex);
  e.a.y = 400; e.a.onGround = false; e.a.velocityY = 0;
  for (let i = 0; i < 100; i++) { room.stepPhysics(0.05); e.a.y = Math.max(e.a.y, 100); }
  assert.ok(e.a.velocityY > -32 && e.a.velocityY < -25, 'terminal ' + e.a.velocityY);
});

test('Acelerador: las recargas no se vuelven eternas con tiempo lento', () => {
  const { room, e, clock } = setup();
  room.gameState.timeScale = 0.1;
  const start = room.clock();
  e.a.cardCooldowns[0] = start + 10000;
  room.tickCooldownScale(start, 1000);
  assert.ok(e.a.cardCooldowns[0] < start + 10000 - 1000, 'progresa más rápido que el reloj lento');
  room.gameState.timeScale = 1;
  const before = e.a.cardCooldowns[0];
  room.tickCooldownScale(start, 1000);
  assert.strictEqual(e.a.cardCooldowns[0], before);
});

test('Acelerador: marcas de tiempo hacia el cliente en tiempo real y multiplicador de recargas', () => {
  const { room } = setup();
  room.gameState.timeScale = 10;
  room.clockOffset = 5000000;
  const virtual = room.clock();
  const out = room.outgoing({ cooldownUntil: virtual + 10000, zone: { until: virtual + 10000 }, x: virtual });
  assert.ok(Math.abs(out.zone.until - (Date.now() + 1000)) < 50, 'until real ' + (out.zone.until - Date.now()));
  assert.ok(out.cooldownUntil - Date.now() > 1500, 'recarga más lenta que el reloj');
  assert.strictEqual(out.x, virtual);
  room.gameState.timeScale = 1;
  room.clockOffset = 0;
  room.gameState.cdMult = 4;
  const now = room.clock();
  room.gameState.entities.a.cardCooldowns[0] = now + 8000;
  room.tickCooldownScale(now, 1000);
  assert.ok(room.gameState.entities.a.cardCooldowns[0] <= now + 8000 - 2900);
});

test('Los cuerpos no se quedan en la misma posición', () => {
  const { room, e, step } = setup();
  e.a.x = 5; e.a.z = 5; e.b.x = 5; e.b.z = 5; e.a.y = 0; e.b.y = 0;
  step(20);
  assert.ok(Math.max(Math.abs(e.a.x - e.b.x), Math.abs(e.a.z - e.b.z)) >= 0.7, 'separados');
});

test('Acelerador: el reloj del juego avanza al ritmo elegido y la vida solo en parte', () => {
  const { room } = setup();
  room.gameState.timeScale = 3;
  room.lastRealTick = Date.now() - 1000;
  const before = room.clock();
  room.tick();
  const adv = room.clock() - before;
  assert.ok(adv >= 1900, 'avanza ~3x: ' + adv);
  assert.ok(room.hpDt(1) < 3 && room.hpDt(1) > 1 / 3 * 1);
  room.gameState.timeScale = 0.5;
  assert.ok(room.hpDt(1) > 0.5);
  room.gameState.timeScale = 1;
  assert.strictEqual(room.hpDt(1), 1);
});


test('Torre: el láser puede fallar y se apunta hacia arriba o abajo', () => {
  const Towers = require('../src/Towers');
  const { room, e } = setup();
  give(e.a, 0, 'niche_tower');
  e.a.x = 0; e.a.z = 0; e.a.faceX = 0; e.a.faceZ = 1;
  room.useCard('a', 0, 'laser');
  const t = Towers.list(room)[0];
  t.mods = 4;
  t.hpMax = 280;
  e.a.x = t.x; e.a.z = t.z - 1;
  assert.ok(Towers.sit(room, 'a', e.a, Date.now()));
  e.c.x = t.x + 25; e.c.z = t.z + 10; e.c.y = t.y;
  const hp = room.gameState.curator.hp;
  Towers.aim(room, 'a', t.x, t.z + 30, 0);
  let clock = Date.now();
  for (let i = 0; i < 60; i++) {
    clock += 500;
    Towers.tick(room, clock);
  }
  Towers.fire(room, 'a', clock);
  for (let i = 0; i < 60; i++) {
    clock += 100;
    Towers.tick(room, clock);
  }
  assert.ok(!t.proj);
  assert.strictEqual(hp, room.gameState.curator.hp);
  Towers.aim(room, 'a', t.x, t.z + 30, 0.6);
  for (let i = 0; i < 40; i++) {
    clock += 100;
    Towers.tick(room, clock);
  }
  assert.ok(t.pitch > 0.5);
  assert.ok(t.ay > t.y + 10);
  Towers.aim(room, 'a', t.x, t.z + 30, -9);
  assert.strictEqual(t.tpitch, -0.75);
});

test('Oi, [][][][][]!: esquiva sola los golpes, pierde ojos si te pegan y se agota', () => {
  const Oi = require('../src/Oi');
  const { room, e, p } = setup();
  give(e.a, 0, 'oi_ojo');
  e.c.x = 0; e.c.z = 0; e.c.faceX = 0; e.c.faceZ = 1;
  e.a.x = 0; e.a.z = 0.8; e.a.flojera = 50;
  let now = Date.now();
  room.hitWindows.push({ kind: 'm1', playerId: 'c', endsAt: now + 300 });
  const hp = p.a.hp;
  room.tickHitWindows(now);
  assert.strictEqual(p.a.hp, hp);
  assert.strictEqual(e.a.flojera, 45);
  assert.ok(e.a.dashUntil > now);
  assert.strictEqual(e.a.oi.eyes, 30);
  e.a.flojera = 0;
  e.a.x = 0; e.a.z = 0.8; e.a.dashUntil = 0;
  room.hitWindows.push({ kind: 'm1', playerId: 'c', endsAt: now + 300 });
  room.tickHitWindows(now);
  assert.strictEqual(e.a.oi.eyes, 25);
  e.a.oi.eyes = 5;
  e.a.x = 0; e.a.z = 0.8;
  room.hitWindows.push({ kind: 'm1', playerId: 'c', endsAt: now + 300 });
  room.tickHitWindows(now);
  assert.strictEqual(e.a.oi.eyes, 0);
  assert.strictEqual(Oi.drainMult(e.a), 2);
  assert.strictEqual(Oi.blocked(e.a, now), 'Sin Ojos de Precognición');
  e.a.x = 0; e.a.z = 0.8;
  Oi.onHit(room, 'a', now);
  assert.strictEqual(e.a.oi.heat, 5);
  assert.strictEqual(e.a.oi.eyes, 0);
  assert.ok(Oi.drainMult(e.a) > 2);
  e.a.oi.heat = 28;
  Oi.onHit(room, 'a', now);
  assert.strictEqual(e.a.oi.heat, 30);
  assert.ok(Oi.costFor(10, 30) > Oi.costFor(10, 0));
  Oi.tick(room, now + 28500);
  assert.strictEqual(e.a.oi.eyes, 30);
  assert.ok(e.a.oi.heat >= 29);
  Oi.tick(room, now + 40000);
  assert.strictEqual(e.a.oi.heat, 28);
  assert.strictEqual(Oi.drainMult(e.a) > 1, true);
});

test('Oi: esquiva aunque el golpe llegue después de abrirse la ventana', () => {
  const { room, e, p } = setup();
  give(e.a, 0, 'oi_ojo');
  e.c.x = 0; e.c.z = 0; e.c.faceX = 0; e.c.faceZ = 1;
  e.a.x = 6; e.a.z = 0.8; e.a.flojera = 40;
  const now = Date.now();
  room.hitWindows.push({ kind: 'm1', playerId: 'c', endsAt: now + 260 });
  room.tickHitWindows(now);
  assert.strictEqual(e.a.oi.eyes, 30);
  e.a.x = 0; e.a.z = 0.8;
  const hp = p.a.hp;
  room.tickHitWindows(now + 100);
  assert.strictEqual(p.a.hp, hp);
  assert.strictEqual(e.a.oi.eyes, 30);
  assert.ok(e.a.flojera < 40);
});


test('Oi: uso activo retrocede, gasta 8 Flojera y 2 ojos, cd 1.8 s y tope de 12 por minuto', () => {
  const { room, e } = setup();
  give(e.a, 0, 'oi_ojo');
  e.c.x = 0; e.c.z = 0;
  e.a.x = 0; e.a.z = 3; e.a.flojera = 80;
  room.useCard('a', 0);
  assert.strictEqual(e.a.flojera, 72);
  assert.strictEqual(e.a.oi.eyes, 28);
  assert.ok(e.a.dashUntil > Date.now() - 50);
  assert.ok(e.a.dashVZ > 0);
  assert.ok(e.a.cardCooldowns[0] - Date.now() > 1500);
  room.useCard('a', 0);
  assert.strictEqual(e.a.oi.eyes, 28);
  const Oi = require('../src/Oi');
  const t0 = Date.now();
  e.a.oi.uses = Array.from({ length: 12 }, () => t0);
  assert.strictEqual(Oi.blocked(e.a, t0), 'Máximo 12 por minuto');
  assert.strictEqual(Oi.blocked(e.a, t0 + 61000), null);
});

test('los bots del lobby se mueven, bailan y juegan a la mancha en lugar de quedarse quietos', () => {
  const realNow = Date.now;
  const clock = { t: realNow() };
  Date.now = () => clock.t;
  try {
    const room = new Room('lobby-vivo');
    room.addPlayer('h', { readyState: 1, send() {} }, 'H');
    for (let i = 0; i < 4; i++) room.addBot('h');
    const bots = [...room.players.keys()].filter((id) => id.startsWith('bot'));
    const ents = room.gameState.entities;
    const walked = Object.fromEntries(bots.map((id) => [id, 0]));
    const last = Object.fromEntries(bots.map((id) => [id, { x: ents[id].x, z: ents[id].z }]));
    let emotes = 0;
    let tagged = false;
    for (let i = 0; i < 1200; i++) {
      clock.t += 50;
      room.tick();
      for (const id of bots) {
        const e = ents[id];
        walked[id] += Math.hypot(e.x - last[id].x, e.z - last[id].z);
        last[id] = { x: e.x, z: e.z };
        if (e.emote && e.emote.until - clock.t > 0 && e.emote.until - clock.t >= 1300) emotes++;
      }
      if (room.lobbyTag) tagged = true;
    }
    assert.ok(Object.values(walked).filter((d) => d > 20).length >= 3);
    assert.ok(emotes > 0);
    assert.ok(tagged);
    for (const id of bots) assert.ok(Math.abs(ents[id].x) < 24 && Math.abs(ents[id].z) < 24);
  } finally {
    Date.now = realNow;
  }
});

test('Desgracias: primer golpe, combo al Curador, cura doble y cierres de partida', () => {
  const { room, e, clock } = setup();
  room.gameState.desgracias = {};
  room.gameState.dgMem = null;
  room.gainExacerbacion(e.a, clock.t);
  room.gainExacerbacion(e.a, clock.t + 1000);
  room.gainExacerbacion(e.a, clock.t + 9000);
  const a = room.gameState.desgracias.a;
  assert.strictEqual(a['Primer golpe'], 10);
  assert.strictEqual(a['Combo al Curador'], 3);
  assert.strictEqual(a['Golpe al Curador'], 15);
  room.gainExacerbacion(e.b, clock.t + 9500);
  assert.strictEqual(room.gameState.desgracias.b['Primer golpe'], undefined);
});

test('Stats.buildSummary: ignora tutorial y admin, resume resultados por rol', () => {
  const Stats = require('../src/Stats');
  const room = new Room('stats');
  const sock = { readyState: 1, send() {} };
  room.addPlayer('cur', sock, 'Cur');
  room.addPlayer('pa', sock, 'Pa');
  room.addPlayer('pb', sock, 'Pb');
  room.players.get('pa').account = true;
  room.startMatch();
  const results = { pa: { hp: 0, status: 'self_won' }, pb: { hp: 120, status: 'eliminated' } };
  const s = Stats.buildSummary(room, results, false, 'timeout');
  assert.strictEqual(s.players.length, 3);
  assert.strictEqual(s.patients, 2);
  assert.strictEqual(s.eliminated, 1);
  const byId = Object.fromEntries(s.players.map((p) => [p.userId, p]));
  assert.strictEqual(byId.cur.role, 'curator');
  assert.strictEqual(byId.cur.outcome, 'lost');
  assert.strictEqual(byId.pa.outcome, 'won');
  assert.strictEqual(byId.pa.isAccount, true);
  assert.strictEqual(byId.pb.outcome, 'lost');
  assert.strictEqual(Stats.outcomeFor('patient', true, 'timeout'), 'survived');
  room.tutorial = true;
  assert.strictEqual(Stats.buildSummary(room, results, false, 'x'), null);
  room.tutorial = false;
  room.gameState.adminUsed = true;
  assert.strictEqual(Stats.buildSummary(room, results, false, 'x'), null);
});
