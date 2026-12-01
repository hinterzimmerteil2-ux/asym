import { btn } from '../lib/ui';
import { useState } from 'react';
import SkillIcon from './SkillIcon';
import { KEYWORDS } from '../lib/keywords';

const FX_KINDS = [['stun', 'Aturdimiento'], ['ragdoll', 'Ragdoll'], ['slow', 'Ralentizado'], ['reveal', 'Revelado'], ['queue', 'En cola']];
const SUPERS = [['super_sunat_paperwork', 'Sunat Paperwork', 'Súper-consumible'], ['super_town_level', 'Town Level Verse Lol', 'Súper-movilidad'], ['super_platinum_star', 'Platinum Star', 'Súper-combate'], ['super_minceraft', 'Minceraft', 'Súper-estructuras']];
const SKILL_KEYS = ['Q', 'E', 'R', 'F', 'Z', 'X', 'T', 'Y'];
const MIN_S = 0.05;
const MAX_S = 600;
const secFromPos = (v) => MIN_S * Math.pow(MAX_S / MIN_S, v / 100);
const fmtSec = (sec) => (sec < 1 ? `${sec.toFixed(2)} s` : sec < 10 ? `${sec.toFixed(1)} s` : `${Math.round(sec)} s`);

export default function AdminPanel({ players, myPlayerId, isHost, phase, cards, characters, onOp, onGrant, onStatus, onTime, onScale, onAttr, onClose }) {
  const [scale, setScale] = useState(1);
  const [speed, setSpeed] = useState(1);
  const [jump, setJump] = useState(1);
  const [hpVal, setHpVal] = useState(100);
  const [floVal, setFloVal] = useState(100);
  const [cdm, setCdm] = useState(1);
  const [timeSec, setTimeSec] = useState(300);
  const [timeInf, setTimeInf] = useState(false);
  const [fxPos, setFxPos] = useState(40);
  const [fxInf, setFxInf] = useState(false);
  const [fxKind, setFxKind] = useState('stun');
  const [fxLevel, setFxLevel] = useState(1);
  const [tab, setTab] = useState(isHost && phase === 'lobby' ? 'op' : 'cards');
  const [targets, setTargets] = useState({});
  const [all, setAll] = useState(false);
  const [slot, setSlot] = useState(0);
  const [query, setQuery] = useState('');
  const [sent, setSent] = useState('');

  const humans = players.filter((p) => !p.isBot);
  const chosen = all ? 'all' : (Object.keys(targets).filter((id) => targets[id]).length ? Object.keys(targets).filter((id) => targets[id]) : [myPlayerId]);
  const q = query.trim().toLowerCase();

  const skills = [];
  const seen = new Set();
  for (const c of characters) for (const s of c.skills) if (!seen.has(s.id)) { seen.add(s.id); skills.push({ ...s, owner: c.displayName }); }

  const give = (kind, item) => {
    onGrant({ kind, id: item.id, slot: Math.min(slot, maxSlot - 1), targets: chosen });
    setSent(item.displayName || item.name);
    setTimeout(() => setSent(''), 1600);
  };

  const filterFn = (it) => !q || `${it.displayName || it.name} ${it.description || ''}`.toLowerCase().includes(q);
  const cardList = cards.filter(filterFn);
  const skillList = skills.filter(filterFn);
  const maxSlot = tab === 'skills' ? 8 : 10;
  const fxMs = fxInf ? 1e10 : Math.round(secFromPos(fxPos) * 1000);
  const slotLabel = (i) => (tab === 'skills' ? SKILL_KEYS[i] : String(i + 1));

  return (
    <div style={styles.backdrop} onClick={onClose}>
      <div style={styles.panel} onClick={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <h2 style={styles.title}>Panel de host</h2>
          <button type="button" onClick={onClose} style={btn.icon(false)} aria-label="Cerrar">×</button>
        </div>
        <div style={styles.tabs}>
          {isHost && <button type="button" onClick={() => setTab('op')} style={styles.tab(tab === 'op')}>OP</button>}
          <button type="button" onClick={() => { setTab('cards'); setSlot(0); }} style={styles.tab(tab === 'cards')}>Cartas</button>
          <button type="button" onClick={() => { setTab('skills'); setSlot(0); }} style={styles.tab(tab === 'skills')}>Habilidades del Curador</button>
          <button type="button" onClick={() => setTab('supers')} style={styles.tab(tab === 'supers')}>Súper-habilidades</button>
          <button type="button" onClick={() => setTab('fx')} style={styles.tab(tab === 'fx')}>Estados</button>
          <button type="button" onClick={() => setTab('attr')} style={styles.tab(tab === 'attr')}>Cuerpo</button>
          <button type="button" onClick={() => setTab('time')} style={styles.tab(tab === 'time')}>Tiempo</button>
        </div>

        {tab === 'op' && (
          <div style={styles.body}>
            <div style={styles.hint}>Los OP abren este panel y reparten cartas o habilidades como si nada.</div>
            {humans.filter((p) => p.id !== myPlayerId).length === 0 && <div style={styles.hint}>Aquí no hay nadie más.</div>}
            {humans.filter((p) => p.id !== myPlayerId).map((p) => (
              <label key={p.id} style={styles.row}>
                <input type="checkbox" checked={Boolean(p.op)} onChange={(e) => onOp(p.id, e.target.checked)} />
                <span style={{ flex: 1 }}>{p.name}</span>
                <span style={{ color: p.op ? '#f0b429' : '#9fb0ba', fontSize: 11 }}>{p.op ? 'OP' : ''}</span>
              </label>
            ))}
          </div>
        )}

        {tab === 'time' && (
          <div style={styles.body}>
            {phase !== 'action' && <div style={styles.hint}>El tiempo se cambia cuando la partida ya empezó.</div>}
            <div style={styles.subTitle}>Lo que falta para que termine la partida</div>
            <div style={styles.chips}>
              {[30, 60, 180, 300, 600, 1200].map((v) => (
                <button key={v} type="button" onClick={() => { setTimeSec(v); setTimeInf(false); }} style={styles.chip(!timeInf && timeSec === v)}>{v >= 60 ? `${v / 60} min` : `${v} s`}</button>
              ))}
            </div>
            <label style={styles.row}>
              <input type="number" min={1} max={86400} value={timeSec} disabled={timeInf} onChange={(e) => setTimeSec(Number(e.target.value))} style={{ ...styles.search, width: 100 }} />
              <span>segundos</span>
            </label>
            <label style={styles.row}>
              <input type="checkbox" checked={timeInf} onChange={(e) => setTimeInf(e.target.checked)} />
              <span>Sin límite de tiempo</span>
            </label>
            <div style={styles.subTitle}>Velocidad del juego: x{scale}</div>
            <div style={styles.chips}>
              {[0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 4, 10].map((v) => (
                <button key={v} type="button" disabled={phase !== 'action'} onClick={() => { setScale(v); onScale({ scale: v }); }} style={styles.chip(scale === v)}>x{v}</button>
              ))}
            </div>
            <label style={styles.row}>
              <input type="number" min={0.01} max={50} step={0.01} value={scale} onChange={(e) => setScale(Number(e.target.value))} style={{ ...styles.search, width: 100 }} />
              <button type="button" disabled={phase !== 'action'} onClick={() => onScale({ scale })} style={styles.chip(true)}>Aplicar velocidad</button>
            </label>
            <div style={styles.hint}>Acelera o frena movimientos, ataques, recargas, efectos y el reloj. La vida y su regeneración cambian solo en parte.</div>
            <div style={styles.subTitle}>Velocidad de recargas: x{cdm}</div>
            <div style={styles.chips}>
              {[0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 4, 10].map((v) => (
                <button key={v} type="button" disabled={phase !== 'action'} onClick={() => { setCdm(v); onScale({ cd: v }); }} style={styles.chip(cdm === v)}>x{v}</button>
              ))}
            </div>
            <label style={styles.row}>
              <input type="number" min={0.01} max={50} step={0.01} value={cdm} onChange={(e) => setCdm(Number(e.target.value))} style={{ ...styles.search, width: 100 }} />
              <button type="button" disabled={phase !== 'action'} onClick={() => onScale({ cd: cdm })} style={styles.chip(true)}>Aplicar recargas</button>
            </label>
            <div style={styles.hint}>Se suma a la velocidad del juego. Con x1 las recargas siguen el tiempo solo en parte.</div>
            <div style={styles.chips}>
              <button type="button" disabled={phase !== 'action'} onClick={() => { onTime({ seconds: timeSec, infinite: timeInf }); setSent('Tiempo'); setTimeout(() => setSent(''), 1600); }} style={styles.chip(true)}>Aplicar</button>
            </div>
            {phase === 'action' && <div style={styles.hint}>Usar este panel desactiva las Desgracias de la partida.</div>}
            {sent && <div style={styles.toast}>Enviado: {sent}</div>}
          </div>
        )}

        {tab !== 'op' && tab !== 'time' && (
          <div style={styles.body}>
            {phase !== 'action' && <div style={styles.hint}>Las habilidades se dan con la partida en marcha.</div>}
            <div style={styles.subTitle}>Dar a</div>
            <div style={styles.chips}>
              <label style={styles.chip(all)}>
                <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} style={{ display: 'none' }} />
                Todos
              </label>
              {players.map((p) => (
                <label key={p.id} style={styles.chip(!all && Boolean(targets[p.id]) || (!all && !Object.values(targets).some(Boolean) && p.id === myPlayerId))}>
                  <input type="checkbox" checked={Boolean(targets[p.id])} disabled={all} onChange={(e) => setTargets({ ...targets, [p.id]: e.target.checked })} style={{ display: 'none' }} />
                  {p.id === myPlayerId ? `${p.name} (tú)` : p.name}
                </label>
              ))}
            </div>
            {tab === 'attr' ? (
              <>
                <div style={styles.subTitle}>Velocidad de movimiento: x{speed}</div>
                <input type="range" min={0.1} max={20} step={0.1} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
                <div style={styles.chips}>
                  <button type="button" disabled={phase !== 'action'} onClick={() => onAttr({ kind: 'speed', value: speed, targets: chosen })} style={styles.chip(true)}>Aplicar velocidad</button>
                  <button type="button" disabled={phase !== 'action'} onClick={() => { setSpeed(1); onAttr({ kind: 'speed', value: 1, targets: chosen }); }} style={styles.chip(false)}>Normal</button>
                </div>
                <div style={styles.subTitle}>Salto: x{jump}</div>
                <input type="range" min={0.1} max={20} step={0.1} value={jump} onChange={(e) => setJump(Number(e.target.value))} />
                <div style={styles.chips}>
                  <button type="button" disabled={phase !== 'action'} onClick={() => onAttr({ kind: 'jump', value: jump, targets: chosen })} style={styles.chip(true)}>Aplicar salto</button>
                  <button type="button" disabled={phase !== 'action'} onClick={() => { setJump(1); onAttr({ kind: 'jump', value: 1, targets: chosen }); }} style={styles.chip(false)}>Normal</button>
                </div>
                <div style={styles.subTitle}>Vida</div>
                <label style={styles.row}>
                  <input type="number" min={1} max={1000000000} step={1} value={hpVal} onChange={(e) => setHpVal(Number(e.target.value))} style={{ ...styles.search, width: 100 }} />
                </label>
                <div style={styles.chips}>
                  <button type="button" disabled={phase !== 'action'} onClick={() => onAttr({ kind: 'hp', value: hpVal, targets: chosen })} style={styles.chip(true)}>Poner vida actual</button>
                  <button type="button" disabled={phase !== 'action'} onClick={() => onAttr({ kind: 'maxhp', value: hpVal, targets: chosen })} style={styles.chip(true)}>Poner vida máxima</button>
                </div>
                <div style={styles.subTitle}>Flojera</div>
                <label style={styles.row}>
                  <input type="number" min={1} max={1000000000} step={1} value={floVal} onChange={(e) => setFloVal(Number(e.target.value))} style={{ ...styles.search, width: 100 }} />
                </label>
                <div style={styles.chips}>
                  <button type="button" disabled={phase !== 'action'} onClick={() => onAttr({ kind: 'floval', value: floVal, targets: chosen })} style={styles.chip(true)}>Poner Flojera actual</button>
                  <button type="button" disabled={phase !== 'action'} onClick={() => onAttr({ kind: 'flomax', value: floVal, targets: chosen })} style={styles.chip(true)}>Poner Flojera máxima</button>
                </div>
                <div style={styles.chips}>
                  <button type="button" disabled={phase !== 'action'} onClick={() => onAttr({ kind: 'heal', targets: chosen })} style={styles.chip(false)}>Curar al máximo</button>
                  <button type="button" disabled={phase !== 'action'} onClick={() => onAttr({ kind: 'flojera', targets: chosen })} style={styles.chip(false)}>Recargar Flojera</button>
                </div>
              </>
            ) : tab === 'supers' ? (
              <>
                <div style={styles.hint}>Una Súper-habilidad convive con las cartas del jugador y ocupa una casilla.</div>
                <div style={styles.list}>
                  {SUPERS.map(([id, name, tag]) => (
                    <button key={id} type="button" disabled={phase !== 'action'} onClick={() => give('card', { id, name })} style={styles.item}>
                      <SkillIcon id={id} size={24} />
                      <span style={styles.itemName}>{name}</span>
                      <span style={styles.itemText}>{tag}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : tab === 'fx' ? (
              <>
                <div style={styles.subTitle}>Estado</div>
                <div style={styles.chips}>
                  {FX_KINDS.map(([k, label]) => <button key={k} type="button" onClick={() => setFxKind(k)} style={styles.chip(fxKind === k)}>{label}</button>)}
                </div>
                {fxKind === 'slow' && (
                  <>
                    <div style={styles.subTitle}>Nivel</div>
                    <div style={styles.chips}>
                      {[1, 2, 3].map((lv) => <button key={lv} type="button" onClick={() => setFxLevel(lv)} style={styles.chip(fxLevel === lv)}>{lv}</button>)}
                    </div>
                  </>
                )}
                <div style={styles.subTitle}>Duración: {fxInf ? 'infinita' : fmtSec(secFromPos(fxPos))}</div>
                <input type="range" min={0} max={100} step={1} value={fxPos} disabled={fxInf} onChange={(e) => setFxPos(Number(e.target.value))} />
                <label style={styles.row}>
                  <input type="checkbox" checked={fxInf} onChange={(e) => setFxInf(e.target.checked)} />
                  <span>Infinita</span>
                </label>
                <div style={styles.chips}>
                  <button type="button" onClick={() => { onStatus({ kind: fxKind, ms: fxMs, level: fxLevel, targets: chosen }); setSent(FX_KINDS.find((f) => f[0] === fxKind)[1]); setTimeout(() => setSent(''), 1600); }} style={styles.chip(true)} disabled={phase !== 'action'}>Aplicar</button>
                  <button type="button" onClick={() => { onStatus({ kind: fxKind, remove: true, targets: chosen }); setSent('Quitado'); setTimeout(() => setSent(''), 1600); }} style={styles.chip(false)} disabled={phase !== 'action'}>Quitar</button>
                </div>
              </>
            ) : (
              <>
            <div style={styles.subTitle}>{tab === 'skills' ? 'Tecla' : 'Casilla'}</div>
            <div style={styles.hint}>Hasta 10 casillas de carta y 8 de habilidad. Si eliges una que aún no existe, se añade al final sin preguntar.</div>
            <div style={styles.chips}>
              {Array.from({ length: maxSlot }).map((_, i) => (
                <button key={i} type="button" onClick={() => setSlot(i)} style={styles.chip(slot === i)}>{slotLabel(i)}</button>
              ))}
            </div>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar" style={styles.search} />
            <div style={styles.list}>
              {tab === 'cards' && cardList.map((card) => (
                <button key={card.id} type="button" onClick={() => give('card', card)} style={styles.item}>
                  <SkillIcon id={card.id} size={24} />
                  <span style={{ ...styles.itemName, color: card.corrupt ? '#d94fd0' : '#e9ecec' }}>{card.displayName}</span>
                  <span style={styles.itemText}>{KEYWORDS[card.keywords?.[0]]?.label || ''}</span>
                </button>
              ))}
              {tab === 'skills' && skillList.map((s) => (
                <button key={s.id} type="button" onClick={() => give('skill', s)} style={styles.item}>
                  <SkillIcon id={s.id} size={24} />
                  <span style={styles.itemName}>{s.name}</span>
                  <span style={styles.itemText}>{s.owner}</span>
                </button>
              ))}
            </div>
              </>
            )}
            {phase === 'action' && <div style={styles.hint}>Usar este panel desactiva las Desgracias de la partida.</div>}
            {sent && <div style={styles.toast}>Enviado: {sent}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  backdrop: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 60, background: 'rgba(10, 16, 20, 0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 },
  panel: { width: 'min(560px, 100%)', maxHeight: '90vh', display: 'flex', flexDirection: 'column', background: '#1d2a33', border: '1px solid #33444f', borderRadius: 4, color: '#e9ecec', fontSize: 13 },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px 4px' },
  title: { margin: 0, fontSize: 16 },
  tabs: { display: 'flex', gap: 6, padding: '4px 16px 8px', flexWrap: 'wrap' },
  tab: (on) => btn.secondary(on),
  body: { padding: '4px 16px 16px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0 },
  hint: { color: '#9fb0ba', fontSize: 12 },
  subTitle: { color: '#9fb0ba', fontSize: 11, marginTop: 4 },
  row: { display: 'flex', alignItems: 'center', gap: 10, padding: '6px 4px', cursor: 'pointer' },
  chips: { display: 'flex', flexWrap: 'wrap', gap: 6 },
  chip: (on) => ({ ...btn.secondary(on), padding: '4px 10px', fontSize: 12 }),
  search: { padding: '6px 10px', borderRadius: 2, border: '1px solid #33444f', background: '#131c22', color: '#e9ecec', fontSize: 13 },
  list: { display: 'flex', flexDirection: 'column', gap: 2, overflowY: 'auto', maxHeight: '38vh', minHeight: 80 },
  item: { display: 'grid', gridTemplateColumns: '24px minmax(0, 1fr) auto', alignItems: 'center', gap: 8, padding: '5px 6px', borderRadius: 2, border: 'none', background: 'transparent', color: '#e9ecec', textAlign: 'left', cursor: 'pointer', fontSize: 12 },
  itemName: { fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere' },
  itemText: { color: '#9fb0ba', fontSize: 11 },
  toast: { alignSelf: 'center', padding: '4px 12px', borderRadius: 2, background: 'rgba(95,213,140,0.18)', color: '#8ff0b4', fontSize: 12 },
};
