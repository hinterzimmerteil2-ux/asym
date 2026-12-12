const { MessageType, encode } = require('./protocol');
const Delta = require('./Delta');
const Security = require('./security');
const GameMap = require('./GameMap');
const Cosmetics = require('./Cosmetics');
const Characters = require('./Characters');
const CustomCards = require('./CustomCards');
const Cards = require('./Cards');
const Roles = require('./Roles');
const Resources = require('./Resources');
const Towers = require('./Towers');
const Stats = require('./Stats');
const Oi = require('./Oi');
const SuperAbilities = require('./SuperAbilities');
const CardEffects = require('./CardEffects');
const Hitbox = require('./Hitbox');
const MODULE_MIN_DIST = 9;
const SERUM_RADIUS = 3;
const SERUM_ACTIVE_MS = 14000;
const SERUM_RECHARGE_MS = 28000;
const SERUM_PATIENT_PER_SEC = 1.5;
const SERUM_PATIENT_CAP = 0.9;
const SERUM_CURATOR_PER_SEC = 30;
const { groundAt, blockedAt, distanceBetween, euclid, reachPoint, handBox, handHit } = Hitbox;
const {
  MAX_PLAYERS,
  TICK_RATE_MS,
  PATIENT_HP_START,
  PATIENT_HP_MAX,
  PATIENT_HP_MIN,
  TUTORIAL_PATIENT_HP_MAX,
  CURE_AMOUNT,
  SELF_DAMAGE_AMOUNT,
  M1_REACH,
  M1_RADIUS,
  M1_WINDOW_MS,
  SD_MAX_DAMAGE,
  SD_BEATS,
  SD_HIT_DAMAGE,
  SD_PERFECT_BONUS,
  SD_TOLERANCE_MS,
  SD_FUMBLE_ENDLAG_MS,
  GAME_DURATION_MS,
  TIME_BONUS_MAX_MS,
  LMS_TIMER_RESET_MS,
  CHAT_MAX_LENGTH,
  CHAT_HISTORY_LIMIT,
  CHAT_RATE_LIMIT_MS,
  MOVE_SPEED,
  CURATOR_SPEED_BONUS,
  CURATOR_DRAIN_FACTOR,
  JUMP_VELOCITY,
  STEP_UP,
  DASH_STEP_UP,
  STEP_DOWN,
  FALL_ENDLAG_MIN,
  FALL_ENDLAG_MS,
  GRAVITY,
  ASTRAL,
  MUTATIONS,
  RAGDOLL_POP,
  GETUP_ENDLAG_MS,
  LOBBY_GRAVITY_FACTOR,
  GROUND_Y,
  PLAYER_COLLISION_RADIUS,
  INTERACTION_RADIUS,
  FAST_MULTIPLIER,
  SPRINT_CARD_MULTIPLIER,
  ROLL_DISTANCE,
  TROPIEZO_RADIUS,
  RELOCATE_INTERVAL_MS,
  CURATOR_HP_START,
  CURATOR_HP_MAX,
  CHICHARRON_DAMAGE,
  CHICHARRON_FLOOR,
  GOYSLOP_DAMAGE,
  GOYSLOP_FLOOR,
  MAX_HP_MINIMUM,
  TRAP_RADIUS,
  MODULE_CARRY_SLOW,
  MODULE_CARRY_RADIUS,
  MODULE_HANDOFF_RADIUS,
  MODULE_DROP_MIN_DIST,
  TRAP_ARM_MS,
  TRAP_PEAK_LIFE,
  TRAP_LIFETIME_MS,
  RIMAC_CURADOR_FLOJERA_DRAIN_PER_SEC,
  ROLL_DASH_MS,
  ROLL_PUSH_SPEED,
  ROLL_PUSH_MS,
  ROLL_KNOCKBACK_SPEED,
  ROLL_KNOCKBACK_MS,
  ROLL_RAGDOLL_MS,
  CHANNEL_MS,
  CHANNEL_BEAT_MS,
  CHANNEL_BEATS,
  CHANNEL_TOLERANCE_MS,
  CHANNEL_SLOW,
  CHANNEL_HIT_PEREZA_MS,
  ROLL_HIT_WIDTH,
  ROLL_FLOJERA_COST,
  PEREZA_SPEED_PER_LEVEL,
  EXACERBACION_MAX_LEVEL,
  EXACERBACION_MS,
  EXACERBACION_STEP,
  ACETIL_FACTOR,
  ACETIL_ALLY_RADIUS,
  ACETIL_ALLY_STEP,
  ALLY_BOOST_MAX_LEVEL,
  SLOW_BY_LEVEL,
  ACETIL_REGEN_DELAY_MS,
  ACETIL_FATIGUE_MS,
  ACETIL_FATIGUE_FACTOR,
  CURATOR_SPAWN_DELAY_MS,
  ENDLAG_MIN_MS,
  CURATOR_FLOJERA_BONUS,
  ENDLAG_MAX_MS,
  ROLL_EXHAUST_RAGDOLL_MS,
  HIT_WINDOW_MS,
  GHOST_REVEAL_MS,
  GHOST_REVEAL_COOLDOWN_MS,
  GHOST_REVEAL_MAX_USES,
  FLOJERA_MAX,
  FLOJERA_MAX_MINIMUM,
  FLOJERA_DRAIN_PER_SEC,
  FLOJERA_REGEN_PER_SEC,
  REST_DELAY_MS,
  REST_REGEN_FACTOR,
  RUN_STREAK_RAMP,
  RUN_STREAK_MAX,
  EXHAUST_REGEN_BLOCK_MS,
  FLOJERA_SLOW_MULTIPLIER,
  RIMAC_PUDDLE_RATES,
  RIMAC_PUDDLE_CAP,
  RIMAC_DOT_PER_SEC,
  FLOJERA_EXHAUST_LOCKOUT_MS,
  PLAYER_HALF,
  PLAYER_HEIGHT,
  FOOTPRINT,
  PARAGUAY_HIT_END_MS,
  PARAGUAY_END_MS,
  PARAGUAY_DRAIN_FACTOR,
  ACETIL_DRAIN_FACTOR,
} = require('./Constants');
const LOBBY_WAIT_MS = Number(process.env.LOBBY_WAIT_MS) || 60000;
const BotBrain = require('./BotBrain');
const Status = require('./Status');
const EMOTES = {
  fue_el: 1800, schadenfreude: 2200, costenas: 2600, su_majestad: 1800,
  ya_pues: 2000, ni_me_mires: 2000, ni_idea: 1400, yo_me_encargo: 1800, pulso: 1800,
};
const EMOTE_COOLDOWN_MS = 2500;
const LOBBY_ROOM_CENTERS = [-16, 0, 16];
const LOBBY_EMOTES = ['costenas', 'yo_me_encargo', 'schadenfreude', 'ni_idea', 'ya_pues', 'su_majestad'];
let LOBBY_GRID = null;

