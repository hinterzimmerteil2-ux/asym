import { getSettings } from './settings';

let ctx = null;
let master = null;
let noiseBuf = null;
const L = { x: 0, y: 0, z: 0, yaw: 0 };
const MAX_DIST = 28;
const stepAcc = new Map();
const lastPos = new Map();

function ensure() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function unlockAudio() {
  ensure();
}

export function setListener(x, y, z, yaw) {
  L.x = x; L.y = y; L.z = z; L.yaw = yaw;
}

function spatial(x, y, z, own) {
  const dx = x - L.x;
  const dz = z - L.z;
  const dist = Math.hypot(dx, dz);
  if (!own && dist > MAX_DIST) return null;
  const rx = -Math.cos(L.yaw);
  const rz = Math.sin(L.yaw);
  const pan = own || dist < 0.01 ? 0 : Math.max(-1, Math.min(1, (dx * rx + dz * rz) / dist));
  const dy = Math.abs((y || 0) - L.y);
  const floors = Math.round(dy / 4);
  const near = own ? 1 : Math.pow(1 - dist / MAX_DIST, 2);
  return { pan, vol: near * (floors > 0 ? 0.55 : 1), muffle: floors > 0, floor: Math.round((y || 0) / 4) };
}

function chain(sp, vol) {
  const g = ctx.createGain();
  g.gain.value = 0;
  let node = g;
  if (sp.muffle) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 600;
    g.connect(f);
    node = f;
  }
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = sp.pan;
    node.connect(p);
    p.connect(master);
  } else {
    node.connect(master);
  }
  const v = Math.max(0.0001, vol * sp.vol);
  return { g, v };
}

function envelope(g, v, t0, attack, decay) {
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(v, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
}

function tone(c, g, type, f0, f1, t0, dur) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  o.connect(g);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function noise(c, g, freq, q, t0, dur) {
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  s.connect(f);
  f.connect(g);
  s.start(t0);
  s.stop(t0 + dur);
}

const CAPTION = {
  step: 'Pasos',
  spear: 'Lanza clavada',
  cure: 'Curación',
  hit: 'Golpe',
  skill: 'Habilidad',
  card: 'Carta usada',
  tick: 'Se acaba el tiempo',
  win: 'Victoria',
  lose: 'Derrota',
  drip: 'Gotea agua a lo lejos',
  beep: 'Pitido de un monitor lejano',
  creak: 'Cruje la estructura',
};

let cueFn = null;

export function setCueListener(fn) {
  cueFn = fn;
}

function cue(kind, sp, own) {
  if (!cueFn || !getSettings().captions || !CAPTION[kind]) return;
  const side = own || !sp ? 0 : sp.pan < -0.35 ? -1 : sp.pan > 0.35 ? 1 : 0;
  cueFn({ text: CAPTION[kind], side, own: Boolean(own), muffled: Boolean(sp && sp.muffle) });
}

export function play(kind, x, y, z, own = false) {
  const sp = spatial(x, y, z, own);
  if (!sp || sp.vol < 0.01) return;
  cue(kind, sp, own);
  const level = getSettings().sfx;
  if (!(level > 0)) return;
  const c = ensure();
  if (!c || c.state !== 'running') return;
  master.gain.value = level;
  const t0 = c.currentTime;
  if (kind === 'step') {
    const { g, v } = chain(sp, 0.5);
    envelope(g, v, t0, 0.005, 0.1);
    noise(c, g, 500 + 120 * sp.floor + Math.random() * 120, 1.2, t0, 0.12);
    tone(c, g, 'sine', 90 + 18 * sp.floor, 55, t0, 0.09);
  } else if (kind === 'spear') {
    const { g, v } = chain(sp, 0.9);
    envelope(g, v, t0, 0.004, 0.5);
    tone(c, g, 'triangle', 140, 50, t0, 0.2);
    tone(c, g, 'square', 1250, 1180, t0 + 0.02, 0.45);
    noise(c, g, 1800, 2, t0, 0.08);
  } else if (kind === 'cure') {
    const { g, v } = chain(sp, 0.7);
    envelope(g, v, t0, 0.01, 0.45);
    tone(c, g, 'sine', 523, 0, t0, 0.2);
    tone(c, g, 'sine', 784, 0, t0 + 0.12, 0.3);
  } else if (kind === 'hit') {
    const { g, v } = chain(sp, 0.8);
    envelope(g, v, t0, 0.003, 0.18);
    tone(c, g, 'sine', 160, 45, t0, 0.16);
    noise(c, g, 900, 0.8, t0, 0.1);
  } else if (kind === 'skill') {
    const { g, v } = chain(sp, 0.6);
    envelope(g, v, t0, 0.04, 0.4);
    tone(c, g, 'triangle', 260, 880, t0, 0.35);
    noise(c, g, 2400, 1.5, t0, 0.2);
  } else if (kind === 'card') {
    const { g, v } = chain(sp, 0.45);
    envelope(g, v, t0, 0.005, 0.18);
    tone(c, g, 'square', 660, 880, t0, 0.12);
  } else if (kind === 'tick') {
    const { g, v } = chain(sp, 0.35);
    envelope(g, v, t0, 0.002, 0.07);
    tone(c, g, 'sine', 1000, 0, t0, 0.05);
  } else if (kind === 'win' || kind === 'lose') {
    const { g, v } = chain(sp, 0.7);
    envelope(g, v, t0, 0.02, 1.3);
    const notes = kind === 'win' ? [523, 659, 784, 1047] : [392, 330, 262, 196];
    notes.forEach((f, i) => tone(c, g, kind === 'win' ? 'triangle' : 'sawtooth', f, 0, t0 + i * 0.16, 0.5));
  }
}

let lastSec = -1;

export function trackClock(ms, frozen) {
  if (frozen || ms == null || ms <= 0 || ms > 30000) {
    lastSec = -1;
    return;
  }
  const sec = Math.ceil(ms / 1000);
  if (sec === lastSec) return;
  lastSec = sec;
  play('tick', L.x, L.y, L.z, true);
}

export function trackSteps(entities, myId) {
  for (const [id, e] of Object.entries(entities || {})) {
    if (id === myId || e.corpse || e.gone) continue;
    const prev = lastPos.get(id);
    lastPos.set(id, { x: e.x, z: e.z });
    if (!prev || (e.y || 0) > L.y + 40) continue;
    const d = Math.hypot(e.x - prev.x, e.z - prev.z);
    if (d > 3 || d < 0.01) continue;
    const acc = (stepAcc.get(id) || 0) + d;
    if (acc >= 1.5) {
      stepAcc.set(id, acc - 1.5);
      play('step', e.x, e.y || 0, e.z);
    } else {
      stepAcc.set(id, acc);
    }
  }
}

const PROFILES = {
  default: { drone: 52, hum: 0, air: 0.5, events: ['drip', 'creak'] },
  hospital: { drone: 61, hum: 120, air: 0.35, events: ['beep', 'drip'] },
  custom: { drone: 58, hum: 100, air: 0.4, events: ['drip', 'creak', 'beep'] },
};
PROFILES.general = PROFILES.hospital;
PROFILES.random = PROFILES.hospital;

let amb = null;

function airBuffer(c) {
  const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    last = last * 0.96 + (Math.random() * 2 - 1) * 0.04;
    d[i] = last * 8;
  }
  return buf;
}

