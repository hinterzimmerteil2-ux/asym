'use client';

import BossHud, { BossOverlay } from '../components/BossHud';
import { useEffect, useRef, useState, useCallback, useReducer, useMemo } from 'react';
import Link from 'next/link';
import { createGameConnection } from '../lib/socket';
import {
  getStoredToken,
  getStoredDisplayName,
  loginAsGuest,
  redirectToOAuthLogin,
  clearSession,
  updateDisplayName,
  watchServer,
} from '../lib/session';
import dynamic from 'next/dynamic';
import { facingOf, setMcAim, mcAimPoint, mcAimAt, setAimSlope, aimSlope, setLobbyThemePref, setLobbyThemeRoom, getLobbyThemePref, LOBBY_THEME_LIST } from '../lib/sceneApi';
import { play as playSfx, trackSteps, trackClock, startAmbience, stopAmbience, unlockAudio } from '../lib/sfx';
import SkillIcon from '../components/SkillIcon';
import { watchMedia, useInputMode } from '../lib/settings';
import { protectNames } from '../lib/i18n';
import HelpPanel from '../components/HelpPanel';
import ProfilePanel from '../components/ProfilePanel';
import { btn, UI } from '../lib/ui';
import { readInvite, clearInvite, inviteUrl, showRoomInUrl } from '../lib/invite';
import AdminPanel from '../components/AdminPanel';
import StatusColumn from '../components/StatusColumn';
import ResourcePanel from '../components/ResourcePanel';
import RhythmBar from '../components/RhythmBar';
import SelfDamageBar from '../components/SelfDamageBar';
import EventLayer from '../components/EventLayer';
import CommunityMaps from '../components/CommunityMaps';
import { matches as keyMatches, getKey, keyLabel } from '../lib/keybinds';
import TouchControls from '../components/TouchControls';
import { useTouchEdit } from '../lib/touchLayout';
import { createModeKey } from '../lib/modeKey';
import { KEYWORDS } from '../lib/keywords';
import { ITEMS, COLORS, SLOT_LABELS } from '../lib/cosmetics';
import { loadDesgracias, saveDesgracias, priceOf, FREE_ITEMS, emptyQ, addQ, normQ, spendQ, awardToQ, formatQ } from '../lib/desgracias';

const GameScene = dynamic(() => import('../components/GameScene'), { ssr: false, loading: () => null });
const LmsIntro = dynamic(() => import('../components/LmsIntro'), { ssr: false, loading: () => null });

const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const KIT_STYLE = {
  loquito: { color: '#e0503c', stats: [2, 4, 3] },
  hincha: { color: '#f0b429', stats: [4, 2, 2] },
  cobrador: { color: '#54d1f2', stats: [5, 3, 4] },
  quijote: { color: '#7dff8a', stats: [3, 5, 2] },
};

function KitPicker({ roles, onPick }) {
  const [sel, setSel] = useState(0);
  const r = roles[Math.min(sel, roles.length - 1)];
  const sup = Boolean(r.isSuper);
  const st = sup ? { color: '#f0b429', stats: [0, 0, 0] } : KIT_STYLE[r.id] || { color: '#c8a2ff', stats: [3, 3, 3] };
  const labels = ['Movilidad', 'Control', 'Daño'];
  return (
    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(8, 12, 15, 0.8)', padding: 12 }}>
      <div style={{ width: 'min(700px, 100%)', maxHeight: '100%', display: 'flex', flexDirection: 'column', borderRadius: 6, background: UI.panel, border: `2px solid ${UI.lineHi}`, boxShadow: '0 5px 0 rgba(0, 0, 0, 0.5)', overflow: 'hidden' }}>
        <div style={{ position: 'relative', padding: '12px 18px 18px', background: UI.paper, flex: 'none' }}>
          <div className="disp" style={{ fontSize: 24, lineHeight: 1.1, color: UI.ink }}>{sup ? 'Elige tu súper-habilidad' : 'Elige tu kit'}</div>
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 10, background: 'var(--lines)' }} />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, padding: 16, overflowY: 'auto', minHeight: 0 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: '1 1 190px' }}>
            {roles.map((k, i) => {
              const c = k.isSuper ? '#f0b429' : (KIT_STYLE[k.id] || {}).color || '#c8a2ff';
              const on = i === sel;
              return (
                <button key={k.id} type="button" onClick={() => setSel(i)} style={{ textAlign: 'left', padding: '9px 12px 9px 16px', borderRadius: 2, cursor: 'pointer', color: on ? UI.ink : UI.text, background: on ? UI.paper : 'transparent', border: `2px solid ${on ? UI.paper : UI.lineHi}`, boxShadow: `inset 6px 0 0 ${c}` }}>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{k.name}</div>
                  <div style={{ fontSize: 12, fontWeight: 400, opacity: on ? 0.8 : 0.7 }}>{k.tagline}</div>
                </button>
              );
            })}
            <button type="button" onClick={() => onPick('none')} style={{ ...btn.ghost(false), marginTop: 4, textAlign: 'left', textDecoration: 'underline', fontWeight: 400 }}>{sup ? 'Sin súper-habilidad' : 'Sin Kit'}</button>
          </div>
          <div key={r.id} style={{ flex: '2 1 280px', display: 'flex', flexDirection: 'column', gap: 14, animation: 'dealIn 360ms cubic-bezier(.2,.9,.3,1.1) both' }}>
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <div style={{ width: 84, height: 112, flex: 'none', borderRadius: 4, border: `2px solid ${UI.lineHi}`, borderTop: `12px solid ${st.color}`, background: UI.inset, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, textAlign: 'center', padding: 4, boxSizing: 'border-box' }}>
                {r.card?.id && <SkillIcon id={r.card.id} size={40} />}
                <span style={{ fontSize: 12, fontWeight: 800 }}>{r.card?.displayName}</span>
              </div>
              <div>
                <div className="disp" style={{ fontSize: 28, lineHeight: 1.05, color: UI.paper }}>{r.name}</div>
                <div style={{ fontSize: 14, marginTop: 4 }}>{r.tagline}</div>
                <div style={{ fontSize: 12, color: UI.muted, marginTop: 6 }}>{sup ? 'Reemplaza tus dos cartas' : 'Carta inicial incluida'}</div>
              </div>
            </div>
            {sup ? (
              <div style={{ fontSize: 13, lineHeight: 1.5 }}>{r.card?.description}</div>
            ) : (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {labels.map((l, i) => (
                    <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                      <span style={{ width: 76 }}>{l}</span>
                      <div style={{ display: 'flex', gap: 4 }} role="img" aria-label={`${st.stats[i]} de 5`}>
                        {[0, 1, 2, 3, 4].map((n) => <span key={n} style={{ width: 26, height: 12, borderRadius: 1, background: n < st.stats[i] ? st.color : UI.inset, border: `2px solid ${n < st.stats[i] ? st.color : UI.line}`, boxSizing: 'border-box' }} />)}
                      </div>
                    </div>
                  ))}
                </div>
                <div>
                  <div style={{ fontSize: 13, color: UI.muted, marginBottom: 6 }}>Segunda carta, toca escoger entre:</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {(r.pool || []).map((n) => <span key={n} style={{ padding: '3px 8px', borderRadius: 2, fontSize: 12, background: UI.inset, border: `2px solid ${UI.line}` }}>{n}</span>)}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
        <div style={{ flex: 'none', padding: '10px 16px 14px', borderTop: `2px solid ${UI.line}`, background: UI.inset, display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" onClick={() => onPick(r.id)} style={{ ...btn.primary(false), padding: '11px 22px', fontSize: 15 }}>Elegir este kit</button>
        </div>
      </div>
    </div>
  );
}

function LiveScene({ store, replay, waiting, ...props }) {
  const [, bump] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    store.subs.add(bump);
    return () => { store.subs.delete(bump); };
  }, [store]);
  const frame = replay ? replay.frames[replay.i] : null;
  const own = waiting ? store.entities[props.myPlayerId] : null;
  if (waiting) return <GameScene {...props} entities={own ? { [props.myPlayerId]: { ...own, x: 0, y: 0, z: 0 } } : {}} ghosts={{}} revealedIds={undefined} />;
  return <GameScene {...props} entities={frame ? frame.entities : store.entities} ghosts={frame ? frame.ghosts : store.ghosts} revealedIds={frame ? undefined : store.revealed} />;
}

function KeywordChip({ id }) {
  const k = KEYWORDS[id];
  if (!k) return null;
  return (
    <span
      title={`${k.label}: ${k.description}`}
      style={{
        fontSize: 11,
        fontWeight: 700,
        padding: '1px 5px 1px 6px',
        borderRadius: 1,
        background: UI.inset,
        borderLeft: `4px solid ${k.color}`,
        color: UI.text,
      }}
    >
      {k.label}
    </span>
  );
}

function fmtHp(n) {
  const v = Number(n) || 0;
  if (Math.abs(v) < 1e6) return String(Math.round(v));
  const [m, e] = v.toExponential(1).split('e+');
  const sup = String(e).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]).join('');
  return `${m}×10${sup}`;
}

function hexMix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

const SUPER_MODES = {
  sunat_paperwork: [['notificacion', 'Notificación'], ['vuelva', 'Vuelva mañana'], ['anulacion', 'Anulación']],
  platinum_star: [['rafaga', 'Ráfaga'], ['stellar', 'Stellar Finger'], ['atrapar', 'Lanzamiento'], ['pausa', 'Pose Fabulosa']],
  minceraft: [['andamio', 'Andamio'], ['telarana', 'Telaraña'], ['slime', 'Slime'], ['redstone', 'Redstone'], ['piston', 'Pistón'], ['polvo', 'Polvo de redstone'], ['tnt', 'TNT'], ['miel', 'Miel'], ['minar', 'Pico']],
  town_level: [['bayoneta', 'Bayoneta'], ['barrera', 'Barrera'], ['senuelo', 'Señuelo'], ['carga', 'Carga']],
};