function lobbyGrid() {
  if (!LOBBY_GRID) LOBBY_GRID = Pathfinding.buildGrid(GameMap.LOBBY_AREA.halfSize, [], GameMap.LOBBY_PLATFORMS);
  return LOBBY_GRID;
}

function lobbySpot() {
  for (let i = 0; i < 12; i++) {
    const x = LOBBY_ROOM_CENTERS[Math.floor(Math.random() * 3)] + (Math.random() - 0.5) * 9;
    const z = LOBBY_ROOM_CENTERS[Math.floor(Math.random() * 3)] + (Math.random() - 0.5) * 9;
    if (x > 9.5 && x < 19.5 && z > -8 && z < 7.5) continue;
    return { x, z, y: GROUND_Y };
  }
  return { x: 0, z: 0, y: GROUND_Y };
}
const FIELD_KINDS = new Set(['herbs', 'drip', 'gas', 'rootshot', 'dart', 'gurney']);
const LMS_GIMMICKS = ['adrenalina', 'reflejos', 'escudo', 'codicia'];

const NAV_SHARED = new WeakMap();
const NAV_RECENT = [];
const NAV_SHARED_MAX = 8;

function ownHidden(playerId, player, publicEntities, room, now) {
  let out = publicEntities;
  const edit = () => (out === publicEntities ? (out = { ...publicEntities }) : out);
  if (player.isAsymRole) {
    for (const [id, e] of Object.entries(publicEntities)) if (e.invis) edit()[id] = { ...e, gone: true };
  } else if (now < (room.gameState.curatorReleaseAt || 0)) {
    for (const [id, p] of room.players) {
      if (p.isAsymRole && publicEntities[id]) edit()[id] = { ...publicEntities[id], gone: true };
    }
  }
  return out;
}
const RagdollBody = require('./RagdollBody');
const Pathfinding = require('./Pathfinding');