function ambientEvent(c, kind) {
  const level = getSettings().ambient;
  const pan = Math.random() * 2 - 1;
  cue(kind, { pan, muffle: false }, false);
  if (!(level > 0)) return;
  const g = c.createGain();
  g.gain.value = 0;
  let out = g;
  if (c.createStereoPanner) {
    const p = c.createStereoPanner();
    p.pan.value = pan;
    g.connect(p);
    out = p;
  }
  out.connect(c.destination);
  const t0 = c.currentTime;
  const v = Math.max(0.0001, level * 0.35);
  if (kind === 'drip') {
    envelope(g, v, t0, 0.002, 0.22);
    tone(c, g, 'sine', 1800, 800, t0, 0.1);
  } else if (kind === 'beep') {
    envelope(g, v * 0.6, t0, 0.004, 0.1);
    tone(c, g, 'sine', 880, 0, t0, 0.09);
    const g2 = c.createGain();
    g2.gain.value = 0;
    g2.connect(out);
    envelope(g2, v * 0.6, t0 + 0.3, 0.004, 0.1);
    tone(c, g2, 'sine', 880, 0, t0 + 0.3, 0.09);
  } else {
    envelope(g, v * 0.7, t0, 0.3, 0.8);
    const s = c.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 9;
    f.frequency.setValueAtTime(180, t0);
    f.frequency.exponentialRampToValueAtTime(420, t0 + 1);
    s.connect(f);
    f.connect(g);
    s.start(t0);
    s.stop(t0 + 1.2);
  }
  setTimeout(() => { try { out.disconnect(); } catch (e) {} }, 2500);
}

export function stopAmbience() {
  if (!amb) return;
  const a = amb;
  amb = null;
  clearTimeout(a.timer);
  clearInterval(a.sync);
  a.nodes.forEach((n) => { try { n.stop(); } catch (e) {} });
  try { a.out.disconnect(); } catch (e) {}
}

export function startAmbience(mapId) {
  stopAmbience();
  const c = ensure();
  if (!c) return;
  const p = PROFILES[mapId] || PROFILES.custom;
  const out = c.createGain();
  out.gain.value = 0;
  out.connect(c.destination);
  const nodes = [];
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 150;
  lp.connect(out);
  [p.drone, p.drone * 1.007].forEach((f) => {
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    const og = c.createGain();
    og.gain.value = 0.35;
    o.connect(og);
    og.connect(lp);
    o.start();
    nodes.push(o);
  });
  if (p.hum) {
    [p.hum, p.hum * 2].forEach((f, i) => {
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const og = c.createGain();
      og.gain.value = i ? 0.03 : 0.06;
      o.connect(og);
      og.connect(out);
      o.start();
      nodes.push(o);
    });
  }
  const air = c.createBufferSource();
  air.buffer = airBuffer(c);
  air.loop = true;
  const ag = c.createGain();
  ag.gain.value = p.air * 0.25;
  const af = c.createBiquadFilter();
  af.type = 'lowpass';
  af.frequency.value = 520;
  air.connect(af);
  af.connect(ag);
  ag.connect(out);
  air.start();
  nodes.push(air);
  const state = { out, nodes, timer: null, sync: null };
  const apply = () => {
    const lv = getSettings().ambient;
    out.gain.setTargetAtTime(lv > 0 ? lv * 0.5 : 0, c.currentTime, 0.2);
  };
  apply();
  state.sync = setInterval(apply, 400);
  const next = () => {
    state.timer = setTimeout(() => {
      if (amb !== state) return;
      if (c.state === 'running' && !document.hidden) ambientEvent(c, p.events[Math.floor(Math.random() * p.events.length)]);
      next();
    }, 5000 + Math.random() * 8000);
  };
  next();
  amb = state;
}