export default function LobbyPage() {
  const connRef = useRef(null);
  const isAsymRoleRef = useRef(false);
  const chatEndRef = useRef(null);
  const playersBoxRef = useRef(null);
  const [status, setStatus] = useState('checking_session');
  const [sessionToken, setSessionToken] = useState(null);
  const [displayName, setDisplayName] = useState(null);
  const [guestNameInput, setGuestNameInput] = useState('');
  const [roomId, setRoomId] = useState('');
  const [roomList, setRoomList] = useState([]);
  const [players, setPlayers] = useState([]);
  protectNames(players.map((pl) => pl.name));
  const [myPlayerId, setMyPlayerId] = useState(null);
  const [isAsymRole, setIsAsymRole] = useState(false);
  const [phase, setPhase] = useState('lobby');
  const [compact, setCompact] = useState(false);
  const input = useInputMode();
  const touch = input.touch;
  const keysUi = input.keys;
  const [portrait, setPortrait] = useState(false);
  const [specIndex, setSpecIndex] = useState(0);
  const [shiftLock, setShiftLock] = useState(false);
  const shiftKeyRef = useRef(null);
  if (!shiftKeyRef.current) shiftKeyRef.current = createModeKey('shiftMode', (v) => setShiftLock(v));
  useEffect(() => { shiftKeyRef.current.sync(shiftLock); }, [shiftLock]);
  const [warn, setWarn] = useState(false);
  const [hitboxCfg, setHitboxCfg] = useState({ half: 0.36, height: 1.8, interact: 1.2 });
  const specRef = useRef({ on: false });
  const [panelOpen, setPanelOpen] = useState(null);
  const [lobbyTab, setLobbyTab] = useState('sala');
  const [lbWin, setLbWin] = useState(null);
  const [lbMax, setLbMax] = useState(false);
  const [lbZoom, setLbZoom] = useState(1);
  const [lbTools, setLbTools] = useState(false);
  const [sideMore, setSideMore] = useState(false);
  const [hudMore, setHudMore] = useState(false);
  const [allSteps, setAllSteps] = useState(false);
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('asym_lobbywin') || 'null');
      if (raw && typeof raw === 'object') {
        if (raw.win && [raw.win.x, raw.win.y, raw.win.w, raw.win.h].every(Number.isFinite)) setLbWin(raw.win);
        if (Number.isFinite(raw.zoom)) setLbZoom(Math.max(0.7, Math.min(1.5, raw.zoom)));
        if (raw.max) setLbMax(true);
      }
    } catch {}
  }, []);
  const lbSave = (win, zoom, max) => {
    try { localStorage.setItem('asym_lobbywin', JSON.stringify({ win, zoom, max })); } catch {}
  };
  const lbBegin = (mode) => (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (mode === 'move' && e.target.closest && e.target.closest('button')) return;
    const el = playersBoxRef.current;
    if (!el || lbMax) return;
    e.preventDefault();
    document.body.style.userSelect = 'none';
    const r = el.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY, l: r.left, t: r.top, w: r.width, h: r.height };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let cur = { x: r.left, y: r.top, w: r.width, h: r.height };
    const move = (ev) => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      let l = start.l;
      let t = start.t;
      let w = start.w;
      let h = start.h;
      if (mode === 'move') { l += dx; t += dy; } else {
        if (mode.includes('e')) w = start.w + dx;
        if (mode.includes('s')) h = start.h + dy;
        if (mode.includes('w')) { w = start.w - dx; l = start.l + dx; }
        if (mode.includes('n')) { h = start.h - dy; t = start.t + dy; }
        if (w < 320) { if (mode.includes('w')) l -= 320 - w; w = 320; }
        if (h < 240) { if (mode.includes('n')) t -= 240 - h; h = 240; }
      }
      w = Math.min(w, vw);
      h = Math.min(h, vh);
      l = Math.max(80 - w, Math.min(vw - 80, l));
      t = Math.max(0, Math.min(vh - 40, t));
      cur = { x: l, y: t, w, h };
      el.classList.add('lb-custom');
      el.style.setProperty('--lb-x', l + 'px');
      el.style.setProperty('--lb-y', t + 'px');
      el.style.setProperty('--lb-w', w + 'px');
      el.style.setProperty('--lb-h', h + 'px');
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.body.style.userSelect = '';
      setLbWin(cur);
      lbSave(cur, lbZoom, false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const lbToggleMax = () => { const v = !lbMax; setLbMax(v); lbSave(lbWin, lbZoom, v); };
  const lbSetZoom = (z) => { const v = Math.max(0.7, Math.min(1.5, Math.round(z * 10) / 10)); setLbZoom(v); lbSave(lbWin, v, lbMax); };
  const lbReset = () => { setLbWin(null); setLbMax(false); setLbZoom(1); lbSave(null, 1, false); };
  const [chatOpen, setChatOpen] = useState(false);
  useEffect(() => {
    if (status !== 'in_room') return undefined;
    const muted = () => { try { return localStorage.getItem('asym_no_warn') === '1'; } catch { return false; } };
    const onBefore = (e) => { if (muted()) return; e.preventDefault(); e.returnValue = ''; };
    const onKey = (e) => {
      const tag = e.target && e.target.tagName;
      if (!e.ctrlKey || tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      if ((e.code === 'KeyD' || e.code === 'KeyS') && !muted()) setWarn(true);
    };
    const onFs = () => {
      try {
        if (document.fullscreenElement) navigator.keyboard?.lock?.(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyG', 'ControlLeft', 'ControlRight']);
        else navigator.keyboard?.unlock?.();
      } catch {}
    };
    window.addEventListener('beforeunload', onBefore);
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      window.removeEventListener('beforeunload', onBefore);
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('fullscreenchange', onFs);
    };
  }, [status]);
  useEffect(() => {
    const block = (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
    };
    document.addEventListener('contextmenu', block);
    document.addEventListener('dragstart', block);
    return () => { document.removeEventListener('contextmenu', block); document.removeEventListener('dragstart', block); };
  }, []);
  useEffect(() => {
    const mc = window.matchMedia('(pointer: coarse), (max-width: 760px)');
    const mp = window.matchMedia('(orientation: portrait)');
    const upd = () => { setCompact(mc.matches || input.mode === 'touch'); setPortrait(mp.matches); };
    upd();
    const offs = [watchMedia(mc, upd), watchMedia(mp, upd)];
    return () => offs.forEach((f) => f());
  }, [input.mode]);
  useEffect(() => { setPanelOpen(null); setChatOpen(false); setSpecIndex(0); setSideMore(false); setHudMore(false); setLbTools(false); }, [phase]);
  const [errorMsg, setErrorMsg] = useState(null);
  const [guestLoading, setGuestLoading] = useState(false);
  const [joinLoading, setJoinLoading] = useState(false);
  const [invite, setInvite] = useState('');
  const [copied, setCopied] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const sceneStore = useRef({ entities: {}, ghosts: {}, revealed: [], subs: new Set() }).current;
  const [entityMeta, setEntityMeta] = useState({});
  const [myGhost, setMyGhost] = useState(null);
  const [ping, setPing] = useState(null);
  const [lobbyPlatforms, setLobbyPlatforms] = useState([]);
  const [cosmetics, setCosmetics] = useState({});
  const [cosmeticsOpen, setCosmeticsOpen] = useState(false);
  const [desgracias, setDesgracias] = useState({ balance: emptyQ(), owned: FREE_ITEMS });
  const [lastAward, setLastAward] = useState(null);
  const AXIS_COLOR = { r: '#e6d8ff', i: '#ff8a8a', j: '#8ae6a0', k: '#f0b429' };
  const [tutorial, setTutorial] = useState({ launching: false, active: false, minimized: false, flags: {}, mode: 'patient' });
  const tutSkillsRef = useRef(new Set());
  const tutPatientRef = useRef({});
  const tutStartRef = useRef(null);
  const tutSentRef = useRef({ role: false, start: false });
  const pingSentRef = useRef(0);
  const frameBuf = useRef([]);
  const lastSnapRef = useRef(null);
  const [replay, setReplay] = useState(null);
  const [selfDamageObjects, setSelfDamageObjects] = useState({});
  const [sdTypes, setSdTypes] = useState({});
  const [zones, setZones] = useState([]);
  const [dyn, setDyn] = useState([]);
  const [towers, setTowers] = useState([]);
  const towersRef = useRef([]);
  const [mcSel, setMcSel] = useState(null);
  const [mcDir, setMcDir] = useState(0);
  const mcDirRef = useRef(0);
  const [mcSticky, setMcSticky] = useState(false);
  const mcStickyRef = useRef(false);
  mcStickyRef.current = mcSticky;
  mcDirRef.current = mcDir;
  const mcSelRef = useRef(null);
  mcSelRef.current = mcSel;
  const [curatorHp, setCuratorHp] = useState(null);
  const [effects, setEffects] = useState([]);
  const [stunnedIds, setStunnedIds] = useState([]);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const emoteOpenRef = useRef(false);
  emoteOpenRef.current = emoteOpen;
  const [ragdollIds, setRagdollIds] = useState([]);
  const [channelNow, setChannelNow] = useState(0);
  const channelRef = useRef(null);
  const sdRef = useRef(null);
  const pressMinigameRef = useRef(() => {});
  const getCarryRef = useRef(() => Boolean(entitiesRef.current[myPlayerIdRef.current]?.carry));
  const pressDirRef = useRef(() => {});
  const entitiesRef = useRef({});
  const effectCounterRef = useRef(0);
  const [collisionObjects, setCollisionObjects] = useState([]);
  const [matchHalf, setMatchHalf] = useState(60);
  const [roles, setRoles] = useState([]);
  const [myRole, setMyRole] = useState(null);
  const [kitPref, setKitPref] = useState({ on: false, kit: 'none' });
  const kitSentRef = useRef(false);
  const [platforms, setPlatforms] = useState([]);
  const [patients, setPatients] = useState({});
  const [timeRemainingMs, setTimeRemainingMs] = useState(null);
  const [timeFrozen, setTimeFrozen] = useState(false);
  const [timeScale, setTimeScale] = useState(1);
  const [lastActionFeedback, setLastActionFeedback] = useState(null);
  const [gameOverInfo, setGameOverInfo] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [serverWaking, setServerWaking] = useState(false);
  const [slowReconnect, setSlowReconnect] = useState(false);
  const [accountsDown, setAccountsDown] = useState(false);
  useEffect(() => watchServer(setServerWaking, (db) => setAccountsDown(db === false)), []);
  useEffect(() => {
    if (isConnected || (status !== 'logged_in' && status !== 'in_room')) {
      setSlowReconnect(false);
      return undefined;
    }
    const t = setTimeout(() => setSlowReconnect(true), 6000);
    return () => clearTimeout(t);
  }, [isConnected, status]);
  const [hostId, setHostId] = useState(null);
  const [characters, setCharacters] = useState([]);
  const [cardCatalog, setCardCatalog] = useState([]);
  const [helpOpen, setHelpOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [spawnMs, setSpawnMs] = useState(0);
  const [mapEvents, setMapEvents] = useState([]);
  const [communityOpen, setCommunityOpen] = useState(false);
  const [lmsUntil, setLmsUntil] = useState(0);
  const [lmsInfo, setLmsInfo] = useState(null);
  const [hiddenPlatforms, setHiddenPlatforms] = useState([]);
  const [plankHp, setPlankHp] = useState({});
  const [blockHp, setBlockHp] = useState({});
  const [blockBroken, setBlockBroken] = useState({});
  const [communityName, setCommunityName] = useState({});
  const myPosRef = useRef(null);
  const [hitboxes, setHitboxes] = useState({ on: false, opacity: 0.8 });
  const [maps, setMaps] = useState([]);
  const [mutation, setMutation] = useState('none');
  const [isDefaultRoom, setIsDefaultRoom] = useState(false);
  const [startAt, setStartAt] = useState(null);
  const [lobbyNow, setLobbyNow] = useState(Date.now());
  const [votes, setVotes] = useState({ bots: {}, map: {}, mutation: {}, curator: {}, supers: {} });
  const [mutations, setMutations] = useState([]);
  const [mapId, setMapId] = useState('default');
  const [mapSeedWanted, setMapSeedWanted] = useState(null);
  const [mode, setMode] = useState('normal');
  const [bossOn, setBossOn] = useState(false);
  const [supersMode, setSupersMode] = useState('off');
  const [superIds, setSuperIds] = useState([]);
  const [superRoles, setSuperRoles] = useState([]);
  const [matchSuperIds, setMatchSuperIds] = useState([]);
  const [bossId, setBossId] = useState(null);
  const [bossHud, setBossHud] = useState(null);
  const bossHudRef = useRef(null);
  bossHudRef.current = bossHud;
  const [secondCuratorId, setSecondCuratorId] = useState(null);
  const [modeVoteOpen, setModeVoteOpen] = useState(false);
  const [gravityFactor, setGravityFactor] = useState(1);
  const [heartLevel, setHeartLevel] = useState(0);
  const [modeBanner, setModeBanner] = useState('');
  const [seedInput, setSeedInput] = useState('');
  const [matchSeed, setMatchSeed] = useState(null);
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [nameSaving, setNameSaving] = useState(false);
  const cdRateRef = useRef(1);
  const [skillCooldowns, setSkillCooldowns] = useState({});
  const [skillCooldownNow, setSkillCooldownNow] = useState(() => Date.now());
  const [flojera, setFlojera] = useState(null);
  const flojeraLatestRef = useRef(null);
  const flojeraAtRef = useRef(0);
  const flojeraTimerRef = useRef(null);
  const pushFlojera = (next) => {
    flojeraLatestRef.current = next;
    const now = performance.now();
    const wait = 100 - (now - flojeraAtRef.current);
    if (!next || wait <= 0) {
      clearTimeout(flojeraTimerRef.current);
      flojeraTimerRef.current = null;
      flojeraAtRef.current = now;
      setFlojera(next);
      return;
    }
    if (!flojeraTimerRef.current) {
      flojeraTimerRef.current = setTimeout(() => {
        flojeraTimerRef.current = null;
        flojeraAtRef.current = performance.now();
        setFlojera(flojeraLatestRef.current);
      }, wait);
    }
  };
  const [hand, setHand] = useState([]);
  const [cardCooldowns, setCardCooldowns] = useState({});
  const [cardCooldownNow, setCardCooldownNow] = useState(() => Date.now());
  const [draftEndsAt, setDraftEndsAt] = useState(0);
  const [rerolls, setRerolls] = useState(0);
  const [draftNow, setDraftNow] = useState(0);

  useEffect(() => {
    const token = getStoredToken();
    if (token) {
      setSessionToken(token);
      setDisplayName(getStoredDisplayName());
      setStatus('logged_in');
    } else {
      setStatus('needs_login');
    }
  }, []);

  useEffect(() => {
    const id = readInvite();
    if (id) { setInvite(id); setRoomId(id); }
  }, []);

  const roomIdRef = useRef(null);
  const sessionTokenRef = useRef(null);
  const myPlayerIdRef = useRef(null);
  useEffect(() => { roomIdRef.current = roomId; setLobbyThemeRoom(roomId.trim().toLowerCase()); }, [roomId]);
  const [lobbyThemePref, setLobbyThemePrefState] = useState('auto');
  useEffect(() => { setLobbyThemePrefState(getLobbyThemePref()); }, []);
  useEffect(() => { sessionTokenRef.current = sessionToken; }, [sessionToken]);
  useEffect(() => { myPlayerIdRef.current = myPlayerId; }, [myPlayerId]);

  useEffect(() => {
    if (status !== 'in_room' || phase !== 'action' || gameOverInfo) {
      stopAmbience();
      return undefined;
    }
    startAmbience(mapId);
    return () => stopAmbience();
  }, [status, phase, mapId, gameOverInfo]);

  const hasConnectedOnceRef = useRef(false);
  useEffect(() => {
    const shouldConnect = status === 'logged_in' || status === 'in_room';
    if (!shouldConnect || hasConnectedOnceRef.current) return;
    hasConnectedOnceRef.current = true;
    const conn = createGameConnection({
      onOpen: () => {
        setIsConnected(true);
        // Si ya estábamos en una sala y se cayó la conexión (por ejemplo,
        // un redeploy del servidor), hay que volver a mandar join_room:
        // la conexión vieja murió junto con el estado de esa sala en el
        // servidor, así que sin este re-join los botones quedan "muertos"
        // (el cliente cree que sigue en la sala pero el servidor no lo sabe).
        if (roomIdRef.current && sessionTokenRef.current) {
          conn.send('join_room', { roomId: roomIdRef.current, token: sessionTokenRef.current });
        }
      },
      onClose: () => setIsConnected(false),
      onMessage: (type, payload) => {
        switch (type) {
          case 'room_joined':
            clearInvite();
            showRoomInUrl(payload.roomId);
            setJoinLoading(false);
            setStatus('in_room');
            setMyPlayerId(payload.playerId);
            if (payload.phase) setPhase(payload.phase);
            setIsAsymRole(payload.isAsymRole);
            setPlayers(payload.players);
            setChatMessages(payload.chatHistory || []);
            setHostId(payload.hostId ?? null);
            setCharacters(payload.characters || []);
            setCardCatalog(payload.cards || []);
            setMaps(payload.maps || []);
            setIsDefaultRoom(Boolean(payload.isDefault));
            setStartAt(payload.startAt || null);
            setVotes(payload.votes || { bots: {}, map: {}, mutation: {}, curator: {}, supers: {} });
            setLobbyPlatforms(payload.lobbyPlatforms || []);
            setMapId(payload.mapId || 'default');
            setMapSeedWanted(payload.mapSeedWanted ?? null);
            setMode(payload.mode || 'normal');
            setBossOn(Boolean(payload.bossOn));
            setSupersMode(payload.supersMode || 'off');
            setSuperIds(payload.superIds || []);
            setBossId(payload.bossId || null);
            setSecondCuratorId(payload.secondCuratorRandom ? 'random' : payload.secondCuratorId || null);
            setModeVoteOpen(Boolean(payload.modeVoteOpen));
            setMutation(payload.mutation || 'none');
            setMutations(payload.mutations || []);
            break;
          case 'heartbeat':
            setHeartLevel(payload.level || 0);
            break;
          case 'mode_event':
            if (payload.kind === 'gravity') {
              setGravityFactor(payload.factor);
              setModeBanner(payload.factor < 1 ? 'Gravedad baja' : payload.factor > 1 ? 'Gravedad alta' : 'Gravedad normal');
              setTimeout(() => setModeBanner(''), 3000);
            }
            break;
          case 'room_update':
            setPlayers(payload.players);
            if (payload.hostId !== undefined) setHostId(payload.hostId);
            if (payload.mapId !== undefined) setMapId(payload.mapId);
            if (payload.mapSeedWanted !== undefined) setMapSeedWanted(payload.mapSeedWanted);
            if (payload.mode !== undefined) setMode(payload.mode);
            if (payload.bossOn !== undefined) setBossOn(Boolean(payload.bossOn));
            if (payload.supersMode !== undefined) setSupersMode(payload.supersMode);
            if (payload.superIds !== undefined) setSuperIds(payload.superIds);
            if (payload.bossId !== undefined) setBossId(payload.bossId || null);
            if (payload.secondCuratorId !== undefined || payload.secondCuratorRandom !== undefined) setSecondCuratorId(payload.secondCuratorRandom ? 'random' : payload.secondCuratorId || null);
            if (payload.modeVoteOpen !== undefined) setModeVoteOpen(Boolean(payload.modeVoteOpen));
            if (payload.mutation !== undefined) setMutation(payload.mutation);
            if (payload.votes !== undefined) setVotes(payload.votes);
            if (payload.startAt !== undefined) setStartAt(payload.startAt);
            break;
          case 'chat_broadcast':
            setChatMessages((prev) => [...prev, payload]);
            break;
          case 'state_snapshot': {
            const prevSnap = lastSnapRef.current;
            if (payload.delta && prevSnap) {
              for (const k of ['entities', 'ghosts', 'flojera']) {
                const merged = { ...(prevSnap[k] || {}) };
                for (const id of payload.rm?.[k] || []) delete merged[id];
                Object.assign(merged, payload[k] || {});
                payload[k] = merged;
              }
              for (const k of Object.keys(prevSnap)) if (!(k in payload) && k !== 'events') payload[k] = prevSnap[k];
            } else if (payload.delta) break;
            lastSnapRef.current = payload;
          }
            sceneStore.entities = payload.entities || {};
            sceneStore.ghosts = payload.ghosts || {};
            sceneStore.revealed = payload.revealed || [];
            sceneStore.subs.forEach((fn) => fn());
            {
              const meta = {};
              for (const [id, en] of Object.entries(payload.entities || {})) meta[id] = { corpse: Boolean(en.corpse), gone: Boolean(en.gone) };
              setEntityMeta((prev) => (sameValue(prev, meta) ? prev : meta));
              const mg = payload.ghosts?.[myPlayerIdRef.current];
              const slim = mg ? { uses: mg.uses, maxUses: mg.maxUses, visible: mg.visible, visibleMs: Math.ceil((mg.visibleMs || 0) / 1000) * 1000, cooldownMs: Math.ceil((mg.cooldownMs || 0) / 1000) * 1000 } : null;
              setMyGhost((prev) => (sameValue(prev, slim) ? prev : slim));
            }
            frameBuf.current.push({ entities: payload.entities || {}, ghosts: payload.ghosts || {} });
            if (frameBuf.current.length > 100) frameBuf.current.shift();
            setSelfDamageObjects((prev) => (sameValue(prev, payload.selfDamageObjects || {}) ? prev : payload.selfDamageObjects || {}));
            setSdTypes((prev) => (sameValue(prev, payload.selfDamageTypes || {}) ? prev : payload.selfDamageTypes || {}));
            setZones((prev) => (sameValue(prev, payload.zones || []) ? prev : payload.zones || []));
            setDyn((prev) => (sameValue(prev, payload.dyn || []) ? prev : payload.dyn || []));
            towersRef.current = payload.towers || [];
            setTowers((prev) => (sameValue(prev, payload.towers || []) ? prev : payload.towers || []));
            setCuratorHp((prev) => (sameValue(prev, payload.curator || null) ? prev : payload.curator || null));
            setSpawnMs(Math.ceil((payload.spawnMs || 0) / 1000) * 1000);
            setPlankHp((prev) => (sameValue(prev, payload.plankHp || {}) ? prev : payload.plankHp || {}));
            setBlockHp((prev) => (sameValue(prev, payload.blockHp || {}) ? prev : payload.blockHp || {}));
            setBlockBroken((prev) => (sameValue(prev, payload.blockBroken || {}) ? prev : payload.blockBroken || {}));
            setHiddenPlatforms((prev) => (sameValue(prev, payload.hiddenPlatforms || []) ? prev : payload.hiddenPlatforms || []));
            setMapEvents((prev) => (sameValue(prev, payload.events || []) ? prev : payload.events || []));
            {
              const me = (payload.entities || {})[myPlayerIdRef.current];
              myPosRef.current = me ? { x: me.x, y: me.y || 0, z: me.z } : null;
              const bossEnt = Object.values(payload.entities || {}).find((en) => en.boss);
              const hud = bossEnt ? { bhp: bossEnt.bhp ?? 0, bmax: bossEnt.bmax || 30000000, fat: me?.fat || 0, debt: me?.debt || 0, down: Boolean(me?.down), isBoss: Boolean(me?.boss), sp: bossEnt.sp ?? 0, bhold: bossEnt.bhold || 0, flo: payload.flojera?.[myPlayerIdRef.current]?.value ?? 0, floMax: payload.flojera?.[myPlayerIdRef.current]?.max ?? 0, floLock: Boolean(payload.flojera?.[myPlayerIdRef.current]?.locked), scn: Boolean(bossEnt.scn), spe: bossEnt.spe || null, tem: me?.tem || 0, bcd: me?.boss ? me.bcd : undefined, vm: bossEnt.vm || 0, ult: bossEnt.ult ? 1 : 0, blue: Boolean(me?.blue), red: me?.red || null, cr: Boolean(bossEnt.cr), dark: Boolean(me?.dark), cen: Boolean(me?.cen), size: bossEnt.size || 1, fx: bossEnt.bfx || null } : null;
              setBossHud((prev) => (sameValue(prev, hud) ? prev : hud));
            }
            entitiesRef.current = payload.entities || {};
            trackSteps(payload.entities, myPlayerIdRef.current);
            {
              const stun = Object.entries(payload.flojera || {}).filter(([, v]) => v.stunned).map(([id]) => id);
              const rag = Object.entries(payload.flojera || {}).filter(([, v]) => v.ragdoll).map(([id]) => id);
              setStunnedIds((prev) => (sameValue(prev, stun) ? prev : stun));
              setRagdollIds((prev) => (sameValue(prev, rag) ? prev : rag));
            }
            channelRef.current = payload.flojera?.[myPlayerIdRef.current]?.channel ? { ...payload.flojera[myPlayerIdRef.current].channel, at: performance.now() } : null;
            sdRef.current = payload.flojera?.[myPlayerIdRef.current]?.sdGame ? { ...payload.flojera[myPlayerIdRef.current].sdGame, at: performance.now() } : null;
            setPatients(payload.patients || {});
            setTimeRemainingMs(payload.timeRemainingMs == null ? null : Math.ceil(payload.timeRemainingMs / 1000) * 1000);
            trackClock(payload.timeRemainingMs, payload.timeFrozen);
            setTimeFrozen(Boolean(payload.timeFrozen));
            setTimeScale(payload.timeScale || 1);
            if (payload.flojera && myPlayerIdRef.current) {
              pushFlojera(payload.flojera[myPlayerIdRef.current] || null);
              const mine = payload.flojera[myPlayerIdRef.current];
              if (mine?.cooldowns && (mine.statuses?.some((s) => s.id === 'pereza') || (payload.timeScale || 1) !== 1 || (payload.cdMult || 1) !== 1 || cdRateRef.current !== 1)) {
                const near = (a, b) => {
                  const ka = Object.keys(a);
                  return ka.length === Object.keys(b).length && ka.every((k) => Math.abs((a[k] || 0) - (b[k] || 0)) < 120);
                };
                const nextCards = mine.cooldowns.cards || {};
                const nextSkills = mine.cooldowns.skills || {};
                setCardCooldowns((prev) => (near(prev, nextCards) ? prev : nextCards));
                setSkillCooldowns((prev) => (near(prev, nextSkills) ? prev : nextSkills));
              }
              cdRateRef.current = (payload.timeScale || 1) !== 1 || (payload.cdMult || 1) !== 1 ? 2 : 1;
            }
            break;
          case 'cure_result':
          case 'self_damage_result':
            if (type === 'self_damage_result') setTutorial((t) => (t.active && !t.flags.selfDamage ? { ...t, flags: { ...t.flags, selfDamage: true } } : t));
            setLastActionFeedback(
              type === 'cure_result'
                ? `Paciente curado, de nada (HP: ${payload.newHp})`
                : payload.failed ? 'Fallaste el ritmo, pe' : payload.damage ? `Auto-daño: ${payload.damage}${payload.perfect ? ' (¡perfecto!)' : ''} (HP: ${payload.newHp})` : `Te pegaste solo (HP: ${payload.newHp})`
            );
            break;
          case 'curator_pulse_result': {
            const caster = entitiesRef.current[payload.playerId];
            if (caster && payload.healedPlayerIds?.length) playSfx('cure', caster.x, caster.y || 0, caster.z, payload.playerId === myPlayerIdRef.current);
            if (caster && !payload.silent && !payload.healedPlayerIds?.length) playSfx('skill', caster.x, caster.y || 0, caster.z, payload.playerId === myPlayerIdRef.current);
            if (caster && !payload.silent) {
              const effect = {
                id: `fx${++effectCounterRef.current}`,
                casterId: payload.playerId,
                kind: `skill_${payload.skillId || payload.skillType}`,
                baseKind: `skill_${payload.skillType}`,
                x: payload.center ? payload.center.x : caster.x,
                z: payload.center ? payload.center.z : caster.z,
                radius: payload.radius || undefined,
                startedAt: Date.now(),
              };
              setEffects((prev) => [...prev.filter((e) => Date.now() - e.startedAt < 1500), effect]);
            }
            if (payload.patients) setPatients(payload.patients);
            if (payload.playerId === myPlayerIdRef.current) {
              setSkillCooldowns((prev) => ({ ...prev, [payload.skillIndex]: payload.cooldownUntil }));
              if (payload.healedPlayerIds?.length > 0) {
                setLastActionFeedback(`${payload.skillName}: ${payload.healedPlayerIds.length} Paciente(s) curado(s)`);
              } else if (payload.affectedPlayerIds?.length > 0) {
                setLastActionFeedback(`${payload.skillName}: ${payload.affectedPlayerIds.length} Paciente(s) afectado(s)`);
              }
            }
            break;
          }
          case 'card_offer':
            setHand(payload.slots.map((slot) => ({ options: slot.options, chosen: slot.chosen || null })));
            setDraftEndsAt(payload.draftEndsAt);
            setRerolls(payload.rerolls || 0);
            setCardCooldowns({});
            break;
          case 'role_selected':
            setMyRole(payload.roleId);
            break;
          case 'card_chosen':
            setHand((prev) => prev.map((slot, i) => (i === payload.slot ? { ...slot, chosen: payload.card } : slot)));
            break;
          case 'last_standing':
            setLmsInfo(payload);
            setLmsUntil(Date.now() + 5500);
            setTimeout(() => setLmsUntil(0), 5500);
            break;
          case 'super_result': {
            const fxe = { ...payload, casterId: payload.playerId, id: `fx${++effectCounterRef.current}`, sup: true, kind: `sup_${payload.mode}`, startedAt: Date.now() };
            const own = entitiesRef.current[payload.playerId];
            if (fxe.x === undefined && own) { fxe.x = own.x; fxe.y = own.y || 0; fxe.z = own.z; }
            setEffects((prev) => [...prev.filter((e) => Date.now() - e.startedAt < 1500), fxe]);
            break;
          }
          case 'oi_fx': {
            const fxo = { ...payload, id: `fx${++effectCounterRef.current}`, sup: true, kind: `sup_oi_${payload.kind}`, startedAt: Date.now() };
            setEffects((prev) => [...prev.filter((e) => Date.now() - e.startedAt < 1500), fxo]);
            break;
          }
          case 'tower_fx': {
            const fxt = { ...payload, id: `fx${++effectCounterRef.current}`, sup: true, kind: `sup_tower_${payload.kind}`, startedAt: Date.now() };
            setEffects((prev) => [...prev.filter((e) => Date.now() - e.startedAt < 1500), fxt]);
            break;
          }
          case 'hit_fx': {
            const hitter = entitiesRef.current[payload.playerId];
            if (hitter) playSfx('hit', hitter.x, hitter.y || 0, hitter.z, payload.playerId === myPlayerIdRef.current);
            const effect = { id: `fx${++effectCounterRef.current}`, casterId: payload.playerId, kind: 'hit', boxes: payload.boxes, startedAt: Date.now() };
            setEffects((prev) => [...prev.filter((e) => Date.now() - e.startedAt < 1500), effect]);
            break;
          }
          case 'card_result': {
            const caster = entitiesRef.current[payload.playerId];
            if (caster && !payload.silent) playSfx(payload.cardId === 'lanza_quijote' ? 'spear' : 'card', caster.x, caster.y || 0, caster.z, payload.playerId === myPlayerIdRef.current);
            if (caster && !payload.silent) {
              const effect = {
                id: `fx${++effectCounterRef.current}`,
                casterId: payload.playerId,
                kind: `card_${payload.cardId}`,
                x: payload.center ? payload.center.x : caster.x,
                z: payload.center ? payload.center.z : caster.z,
                radius: payload.hitRadius || undefined,
                boxes: payload.boxes || undefined,
                startedAt: Date.now(),
              };
              setEffects((prev) => [...prev.filter((e) => Date.now() - e.startedAt < 1500), effect]);
            }
            if (payload.playerId === myPlayerIdRef.current) {
              setCardCooldowns((prev) => ({ ...prev, [payload.slot]: payload.cooldownUntil }));
              setLastActionFeedback(`Usaste: ${payload.cardId}`);
            }
            break;
          }
          case 'pong':
            if (pingSentRef.current) setPing(Math.round(performance.now() - pingSentRef.current));
            break;
          case 'game_over': {
            const mineResult = payload.patientResults?.[myPlayerIdRef.current];
            const won = mineResult ? mineResult.status === 'self_won' || mineResult.status === 'timeout' : Boolean(payload.curatorWon);
            playSfx(won ? 'win' : 'lose', 0, 0, 0, true);
            setGameOverInfo(payload);
            setLastAward(null);
            break;
          }
          case 'desgracias_award':
            setLastAward(payload);
            setDesgracias((prev) => {
              const next = { ...prev, balance: addQ(prev.balance, awardToQ(payload.items)) };
              saveDesgracias(next);
              return next;
            });
            break;
          case 'game_started':
            setPhase(payload.phase);
            setMatchSeed(payload.mapSeed ?? null);
            setLmsInfo(null);
            setLmsUntil(0);
            frameBuf.current = [];
            setCollisionObjects(payload.collisionObjects || []);
            setPlatforms(payload.platforms || []);
            setMatchHalf(payload.halfSize || 60);
            setRoles(payload.roles || []);
            setSuperRoles(payload.superRoles || []);
            setMatchSuperIds(payload.superIds || []);
            setMyRole(null);
            if (payload.hitbox) setHitboxCfg(payload.hitbox);
            break;
          case 'room_full':
            setJoinLoading(false);
            setErrorMsg('Sala llena: cero camas.');
            break;
          case 'phase_change':
            setPhase(payload.newPhase);
            if (payload.newPhase === 'lobby') {
              // Volvimos al lobby (game over o el host canceló la partida):
              // limpiamos todo rastro de la partida anterior para que la UI
              // no se quede mostrando HP, resultado o colisiones viejas.
              setGameOverInfo(null);
              setPatients({});
              setCollisionObjects([]);
              setTimeRemainingMs(null);
              setLastActionFeedback(null);
              setSkillCooldowns({});
              pushFlojera(null);
              setHand([]);
              setCardCooldowns({});
              setDraftEndsAt(0);
            }
            break;
          case 'error':
            setJoinLoading(false);
            setErrorMsg(payload.message);
            if (payload.message?.toLowerCase().includes('sesión')) {
              clearSession();
              setStatus('needs_login');
            }
            break;
          default:
            break;
        }
      },
    });
    connRef.current = conn;
    return () => {
      conn.close();
      hasConnectedOnceRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status === 'logged_in' || status === 'in_room']);

  useEffect(() => {
    const box = chatEndRef.current && chatEndRef.current.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [chatMessages]);

  useEffect(() => {
    if (playersBoxRef.current) playersBoxRef.current.scrollTop = 0;
  }, [phase]);

  // El host puede reasignar quién es el Curador en cualquier momento del
  // lobby (room_update), así que el propio rol no puede quedar fijo desde
  // el room_joined inicial: hay que derivarlo de la lista de jugadores
  // actualizada en cada cambio.
  useEffect(() => {
    if (!myPlayerId) return;
    const me = players.find((p) => p.id === myPlayerId);
    if (me) setIsAsymRole(me.isAsymRole);
  }, [players, myPlayerId]);

  useEffect(() => {
    if (!lastActionFeedback) return;
    const timeout = setTimeout(() => setLastActionFeedback(null), 3000);
    return () => clearTimeout(timeout);
  }, [lastActionFeedback]);

  // Refresca el HUD del cooldown del Pulso de Curación mientras está
  // activo, pulseCooldownUntil es un timestamp fijo, necesitamos un
  // "ahora" que avance para poder mostrar la cuenta regresiva.
  useEffect(() => {
    const busy = (t) => Object.values(skillCooldowns).some((u) => u > t);
    if (!busy(Date.now())) return undefined;
    setSkillCooldownNow(Date.now());
    const interval = setInterval(() => {
      const t = Date.now();
      setSkillCooldownNow(t);
      if (!busy(t)) clearInterval(interval);
    }, 200);
    return () => clearInterval(interval);
  }, [skillCooldowns]);

  useEffect(() => {
    if (draftEndsAt <= Date.now()) return;
    const interval = setInterval(() => setDraftNow(Date.now()), 250);
    return () => clearInterval(interval);
  }, [draftEndsAt]);

  useEffect(() => {
    const busy = (t) => Object.values(cardCooldowns).some((u) => u > t);
    if (!busy(Date.now())) return undefined;
    setCardCooldownNow(Date.now());
    const interval = setInterval(() => {
      const t = Date.now();
      setCardCooldownNow(t);
      if (!busy(t)) clearInterval(interval);
    }, 200);
    return () => clearInterval(interval);
  }, [cardCooldowns]);

  // Antes un error se quedaba pegado en pantalla para siempre hasta la
  // próxima acción, ahora se auto-oculta (salvo que el usuario ya lo haya
  // cerrado a mano) y además se puede cerrar con el botón de la propia
  // tarjeta de error.
  useEffect(() => {
    if (!errorMsg) return;
    const timeout = setTimeout(() => setErrorMsg(null), 6000);
    return () => clearTimeout(timeout);
  }, [errorMsg]);

  async function handleGuestLogin(e) {
    e.preventDefault();
    if (!guestNameInput.trim()) return;
    setErrorMsg(null);
    setGuestLoading(true);
    try {
      const token = await loginAsGuest(guestNameInput.trim());
      setSessionToken(token);
      setDisplayName(guestNameInput.trim());
      setStatus('logged_in');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setGuestLoading(false);
    }
  }

  useEffect(() => {
    if (!sessionToken) return undefined;
    let dead = false;
    const base = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';
    const load = () => fetch(`${base}/rooms`).then((r) => r.json()).then((d) => { if (!dead && Array.isArray(d.rooms)) setRoomList(d.rooms); }).catch(() => {});
    load();
    const t = setInterval(load, 8000);
    return () => { dead = true; clearInterval(t); };
  }, [sessionToken]);

  function handleJoin(e) {
    e.preventDefault();
    // Normalizamos igual que el servidor para que lo que se muestra en
    // pantalla coincida con el id real de la sala (el servidor también
    // normaliza, esto es solo para que la UI y el reconnect usen el
    // mismo valor desde el principio).
    const trimmedRoomId = roomId.trim().toLowerCase();
    if (!trimmedRoomId || !sessionToken) return;
    setErrorMsg(null);
    setJoinLoading(true);
    setRoomId(trimmedRoomId);
    connRef.current?.send('join_room', { roomId: trimmedRoomId, token: sessionToken });
  }

  useEffect(() => {
    if (!invite || status !== 'logged_in' || !isConnected || !sessionToken || joinLoading) return;
    setErrorMsg(null);
    setJoinLoading(true);
    setRoomId(invite);
    connRef.current?.send('join_room', { roomId: invite, token: sessionToken });
    setInvite('');
    clearInvite();
  }, [invite, status, isConnected, sessionToken, joinLoading]);

  async function handleCopyInvite() {
    const url = inviteUrl(roomId.trim().toLowerCase());
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'Réplica', url });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt('', url);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function handleBotCount(target) {
    const current = players.filter((pl) => pl.isBot).length;
    const room = Math.min(target, current + (20 - players.length));
    for (let i = current; i < room; i++) connRef.current?.send('add_bot', {});
    for (let i = current; i > target; i--) connRef.current?.send('remove_bot', {});
  }

  function handleStart() {
    connRef.current?.send('start_game', {});
  }

  function handleStartTutorial(mode) {
    tutSentRef.current = { role: false, start: false };
    tutStartRef.current = null;
    tutSkillsRef.current = new Set();
    tutPatientRef.current = {};
    setTutorial({ launching: true, active: false, minimized: false, flags: {}, mode: mode === 'curator' ? 'curator' : 'patient' });
    connRef.current?.send('add_bot', { tutorial: true });
  }

  useEffect(() => {
    if (tutorial.launching && phase === 'lobby') {
      const bot = players.find((pl) => pl.isBot);
      if (!bot) return;
      const wanted = tutorial.mode === 'curator' ? players.find((pl) => !pl.isBot && pl.id === myPlayerId) : bot;
      if (!wanted) return;
      if (!wanted.isAsymRole) {
        if (!tutSentRef.current.role) { tutSentRef.current.role = true; connRef.current?.send('set_asym_role', { targetPlayerId: wanted.id }); }
        return;
      }
      if (!tutSentRef.current.start) { tutSentRef.current.start = true; connRef.current?.send('start_game', {}); }
    }
    if (tutorial.launching && phase === 'action') setTutorial((t) => ({ ...t, launching: false, active: true }));
    if (tutorial.active && phase === 'lobby') setTutorial({ launching: false, active: false, minimized: false, flags: {}, mode: 'patient' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tutorial.launching, tutorial.active, phase, players]);

  const tutLive = useRef({});
  tutLive.current = { flojera, hand, cardCooldowns, myPlayerId, skillCooldowns, patients };

  useEffect(() => {
    if (!tutorial.active || phase !== 'action') return;
    const id = setInterval(() => {
      const { flojera, hand, cardCooldowns, myPlayerId, skillCooldowns, patients } = tutLive.current;
      const me = sceneStore.entities[myPlayerId];
      if (!me) return;
      if (!tutStartRef.current) tutStartRef.current = { x: me.x, z: me.z };
      const moved = Math.hypot(me.x - tutStartRef.current.x, me.z - tutStartRef.current.z) > 3;
      const nowMs = Date.now();
      for (const [key, until] of Object.entries(skillCooldowns || {})) if (until > nowMs && key !== 'melee') tutSkillsRef.current.add(String(key));
      let rose = false;
      for (const [pid, pt] of Object.entries(patients || {})) {
        const prev = tutPatientRef.current[pid];
        if (prev !== undefined && pt.hp > prev + 3) rose = true;
        tutPatientRef.current[pid] = pt.hp;
      }
      const meleeUsed = Boolean(skillCooldowns && skillCooldowns.melee > nowMs);
      const anyEliminated = Object.values(patients || {}).some((pt) => pt.status === 'eliminated');
      setTutorial((t) => {
        const f = { ...t.flags };
        if (t.mode === 'curator') {
          if (moved) f.move = true;
          if (meleeUsed || f.melee) f.melee = true;
          if (tutSkillsRef.current.size >= 1) f.skill = true;
          if (tutSkillsRef.current.size >= 4) f.allSkills = true;
          if (rose || f.cure) f.cure = true;
          if (anyEliminated) f.finish = true;
          return JSON.stringify(f) === JSON.stringify(t.flags) ? t : { ...t, flags: f };
        }
        if (moved) f.move = true;
        if (flojera && flojera.value < flojera.max - 8 && f.move) f.run = true;
        if (flojera && flojera.mode === 'walk' && f.run) f.walk = true;
        if (hand.some((slot) => slot.chosen)) f.pick = true;
        if (Object.values(cardCooldowns).some((until) => until > Date.now())) f.card = true;
        return JSON.stringify(f) === JSON.stringify(t.flags) ? t : { ...t, flags: f };
      });
    }, 400);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tutorial.active, phase]);

  function handleSetAsymRole(targetPlayerId) {
    connRef.current?.send('set_asym_role', { targetPlayerId });
  }

  function handleSelectCharacter(characterId) {
    connRef.current?.send('select_character', { characterId });
  }

  function handleSetBoss(on, id) {
    connRef.current?.send('set_boss', { on, bossId: id });
  }

  function handleSetSupers(mode, ids) {
    connRef.current?.send('set_supers', { mode, ids });
  }
  function handleSuperPref(on) {
    connRef.current?.send('set_super_pref', { on });
  }

  function handleSetMode(newMode, secondId) {
    connRef.current?.send('set_mode', { mode: newMode, secondId });
  }

  function handleSetMutation(id) {
    connRef.current?.send('set_mutation', { mutation: id });
  }

  function handleSetMap(newMapId, seed) {
    connRef.current?.send('set_map', { mapId: newMapId, seed });
  }

  function handleReturnToLobby() {
    connRef.current?.send('return_to_lobby', {});
  }

  function handleStartEditName() {
    setNameInput(displayName || '');
    setEditingName(true);
  }

  async function handleSaveDisplayName(e) {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed || !sessionToken) return;
    setNameSaving(true);
    setErrorMsg(null);
    try {
      const newToken = await updateDisplayName(sessionToken, trimmed);
      setSessionToken(newToken);
      setDisplayName(trimmed);
      sessionTokenRef.current = newToken;
      // Si ya estamos dentro de una sala, avisamos al servidor para que
      // el nombre se actualice ahí mismo sin tener que reconectar -
      // el nuevo token solo se usa en la próxima conexión/join_room.
      if (status === 'in_room') {
        connRef.current?.send('set_display_name', { displayName: trimmed });
      }
      setEditingName(false);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setNameSaving(false);
    }
  }

  function handleSendChat(e) {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    connRef.current?.send('chat_message', { text });
    setChatInput('');
  }

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('asym_cosmetics') || 'null');
      if (stored && typeof stored === 'object') { setCosmetics(stored); setDesgracias(loadDesgracias(stored)); }
      else setDesgracias(loadDesgracias({}));
    } catch {}
  }, []);

  useEffect(() => {
    if (status !== 'in_room' || !isConnected) return;
    connRef.current?.send('set_cosmetics', { cosmetics });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, isConnected]);

  const buyItem = (id) => {
    const price = priceOf(id);
    if (desgracias.owned.includes(id) || normQ(desgracias.balance) < price) return false;
    const next = { balance: spendQ(desgracias.balance, price), owned: [...desgracias.owned, id] };
    setDesgracias(next);
    saveDesgracias(next);
    return true;
  };

  const updateCosmetics = (next) => {
    setCosmetics(next);
    try { localStorage.setItem('asym_cosmetics', JSON.stringify(next)); } catch {}
    connRef.current?.send('set_cosmetics', { cosmetics: next });
  };

  useEffect(() => {
    if (status !== 'in_room') return undefined;
    const id = setInterval(() => {
      pingSentRef.current = performance.now();
      connRef.current?.send('ping', {});
    }, 2000);
    return () => clearInterval(id);
  }, [status]);

  useEffect(() => {
    if (!replay) return undefined;
    const id = setInterval(() => {
      setReplay((r) => (r && r.i + 1 < r.frames.length ? { ...r, i: r.i + 1 } : null));
    }, 50);
    return () => clearInterval(id);
  }, [replay === null]);

  const startReplay = () => {
    if (frameBuf.current.length < 5) return;
    setReplay({ frames: frameBuf.current.slice(), i: 0 });
  };

  const handleSendInput = useCallback((input) => {
    connRef.current?.send('player_input', { input });
  }, []);

  const handleSendAction = useCallback((type, payload) => {
    connRef.current?.send(type, payload);
  }, []);

  const mySkills = players.find((p) => p.id === myPlayerId)?.character?.skills || [];

  useEffect(() => {
    if (!kitPref.on || kitSentRef.current) return;
    if (phase !== 'action' || isAsymRole || !roles.length || myRole || !hand[0] || hand[0].chosen || matchSuperIds.includes(myPlayerId)) return;
    const ids = ['none', ...roles.map((r) => r.id)];
    const pick = kitPref.kit === 'random' || !ids.includes(kitPref.kit) ? ids[Math.floor(Math.random() * ids.length)] : kitPref.kit;
    kitSentRef.current = true;
    connRef.current?.send('select_role', { roleId: pick });
  }, [kitPref, phase, isAsymRole, roles, myRole, hand, matchSuperIds, myPlayerId]);

  const handlePulse = useCallback((skill) => {
    // Validamos en el cliente solo para no spamear el servidor con un
    // mensaje que de todos modos va a rechazar, la validación real
    // (rol, cooldown, fase) vive en Room.applyCuratorPulse.
    if (phase !== 'action') return;
    if (typeof skill === 'string' && skill.startsWith('b')) {
      if (bossHudRef.current?.isBoss) connRef.current?.send('curator_pulse_action', { skill: Number(skill.slice(1)) - 1 });
      return;
    }
    if (bossHudRef.current?.isBoss) return;
    if (!isAsymRole) {
      if (skill === 0) connRef.current?.send('ghost_reveal', {});
      return;
    }
    connRef.current?.send('curator_pulse_action', { skill });
  }, [isAsymRole, phase]);

  const supRef = useRef(null);
  supRef.current = flojera?.sup?.id || null;
  const [cardLayer, setCardLayer] = useState(false);
  const cardLayerRef = useRef(false);
  cardLayerRef.current = cardLayer;
  const handHasCardRef = useRef(false);
  handHasCardRef.current = hand.some((sl) => sl.chosen && !sl.chosen.super);
  const supOn = () => Boolean(supRef.current) && !(cardLayerRef.current && handHasCardRef.current);
  const handleSuper = useCallback((m) => {
    if (isAsymRole || phase !== 'action') return;
    const mode = typeof m === 'number' ? (SUPER_MODES[supRef.current] || [])[m]?.[0] : m;
    if (supRef.current === 'minceraft' && mode && mode !== 'minar') {
      if (mcSelRef.current === mode) {
        setMcSel(null);
        return;
      }
      setMcSel(mode);
      connRef.current?.send('super_preview', { mode, face: facingOf(myPlayerIdRef.current) || undefined, aim: mcAimPoint() || undefined });
      return;
    }
    if (mode) connRef.current?.send('super_action', { mode, face: facingOf(myPlayerIdRef.current) || undefined, aim: supRef.current === 'minceraft' ? mcAimPoint() || undefined : undefined, ay: aimSlope() });
  }, [isAsymRole, phase]);

  useEffect(() => {
    const sid = flojera?.sup?.id;
    setAimSlope((sid === 'town_level' || sid === 'platinum_star' || sid === 'minceraft') && phase === 'action' && !isAsymRole);
    return () => setAimSlope(false);
  }, [flojera?.sup?.id, phase, isAsymRole]);

  useEffect(() => {
    setMcAim(Boolean(mcSel) && phase === 'action' && !isAsymRole);
    return () => setMcAim(false);
  }, [mcSel, phase, isAsymRole]);

  useEffect(() => {
    if (!mcSel || phase !== 'action' || isAsymRole) return undefined;
    const t = setInterval(() => connRef.current?.send('super_preview', { mode: mcSelRef.current === 'piston' && mcStickyRef.current ? 'pegajoso' : mcSelRef.current, face: facingOf(myPlayerIdRef.current) || undefined, aim: mcAimPoint() || undefined, ay: mcDirRef.current ? mcDirRef.current * 1.1 : aimSlope() }), 100);
    return () => clearInterval(t);
  }, [mcSel, phase, isAsymRole]);

  const placeMc = useCallback((at) => {
    const mode = mcSelRef.current === 'piston' && mcStickyRef.current ? 'pegajoso' : mcSelRef.current;
    if (!mode || supRef.current !== 'minceraft') return;
    connRef.current?.send('super_action', { mode, face: facingOf(myPlayerIdRef.current) || undefined, aim: (at && at.x !== undefined ? at : mcAimPoint()) || undefined, ay: mcDirRef.current ? mcDirRef.current * 1.1 : aimSlope() });
  }, []);

  useEffect(() => {
    let tap = null;
    function onDown(e) {
      if (e.button !== 0 || !mcSelRef.current || supRef.current !== 'minceraft') return;
      const t = e.target;
      if (!t || t.tagName !== 'CANVAS') return;
      if (e.pointerType === 'touch') {
        tap = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now() };
        return;
      }
      placeMc();
    }
    function onUp(e) {
      if (!tap || tap.id !== e.pointerId) return;
      const t = tap;
      tap = null;
      if (!mcSelRef.current || supRef.current !== 'minceraft') return;
      if (Math.hypot(e.clientX - t.x, e.clientY - t.y) > 14 || performance.now() - t.at > 450) return;
      placeMc(mcAimAt(e.clientX, e.clientY));
    }
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
    };
  }, [placeMc]);

  const [towerPick, setTowerPick] = useState(null);
  const handleUseCard = useCallback((slot, variant) => {
    if (isAsymRole || phase !== 'action') return;
    if (hand[slot]?.chosen?.id === 'niche_tower' && !variant) { setTowerPick(slot); return; }
    setTowerPick(null);
    connRef.current?.send('use_card_action', { slot, variant });
  }, [isAsymRole, phase, hand]);

  useEffect(() => {
    function onKeyDown(e) {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (keyMatches('help', e.code)) setHelpOpen((open) => !open);
      else if (keyMatches('mcsticky', e.code) && supRef.current === 'minceraft' && mcSelRef.current === 'piston') { if (!e.repeat) setMcSticky((v) => !v); }
      else if (keyMatches('mcrot', e.code) && supRef.current === 'minceraft' && mcSelRef.current) { if (!e.repeat) setMcDir((d) => (d === 0 ? 1 : d === 1 ? -1 : 0)); }
      else if (keyMatches('shiftlock', e.code)) { if (!e.repeat) shiftKeyRef.current.down(); }
      else if (keyMatches('hitboxes', e.code)) setHitboxes((prev) => ({ ...prev, on: !prev.on }));
      else if (e.code === 'Escape') { setHelpOpen(false); setEmoteOpen(false); }
      else if (keyMatches('emote', e.code)) { if (!e.repeat) setEmoteOpen((o) => !o); }
      else if (emoteOpenRef.current && /^(Digit|Numpad)[1-9]$/.test(e.code)) {
        e.preventDefault();
        const list = EMOTE_LIST.filter((m) => !m.curator || isAsymRoleRef.current);
        const pick = list[Number(e.code.slice(-1)) - 1];
        if (pick) connRef.current?.send('emote', { id: pick.id });
        setEmoteOpen(false);
      }
      else if (sdRef.current?.type === 'keys' && (/^(Digit|Numpad)[1-6]$/.test(e.code) || e.code === 'Backspace')) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('sd-keys', { detail: e.code }));
      }
      else if (keyMatches('minigame', e.code)) {
        if (sdRef.current) { if (!e.repeat) pressMinigameRef.current(); return; }
        const ch = channelRef.current;
        if (ch) handleUseCard(ch.slot ?? 0);
        else if (!e.repeat && !isAsymRoleRef.current) {
          const meE = entitiesRef.current[myPlayerIdRef.current];
          const tw = meE && towersRef.current.find((t) => t.seat === myPlayerIdRef.current || Math.hypot(t.x - meE.x, t.z - meE.z) <= 3.2);
          if (tw) connRef.current?.send('tower_action', { op: 'sit' });
        }
      }
      else if (specRef.current.on && (e.code === 'ArrowRight' || e.code === 'BracketRight')) setSpecIndex((i) => i + 1);
      else if (specRef.current.on && (e.code === 'ArrowLeft' || e.code === 'BracketLeft')) setSpecIndex((i) => i - 1);
      else if (e.code === 'KeyC' && bossHudRef.current?.isBoss) { if (!e.repeat) connRef.current?.send('boss_crouch', { on: !bossHudRef.current.cr }); }
      else if (keyMatches('carry', e.code)) { if (!e.repeat && !isAsymRoleRef.current) connRef.current?.send('module_carry', {}); }
      else if (keyMatches('dropmod', e.code)) { if (!e.repeat && !isAsymRoleRef.current) connRef.current?.send('module_drop', {}); }
      else if (keyMatches('layer', e.code) && supRef.current && handHasCardRef.current) { e.preventDefault(); if (!e.repeat) setCardLayer((v) => !v); }
      else if (supOn() && keyMatches('sup1', e.code)) { if (!e.repeat) handleSuper(0); }
      else if (supOn() && keyMatches('sup2', e.code)) { if (!e.repeat) handleSuper(1); }
      else if (supOn() && keyMatches('sup3', e.code)) { if (!e.repeat) handleSuper(2); }
      else if (supOn() && keyMatches('sup4', e.code)) { if (!e.repeat) handleSuper(3); }
      else if (supOn() && keyMatches('sup5', e.code)) { if (!e.repeat) handleSuper(4); }
      else if (supOn() && keyMatches('sup6', e.code)) { if (!e.repeat) handleSuper(5); }
      else if (supOn() && keyMatches('sup7', e.code)) { if (!e.repeat) handleSuper(6); }
      else if (supOn() && keyMatches('sup8', e.code)) { if (!e.repeat) handleSuper(7); }
      else if (supOn() && keyMatches('sup9', e.code)) { if (!e.repeat) handleSuper(8); }
      else if (!supOn() && keyMatches('card1', e.code)) { if (!e.repeat) handleUseCard(0); }
      else if (!supOn() && keyMatches('card2', e.code)) { if (!e.repeat) handleUseCard(1); }
      else if (!supOn() && keyMatches('card3', e.code)) { if (!e.repeat) handleUseCard(2); }
      else if (!supOn() && keyMatches('card4', e.code)) { if (!e.repeat) handleUseCard(3); }
      else if (!supOn() && keyMatches('card5', e.code)) { if (!e.repeat) handleUseCard(4); }
      else if (!supOn() && keyMatches('card6', e.code)) { if (!e.repeat) handleUseCard(5); }
      else if (!supOn() && keyMatches('card7', e.code)) { if (!e.repeat) handleUseCard(6); }
      else if (!supOn() && keyMatches('card8', e.code)) { if (!e.repeat) handleUseCard(7); }
      else if (!supOn() && keyMatches('card9', e.code)) { if (!e.repeat) handleUseCard(8); }
      else if (!supOn() && keyMatches('card10', e.code)) { if (!e.repeat) handleUseCard(9); }
    }
    function onKeyUp(e) {
      if (keyMatches('shiftlock', e.code)) shiftKeyRef.current.up();
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', unlockAudio);
    window.addEventListener('keyup', onKeyUp);
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('pointerdown', unlockAudio); window.removeEventListener('keydown', unlockAudio); };
  }, [handleUseCard, handleSuper]);

  useEffect(() => {
    function onPointerDown(e) {
      if (!sdRef.current || e.pointerType === 'touch' || e.button !== 0) return;
      const t = e.target;
      if (t && t.closest && t.closest('button,input,select,textarea,a,label')) return;
      pressMinigameRef.current();
    }
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('asym_hitboxes') || 'null');
      if (stored) setHitboxes({ on: Boolean(stored.on), opacity: 0.8 });
    } catch {}
  }, []);

  function updateHitboxes(next) {
    setHitboxes(next);
    try { localStorage.setItem('asym_hitboxes', JSON.stringify(next)); } catch {}
  }

  useEffect(() => {
    try {
      const k = JSON.parse(localStorage.getItem('asym_kit') || 'null');
      if (k && typeof k === 'object') setKitPref({ on: Boolean(k.on), kit: typeof k.kit === 'string' ? k.kit : 'none' });
    } catch {}
  }, []);
  const updateKitPref = (next) => {
    setKitPref(next);
    try { localStorage.setItem('asym_kit', JSON.stringify(next)); } catch {}
  };
  useEffect(() => { kitSentRef.current = false; }, [roles]);

  const handleSelectRole = useCallback((roleId) => {
    if (isAsymRole || phase !== 'action') return;
    connRef.current?.send('select_role', { roleId });
  }, [isAsymRole, phase]);

  const handleReroll = useCallback((cardId) => {
    if (isAsymRole || phase !== 'action') return;
    connRef.current?.send('reroll_card', { cardId });
  }, [isAsymRole, phase]);

  useEffect(() => {
    if (!isDefaultRoom || phase !== 'lobby' || !startAt) return undefined;
    const t = setInterval(() => setLobbyNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [isDefaultRoom, phase, startAt]);

  const handleVote = useCallback((kind, value) => {
    connRef.current?.send('vote', { kind, value });
  }, []);

  const handleChooseCard = useCallback((slot, cardId) => {
    if (isAsymRole || phase !== 'action') return;
    connRef.current?.send('choose_card_action', { slot, cardId });
  }, [isAsymRole, phase]);

  function handleLogout() {
    clearSession();
    clearInvite();
    showRoomInUrl('');
    setInvite('');
    connRef.current?.close();
    setSessionToken(null);
    setDisplayName(null);
    setStatus('needs_login');
  }

  const isHost = hostId !== null && hostId === myPlayerId;
  const isOp = isHost || Boolean(players.find((p) => p.id === myPlayerId)?.op);
  const myPatient = patients[myPlayerId];
  const spectating = phase === 'action' && !isAsymRole && Boolean(myPatient) && myPatient.status !== 'alive';
  const specTargets = [...(myGhost ? [myPlayerId] : []), ...Object.keys(entityMeta).filter((id) => id !== myPlayerId && !entityMeta[id].gone && !entityMeta[id].corpse)];
  const ghostBlocked = Boolean(myGhost) && (myGhost.uses >= myGhost.maxUses || myGhost.cooldownMs > 0);
  const ghostMode = spectating && Boolean(myGhost) && specTargets[((specIndex % specTargets.length) + specTargets.length) % specTargets.length] === myPlayerId;
  const specId = spectating && specTargets.length ? specTargets[((specIndex % specTargets.length) + specTargets.length) % specTargets.length] : null;
  specRef.current.on = spectating;
  const ghostBlocks = useMemo(() => platforms.filter((pl) => pl.blockMax > 0 && blockBroken[pl.id]), [platforms, blockBroken]);
  const dynPlatforms = useMemo(() => dyn.map((d) => {
    const base = ({ andamio: '#b98a4e', redstone: '#c0261f', slime: '#6fe05a', piston: '#8a8a8a', polvo: '#b01810', tnt: '#d4332a', miel: '#e8a020' })[d.k] || '#6fe05a';
    const c = hexMix(hexMix(base, '#2a2118', d.st * 0.28), '#ffffff', d.lit ? 0.45 : 0);
    return { id: d.id, x: d.x, z: d.z, hx: d.hx, hz: d.hz, h: d.h, y0: d.y, ramp: d.r || null, kind: null, tint: c, mc: d.k, lit: d.lit, dx: d.dx, dz: d.dz, dy: d.dy, sk: d.sk, ex: d.ex, fz: d.fz };
  }), [dyn]);
  const visiblePlatforms = useMemo(() => {
    const base = !hiddenPlatforms.length ? platforms : platforms.filter((p) => !new Set(hiddenPlatforms).has(p.id));
    return dynPlatforms.length ? base.concat(dynPlatforms) : base;
  }, [platforms, hiddenPlatforms, dynPlatforms]);
  const shakeIds = mapEvents.filter((e) => e.target && e.phase === 'warn').map((e) => e.target);
  const sx = (base, extra) => (compact ? { ...base, ...extra } : base);
  const tabProps = (id) => (phase === 'lobby' ? { className: 'lb-tab', style: { display: lobbyTab === id ? 'block' : 'none' } } : { style: { display: 'contents' } });
  const touchEdit = useTouchEdit();
  const playersOpen = panelOpen ?? phase === 'lobby';
  isAsymRoleRef.current = isAsymRole;
  const mySeatTower = towers.find((t) => t.seat === myPlayerId) || null;
  const towerPitchRef = useRef(0);
  const towerAimRef = useRef({ x: 0, z: 0, has: false });
  const sendTowerAim = useCallback(() => {
    const a = towerAimRef.current;
    handleSendAction('tower_action', { op: 'aim', x: a.has ? a.x : undefined, z: a.has ? a.z : undefined, pitch: towerPitchRef.current });
  }, []);
  const nudgeTowerPitch = useCallback((d) => {
    towerPitchRef.current = Math.max(-0.75, Math.min(0.75, towerPitchRef.current + d));
    sendTowerAim();
  }, [sendTowerAim]);
  useEffect(() => {
    if (!mySeatTower) return undefined;
    towerPitchRef.current = 0;
    towerAimRef.current = { x: 0, z: 0, has: false };
    let last = 0;
    const send = (e) => {
      if (e.target && e.target.tagName !== 'CANVAS') return;
      const p = mcAimAt(e.clientX, e.clientY);
      if (p) {
        towerAimRef.current = { x: p.x, z: p.z, has: true };
        sendTowerAim();
      }
    };
    const move = (e) => {
      const n = performance.now();
      if (n - last < 70) return;
      last = n;
      send(e);
    };
    const down = (e) => {
      send(e);
      if (e.pointerType === 'mouse' && e.button === 0 && e.target && e.target.tagName === 'CANVAS') handleSendAction('tower_action', { op: 'fire' });
    };
    const key = (e) => {
      if (e.code === 'Space') { e.preventDefault(); handleSendAction('tower_action', { op: 'fire' }); }
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); nudgeTowerPitch(0.06); }
      else if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); nudgeTowerPitch(-0.06); }
    };
    const wheel = (e) => {
      if (e.target && e.target.tagName !== 'CANVAS') return;
      nudgeTowerPitch(e.deltaY < 0 ? 0.08 : -0.08);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key);
    window.addEventListener('wheel', wheel, { passive: true });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('keydown', key);
      window.removeEventListener('wheel', wheel);
    };
  }, [mySeatTower ? mySeatTower.id : null]);

  const handleInteract = () => {
    if (bossHudRef.current?.isBoss) { handleSendAction('cure_action', {}); return; }
    if (sdRef.current) { pressMinigameRef.current(); return; }
    const entities = entitiesRef.current;
    const me = entities[myPlayerId];
    if (!me) return;
    if (!isAsymRole) {
      const tw = towersRef.current.find((t) => t.seat === myPlayerId || Math.hypot(t.x - me.x, t.z - me.z) <= 3.2);
      if (tw) { handleSendAction('tower_action', { op: 'sit' }); return; }
    }
    let best = null;
    let bestDist = Infinity;
    const consider = (id, pos) => {
      const d = Math.hypot(pos.x - me.x, pos.z - me.z);
      if (d < bestDist) { bestDist = d; best = id; }
    };
    if (isAsymRole) {
      for (const [id, e] of Object.entries(entities)) {
        const pl = players.find((p) => p.id === id);
        if (id !== myPlayerId && pl && !pl.isAsymRole) consider(id, e);
      }
      handleSendAction('cure_action', {});
    } else {
      for (const [id, pos] of Object.entries(selfDamageObjects || {})) consider(id, pos);
      if (best) handleSendAction('self_damage_action', { objectId: best });
    }
  };
  pressDirRef.current = (order) => {
    const g = sdRef.current;
    if (g && g.objectId) handleSendAction('self_damage_action', { objectId: g.objectId, order });
  };
  pressMinigameRef.current = () => {
    const g = sdRef.current;
    if (g && g.objectId) handleSendAction('self_damage_action', { objectId: g.objectId });
    else if (!isAsymRole) connRef.current?.send('repair_block', {});
  };
  const goFullscreen = () => {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return;
    Promise.resolve(req.call(el)).then(() => window.screen.orientation?.lock?.('landscape')).catch(() => {});
  };
  const bar = { width: 'min(240px, 56vw)', padding: '4px 8px' };

  if (status === 'in_room') {
    return (
      <main style={styles.gameMain}>
        <div style={styles.sceneContainer}>
          <LiveScene
            gameMode={mode}
            dyn={dyn}
            towers={towers}
            lmsActive={lmsUntil > 0}
            store={sceneStore}
            replay={replay}
            players={players}
            myPlayerId={myPlayerId}
            waiting={phase === 'action' && isAsymRole && spawnMs > 0}
            phase={phase === 'action' && isAsymRole && spawnMs > 0 ? 'lobby' : phase}
            selfDamageObjects={phase === 'action' && isAsymRole && spawnMs > 0 ? {} : selfDamageObjects}
            zones={phase === 'action' && isAsymRole && spawnMs > 0 ? [] : zones}
            effects={effects}
            stunnedIds={stunnedIds}
            ragdollIds={ragdollIds}
            collisionObjects={phase === 'action' && isAsymRole && spawnMs > 0 ? [] : collisionObjects}
            matchHalf={matchHalf}
            sdActiveId={flojera?.sdGame?.objectId || null}
            sdTypes={sdTypes}
            platforms={phase === 'action' && !(isAsymRole && spawnMs > 0) ? visiblePlatforms : lobbyPlatforms}
            shakeIds={shakeIds}
            plankHp={plankHp}
            blockHp={blockHp}
            ghostBlocks={ghostBlocks}
            sendInput={handleSendInput}
            sendAction={handleSendAction}
            onPulse={handlePulse}
            hitboxes={hitboxes}
            hitboxCfg={hitboxCfg}
            followId={ghostMode ? null : specId}
            ghostMode={ghostMode}
            shiftLock={shiftLock}
            onShiftLockLost={() => setShiftLock(false)}
          />
        </div>

        <div style={sx(styles.topBar, { top: 8, left: 8, maxWidth: compact ? 'calc(100% - 180px)' : 'calc(100% - 320px)', flexWrap: 'wrap', padding: '4px 8px', gap: 6, zIndex: 30 })}>
          <span style={styles.dot('in_room')} />
          <span style={styles.statusText}>Sala: {roomId}</span>
          <span style={styles.roleTag(isAsymRole)}>
            {phase === 'action'
              ? isAsymRole
                ? players.find((p) => p.id === myPlayerId)?.character?.displayName || 'Curador'
                : 'Paciente'
              : 'Esperando partida'}
          </span>
          {phase === 'action' && timeRemainingMs !== null && (
            <span style={styles.timerTag(timeRemainingMs)}>{timeFrozen ? '∞' : formatTime(timeRemainingMs)}{timeScale !== 1 && !timeFrozen ? ` x${timeScale}` : ''}</span>
          )}
          {editingName ? (
            <form onSubmit={handleSaveDisplayName} style={styles.nameEditRow}>
              <input
                style={styles.inRoomNameInput}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={30}
                autoFocus
                disabled={nameSaving}
              />
              <button
                type="submit"
                style={styles.linkButton(nameSaving || !nameInput.trim())}
                disabled={nameSaving || !nameInput.trim()}
              >
                ✓
              </button>
              <button
                type="button"
                style={styles.linkButton(nameSaving)}
                disabled={nameSaving}
                onClick={() => setEditingName(false)}
              >
                ✕
              </button>
            </form>
          ) : (
            <button type="button" style={styles.linkButton(false)} onClick={handleStartEditName}>
              cambiar nombre
            </button>
          )}
        </div>

        <div ref={playersBoxRef} className={phase === 'lobby' ? 'pl-overlay lb-shell lb-skin' + ((compact && !playersOpen) || touchEdit ? ' lb-off' : '') + (lbMax ? ' lb-max' : lbWin ? ' lb-custom' : '') : 'pl-overlay'} style={{ ...(phase === 'lobby' && lbWin ? { '--lb-x': lbWin.x + 'px', '--lb-y': lbWin.y + 'px', '--lb-w': lbWin.w + 'px', '--lb-h': lbWin.h + 'px' } : {}), '--lb-zoom': lbZoom, ...sx(styles.playersOverlay, { top: 52, right: 8, width: phase === 'lobby' ? 'min(300px, calc(100% - 16px))' : 'min(220px, calc(100% - 16px))', maxHeight: 'calc(100dvh - 72px)', overflowY: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y', scrollbarWidth: 'thin', boxSizing: 'border-box', padding: 10, zIndex: 30 }), ...((compact && !playersOpen) || touchEdit ? { display: 'none' } : {}) }}>
          {phase === 'lobby' && (
            <div className="lb-head" onPointerDown={lbBegin('move')} onDoubleClick={(e) => { if (!(e.target.closest && e.target.closest('button'))) lbToggleMax(); }}>
              <h2 className="lb-title">Sala de espera</h2>
              <div className="lb-tools">
                {lbTools && (
                  <>
                <button type="button" style={btn.icon(false)} onClick={() => lbSetZoom(lbZoom - 0.1)} aria-label="Texto más pequeño" title="Texto más pequeño">A-</button>
                <button type="button" style={btn.icon(false)} onClick={() => lbSetZoom(lbZoom + 0.1)} aria-label="Texto más grande" title="Texto más grande">A+</button>
                <button type="button" style={btn.icon(lbMax)} onClick={lbToggleMax} aria-label="Maximizar" title="Maximizar o restaurar">▢</button>
                <button type="button" style={btn.icon(false)} onClick={lbReset} aria-label="Restablecer ventana" title="Restablecer tamaño y posición">⟲</button>
                  </>
                )}
                <button type="button" style={btn.icon(lbTools)} onClick={() => setLbTools((v) => !v)} aria-expanded={lbTools} aria-label="Más" title="Más">⋯</button>
              </div>
            </div>
          )}
          {phase === 'lobby' && (
            <div className="lb-rail" role="tablist">
                {[['sala', 'Sala'], ['personaje', 'Personaje'], ...(isDefaultRoom ? [['votos', 'Votación']] : []), ['partida', 'Partida']].map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={lobbyTab === id} style={btn.secondary(lobbyTab === id)} onClick={() => setLobbyTab(id)}>{label}</button>
                ))}
              </div>
          )}
          {phase === 'lobby' && !lbMax && ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((d) => <div key={d} className={'lb-rz ' + d} onPointerDown={lbBegin(d)} />)}
          <div {...tabProps('sala')}>
          {(phase === 'lobby' || sideMore) && (
            <button type="button" style={sx(btn.secondary(copied), { marginBottom: 10 })} onClick={handleCopyInvite}>
              {copied ? 'Enlace copiado' : 'Copiar enlace de invitación'}
            </button>
          )}
          <ul style={sx(styles.playerList, { maxHeight: 'none', overflowY: 'visible' })}>
            {players.map((p) => {
              const patientInfo = patients[p.id];
              const characterTag =
                p.isAsymRole && p.character
                  ? `/ ${p.character.displayName} (${p.character.weaponName})`
                  : '';
              return (
                <li key={p.id} style={styles.playerItem}>
                  <span>
                    {p.isAsymRole ? '🩺 ' : ''}<span translate="no">{p.name}</span>{p.id === myPlayerId ? ' (tú)' : ''}{p.offline ? ' (sin conexión)' : ''}
                  </span>
                  <span style={styles.playerTag}>
                    {p.id === hostId ? 'Host' : ''} {characterTag}
                    {phase === 'action' && patientInfo ? ` / HP ${fmtHp(patientInfo.hp)}/${fmtHp(patientInfo.maxHp || 120)}${patientInfo.infected ? ' / infectado' : ''}` : ''}
                  </span>
                  {phase === 'lobby' && isHost && !isDefaultRoom && !p.isAsymRole && (
                    <button
                      style={styles.smallButton}
                      onClick={() => handleSetAsymRole(p.id)}
                      title="Hacer Curador a este jugador"
                    >
                      Hacer Curador
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {phase === 'lobby' && isHost && !isDefaultRoom && players.filter((pl) => !pl.isBot).length > 1 && (
            <button type="button" style={{ ...styles.smallButton, width: '100%', marginTop: 6 }} onClick={() => handleSetAsymRole('random')}>Curador al azar</button>
          )}

          {phase === 'lobby' && isHost && !isDefaultRoom && (
            <label style={styles.botRow}>
              <span style={{ minWidth: 56 }}>Bots: {players.filter((pl) => pl.isBot).length}</span>
              <button type="button" style={{ ...styles.smallButton, width: 34, height: 34, padding: 0, fontSize: 18 }} onClick={() => handleBotCount(Math.max(0, players.filter((pl) => pl.isBot).length - 1))} aria-label="Menos bots">-</button>
              <input
                type="range"
                min={0}
                max={19}
                value={players.filter((pl) => pl.isBot).length}
                onChange={(e) => handleBotCount(Number(e.target.value))}
                style={{ flex: 1, height: 34, minWidth: 0, cursor: 'pointer', touchAction: 'none', accentColor: '#f0b429' }}
              />
              <button type="button" style={{ ...styles.smallButton, width: 34, height: 34, padding: 0, fontSize: 18 }} onClick={() => handleBotCount(Math.min(19, players.filter((pl) => pl.isBot).length + 1))} aria-label="Más bots">+</button>
            </label>
          )}

          {(phase === 'lobby' || sideMore) && (
            <label style={{ display: 'block', marginTop: 14 }}>
              <span style={{ display: 'block', color: '#9fb0ba', fontSize: 13, marginBottom: 6 }}>Lobby</span>
              <select style={styles.mapSelect} value={lobbyThemePref} onChange={(e) => { setLobbyThemePref(e.target.value); setLobbyThemePrefState(e.target.value); }}>
                {[{ id: 'auto', name: 'Automático' }, ...LOBBY_THEME_LIST].map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          )}
          {phase !== 'lobby' && (
            <button type="button" style={{ ...styles.smallButton, width: '100%', marginTop: 6 }} onClick={() => setSideMore((v) => !v)} aria-expanded={sideMore}>{sideMore ? 'Ver menos' : 'Más'}</button>
          )}

          </div>
          <div {...tabProps('personaje')}>
          {phase === 'lobby' && isAsymRole && characters.length > 0 && (
            <div className="lb-chars" style={styles.characterPicker}>
              <p style={styles.characterPickerLabel}>Elige tu personaje</p>
              {characters.map((c) => {
                const mine = players.find((p) => p.id === myPlayerId);
                const selected = mine?.characterId === c.id;
                return (
                  <button
                    key={c.id}
                    style={styles.characterOption(selected)}
                    onClick={() => handleSelectCharacter(c.id)}
                  >
                    {c.displayName}
                    <span style={styles.characterWeapon}>{c.weaponName}</span>
                  </button>
                );
              })}
            </div>
          )}

          {phase === 'lobby' && (
            <button type="button" style={{ ...styles.smallButton, width: '100%' }} onClick={() => setCosmeticsOpen(true)}>Personalizar personaje <span style={{ color: '#e0b34a', marginLeft: 6 }}>{Math.floor(normQ(desgracias.balance))} ℍ</span></button>
          )}
          {phase === 'lobby' && !isAsymRole && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px', border: '2px solid #4b606e', borderRadius: 2, fontSize: 12 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={kitPref.on} onChange={(e) => updateKitPref({ ...kitPref, on: e.target.checked })} />
                Preselección de kit
              </label>
              {kitPref.on && (
                <select value={kitPref.kit} onChange={(e) => updateKitPref({ ...kitPref, kit: e.target.value })} style={{ background: '#1d2a33', color: '#e8f1f8', border: '1px solid #4b606e', borderRadius: 2, padding: 6 }}>
                  <option value="none">Sin kit</option>
                  <option value="loquito">Loquito de la Esquina</option>
                  <option value="hincha">Hincha Cantarín del Barrio</option>
                  <option value="cobrador">Cobrador de Combi</option>
                  <option value="random">Random</option>
                </select>
              )}
              {!kitPref.on && <span style={{ opacity: 0.65 }}>Desactivada: eliges kit a mitad de la corrida.</span>}
            </div>
          )}

          {phase === 'lobby' && isHost && (
            <>
              <button type="button" style={{ ...styles.smallButton, width: '100%', borderColor: '#f0b429' }} onClick={() => handleStartTutorial('patient')} disabled={tutorial.launching}>
                {tutorial.launching ? 'Armando el tutorial...' : 'Tutorial (a jugar contra un bot)'}
              </button>
              <button type="button" style={{ ...styles.smallButton, width: '100%', borderColor: '#f0b429', marginTop: 6 }} onClick={() => handleStartTutorial('curator')} disabled={tutorial.launching}>
                {tutorial.launching ? 'Armando el tutorial...' : 'Tutorial del Curador (a curar a un bot)'}
              </button>
            </>
          )}

          </div>
          <div {...tabProps('votos')}>
          {phase === 'lobby' && isDefaultRoom && (
            <div className="lb-vote" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 10px', border: '2px solid #4b606e', borderRadius: 2, fontSize: 12 }}>
              <strong>Votación de la sala</strong>
              {startAt && <span style={{ color: '#f0b429' }}>Inicio automático en {Math.max(0, Math.ceil((startAt - lobbyNow) / 1000))} s</span>}
              {[
                ['bots', 'Bots', [0, 4, 8, 12, 16].map((n) => ({ id: n, label: String(n) }))],
                ['map', 'Mapa', maps.filter((m) => !m.id.startsWith('c_')).map((m) => ({ id: m.id, label: m.name }))],
                ['mutation', 'Modificador', mutations.map((m) => ({ id: m.id, label: m.name }))],
                ...(modeVoteOpen ? [['mode', 'Modo de esta ronda', MODE_LIST.map((m) => ({ id: m.id, label: m.name }))]] : []),
                ['curator', 'Curador', [{ id: 'random', label: 'Al azar' }, ...players.filter((pl) => !pl.isBot).map((pl) => ({ id: pl.id, label: pl.name }))]],
              ].map(([kind, title, options]) => {
                const counts = {};
                for (const v of Object.values(votes[kind] || {})) counts[v] = (counts[v] || 0) + 1;
                const mine = (votes[kind] || {})[myPlayerId];
                return (
                  <div key={kind}>
                    <div style={{ opacity: 0.75, marginBottom: 3 }}>{title}</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {options.map((o) => (
                        <button key={String(o.id)} type="button" onClick={() => handleVote(kind, o.id)} style={btn.secondary(mine === o.id)}>
                          {o.label}{counts[o.id] ? ` (${counts[o.id]})` : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              <span style={{ opacity: 0.65 }}>Gana lo más votado. Si hay empate, decide el azar.</span>
            </div>
          )}

          </div>
          <div {...tabProps('partida')}>
          {phase === 'lobby' && (
            <>
            <div className="lg-grid">
              <div className="lg-field">
              <p style={styles.characterPickerLabel}>Mapa</p>
              {isHost && !isDefaultRoom ? (
                <select
                  style={styles.mapSelect}
                  value={mapId}
                  onChange={(e) => handleSetMap(e.target.value, e.target.value === 'random' ? seedInput : undefined)}
                >
                  {maps.filter((m) => !m.id.startsWith('c_')).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}{m.custom ? ' (personalizado)' : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <p style={styles.mapReadOnly}>
                  {maps.find((m) => m.id === mapId)?.name || communityName[mapId] || mapId}
                </p>
              )}
              {mapId === 'random' && (isHost && !isDefaultRoom ? (
                <input
                  style={{ ...styles.mapSelect, marginTop: 6 }}
                  inputMode="numeric"
                  placeholder="Semilla (vacío: al azar)"
                  value={seedInput}
                  onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 9); setSeedInput(v); handleSetMap('random', v); }}
                />
              ) : mapSeedWanted != null ? (
                <p style={styles.mapReadOnly}>Semilla: {mapSeedWanted}</p>
              ) : null)}
              {mapId.startsWith('c_') && <p style={styles.mapReadOnly}>Mapa de la comunidad: <span translate="no">{communityName[mapId] || maps.find((m) => m.id === mapId)?.name || ''}</span></p>}
              <button type="button" style={{ ...styles.smallButton, width: '100%', marginTop: 4 }} onClick={() => setCommunityOpen(true)}>Mapas de la comunidad</button>
              </div>
              <div className="lg-field">
              {mutations.length > 0 && (
                <>
                  <p style={styles.characterPickerLabel}>Mutación</p>
                  {isHost && !isDefaultRoom ? (
                    <select style={styles.mapSelect} value={mutation} onChange={(e) => handleSetMutation(e.target.value)}>
                      {mutations.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  ) : (
                    <p style={styles.mapReadOnly}>{mutations.find((m) => m.id === mutation)?.name || ''}</p>
                  )}
                </>
              )}
              </div>
              <div className="lg-field">
              <p style={styles.characterPickerLabel}>Modo</p>
              {isHost && !isDefaultRoom ? (
                <>
                  <select style={styles.mapSelect} value={mode} onChange={(e) => handleSetMode(e.target.value, e.target.value === 'dual' ? 'random' : undefined)}>
                    {MODE_LIST.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                  {mode === 'dual' && (
                    <select style={{ ...styles.mapSelect, marginTop: 6 }} value={secondCuratorId || 'random'} onChange={(e) => handleSetMode('dual', e.target.value)}>
                      <option value="random">Segundo Curador: al azar</option>
                      {players.filter((pl) => !pl.isAsymRole).map((pl) => <option key={pl.id} value={pl.id}>Segundo Curador: {pl.name}</option>)}
                    </select>
                  )}
                </>
              ) : (
                <p style={styles.mapReadOnly}>{MODE_LIST.find((m) => m.id === mode)?.name || ''}</p>
              )}
              </div>
              <div className="lg-field">
              <p style={styles.characterPickerLabel}>Boss</p>
              {isHost && !isDefaultRoom ? (
                <>
                  <select style={styles.mapSelect} value={bossOn ? 'on' : 'off'} onChange={(e) => handleSetBoss(e.target.value === 'on', bossId)}>
                    <option value="off">Sin Boss</option>
                    <option value="on">Jeffrey</option>
                  </select>
                  {bossOn && (
                    <select style={{ ...styles.mapSelect, marginTop: 6 }} value={bossId || 'random'} onChange={(e) => handleSetBoss(true, e.target.value)}>
                      <option value="random">Boss: al azar</option>
                      {players.filter((pl) => !pl.isAsymRole).map((pl) => <option key={pl.id} value={pl.id}>Boss: {pl.name}</option>)}
                    </select>
                  )}
                </>
              ) : (
                <p style={styles.mapReadOnly}>{bossOn ? 'Jeffrey' : 'Sin Boss'}</p>
              )}
              </div>
              <div className="lg-field">
              <p style={styles.characterPickerLabel}>Súper-habilidades</p>
              {isHost && !isDefaultRoom ? (
                <>
                  <select style={styles.mapSelect} value={supersMode} onChange={(e) => handleSetSupers(e.target.value, superIds)}>
                    <option value="off">Desactivadas</option>
                    <option value="all">Para todos</option>
                    <option value="some">Solo para elegidos</option>
                  </select>
                  {supersMode === 'some' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 6, fontSize: 12 }}>
                      {players.filter((pl) => !pl.isBot).map((pl) => (
                        <label key={pl.id} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                          <input type="checkbox" checked={superIds.includes(pl.id)} onChange={(e) => handleSetSupers('some', e.target.checked ? [...superIds, pl.id] : superIds.filter((x) => x !== pl.id))} />
                          <span>{pl.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </>
              ) : isDefaultRoom ? (
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                  <input type="checkbox" checked={superIds.includes(myPlayerId)} onChange={(e) => handleSuperPref(e.target.checked)} />
                  <span>Quiero súper-habilidad</span>
                </label>
              ) : (
                <p style={styles.mapReadOnly}>{supersMode === 'all' ? 'Para todos' : supersMode === 'some' ? `Para: ${players.filter((pl) => superIds.includes(pl.id)).map((pl) => pl.name).join(', ') || 'nadie'}` : 'Desactivadas'}</p>
              )}
              </div>
            </div>
            <div className="lg-links">
              <p style={{ fontSize: 10, opacity: 0.6, margin: '6px 0 0' }}>Modelo de Jeffrey: SinisterClock, CC-BY-NC 4.0</p>
              <Link href="/editor" style={styles.editorLink}>Crear mapa nuevo</Link>
              <Link href="/legal" style={{ ...styles.editorLink, display: 'block', marginTop: 4, opacity: 0.8 }}>Aviso legal y contacto</Link>
              <Link href="/equipo" style={{ ...styles.editorLink, display: 'block', marginTop: 4, opacity: 0.8 }}>Equipo de traducción</Link>
            </div>
            </>
          )}
          </div>
          <div className={phase === 'lobby' ? 'lb-foot' : undefined} style={phase === 'lobby' ? undefined : { display: 'none' }}>
          {phase === 'lobby' && isHost && (
            <button
              style={styles.button(players.length < 2)}
              onClick={handleStart}
              disabled={players.length < 2}
              title={players.length < 2 ? 'Mínimo 1 Curador y 1 Paciente, o no hay partida' : undefined}
            >
              Iniciar partida{players.length < 2 ? ' (falta 1 jugador)' : ''}
            </button>
          )}
          </div>
        </div>
        {phase === 'action' && !isAsymRole && myPlayerId && patients[myPlayerId] && patients[myPlayerId].status !== 'alive' && (
          <div style={sx(styles.resolvedBanner(patients[myPlayerId].status === 'self_won'), { top: 150, fontSize: 15, maxWidth: '70%' })}>
            {patients[myPlayerId].status === 'self_won'
              ? '¡Ganaste! Te fugaste del hospital'
              : 'Perdiste: alta médica a la fuerza'}
          </div>
        )}

        {phase === 'action' && !isAsymRole && myPlayerId && patients[myPlayerId] && (
          <div style={sx(styles.hpBarContainer, { ...bar, bottom: 'auto', top: compact ? 44 : 80 })}>
            <div style={sx(styles.hpBarLabel, { fontSize: 10, marginBottom: 3 })}>
              PV {fmtHp(patients[myPlayerId].hp)}/{fmtHp(patients[myPlayerId].maxHp || 120)}
            </div>
            <div style={styles.hpBarTrack}>
              <div style={styles.hpBarFill(patients[myPlayerId].hp, patients[myPlayerId].maxHp || 120)} />
            </div>
          </div>
        )}

        {phase === 'action' && curatorHp && (
          <div style={sx(styles.curatorHpBar, { ...bar, top: isAsymRole ? 80 : 116 })}>
            <div style={sx(styles.hpBarLabel, { fontSize: 10, marginBottom: 3 })}>
              {compact ? 'Curador' : 'Salud del Curador'}: {Math.round(curatorHp.hp)}/{curatorHp.max}
            </div>
            <div style={styles.hpBarTrack}>
              <div style={styles.curatorHpFill(curatorHp.hp / curatorHp.max)} />
            </div>
          </div>
        )}

        {phase === 'action' && isAsymRole && spawnMs > 0 && (
          <div style={sx(styles.resolvedBanner(false), { top: 150, fontSize: 15 })}>Entras en {Math.ceil(spawnMs / 1000)}s</div>
        )}

        {tutorial.active && phase === 'action' && (tutorial.mode === 'curator' ? isAsymRole : !isAsymRole) && (() => {
          const steps = tutorial.mode === 'curator' ? [
            ['move', 'Muévete con WASD o el joystick hasta alcanzar al Paciente.'],
            ['melee', 'Pulsa G (o el botón del Atún Medicinal) cerca del Paciente: lo aturde 1.2 s.'],
            ['skill', 'Usa una habilidad con Q, E, R o F.'],
            ['allSkills', 'Prueba las cuatro habilidades. Cada una tiene su propia recarga.'],
            ['cure', 'Haz que la HP del Paciente suba: el Curador gana si los cura a todos.'],
            ['finish', 'Sigue curando al Paciente hasta que la partida termine.'],
          ] : [
            ['move', 'Muévete con WASD o el joystick. Fácil.'],
            ['run', 'Sigue corriendo: la barra de Flojera baja al correr. Cansa, pe.'],
            ['walk', 'Mantén Shift (o el botón Lento) para caminar sin gastar Flojera, como debe ser.'],
            ['pick', 'Elige una carta en el menú de arriba, con criterio.'],
            ['card', 'Usa tu carta con la tecla o botón de su ranura. No es adorno.'],
            ['selfDamage', 'Acércate a un objeto rojo y haz clic (o pulsa E) para auto-dañarte: así ganas. Sí, en serio.'],
          ];
          const current = steps.findIndex(([k]) => !tutorial.flags[k]);
          const finished = current === -1;
          return (
            <div style={{ position: 'absolute', left: 8, top: compact ? 96 : 200, zIndex: 40, width: compact ? 'min(260px, calc(100% - 16px))' : 'min(280px, calc(100% - 16px))', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 2, background: 'rgba(29, 42, 51,0.92)', border: '1px solid #f0b429', fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>Tutorial {finished ? steps.length : current + 1}/{steps.length}</strong>
                <span style={{ display: 'flex', gap: 4 }}>
                {!tutorial.minimized && <button type="button" style={{ ...styles.smallButton, width: 'auto' }} onClick={() => setAllSteps((v) => !v)} aria-expanded={allSteps}>{allSteps ? 'Ver menos' : 'Ver todo'}</button>}
                <button type="button" style={{ ...styles.smallButton, width: 'auto' }} onClick={() => setTutorial((t) => ({ ...t, minimized: !t.minimized }))}>{tutorial.minimized ? 'Mostrar' : 'Ocultar'}</button>
                </span>
              </div>
              {!tutorial.minimized && (
                <>
                  {steps.map(([k, text], i) => (!allSteps && i !== current ? null : (
                    <div key={k} style={{ color: tutorial.flags[k] ? '#62c9a0' : i === current ? '#f0b429' : '#9fb0ba' }}>
                      {tutorial.flags[k] ? '✓' : i === current ? '→' : '-'} {text}
                    </div>
                  )))}
                  {finished && tutorial.mode === 'curator' && <div style={{ color: '#62c9a0' }}>Tutorial del Curador completado. Si la partida termina, el host puede volver al lobby y probar con gente de verdad.</div>}
                  {finished && tutorial.mode !== 'curator' && <div style={{ color: '#62c9a0' }}>Tutorial completado, ya tienes tu alta. Gana cada Paciente que baja su HP a 0; el Curador gana si los cura a todos. Si la partida termina, el host puede volver al lobby.</div>}
                </>
              )}
            </div>
          );
        })()}

        {phase === 'action' && flojera && <StatusColumn statuses={flojera.statuses} compact={compact} />}
        {phase === 'action' && flojera?.channel && <RhythmBar channelRef={channelRef} />}
        {phase === 'action' && flojera?.astral && (
          <div style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', top: compact ? 50 : 44, width: 84, height: 5, zIndex: 35, borderRadius: 3, background: 'rgba(19, 28, 34,0.7)', border: '1px solid rgba(243,233,166,0.6)', overflow: 'hidden', pointerEvents: 'none' }}>
            <div style={{ height: '100%', width: `${Math.round(flojera.astral.charge * 100)}%`, background: flojera.astral.state === 'charging' ? '#f3e9a6' : '#f2b84a' }} />
          </div>
        )}
        {phase === 'action' && matchSeed != null && <div style={{ position: 'absolute', left: 8, bottom: 8, fontSize: 11, color: '#9fb0ba', pointerEvents: 'none', userSelect: 'text' }}>Semilla: {matchSeed}</div>}
        {phase === 'action' && bossHud && <BossHud hud={bossHud} onAbility={(i) => handlePulse('b' + (i + 1))} onSize={(v) => connRef.current?.send('boss_size', { size: v })} onCrouch={(on) => connRef.current?.send('boss_crouch', { on })} />}
        {phase === 'action' && bossHud && <BossOverlay hud={bossHud} />}
        {phase === 'action' && flojera?.sdGame && <SelfDamageBar gameRef={sdRef} onPress={() => pressMinigameRef.current()} onDir={(d) => pressDirRef.current(d)} />}
        {phase === 'action' && <EventLayer events={mapEvents} posRef={myPosRef} />}
        {phase === 'action' && lmsUntil > 0 && lmsInfo && (
          <LmsIntro
            patientCosmetics={players.find((p) => p.id === lmsInfo.survivorId)?.cosmetics}
            curatorCosmetics={players.find((p) => p.id === lmsInfo.curatorId)?.cosmetics}
            gimmick={lmsInfo.gimmick}
            survivorName={players.find((p) => p.id === lmsInfo.survivorId)?.name}
          />
        )}
        {phase === 'action' && lmsInfo && lmsUntil === 0 && (
          <div style={{ position: 'absolute', top: 38, left: '50%', transform: 'translateX(-50%)', zIndex: 6, pointerEvents: 'none', padding: '3px 12px', borderRadius: 2, background: 'rgba(19, 28, 34,0.88)', border: '1px solid #f0b429', color: '#f0b429', fontWeight: 700, fontSize: 12, whiteSpace: 'nowrap' }}>
            LAST MORON STANDING / <span translate="no">{players.find((p) => p.id === lmsInfo.survivorId)?.name}</span> / {({ adrenalina: 'Adrenalina', reflejos: 'Reflejos', escudo: 'Escudo', codicia: 'Codicia' })[lmsInfo.gimmick]}
          </div>
        )}
        {phase === 'action' && lmsUntil > 0 && (
          <div style={sx(styles.resolvedBanner(false), { top: 'auto', bottom: 14, fontSize: 16, maxWidth: '80%', zIndex: 9 })}>Reloj a 1:30, a correr</div>
        )}
        {phase === 'lobby' && communityOpen && (
          <CommunityMaps
            isHost={isHost}
            currentMapId={mapId}
            onClose={() => setCommunityOpen(false)}
            onUse={(m) => { setCommunityName((prev) => ({ ...prev, [m.id]: m.name })); handleSetMap(m.id); }}
          />
        )}
        {phase === 'lobby' && <TouchControls lobby />}
        {phase === 'action' && emoteOpen && !spectating && (
          <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex: 60, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(96px, 1fr))', gap: 8, padding: 12, borderRadius: 4, background: 'rgba(14,12,18,0.92)', border: '1px solid rgba(255,255,255,0.14)', maxWidth: '92vw' }}>
            {EMOTE_LIST.filter((m) => !m.curator || isAsymRole).map((m, i) => (
              <button
                key={m.id}
                type="button"
                onClick={() => { connRef.current?.send('emote', { id: m.id }); setEmoteOpen(false); }}
                style={{ padding: '14px 8px', minHeight: 52, borderRadius: 4, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(255,255,255,0.07)', color: '#e8eaf2', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
              >
                <span style={{ opacity: 0.55, marginRight: 6 }}>{i + 1}</span>{m.name}
              </button>
            ))}
          </div>
        )}
        {phase === 'action' && (!spectating || ghostMode) && <TouchControls ghost={ghostMode} onReveal={() => handlePulse(0)} ghostUsed={ghostBlocked} onInteract={handleInteract} isAsymRole={isAsymRole} cardIds={hand.map((sl, i) => (flojera?.astral?.state === 'ready' && flojera.astral.slot === i ? 'astral_sphere' : sl.chosen?.id))} skillIds={mySkills.map((sk) => sk.id)} cardCooldowns={cardCooldowns} skillCooldowns={skillCooldowns} getCarry={getCarryRef.current}  canLayer={Boolean(flojera?.sup) && flojera.sup.id !== 'minceraft' && hand.some((sl) => sl.chosen && !sl.chosen.super)} cardLayer={cardLayer} onLayer={() => setCardLayer((v) => !v)} supIcons={flojera?.sup && !(cardLayer && hand.some((sl) => sl.chosen && !sl.chosen.super)) ? (flojera.sup.id === 'town_level' ? ['tl_bayoneta', 'tl_barrera', 'tl_senuelo', 'tl_carga'] : flojera.sup.id === 'platinum_star' ? ['pst_rafaga', 'pst_stellar', 'pst_atrapar', 'pst_pausa'] : flojera.sup.id === 'minceraft' ? null : ['sun_notificacion', 'sun_vuelva', 'sun_anulacion']) : null} />}

        {phase === 'action' && flojera && !bossHud?.isBoss && (
          <div style={sx(styles.flojeraBarContainer, { ...bar, bottom: 'auto', top: compact ? (isAsymRole ? 44 : 80) : (isAsymRole ? 80 : 110) })}>
            <div style={sx(styles.flojeraBarLabel, { fontSize: 10, marginBottom: 3 })}>
              Flojera {Math.round(flojera.value)}/{flojera.max}{flojera.locked ? ' !' : ''}
            </div>
            <div style={styles.flojeraBarTrack}>
              <div style={styles.flojeraBarFill(flojera.value, flojera.max, flojera.locked)} />
            </div>
          </div>
        )}

        {phase === 'action' && !isAsymRole && heartLevel > 0.03 && patients[myPlayerId]?.status === 'alive' && (
          <div aria-hidden className="heart-pulse" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, pointerEvents: 'none', zIndex: 3, '--lvl': heartLevel, animationDuration: `${(1.25 - 0.8 * heartLevel).toFixed(2)}s`, boxShadow: `inset 0 0 ${60 + 120 * heartLevel}px rgba(255,40,60,${(0.15 + 0.6 * heartLevel).toFixed(2)})` }} />
        )}
        {phase === 'action' && mode === 'gravity' && (modeBanner || gravityFactor !== 1) && (
          <div className="beat" style={{ position: 'absolute', top: 70, left: '50%', transform: 'translateX(-50%)', zIndex: 35, padding: '6px 14px', borderRadius: 4, background: 'rgba(10, 16, 20,0.8)', border: `1px solid ${gravityFactor < 1 ? '#54d1f2' : '#ff9a5a'}`, color: '#fff', fontWeight: 800, pointerEvents: 'none' }}>
            {modeBanner || (gravityFactor < 1 ? 'Gravedad baja' : 'Gravedad alta')}
          </div>
        )}
        {phase === 'action' && mode === 'infection' && !isAsymRole && patients[myPlayerId]?.infected && (
          <div style={{ position: 'absolute', top: 70, left: '50%', transform: 'translateX(-50%)', zIndex: 35, padding: '6px 14px', borderRadius: 4, background: 'rgba(60,10,40,0.85)', border: '1px solid #e07cf2', color: '#fff', fontWeight: 800, pointerEvents: 'none' }}>
            Te cayó el bicho. Pierdes vida y contagias. La cura del Curador te limpia.
          </div>
        )}
        {phase === 'action' && !isAsymRole && roles.length > 0 && !myRole && hand[0] && !hand[0].chosen && (
          <KitPicker roles={matchSuperIds.includes(myPlayerId) && superRoles.length ? superRoles : roles} onPick={handleSelectRole} />
        )}

        {phase === 'action' && !isAsymRole && hand.length > 0 && (
          <div style={sx(styles.handContainer, { top: 50, bottom: 'auto', right: 8, maxWidth: 'calc(100% - 16px)', maxHeight: 'calc(100% - 60px)', overflow: 'auto', zIndex: 30 })}>
            {flojera?.sup && hand.some((sl) => sl.chosen && !sl.chosen.super) && (
              <button type="button" onClick={() => setCardLayer((v) => !v)} style={{ ...btn.secondary(false), padding: '3px 8px', fontSize: 11 }} title="Cambia las teclas numéricas entre la Súper-habilidad y las cartas">{cardLayer ? 'Números: Cartas' : 'Números: Súper'} (Tab)</button>
            )}
            {hand.map((slot, i) => {
              if (!slot.chosen) {
                if (hand.findIndex((sl) => !sl.chosen) !== i) return null;
                const secondsLeft = Math.max(0, Math.ceil((draftEndsAt - Math.max(draftNow, Date.now())) / 1000));
                const picked = hand.filter((sl) => sl.chosen).length;
                return (
                  <div key={i} className="draft-overlay" style={styles.draftOverlay}>
                    <span style={styles.draftTitle}>Elige 2 ({picked}/2), {secondsLeft}s, Renovar: {rerolls}</span>
                    <div style={styles.draftRow}>
                      {slot.options.map((card, n) => (
                        <div key={card.id} className="draft-card" style={styles.draftCard(card.super ? 'super' : card.rarity, card.corrupt, n)}>
                          <button type="button" className="draft-face" onClick={() => handleChooseCard(i, card.id)} title={card.description} style={styles.draftFace}>
                            <SkillIcon id={card.id} size={44} />
                            <span style={styles.cardButtonName}>{card.displayName}</span>
                            {card.corrupt && <span style={styles.draftDeck}>corrupto</span>}
                            <span style={styles.keywordRow}>
                              {(card.keywords || []).slice(0, 2).map((k) => <KeywordChip key={k} id={k} />)}
                            </span>
                          </button>
                          {!card.super && <button type="button" disabled={rerolls <= 0} onClick={() => handleReroll(card.id)} title="Renovar esta carta" style={styles.draftReroll(rerolls > 0)}>↻</button>}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }
              if (slot.chosen.super) return null;
              if (touch && !keysUi) return null;
              const cooldownUntil = cardCooldowns[i] || 0;
              const onCooldown = cooldownUntil > cardCooldownNow;
              return (
                <button
                  key={i}
                  type="button"
                  disabled={onCooldown && !slot.chosen.spear && slot.chosen.id !== 'lanza_quijote'}
                  onClick={() => handleUseCard(i)}
                  style={styles.cardButton(onCooldown)}
                  title={slot.chosen.description}
                >
                  <SkillIcon id={flojera?.astral?.state === 'ready' && flojera.astral.slot === i ? 'astral_sphere' : slot.chosen.id} size={34} />
                  <span style={styles.skillKey}>{(i + 1) % 10}</span>
                  {onCooldown && (
                    <span style={styles.skillCooldownOverlay}>{Math.ceil((cooldownUntil - cardCooldownNow) / 1000)}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {phase === 'action' && !isAsymRole && <ResourcePanel res={flojera?.res} compact={compact} />}
        {phase === 'action' && !isAsymRole && (() => {
          const myTw = towers.find((t) => t.seat === myPlayerId);
          const me = entitiesRef.current[myPlayerId];
          const near = !myTw && me ? towers.find((t) => Math.hypot(t.x - me.x, t.z - me.z) <= 3.2) : null;
          if (myTw) {
            const laser = myTw.type === 'laser';
            return (
              <>
                <div style={{ position: 'absolute', top: 88, left: '50%', transform: 'translateX(-50%)', zIndex: 31, padding: '5px 12px', borderRadius: 2, background: 'rgba(10, 16, 20,0.82)', border: `1px solid ${laser ? '#ff4a3a' : '#7dff5a'}`, color: '#fff', fontSize: 12, fontWeight: 700, pointerEvents: 'none' }}>
                  {laser ? (myTw.charge > 0 ? 'Cargando' : myTw.cd > 0 ? `Recarga ${Math.ceil(myTw.cd / 1000)} s` : 'Láser listo') : (myTw.reload > 0 ? 'Recargando' : `Balas ${myTw.ammo}/6`)} (interactuar para salir, W/S o rueda para subir o bajar)
                </div>
                <div style={{ position: 'absolute', right: 134, bottom: 128, zIndex: 31, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <button type="button" onClick={() => nudgeTowerPitch(0.1)} style={{ width: 44, height: 44, borderRadius: 4, border: '2px solid #f0b429', background: 'rgba(10, 16, 20,0.85)', color: '#f0b429', fontSize: 18 }}>▲</button>
                  <button type="button" onClick={() => nudgeTowerPitch(-0.1)} style={{ width: 44, height: 44, borderRadius: 4, border: '2px solid #f0b429', background: 'rgba(10, 16, 20,0.85)', color: '#f0b429', fontSize: 18 }}>▼</button>
                </div>
                <button type="button" onClick={() => handleSendAction('tower_action', { op: 'fire' })} style={{ position: 'absolute', right: 24, bottom: 120, zIndex: 31, width: 96, height: 96, borderRadius: '50%', border: `3px solid ${laser ? '#ff4a3a' : '#7dff5a'}`, background: 'rgba(10, 16, 20,0.85)', color: '#fff', fontSize: 15, fontWeight: 800, cursor: 'pointer' }}>Disparar</button>
              </>
            );
          }
          if (near) return <div style={{ position: 'absolute', bottom: 210, left: '50%', transform: 'translateX(-50%)', zIndex: 31, padding: '5px 12px', borderRadius: 2, background: 'rgba(10, 16, 20,0.82)', color: '#f0b429', fontSize: 12, fontWeight: 700, pointerEvents: 'none' }}>{near.mods >= near.need ? 'Interactuar para tomar asiento en la torre' : 'La torre está en obra'}</div>;
          return null;
        })()}

        {!isDefaultRoom && isOp && !tutorial.active && (phase === 'lobby' || phase === 'action') && (
          <button type="button" onClick={() => setAdminOpen(true)} style={{ ...btn.secondary(false), position: 'absolute', top: phase === 'action' ? (compact ? 126 : 92) : 64, left: 16, zIndex: 25 }}>Panel de host</button>
        )}

        {towerPick !== null && phase === 'action' && (
          <div style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: 210, zIndex: 40, display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 4, background: 'rgba(10, 16, 20,0.9)', border: '1px solid #f0b429' }}>
            <span style={{ color: '#f0b429', fontSize: 12, fontWeight: 700 }}>Elige la torre</span>
            <button type="button" onClick={() => handleUseCard(towerPick, 'laser')} style={btn.secondary(false)}>Láser</button>
            <button type="button" onClick={() => handleUseCard(towerPick, 'rifle')} style={btn.secondary(false)}>Rifle</button>
            <button type="button" onClick={() => setTowerPick(null)} style={btn.ghost(false)}>×</button>
          </div>
        )}

        {phase === 'action' && isHost && !isDefaultRoom && !tutorial.active && (
          <button type="button" onClick={handleReturnToLobby} style={{ ...btn.secondary(false), position: 'absolute', top: compact ? 96 : 62, left: 16, zIndex: 25 }}>Reiniciar y de vuelta al lobby</button>
        )}

        {phase === 'action' && !isAsymRole && (keysUi || (touch && flojera?.sup?.id === 'minceraft')) && (flojera?.sup?.id === 'town_level' || flojera?.sup?.id === 'platinum_star' || flojera?.sup?.id === 'minceraft') && (
          <div style={sx(styles.handContainer, { top: 50, bottom: 'auto', right: 8, zIndex: 30, ...(touch ? { flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: 250 } : null) })}>
            {SUPER_MODES[flojera.sup.id].map(([m, label], i) => {
              const cd = (flojera.sup.cd || {})[m] || 0;
              const need = flojera.sup.id === 'minceraft' ? ({ andamio: 2, telarana: 2, slime: 3, redstone: 3, piston: 5, pegajoso: 6, polvo: 2, tnt: 8, miel: 4 })[m] : 0;
              const full = need > 0 && flojera.sup.used + need > flojera.sup.max;
              const on = m === 'carga' && flojera.sup.charging;
              return (
                <button key={m} type="button" disabled={cd > 0 || full} onClick={() => handleSuper(m)} style={{ ...styles.cardButton(cd > 0 || full), outline: on || mcSel === m ? '2px solid #f0b429' : 'none' }} title={label}>
                  <SkillIcon id={`${flojera.sup.id === 'town_level' ? 'tl' : flojera.sup.id === 'minceraft' ? 'mc' : 'pst'}_${m}`} size={34} />
                  <span style={styles.skillKey}>{(i + 1) % 10}</span>
                  {cd > 0 && <span style={styles.skillCooldownOverlay}>{Math.ceil(cd / 1000)}</span>}
                </button>
              );
            })}
          </div>
        )}

        {phase === 'action' && !isAsymRole && flojera?.sup?.id === 'minceraft' && (
          <div style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: 176, zIndex: 20, display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#fff' }}>
            <span style={{ color: '#f0b429' }}>{mcSel ? (touch ? 'Toca el suelo para colocar' : 'Clic para colocar') : (touch ? 'Elige una pieza' : 'Elige una pieza (1 a 8)')}</span>
            {mcSel === 'piston' && <button type="button" onClick={() => setMcSticky((v) => !v)} style={btn.secondary(false)}>{mcSticky ? 'Variante: pegajoso (C)' : 'Variante: normal (C)'}</button>}
            {mcSel === 'piston' && <button type="button" onClick={() => setMcDir((d) => (d === 0 ? 1 : d === 1 ? -1 : 0))} style={btn.secondary(false)}>{mcDir === 0 ? 'Apuntado: automático (R)' : mcDir === 1 ? 'Apuntado: arriba (R)' : 'Apuntado: abajo (R)'}</button>}
            {mcSel && <button type="button" onClick={() => placeMc()} style={btn.secondary(false)}>Colocar</button>}
          </div>
        )}

        {phase === 'action' && !isAsymRole && flojera?.sup && flojera.sup.id !== 'town_level' && flojera.sup.id !== 'platinum_star' && flojera.sup.id !== 'minceraft' && (
          <div style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: touch ? 150 : 150, zIndex: 20, width: 300, borderRadius: 2, overflow: 'hidden', border: '1px solid #2e6da4', background: '#fff', boxShadow: '0 3px 0 rgba(0, 0, 0, 0.45)', fontFamily: 'Arial, Helvetica, sans-serif', color: '#333', fontSize: 12 }}>
            <div style={{ background: '#337ab7', color: '#fff', padding: '6px 10px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              <SkillIcon id="super_sunat_paperwork" size={18} />
              <span>SUNAT Operaciones en Línea</span>
            </div>
            <div style={{ display: 'flex', padding: '8px 8px 4px', gap: 0 }}>
              {(SUPER_MODES[flojera.sup.id] || []).map(([m, label], i) => (
                <button key={m} type="button" disabled={flojera.sup.sheets <= 0} onClick={() => handleSuper(m)} style={{ pointerEvents: 'auto', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '6px 2px', border: '1px solid #ccc', marginLeft: i ? -1 : 0, borderRadius: i === 0 ? '4px 0 0 4px' : i === 2 ? '0 4px 4px 0' : 0, background: '#fff', color: '#333', fontSize: 11, cursor: flojera.sup.sheets <= 0 ? 'not-allowed' : 'pointer', opacity: flojera.sup.sheets <= 0 ? 0.5 : 1 }}>
                  <SkillIcon id={`sun_${m}`} size={26} />
                  <span>{i + 1} {label}</span>
                </button>
              ))}
            </div>
            <div style={{ padding: '4px 12px 8px', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ fontWeight: 700, marginRight: 4 }}>Hojas</span>
                {Array.from({ length: flojera.sup.max }).map((_, i) => (
                  <span key={i} style={{ width: 10, height: 13, borderRadius: 2, background: i < flojera.sup.sheets ? '#337ab7' : '#e6e6e6', border: '1px solid #2e6da4' }} />
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                <span style={{ fontWeight: 700 }}>Impuestos {flojera.sup.taxRe} + {flojera.sup.taxIm}i</span>
                <span style={{ color: '#337ab7' }}>{flojera.sup.taxRe}/{flojera.sup.taxNeed}</span>
              </div>
              <div style={{ height: 6, borderRadius: 3, background: '#e6e6e6', overflow: 'hidden' }}>
                <div style={{ width: `${Math.min(100, (flojera.sup.taxRe / flojera.sup.taxNeed) * 100)}%`, height: '100%', background: '#337ab7' }} />
              </div>
            </div>
          </div>
        )}

        {phase === 'action' && keysUi && isAsymRole && mySkills.length > 0 && (
          <div style={styles.skillBar}>
            {[...mySkills.map((skill, i) => ({ id: skill.id, name: skill.name, description: skill.description, key: ['Q', 'E', 'R', 'F', 'Z', 'X', 'T', 'Y'][i], index: i, cooldownKey: i })),
              { id: 'golpe_aturdidor', name: 'Atún Medicinal', description: 'Aturde 1.2s al Paciente de enfrente, sin avisar (cubo corto desde la mano).', key: 'G', index: 'melee', cooldownKey: 'melee' }].map((skill) => {
              const until = skillCooldowns[skill.cooldownKey] || 0;
              const onCooldown = until > skillCooldownNow;
              return (
                <button
                  key={skill.id}
                  type="button"
                  disabled={onCooldown}
                  onClick={() => handlePulse(skill.index)}
                  style={styles.skillButton(onCooldown)}
                  title={`${skill.name}: ${skill.description}`}
                  aria-label={skill.name}
                >
                  <SkillIcon id={skill.id} size={34} />
                  <span style={styles.skillKey}>{skill.key}</span>
                  {onCooldown && (
                    <span style={styles.skillCooldownOverlay}>{Math.ceil((until - skillCooldownNow) / 1000)}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}


        <div style={{ ...sx(styles.chatOverlay, { bottom: 'auto', top: 52, left: 8, width: 'min(320px, calc(100% - 16px))', zIndex: 30 }), ...(compact && !chatOpen ? { display: 'none' } : {}) }}>
          {chatMessages.length > 0 && <div style={{ ...styles.chatHistory, height: 'auto', maxHeight: compact ? 110 : 160 }}>
            {chatMessages.map((m, i) => (
              <p key={i} style={styles.chatLine}>
                <span style={styles.chatAuthor(m.playerId === myPlayerId)}>
                  {m.ghost ? '(fantasma) ' : ''}{m.playerId === myPlayerId ? 'Tú' : m.playerName}:
                </span>{' '}
                <span translate="no" style={styles.chatText}>{m.text}</span>
              </p>
            ))}
            <div ref={chatEndRef} />
          </div>}
          <form onSubmit={handleSendChat} style={styles.chatInputRow}>
            <input
              style={styles.chatInput}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Suelta un mensaje..."
              maxLength={300}
            />
            <button style={styles.chatSendButton(!chatInput.trim())} type="submit" disabled={!chatInput.trim()}>
              Enviar
            </button>
          </form>
        </div>

        {(() => {
          const square = (extra) => ({ ...extra, position: 'static', width: 36, height: 36, borderRadius: 2 });
          const tools = (
            <>
              <button type="button" onClick={() => setShiftLock((on) => !on)} style={square(styles.hitboxButton(shiftLock))} title="Shiftlock (Ctrl)" aria-label="Shiftlock">⌖</button>
              <button type="button" onClick={() => updateHitboxes({ ...hitboxes, on: !hitboxes.on })} style={{ ...square(styles.hitboxButton(hitboxes.on)), width: 'auto', minWidth: 36, padding: '0 6px' }} title="Hitboxes y ping (B)" aria-label="Hitboxes">
                ◎{ping !== null ? <span style={{ fontSize: 10, marginLeft: 3 }}>{ping}ms</span> : null}
              </button>
              <button type="button" onClick={() => setProfileOpen(true)} style={square(styles.helpButton)} title="Perfil y ranking" aria-label="Perfil y ranking">★</button>
              <button type="button" onClick={() => setHelpOpen(true)} style={square(styles.helpButton)} title="Ayuda (H)" aria-label="Ayuda">?</button>
              {compact && <button type="button" onClick={goFullscreen} style={square(styles.helpButton)} aria-label="Pantalla completa">⛶</button>}
            </>
          );
          const row = { position: 'absolute', display: 'flex', gap: 4, zIndex: 31 };
          if (!compact) return <div style={{ ...row, top: 8, right: 88 }}>{tools}</div>;
          return (
            <>
              <div style={{ ...row, top: 8, right: 48 }}>
                <button type="button" onClick={() => setHudMore((v) => !v)} style={{ ...square(styles.helpButton), borderColor: hudMore ? '#f0b429' : '#33444f' }} aria-expanded={hudMore} aria-label="Más">⋯</button>
                <button type="button" onClick={() => { setChatOpen(!chatOpen); setPanelOpen(false); setHudMore(false); }} style={{ ...square(styles.helpButton), borderColor: chatOpen ? '#f0b429' : '#33444f' }} aria-label="Chat">💬</button>
                <button type="button" onClick={() => { setPanelOpen(!playersOpen); setChatOpen(false); setHudMore(false); }} style={{ ...square(styles.helpButton), borderColor: playersOpen ? '#f0b429' : '#33444f' }} aria-label="Jugadores">☰</button>
              </div>
              {hudMore && <div style={{ ...row, top: 48, right: 8, zIndex: 41 }}>{tools}</div>}
            </>
          );
        })()}
        {shiftLock && <div style={{ position: 'absolute', left: '50%', top: '50%', width: 6, height: 6, marginLeft: -3, marginTop: -3, borderRadius: '50%', background: 'rgba(255,255,255,0.8)', pointerEvents: 'none', zIndex: 5 }} />}
        {spectating && specTargets.length > 1 && (
          <div style={{ position: 'absolute', left: '50%', bottom: 58, transform: 'translateX(-50%)', zIndex: 30, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6, maxWidth: '92%' }}>
            {specTargets.map((id, i) => {
              const pl = players.find((p) => p.id === id);
              const current = ((specIndex % specTargets.length) + specTargets.length) % specTargets.length === i;
              return (
                <button key={id} type="button" onClick={() => setSpecIndex(i)} style={{ ...styles.smallButton, width: 'auto', borderColor: current ? '#f0b429' : pl?.isAsymRole ? '#f08a3c' : '#33444f', background: current ? 'rgba(242,209,84,0.18)' : undefined }}>
                  {id === myPlayerId ? 'Fantasma' : <><span>{pl?.isAsymRole ? '🩺 ' : ''}</span><span translate="no">{pl?.name || id}</span></>}
                </button>
              );
            })}
          </div>
        )}
        {spectating && (
          <div style={{ position: 'absolute', left: '50%', bottom: 12, transform: 'translateX(-50%)', zIndex: 30, display: 'flex', alignItems: 'center', gap: 10, padding: '6px 12px', borderRadius: 2, background: 'rgba(29, 42, 51, 0.9)', border: '2px solid #4b606e', fontSize: 13 }}>
            <button type="button" style={{ ...styles.smallButton, width: 'auto' }} onClick={() => setSpecIndex((i) => i - 1)} aria-label="Anterior">{'<-'}</button>
            <button type="button" style={{ ...styles.smallButton, width: 'auto' }} onClick={startReplay}>Repetición</button>
            <span>{ghostMode ? 'Tu fantasma' : specId ? `Espectando: ${players.find((p) => p.id === specId)?.name || specId}` : 'Ni un alma por seguir'}</span>
            {ghostMode && (
              <button type="button" disabled={ghostBlocked} style={{ ...styles.smallButton, width: 'auto' }} onClick={() => handlePulse(0)}>
                {myGhost.visible ? `Visible ${Math.ceil(myGhost.visibleMs / 1000)}s` : myGhost.uses >= myGhost.maxUses ? 'Sin usos' : myGhost.cooldownMs > 0 ? `Aparecer ${Math.ceil(myGhost.cooldownMs / 1000)}s` : `Aparecer (Q) ${myGhost.maxUses - myGhost.uses}/${myGhost.maxUses}`}
              </button>
            )}
            <button type="button" style={{ ...styles.smallButton, width: 'auto' }} onClick={() => setSpecIndex((i) => i + 1)} aria-label="Siguiente">{'->'}</button>
          </div>
        )}
        {touch && portrait && phase === 'action' && (
          <p style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', margin: 0, padding: '10px 16px', borderRadius: 2, background: 'rgba(19, 28, 34,0.9)', border: '2px solid #4b606e', fontSize: 14, zIndex: 25, textAlign: 'center', pointerEvents: 'none' }}>Gira el celular, así no se puede jugar</p>
        )}
        {adminOpen && isOp && <AdminPanel players={players} myPlayerId={myPlayerId} isHost={isHost} phase={phase} cards={cardCatalog} characters={characters} onOp={(id, on) => connRef.current?.send('set_op', { targetPlayerId: id, on })} onGrant={(g) => connRef.current?.send('admin_grant', g)} onStatus={(g) => connRef.current?.send('admin_status', g)} onTime={(g) => connRef.current?.send('admin_time', g)} onScale={(g) => connRef.current?.send('admin_scale', g)} onAttr={(g) => connRef.current?.send('admin_attr', g)} onClose={() => setAdminOpen(false)} />}
        {profileOpen && <ProfilePanel characters={characters} onClose={() => setProfileOpen(false)} />}
        {helpOpen && <HelpPanel characters={characters} cards={cardCatalog} onClose={() => setHelpOpen(false)} />}

        {warn && (
          <div style={{ position: 'absolute', top: 60, left: '50%', transform: 'translateX(-50%)', zIndex: 60, width: 'min(420px, calc(100% - 24px))', boxSizing: 'border-box', padding: 12, borderRadius: 4, background: '#1d2a33', border: '1px solid #f08a3c', fontSize: 13, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span>Aquí no se puede guardar el juego, ni como marcador ni como archivo. Mala suerte.</span>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" style={{ ...styles.smallButton, width: 'auto' }} onClick={() => setWarn(false)}>Entendido</button>
              <button type="button" style={{ ...styles.smallButton, width: 'auto' }} onClick={() => { try { localStorage.setItem('asym_no_warn', '1'); } catch {} setWarn(false); }}>No volver a preguntar</button>
            </div>
          </div>
        )}
        {errorMsg && (
          <p style={sx(styles.errorOverlay, { top: 48, left: 8, maxWidth: 'calc(100% - 16px)', zIndex: 35 })}>
            {errorMsg}
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              style={styles.errorDismiss}
              aria-label="Cerrar error"
            >
              ✕
            </button>
          </p>
        )}

        {!isConnected && (
          <p style={sx(styles.reconnectingOverlay, { top: 48, zIndex: 35 })}>
            Servidor en UCI, reconectando...
            {(slowReconnect || serverWaking) && <span style={{ display: 'block', marginTop: 4, fontSize: 12, fontWeight: 400 }}>Si estaba dormido, puede tardar hasta un minuto.</span>}
          </p>
        )}

        {cosmeticsOpen && phase === 'lobby' && (
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 70, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setCosmeticsOpen(false)}>
            <div style={{ width: 'min(440px, calc(100% - 24px))', maxHeight: 'calc(100dvh - 24px)', overflowY: 'auto', boxSizing: 'border-box', padding: 14, borderRadius: 4, background: '#1d2a33', border: '2px solid #4b606e', display: 'flex', flexDirection: 'column', gap: 10 }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <strong>Personalizar personaje</strong>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <img src="/desgracias.png" alt="Desgracias (hipercomplejos)" title="Desgracias: se miden en hipercomplejos (ℍ, cuaterniones). Sí, en serio." width={22} height={22} />
                  <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', lineHeight: 1.2 }}><strong>{Math.floor(normQ(desgracias.balance))} ℍ</strong><span style={{ fontSize: 10, color: '#9fb0ba' }}>{formatQ(desgracias.balance)}</span></span>
                </span>
              </div>
              {Object.keys(ITEMS).map((slot) => (
                <div key={slot} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: 12, color: '#9fb0ba' }}>{SLOT_LABELS[slot]}</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <button type="button" style={{ ...styles.smallButton, width: 'auto', borderColor: !cosmetics[slot] ? '#f0b429' : '#33444f' }} onClick={() => { const next = { ...cosmetics }; delete next[slot]; updateCosmetics(next); }}>Ninguno</button>
                    {Object.entries(ITEMS[slot]).map(([id, def]) => {
                      const owned = desgracias.owned.includes(id);
                      const price = priceOf(id);
                      const affordable = normQ(desgracias.balance) >= price;
                      return (
                        <button
                          key={id}
                          type="button"
                          style={{ ...styles.smallButton, width: 'auto', borderColor: cosmetics[slot]?.id === id ? '#f0b429' : owned ? '#33444f' : affordable ? '#f0b429' : '#33444f', opacity: owned || affordable ? 1 : 0.55 }}
                          onClick={() => {
                            if (!owned && !buyItem(id)) return;
                            updateCosmetics({ ...cosmetics, [slot]: { id, color: cosmetics[slot]?.color || COLORS[0] } });
                          }}
                        >
                          {def.name}{!owned && <span style={{ marginLeft: 6, color: '#f0b429' }}>{price} ℍ</span>}
                        </button>
                      );
                    })}
                  </div>
                  {cosmetics[slot] && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {COLORS.map((c) => (
                        <button key={c} type="button" aria-label={`Color ${c}`} onClick={() => updateCosmetics({ ...cosmetics, [slot]: { ...cosmetics[slot], color: c } })} style={{ width: 26, height: 26, borderRadius: '50%', background: c, border: cosmetics[slot].color === c ? '2px solid #fff' : '1px solid #33444f', cursor: 'pointer', padding: 0 }} />
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <button type="button" style={{ ...styles.smallButton, width: 'auto', alignSelf: 'flex-end' }} onClick={() => setCosmeticsOpen(false)}>Listo</button>
            </div>
          </div>
        )}
        {replay && (
          <div style={{ position: 'absolute', top: 56, left: '50%', transform: 'translateX(-50%)', zIndex: 60, display: 'flex', gap: 10, alignItems: 'center', padding: '6px 12px', borderRadius: 2, background: 'rgba(29, 42, 51, 0.92)', border: '1px solid #f08a3c', fontSize: 13 }}>
            <span>Repetición</span>
            <button type="button" style={{ ...styles.smallButton, width: 'auto' }} onClick={() => setReplay(null)}>Saltar</button>
          </div>
        )}
        {gameOverInfo && !replay && (
          <div style={styles.gameOverOverlay}>
            <div style={styles.gameOverCard}>
              <h2 style={styles.gameOverTitle(gameOverInfo.curatorWon)}>
                {gameOverInfo.curatorWon
                  ? isAsymRole
                    ? `¡Ganaste como ${players.find((p) => p.id === myPlayerId)?.character?.displayName || 'Curador'}!`
                    : `${players.find((p) => p.isAsymRole)?.character?.displayName || 'El Curador'} ganó`
                  : isAsymRole
                    ? `Perdiste como ${players.find((p) => p.id === myPlayerId)?.character?.displayName || 'Curador'}`
                    : '¡Los Pacientes ganaron!'}
              </h2>
              {lastAward && lastAward.practice && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '6px 0', fontSize: 13, color: '#9fb0ba' }}>
                  <img src="/desgracias.png" alt="Desgracias" width={22} height={22} style={{ opacity: 0.5 }} />
                  <span>Partida sin Desgracias, qué paz</span>
                </div>
              )}
              {lastAward && lastAward.total > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, margin: '8px 0', fontSize: 13, padding: 10, borderRadius: 2, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(224, 80, 60,0.3)', maxHeight: '34dvh', overflowY: 'auto' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <img src="/desgracias.png" alt="Desgracias" width={28} height={28} />
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <strong>+{Math.round(normQ(awardToQ(lastAward.items)))} ℍ{lastAward.boss ? ' (partida contra el Jefe, x3)' : ''}</strong>
                      <span style={{ color: '#9fb0ba', fontSize: 12 }}>{formatQ(awardToQ(lastAward.items))}</span>
                    </div>
                  </div>
                  {[...lastAward.items].sort((x, y) => y.amount - x.amount).map((it) => (
                    <div key={it.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, color: '#c3ced4' }}>
                      <span>{it.label}</span>
                      <span style={{ color: AXIS_COLOR[it.axis] || '#9fb0ba' }}>+{Math.round(it.amount * 10) / 10}{it.axis && it.axis !== 'r' ? it.axis : ''}</span>
                    </div>
                  ))}
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 4, marginTop: 2 }}>
                    <span>Saldo total</span>
                    <strong>{Math.round(normQ(desgracias.balance))} ℍ</strong>
                  </div>
                </div>
              )}
              <p style={styles.gameOverReason}>
                {gameOverInfo.reason === 'timeout' ? 'Se acabó el tiempo' : gameOverInfo.reason === 'curator_depleted' ? 'El Curador necesita doctor: salud en 0' : gameOverInfo.reason === 'curator_overhealed' ? 'El Curador está como nuevo: salud al máximo' : 'Todos los Pacientes fueron despachados'}
              </p>
              <ul style={styles.gameOverList}>
                {Object.entries(gameOverInfo.patientResults).map(([playerId, result]) => {
                  const player = players.find((p) => p.id === playerId);
                  return (
                    <li key={playerId} style={styles.gameOverListItem}>
                      <span>{player?.name || playerId}{playerId === myPlayerId ? ' (tú)' : ''}</span>
                      <span style={styles.gameOverResultTag(result.status)}>
                        {result.status === 'eliminated' && 'Eliminado'}
                        {result.status === 'self_won' && 'Ganó'}
                        {result.status === 'timeout' && 'Sobrevivió'}
                        {' / '}{fmtHp(result.hp)}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {isHost ? (
                <>
                  <button style={styles.linkButton(false)} onClick={startReplay}>Ver repetición</button>
                  <button style={styles.button(false)} onClick={handleReturnToLobby}>Volver al lobby</button>
                </>
              ) : (
                <>
                  <p style={styles.waitingForHost}>Esperando a que el host se digne a volver al lobby...</p>
                  <button style={styles.linkButton(false)} onClick={() => setGameOverInfo(null)}>Cerrar este cartel</button>
                </>
              )}
            </div>
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="gate">
      <div className="gate-run" aria-hidden="true"><i><i><i /></i></i></div>
      <div className="gate-card">
        <Wordmark />
        <header style={styles.header}>
          <span style={styles.dot(status)} />
          <span style={styles.statusText}>{statusLabel(status)}</span>
        </header>

        {(serverWaking || (status === 'logged_in' && slowReconnect)) && <p style={{ ...styles.phaseLabel, marginBottom: 12 }}>El servidor está despertando, puede tardar hasta un minuto.</p>}

        {status === 'checking_session' && <p style={styles.phaseLabel}>Cargando...</p>}

        {status === 'needs_login' && (
          <div style={styles.form}>
            {invite && (
              <div style={slab(UI.signal, { padding: '10px 12px', fontSize: 14, color: UI.text })}>
                <span>Te citaron a la sala</span> <b>{invite}</b>
              </div>
            )}
            {accountsDown && <p style={styles.phaseLabel}>Las cuentas no están disponibles ahora. Puedes jugar sin cuenta.</p>}
            <button
              style={styles.oauthButton(oauthLoading !== null || accountsDown)}
              onClick={() => { setOauthLoading('google'); redirectToOAuthLogin('google'); }}
              disabled={oauthLoading !== null || accountsDown}
            >
              {oauthLoading === 'google' ? 'Redirigiendo...' : (<><span>Vende tus datos a cierta empresa multimillonaria</span><span style={{ display: 'block', fontSize: 12, fontWeight: 400, marginTop: 2 }}>Continuar con Google</span></>)}
            </button>
            <button
              style={styles.oauthButton(oauthLoading !== null || accountsDown)}
              onClick={() => { setOauthLoading('discord'); redirectToOAuthLogin('discord'); }}
              disabled={oauthLoading !== null || accountsDown}
            >
              {oauthLoading === 'discord' ? 'Redirigiendo...' : (<><span>Vende tu alma a la aplicación con moderación de 4chan</span><span style={{ display: 'block', fontSize: 12, fontWeight: 400, marginTop: 2 }}>Continuar con Discord</span></>)}
            </button>
            <div className="gate-sep">o</div>
            <form onSubmit={handleGuestLogin} style={styles.form}>
              <label style={styles.label}>
                Jugar sin cuenta
                <input
                  style={styles.input}
                  value={guestNameInput}
                  onChange={(e) => setGuestNameInput(e.target.value)}
                  placeholder="Nombre de invitado"
                  maxLength={30}
                  disabled={guestLoading}
                />
              </label>
              <button
                style={styles.button(guestLoading || !guestNameInput.trim())}
                type="submit"
                disabled={guestLoading || !guestNameInput.trim()}
              >
                {guestLoading ? 'Entrando...' : 'Entrar de colado'}
              </button>
            </form>
          </div>
        )}

        {status === 'logged_in' && (
          <form onSubmit={handleJoin} style={styles.form}>
            {editingName ? (
              <form onSubmit={handleSaveDisplayName} style={styles.nameEditRow}>
                <input
                  style={styles.input}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Tu nombre"
                  maxLength={30}
                  autoFocus
                  disabled={nameSaving}
                />
                <button
                  type="submit"
                  style={styles.button(nameSaving || !nameInput.trim())}
                  disabled={nameSaving || !nameInput.trim()}
                >
                  {nameSaving ? '...' : 'Guardar'}
                </button>
                <button
                  type="button"
                  style={styles.linkButton(nameSaving)}
                  disabled={nameSaving}
                  onClick={() => setEditingName(false)}
                >
                  Cancelar
                </button>
              </form>
            ) : (
              <p style={styles.roomLabel}>
                Jugando como {displayName}{' '}
                <button type="button" style={styles.linkButton(false)} onClick={handleStartEditName}>
                  cambiar nombre
                </button>
              </p>
            )}
            {roomList.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '4px 0 8px' }}>
                {roomList.map((r) => (
                  <button key={r.id} type="button" disabled={joinLoading} onClick={() => setRoomId(r.id)} style={btn.secondary(roomId.trim().toLowerCase() === r.id, joinLoading)}>
                    {r.id} ({r.players})
                  </button>
                ))}
              </div>
            )}
            <label style={styles.label}>
              Sala
              <input
                style={styles.input}
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                placeholder="ID de sala"
                disabled={joinLoading}
                autoFocus
              />
            </label>
            <button
              style={styles.button(joinLoading || !roomId.trim())}
              type="submit"
              disabled={joinLoading || !roomId.trim()}
            >
              {joinLoading ? 'Uniéndose...' : 'Unirse a la sala'}
            </button>
            <button type="button" onClick={handleLogout} style={styles.linkButton(joinLoading)} disabled={joinLoading}>
              Cerrar sesión
            </button>
          </form>
        )}

        {errorMsg && (
          <p style={styles.error}>
            {errorMsg}
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              style={styles.errorDismiss}
              aria-label="Cerrar error"
            >
              ✕
            </button>
          </p>
        )}
      </div>
    </main>
  );
}

function statusLabel(status) {
  if (status === 'checking_session') return 'Viendo si ya entraste...';
  if (status === 'needs_login') return 'Sin iniciar sesión';
  if (status === 'logged_in') return 'Conectado';
  if (status === 'in_room') return 'En sala';
  return 'Desconectado';
}

function formatTime(ms) {
  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

const BODY_FONT = 'var(--body)';

function Wordmark() {
  return (
    <div className="gate-plate">
      <div className="cube3d gate-mark">réplica</div>
    </div>
  );
}

const EMOTE_LIST = [
  { id: 'fue_el', name: 'Fue él' },
  { id: 'schadenfreude', name: 'Schadenfreude' },
  { id: 'costenas', name: 'Costeñas' },
  { id: 'su_majestad', name: 'Su majestad' },
  { id: 'ya_pues', name: 'Ya pues' },
  { id: 'ni_me_mires', name: 'Ni me mires' },
  { id: 'ni_idea', name: 'Ni idea' },
  { id: 'yo_me_encargo', name: 'Yo me encargo' },
  { id: 'pulso', name: 'Pulso', curator: true },
];

const MODE_LIST = [
  { id: 'normal', name: 'Normal' },
  { id: 'dual', name: 'Doble Curador' },
  { id: 'shared', name: 'Cuerpos compartidos' },
  { id: 'infection', name: 'Infección' },
  { id: 'lights', name: 'Linternas' },
  { id: 'gravity', name: 'Gravedad variable' },
];

const slab = (stripe, extra) => ({
  background: 'rgba(29, 42, 51, 0.96)',
  border: `2px solid ${UI.lineHi}`,
  borderRadius: 2,
  boxShadow: `inset 5px 0 0 ${stripe}, 0 3px 0 rgba(0, 0, 0, 0.45)`,
  ...extra,
});

const RARITY_EDGE = { super: '#f0b429', legendary: '#f0b429', rare: '#f08a3c', uncommon: '#e0503c' };

const styles = {
  header: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 },
  dot: (status) => ({
    width: 10,
    height: 10,
    background:
      status === 'needs_login' || status === 'disconnected'
        ? UI.accent
        : status === 'checking_session'
        ? UI.muted
        : UI.ok,
  }),
  statusText: { fontSize: 14, color: UI.muted },
  form: { display: 'flex', flexDirection: 'column', gap: 14 },
  label: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, fontWeight: 700, color: UI.text },
  input: {
    padding: '10px 12px',
    borderRadius: 2,
    border: `2px solid ${UI.lineHi}`,
    background: UI.inset,
    color: UI.text,
    fontSize: 15,
  },
  button: (disabled) => ({ ...btn.primary(disabled), marginTop: 6 }),

  oauthButton: (disabled) => ({ ...btn.plate(disabled), textAlign: 'left' }),

  linkButton: (disabled) => ({ ...btn.ghost(disabled), padding: 0, textDecoration: 'underline', fontSize: 13, fontWeight: 400 }),

  roomLabel: { fontSize: 15, color: UI.text, margin: 0 },
  nameEditRow: { display: 'flex', gap: 6, alignItems: 'center' },
  inRoomNameInput: {
    padding: '4px 8px',
    borderRadius: 2,
    border: `2px solid ${UI.lineHi}`,
    background: UI.inset,
    color: UI.text,
    fontSize: 13,
    width: 110,
  },
  phaseLabel: { fontSize: 14, color: UI.muted, margin: 0 },
  playerList: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '38vh', overflowY: 'auto' },
  playerItem: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    padding: '8px 10px',
    borderRadius: 2,
    background: UI.inset,
    fontSize: 14,
  },
  playerTag: { fontSize: 12, color: UI.muted },
  smallButton: { ...btn.secondary(false), width: '100%' },

  characterPicker: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    padding: 10,
    borderRadius: 2,
    background: UI.inset,
  },
  characterPickerLabel: { fontSize: 13, fontWeight: 700, color: UI.text, margin: '0 0 2px' },
  characterOption: (selected) => ({ ...btn.secondary(selected), display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, padding: '8px 10px', textAlign: 'left' }),
  characterWeapon: { fontSize: 12, fontWeight: 400, color: 'inherit', opacity: 0.75 },
  mapPicker: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    padding: 10,
    borderRadius: 2,
    background: UI.inset,
  },
  mapSelect: {
    padding: '7px 10px',
    borderRadius: 2,
    border: `2px solid ${UI.lineHi}`,
    background: UI.panel,
    color: UI.text,
    fontSize: 14,
  },
  mapReadOnly: { fontSize: 14, color: UI.text, margin: 0 },
  editorLink: { fontSize: 12, color: UI.signal, textDecoration: 'underline' },
  roleTag: (isAsym) => ({ fontSize: 14, fontWeight: 700, color: isAsym ? '#f08a3c' : UI.ok, margin: 0 }),
  timerTag: (ms) => ({
    fontSize: 14,
    fontWeight: 800,
    fontVariantNumeric: 'tabular-nums',
    color: ms < 30000 ? '#f27a65' : UI.text,
    margin: 0,
  }),
  error: {
    marginTop: 14,
    padding: '8px 10px',
    fontSize: 14,
    color: UI.ink,
    background: '#f0a090',
    borderLeft: `5px solid ${UI.accent}`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  errorDismiss: {
    background: 'none',
    border: 'none',
    color: 'inherit',
    cursor: 'pointer',
    fontSize: 13,
    padding: '2px 4px',
    lineHeight: 1,
  },
  chatHistory: {
    height: 180,
    overflowY: 'auto',
    padding: '10px 12px',
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    background: UI.inset,
  },
  chatEmpty: { fontSize: 13, color: UI.muted, margin: 'auto 0', textAlign: 'center' },
  chatLine: { fontSize: 14, margin: 0, lineHeight: 1.4, wordBreak: 'break-word' },
  chatAuthor: (isMe) => ({ fontWeight: 700, color: isMe ? UI.signal : UI.muted }),
  chatText: { color: UI.text },
  chatInputRow: { display: 'flex', gap: 8, padding: 8, borderTop: `2px solid ${UI.line}`, background: UI.panel },
  chatInput: {
    flex: 1,
    padding: '8px 10px',
    borderRadius: 2,
    border: `2px solid ${UI.lineHi}`,
    background: UI.inset,
    color: UI.text,
    fontSize: 14,
  },
  chatSendButton: (disabled) => btn.primary(disabled),

  gameMain: {
    position: 'fixed',
    top: 0, left: 0, right: 0, bottom: 0,
    overflow: 'hidden',
    background: UI.bg,
    fontFamily: BODY_FONT,
    color: UI.text,
  },
  sceneContainer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, userSelect: 'none', WebkitUserSelect: 'none' },
  topBar: slab(UI.signal, {
    position: 'absolute',
    top: 16,
    left: 16,
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '7px 14px 7px 19px',
  }),
  playersOverlay: slab(UI.paper, {
    position: 'absolute',
    top: 52,
    right: 16,
    width: 220,
    padding: '14px 14px 14px 19px',
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    maxHeight: 'calc(100dvh - 72px)',
    overflowY: 'auto',
    boxSizing: 'border-box',
    overscrollBehavior: 'contain',
    scrollbarWidth: 'thin',
  }),
  chatOverlay: slab(UI.lineHi, {
    position: 'absolute',
    bottom: 16,
    left: 16,
    width: 320,
    overflow: 'hidden',
  }),
  errorOverlay: {
    position: 'absolute',
    top: 70,
    left: 16,
    fontSize: 14,
    fontWeight: 700,
    color: UI.ink,
    background: '#f0a090',
    borderLeft: `5px solid ${UI.accent}`,
    padding: '8px 14px',
    borderRadius: 2,
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    maxWidth: 320,
  },
  reconnectingOverlay: {
    position: 'absolute',
    top: 16,
    left: '50%',
    transform: 'translateX(-50%)',
    fontSize: 14,
    fontWeight: 700,
    color: UI.ink,
    background: UI.signal,
    padding: '8px 14px',
    borderRadius: 2,
    margin: 0,
  },
  hpBarContainer: slab(UI.serum, {
    position: 'absolute',
    bottom: 16,
    left: '50%',
    transform: 'translateX(-50%)',
    width: 280,
    padding: '8px 14px 10px 19px',
  }),
  resolvedBanner: (won) => ({
    position: 'absolute',
    top: 110,
    left: '50%',
    transform: 'translateX(-50%)',
    padding: '10px 22px',
    borderRadius: 2,
    fontFamily: 'var(--display)',
    fontStretch: '72%',
    fontSize: 24,
    fontWeight: 800,
    textAlign: 'center',
    color: UI.ink,
    background: won ? UI.ok : '#f0a090',
    border: `2px solid ${won ? '#2f8a6c' : UI.accent}`,
    boxShadow: '0 3px 0 rgba(0, 0, 0, 0.45)',
  }),
  hpBarLabel: { fontSize: 13, fontWeight: 700, color: UI.text, marginBottom: 5, textAlign: 'left', fontVariantNumeric: 'tabular-nums' },
  curatorHpBar: slab('#f08a3c', {
    position: 'absolute',
    top: 64,
    left: '50%',
    transform: 'translateX(-50%)',
    width: 320,
    padding: '8px 14px 8px 19px',
  }),
  curatorHpFill: (ratio) => ({
    height: '100%',
    width: `${Math.max(0, Math.min(1, ratio)) * 100}%`,
    background: ratio < 0.2 || ratio > 0.85 ? UI.accent : '#f08a3c',
    transition: 'width 0.2s linear',
  }),
  flojeraBarContainer: slab(UI.accent, {
    position: 'absolute',
    bottom: 86,
    left: '50%',
    transform: 'translateX(-50%)',
    width: 240,
    padding: '8px 14px 10px 19px',
  }),
  flojeraBarLabel: { fontSize: 13, fontWeight: 700, color: UI.text, marginBottom: 5, textAlign: 'left', fontVariantNumeric: 'tabular-nums' },
  flojeraBarTrack: { height: 10, borderRadius: 2, background: '#0a1014', border: '2px solid #0a1014', boxSizing: 'border-box', overflow: 'hidden' },
  flojeraBarFill: (value, max, locked) => ({
    height: '100%',
    width: `${Math.max(0, Math.min(1, value / max)) * 100}%`,
    background: locked ? '#f0a090' : UI.accent,
    transition: 'width 0.15s linear',
  }),
  handContainer: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    display: 'flex',
    gap: 8,
  },
  cardButton: (onCooldown) => ({
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    width: 64,
    height: 72,
    padding: 0,
    borderRadius: 2,
    border: `2px solid ${onCooldown ? UI.line : UI.paper}`,
    background: onCooldown ? UI.inset : UI.panelHi,
    boxShadow: onCooldown ? 'none' : '0 3px 0 rgba(0, 0, 0, 0.5)',
    color: onCooldown ? UI.muted : UI.paper,
    cursor: onCooldown ? 'default' : 'pointer',
    overflow: 'hidden',
  }),
  botRow: { display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: UI.text },
  hitboxButton: (on) => ({ ...btn.icon(on), position: 'absolute', top: 16, right: 288 }),

  hitboxSlider: slab(UI.lineHi, {
    position: 'absolute',
    top: 56,
    right: 248,
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    padding: '6px 10px 6px 15px',
    fontSize: 12,
    color: UI.text,
  }),
  helpButton: { ...btn.icon(false), position: 'absolute', top: 16, right: 248 },

  cardButtonName: { fontSize: 13, fontWeight: 700, lineHeight: 1.15 },
  draftSlot: slab(UI.lineHi, {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    padding: 8,
    width: 170,
  }),
  draftOverlay: { position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex: 30, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, maxWidth: '96vw' },
  draftRow: { display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' },
  draftCard: (rarity, corrupt, n) => ({
    position: 'relative',
    width: 124,
    height: 172,
    borderRadius: 2,
    border: `2px solid ${UI.lineHi}`,
    borderTop: `12px solid ${corrupt ? '#d94fd0' : RARITY_EDGE[rarity] || UI.lineHi}`,
    background: UI.panel,
    boxShadow: '0 4px 0 rgba(0, 0, 0, 0.5)',
    animationDelay: `${n * 90}ms`,
  }),
  draftFace: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', height: '100%', padding: '10px 6px', background: 'transparent', border: 'none', color: UI.text, cursor: 'pointer', borderRadius: 2, boxSizing: 'border-box', textAlign: 'center' },
  draftReroll: (on) => ({ position: 'absolute', top: 2, right: 2, width: 26, height: 26, padding: 0, background: UI.inset, color: UI.text, border: `2px solid ${UI.lineHi}`, borderRadius: 2, cursor: on ? 'pointer' : 'default', opacity: on ? 1 : 0.35 }),
  draftTitle: { fontSize: 14, fontWeight: 700, color: UI.ink, background: UI.paper, padding: '5px 12px', borderRadius: 2, textAlign: 'center' },
  draftOption: (rarity, corrupt) => ({
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    padding: '6px 8px',
    borderRadius: 2,
    border: `2px solid ${corrupt ? '#d94fd0' : RARITY_EDGE[rarity] || UI.line}`,
    background: UI.inset,
    color: UI.text,
    cursor: 'pointer',
    textAlign: 'left',
    width: '100%',
    boxSizing: 'border-box',
  }),
  draftHeader: { display: 'flex', alignItems: 'center', gap: 8 },
  draftDeck: { fontSize: 10, color: UI.muted },
  draftDescription: { fontSize: 11, color: UI.muted, fontWeight: 400 },
  cardButtonCooldown: { fontSize: 12, fontVariantNumeric: 'tabular-nums' },
  skillBar: {
    position: 'absolute',
    bottom: 16,
    left: '50%',
    transform: 'translateX(-50%)',
    display: 'flex',
    gap: 8,
  },
  skillButton: (onCooldown) => ({
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    width: 64,
    height: 72,
    padding: 0,
    borderRadius: 2,
    border: `2px solid ${onCooldown ? UI.line : UI.paper}`,
    background: onCooldown ? UI.inset : UI.panelHi,
    boxShadow: onCooldown ? 'none' : '0 3px 0 rgba(0, 0, 0, 0.5)',
    color: onCooldown ? UI.muted : UI.paper,
    cursor: onCooldown ? 'default' : 'pointer',
    overflow: 'hidden',
  }),
  skillKey: { position: 'absolute', top: 0, left: 0, minWidth: 20, height: 20, padding: '0 4px', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 800, lineHeight: 1, color: UI.ink, background: UI.paper },
  skillCooldownOverlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'rgba(10, 16, 20, 0.78)',
    fontSize: 22,
    fontWeight: 800,
    fontVariantNumeric: 'tabular-nums',
    color: UI.text,
  },
  keywordRow: { display: 'flex', flexWrap: 'wrap', gap: 3, justifyContent: 'center' },
  pulseHud: slab(UI.ok, {
    position: 'absolute',
    bottom: 16,
    left: '50%',
    transform: 'translateX(-50%)',
    padding: '8px 16px 8px 21px',
  }),
  pulseHudReady: { fontSize: 14, fontWeight: 700, color: UI.ok },
  pulseHudCooldown: { fontSize: 14, fontWeight: 700, color: UI.muted, fontVariantNumeric: 'tabular-nums' },
  hpBarTrack: { height: 12, borderRadius: 2, background: '#0a1014', border: '2px solid #0a1014', boxSizing: 'border-box', overflow: 'hidden' },
  hpBarFill: (hp, maxHp = 120) => {
    if (maxHp > 1e6) return { height: '100%', width: '100%', background: UI.serum };
    const ratio = Math.max(0, Math.min(1, hp / maxHp));
    const color = ratio < 0.5 ? UI.ok : ratio < 0.85 ? '#f08a3c' : UI.accent;
    return { height: '100%', width: `${ratio * 100}%`, background: color, transition: 'width 0.2s ease, background 0.3s ease' };
  },
  actionFeedback: {
    position: 'absolute',
    top: 70,
    left: '50%',
    transform: 'translateX(-50%)',
    fontSize: 14,
    fontWeight: 700,
    color: UI.ink,
    background: UI.paper,
    padding: '6px 14px',
    borderRadius: 2,
    margin: 0,
  },
  gameOverOverlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    zIndex: 40,
    background: 'rgba(10, 16, 20, 0.88)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gameOverCard: { width: 'min(400px, calc(100% - 32px))', maxHeight: '90dvh', overflowY: 'auto', boxSizing: 'border-box', padding: 26, borderRadius: 2, background: UI.panel, border: `2px solid ${UI.lineHi}`, boxShadow: '0 5px 0 rgba(0, 0, 0, 0.5)' },
  gameOverTitle: (curatorWon) => ({
    fontFamily: 'var(--display)',
    fontStretch: '72%',
    fontSize: 30,
    fontWeight: 800,
    lineHeight: 1.05,
    color: UI.paper,
    margin: '0 0 8px',
    textAlign: 'left',
    paddingBottom: 12,
    borderBottom: `6px solid ${curatorWon ? '#f08a3c' : UI.ok}`,
  }),
  gameOverReason: { fontSize: 14, color: UI.muted, textAlign: 'left', margin: '0 0 18px' },
  waitingForHost: { fontSize: 13, color: UI.muted, textAlign: 'left', margin: '0 0 10px' },
  gameOverList: { listStyle: 'none', padding: 0, margin: '0 0 20px', display: 'flex', flexDirection: 'column', gap: 6 },
  gameOverListItem: {
    display: 'flex',
    justifyContent: 'space-between',
    padding: '8px 10px',
    borderRadius: 2,
    background: UI.inset,
    fontSize: 14,
  },
  gameOverResultTag: (resultStatus) => ({
    fontSize: 13,
    fontWeight: 700,
    color: resultStatus === 'self_won' ? UI.ok : resultStatus === 'eliminated' ? '#f27a65' : UI.muted,
  }),
};