function clampUnit(value) {
  const n = typeof value === 'number' && !Number.isNaN(value) ? value : 0;
  return Math.max(-1, Math.min(1, n));
}

const DESGRACIA_AXES = {
  'Partida jugada': 'r', 'Sobreviviste': 'r', 'Tropezaste': 'r',
  'Golpe al Curador': 'i', 'Botellazo': 'i', 'Cáscara de plátano': 'i',
  'Cura': 'j', 'Auto-daño': 'j',
  'Escapaste': 'k', 'Victoria del Curador': 'k',
  'Tiempo vivo': 'r', 'Resistencia': 'r', 'Partida contra el Jefe': 'r',
  'Golpe al Jefe': 'i', 'Jefe derrotado': 'k', 'Victoria del Jefe': 'k',
  'Último en pie': 'k', 'Pacientes eliminados': 'k',
  'Auto-daño perfecto': 'j', 'Módulo entregado': 'j',
  'Pulso certero': 'i', 'Habilidad certera': 'i', 'Aturdiste a un Paciente': 'i',
  'Lanza': 'i', 'Primer golpe': 'i', 'Combo al Curador': 'i', 'Golpe de gracia': 'i',
  'Cura doble': 'j', 'Cura perfecta': 'j',
  'Intacto': 'r', 'Al filo': 'k', 'Mano rápida': 'k',
};
const BOSS_DG_MUL = 3;
const DG_TICK_MS = 30000;
const DG_COMBO_MS = 4000;
const DG_DOUBLE_CURE_MS = 3000;
const DG_MILESTONES = [[60000, 6], [120000, 12], [180000, 20], [300000, 35], [420000, 50]];

const SD_VARIANTS = {
  pulso: { base: 'rhythm', tier: 'easy', beats: 1, tol: 1.3, scale: 0.5 },
  termometro: { base: 'meter', tier: 'easy', div: 0.36, scale: 0.5 },
  pelota: { base: 'mash', tier: 'easy', target: 4, ms: 4000, scale: 0.5 },
  rhythm: { base: 'rhythm', tier: 'normal' },
  needle: { base: 'needle', tier: 'normal' },
  mash: { base: 'mash', tier: 'normal' },
  meter: { base: 'meter', tier: 'normal' },
  ampolla: { base: 'needle', tier: 'normal', stages: 2, width: 0.2 },
  xilofono: { base: 'rhythm', tier: 'normal', beats: 4 },
  tambores: { base: 'rhythm', tier: 'normal', double: true },
  boton: { base: 'mash', tier: 'normal', target: 9, ms: 3000 },
  manometro: { base: 'meter', tier: 'normal', div: 0.2 },
  turbina: { base: 'meter', tier: 'normal', period: 1500 },
  lock: { base: 'lock', tier: 'hard' },
  keys: { base: 'keys', tier: 'hard' },
};
const SD_EASY = ['pulso', 'termometro', 'pelota'];
const SD_NORMAL = ['rhythm', 'needle', 'mash', 'meter', 'ampolla', 'xilofono', 'tambores', 'boton', 'manometro', 'turbina'];
const HEART_RANGE = 32;
const Boss = require('./Boss');
const AIR_DRAG = 0.027;
const MODES = ['normal', 'dual', 'shared', 'infection', 'lights', 'gravity'];
const MODULE_RELOCATE_MS = 2000;
const LOCK_DAMAGE = 20;
const KEYS_PARTS = [1, 2, 3, 4, 4, 4];
const KEYS_LEN = [3, 3, 4, 4, 5, 5];

