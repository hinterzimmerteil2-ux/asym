const { Room } = require('../src/Room');
const Characters = require('../src/Characters');

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const MATCHES = Number(args.matches || 10);
const PATIENTS = Number(args.patients || 5);
const MAP = args.map || null;
const MAX_TICKS = Number(args.maxTicks || 6000);

const realNow = Date.now.bind(Date);
const clock = { t: realNow() };
Date.now = () => clock.t;

function playOne(characterId) {
  const room = new Room(`sim-${Math.random().toString(36).slice(2, 7)}`);
  const quiet = { readyState: 0, send() {} };
  room.addPlayer('cur', quiet, 'Curador');
  room.players.get('cur').isBot = true;
  room.addPlayer('p0', quiet, 'P0');
  room.players.get('p0').isBot = true;
  for (let i = 1; i < PATIENTS; i++) {
    room.addPlayer(`p${i}`, quiet, `P${i}`);
    room.players.get(`p${i}`).isBot = true;
  }
  for (const [id, p] of room.players) {
    p.isAsymRole = id === 'cur';
    if (id === 'cur') p.characterId = characterId;
  }
  if (MAP) room.mapId = MAP;
  const skills = {};
  const cards = {};
  const useCard = room.useCard.bind(room);
  room.useCard = (pid, slot, variant) => {
    const e = room.gameState.entities[pid];
    const id = e && e.hand && e.hand[slot] && e.hand[slot].chosen;
    if (id) cards[id] = (cards[id] || 0) + 1;
    return useCard(pid, slot, variant);
  };
  const bp = room.broadcastPulse.bind(room);
  room.broadcastPulse = (payload) => {
    const k = payload && (payload.skillId || payload.skillName);
    if (k) skills[k] = (skills[k] || 0) + 1;
    return bp(payload);
  };
  const think = room.botThink.bind(room);
  room.botThink = (now) => {
    room.players.set('__obs', { isBot: false, ws: { readyState: 1, send() {} } });
    try { return think(now); } finally { room.players.delete('__obs'); }
  };
  let outcome = null;
  const bc = room.broadcast.bind(room);
  room.broadcast = (type, payload) => {
    if (payload && payload.patientResults && 'curatorWon' in payload) outcome = payload;
    return bc(type, payload);
  };
  room.startMatch();
  const t0 = clock.t;
  let ticks = 0;
  while (!outcome && ticks < MAX_TICKS) {
    clock.t += 50;
    room.tick();
    ticks++;
  }
  const results = outcome ? outcome.patientResults : {};
  const eliminated = Object.values(results).filter((r) => r.status === 'eliminated').length;
  const survivors = Object.values(results).filter((r) => r.status === 'self_won' || r.status === 'timeout').length;
  return { won: outcome ? outcome.curatorWon : null, reason: outcome ? outcome.reason : 'sim_limit', seconds: (clock.t - t0) / 1000, eliminated, survivors, skills, cards };
}

const out = {};
const ids = args.character ? [args.character] : Object.keys(Characters.CHARACTERS);
for (const id of ids) {
  const rows = [];
  const started = realNow();
  for (let i = 0; i < MATCHES; i++) {
    try { rows.push(playOne(id)); } catch (e) { rows.push({ won: null, reason: `error: ${e.message}`, skills: {}, cards: {}, seconds: 0, eliminated: 0, survivors: 0 }); }
  }
  const done = rows.filter((r) => r.won !== null);
  const wins = done.filter((r) => r.won).length;
  const sum = (key) => rows.reduce((acc, r) => { for (const [k, v] of Object.entries(r[key])) acc[k] = (acc[k] || 0) + v; return acc; }, {});
  const reasons = {};
  rows.forEach((r) => { reasons[r.reason] = (reasons[r.reason] || 0) + 1; });
  out[id] = {
    matches: rows.length,
    finished: done.length,
    curatorWinRate: done.length ? +(wins / done.length).toFixed(2) : null,
    avgSeconds: done.length ? Math.round(done.reduce((a, r) => a + r.seconds, 0) / done.length) : null,
    avgEliminated: +(rows.reduce((a, r) => a + r.eliminated, 0) / rows.length).toFixed(2),
    reasons,
    skillUse: sum('skills'),
    cardUse: sum('cards'),
    realSeconds: Math.round((realNow() - started) / 1000),
  };
}
Date.now = realNow;
console.log(JSON.stringify(out, null, 1));
const broken = Object.values(out).some((v) => Object.keys(v.reasons).some((r) => r.startsWith('error')) || v.finished === 0);
process.exit(args.check && broken ? 1 : 0);