const DEAD_WS = { readyState: 3, send() {}, close() {} };
const GRACE_LOBBY_MS = 20000;
const GRACE_ACTION_MS = 90000;

const HP_SCALE_SHARE = 0.25;
const TIME_KEY = /(until|endsat|startedat|readyat|expiresat)$/i;
const COOLDOWN_SCALE_SHARE = 0.35;

const ADMIN_MAX_CARD_SLOTS = 10;
const ADMIN_MAX_SKILL_SLOTS = 8;

module.exports = {
  MessageType,
  encode,
  Delta,
  Security,
  GameMap,
  Cosmetics,
  Characters,
  CustomCards,
  Cards,
  Roles,
  Resources,
  Towers,
  Stats,
  Oi,
  SuperAbilities,
  CardEffects,
  Hitbox,
  MODULE_MIN_DIST,
  SERUM_RADIUS,
  SERUM_ACTIVE_MS,
  SERUM_RECHARGE_MS,
  SERUM_PATIENT_PER_SEC,
  SERUM_PATIENT_CAP,
  SERUM_CURATOR_PER_SEC,
  groundAt,
  blockedAt,
  distanceBetween,
  euclid,
  reachPoint,
  handBox,
  handHit,
  MAX_PLAYERS,
  TICK_RATE_MS,
  PATIENT_HP_START,
  PATIENT_HP_MAX,
  PATIENT_HP_MIN,
  TUTORIAL_PATIENT_HP_MAX,
  CURE_AMOUNT,
  SELF_DAMAGE_AMOUNT,
  M1_REACH,
  M1_RADIUS,
  M1_WINDOW_MS,
  SD_MAX_DAMAGE,
  SD_BEATS,
  SD_HIT_DAMAGE,
  SD_PERFECT_BONUS,
  SD_TOLERANCE_MS,
  SD_FUMBLE_ENDLAG_MS,
  GAME_DURATION_MS,
  TIME_BONUS_MAX_MS,
  LMS_TIMER_RESET_MS,
  CHAT_MAX_LENGTH,
  CHAT_HISTORY_LIMIT,
  CHAT_RATE_LIMIT_MS,
  MOVE_SPEED,
  CURATOR_SPEED_BONUS,
  CURATOR_DRAIN_FACTOR,
  JUMP_VELOCITY,
  STEP_UP,
  DASH_STEP_UP,
  STEP_DOWN,
  FALL_ENDLAG_MIN,
  FALL_ENDLAG_MS,
  GRAVITY,
  ASTRAL,
  MUTATIONS,
  RAGDOLL_POP,
  GETUP_ENDLAG_MS,
  LOBBY_GRAVITY_FACTOR,
  GROUND_Y,
  PLAYER_COLLISION_RADIUS,
  INTERACTION_RADIUS,
  FAST_MULTIPLIER,
  SPRINT_CARD_MULTIPLIER,
  ROLL_DISTANCE,
  TROPIEZO_RADIUS,
  RELOCATE_INTERVAL_MS,
  CURATOR_HP_START,
  CURATOR_HP_MAX,
  CHICHARRON_DAMAGE,
  CHICHARRON_FLOOR,
  GOYSLOP_DAMAGE,
  GOYSLOP_FLOOR,
  MAX_HP_MINIMUM,
  TRAP_RADIUS,
  MODULE_CARRY_SLOW,
  MODULE_CARRY_RADIUS,
  MODULE_HANDOFF_RADIUS,
  MODULE_DROP_MIN_DIST,
  TRAP_ARM_MS,
  TRAP_PEAK_LIFE,
  TRAP_LIFETIME_MS,
  RIMAC_CURADOR_FLOJERA_DRAIN_PER_SEC,
  ROLL_DASH_MS,
  ROLL_PUSH_SPEED,
  ROLL_PUSH_MS,
  ROLL_KNOCKBACK_SPEED,
  ROLL_KNOCKBACK_MS,
  ROLL_RAGDOLL_MS,
  CHANNEL_MS,
  CHANNEL_BEAT_MS,
  CHANNEL_BEATS,
  CHANNEL_TOLERANCE_MS,
  CHANNEL_SLOW,
  CHANNEL_HIT_PEREZA_MS,
  ROLL_HIT_WIDTH,
  ROLL_FLOJERA_COST,
  PEREZA_SPEED_PER_LEVEL,
  EXACERBACION_MAX_LEVEL,
  EXACERBACION_MS,
  EXACERBACION_STEP,
  ACETIL_FACTOR,
  ACETIL_ALLY_RADIUS,
  ACETIL_ALLY_STEP,
  ALLY_BOOST_MAX_LEVEL,
  SLOW_BY_LEVEL,
  ACETIL_REGEN_DELAY_MS,
  ACETIL_FATIGUE_MS,
  ACETIL_FATIGUE_FACTOR,
  CURATOR_SPAWN_DELAY_MS,
  ENDLAG_MIN_MS,
  CURATOR_FLOJERA_BONUS,
  ENDLAG_MAX_MS,
  ROLL_EXHAUST_RAGDOLL_MS,
  HIT_WINDOW_MS,
  GHOST_REVEAL_MS,
  GHOST_REVEAL_COOLDOWN_MS,
  GHOST_REVEAL_MAX_USES,
  FLOJERA_MAX,
  FLOJERA_MAX_MINIMUM,
  FLOJERA_DRAIN_PER_SEC,
  FLOJERA_REGEN_PER_SEC,
  REST_DELAY_MS,
  REST_REGEN_FACTOR,
  RUN_STREAK_RAMP,
  RUN_STREAK_MAX,
  EXHAUST_REGEN_BLOCK_MS,
  FLOJERA_SLOW_MULTIPLIER,
  RIMAC_PUDDLE_RATES,
  RIMAC_PUDDLE_CAP,
  RIMAC_DOT_PER_SEC,
  FLOJERA_EXHAUST_LOCKOUT_MS,
  PLAYER_HALF,
  PLAYER_HEIGHT,
  FOOTPRINT,
  PARAGUAY_HIT_END_MS,
  PARAGUAY_END_MS,
  PARAGUAY_DRAIN_FACTOR,
  ACETIL_DRAIN_FACTOR,
  LOBBY_WAIT_MS,
  BotBrain,
  Status,
  EMOTES,
  EMOTE_COOLDOWN_MS,
  LOBBY_ROOM_CENTERS,
  LOBBY_EMOTES,
  LOBBY_GRID,
  lobbyGrid,
  lobbySpot,
  FIELD_KINDS,
  LMS_GIMMICKS,
  NAV_SHARED,
  NAV_RECENT,
  NAV_SHARED_MAX,
  ownHidden,
  RagdollBody,
  Pathfinding,
  clampUnit,
  DESGRACIA_AXES,
  BOSS_DG_MUL,
  DG_TICK_MS,
  DG_COMBO_MS,
  DG_DOUBLE_CURE_MS,
  DG_MILESTONES,
  SD_VARIANTS,
  SD_EASY,
  SD_NORMAL,
  HEART_RANGE,
  Boss,
  AIR_DRAG,
  MODES,
  MODULE_RELOCATE_MS,
  LOCK_DAMAGE,
  KEYS_PARTS,
  KEYS_LEN,
  DEAD_WS,
  GRACE_LOBBY_MS,
  GRACE_ACTION_MS,
  HP_SCALE_SHARE,
  TIME_KEY,
  COOLDOWN_SCALE_SHARE,
  ADMIN_MAX_CARD_SLOTS,
  ADMIN_MAX_SKILL_SLOTS,
};
