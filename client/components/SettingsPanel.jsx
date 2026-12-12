'use client';
import { useEffect, useState } from 'react';
import KeybindsEditor from './KeybindsEditor';
import { useSettings, setSettings, gfx, detectMode } from '../lib/settings';
import { btn } from '../lib/ui';
import { setTouchEdit } from '../lib/touchLayout';

const MODES = [
  ['touch', 'Táctil (como celular)'],
  ['mixed', 'Mixto (táctil y teclado)'],
  ['keyboard', 'Teclado y ratón'],
];

const PRESETS = [
  [0.025, 'Mínimo++'],
  [0.05, 'Mínimo+'],
  [0.1, 'Mínimo'],
  [0.5, 'Bajo'],
  [1, 'Medio'],
  [2, 'Alto'],
  [4, 'Ultra'],
];

function describe(q) {
  const g = gfx(q);
  const lines = [];
  lines.push(`Resolución de dibujo: ${Math.round(g.dpr * 100)}%`);
  lines.push(g.antialias ? 'Bordes suavizados: sí' : 'Bordes suavizados: no');
  lines.push(g.textures ? `Texturas: sí (filtrado ${g.aniso}x)` : 'Texturas: no (colores planos)');
  lines.push(g.decor === 'none' ? 'Decoración del hospital: apagada' : g.decor === 'light' ? 'Decoración del hospital: solo paredes' : 'Decoración del hospital: completa (vigas, escombros, polvo)');
  lines.push(`Polígonos: ${Math.round(g.poly * 100)}%`);
  lines.push(g.lights ? 'Luces dinámicas: sí' : 'Luces dinámicas: no');
  lines.push(g.stars ? 'Cielo con estrellas y luna: sí' : 'Cielo con estrellas y luna: no');
  if (g.dust) lines.push(`Partículas de polvo: ${g.dust}`);
  return lines;
}

async function goFullscreen() {
  try { await document.documentElement.requestFullscreen(); } catch {}
  try { await screen.orientation.lock('landscape'); } catch {}
}

export default function SettingsPanel({ onClose, lang, onLang, langs = [] }) {
  const s = useSettings();
  const detected = detectMode();
  const shownMode = s.detectTouch ? detected : s.inputMode;
  const [local, setLocal] = useState(s.quality);
  useEffect(() => setLocal(s.quality), [s.quality]);
  const q = Math.round(local * 20) / 20;

  return (
    <div style={styles.backdrop} onClick={onClose}>
      <div style={styles.panel} onClick={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <h2 style={styles.title}>Ajustes</h2>
          <button type="button" onClick={onClose} style={btn.icon(false)} aria-label="Cerrar">×</button>
        </div>

        <h3 style={styles.section}>Gráficos</h3>
        <div style={styles.card}>
          <div style={styles.rowTop}>
            <span>Calidad gráfica</span>
            <strong style={{ color: '#f0b429' }}>{q.toFixed(2)}</strong>
          </div>
          <input
            type="range"
            min="0.025"
            max="4"
            step="0.025"
            value={local}
            onChange={(e) => setLocal(parseFloat(e.target.value))}
            onPointerUp={() => setSettings({ quality: q })}
            onKeyUp={() => setSettings({ quality: q })}
            onTouchEnd={() => setSettings({ quality: q })}
            style={{ width: '100%' }}
          />
          <div style={styles.presets}>
            {PRESETS.map(([v, label]) => (
              <button key={v} type="button" onClick={() => { setLocal(v); setSettings({ quality: v }); }} style={styles.preset(Math.abs(v - s.quality) < 0.02)}>
                {label} ({v})
              </button>
            ))}
          </div>
          <ul style={styles.list}>
            {describe(q).map((l) => <li key={l}>{l}</li>)}
          </ul>
          <p style={styles.hint}>0.025 es el nivel más bajo: sacrifica casi todo lo visual a cambio de rendimiento. Si tu PC va como carreta, baja este valor.</p>
          <label style={styles.check}>
            <input type="checkbox" checked={s.auto} onChange={(e) => setSettings({ auto: e.target.checked })} />
            Calidad automática (baja sola si los FPS se desploman)
          </label>
          <label style={styles.check}>
            <input type="checkbox" checked={s.fps} onChange={(e) => setSettings({ fps: e.target.checked })} />
            Mostrar FPS
          </label>
        </div>

        {langs.length > 0 && (
          <>
            <h3 style={styles.section}>Idioma</h3>
            <div style={{ ...styles.card, display: 'flex', flexWrap: 'wrap', gap: 6 }} translate="no">
              {langs.map((l) => (
                <button key={l} type="button" onClick={() => onLang(l)} style={styles.preset(lang === l)}>{l === 'en-GB' ? 'English' : l === 'de' ? 'Deutsch' : l === 'pie' ? 'PIE' : l === 'skb' ? 'SKB 5D' : 'Español'}</button>
              ))}
            </div>
          </>
        )}

        <h3 style={styles.section}>Pantalla</h3>
        <div style={styles.card}>
          <button type="button" onClick={goFullscreen} style={styles.reset}>Pantalla completa (horizontal)</button>
          <p style={styles.hint}>Recomendado en el celular: esconde las barras del navegador y deja la pantalla fija en horizontal.</p>
        </div>

        <h3 style={styles.section}>Pantalla táctil</h3>
        <div style={styles.card}>
          <label style={{ ...styles.check, marginTop: 0 }}>
            <input type="checkbox" checked={s.detectTouch} onChange={(e) => setSettings({ detectTouch: e.target.checked })} />
            Detectar pantalla táctil automáticamente
          </label>
          <div style={{ ...styles.presets, marginTop: 8 }}>
            {MODES.map(([v, name]) => (
              <button key={v} type="button" onClick={() => setSettings({ detectTouch: false, inputMode: v })} style={styles.preset(shownMode === v)}>{name}</button>
            ))}
          </div>
          {shownMode !== 'keyboard' && (
            <button type="button" onClick={() => { setTouchEdit(true); onClose(); }} style={{ ...styles.reset, marginTop: 10 }}>Editar botones táctiles</button>
          )}
          {shownMode !== 'keyboard' && <p style={styles.hint}>Pon cada botón y el joystick donde te quede cómodo, por ejemplo el salto junto al pulgar izquierdo, que es el que más sufre. Se guarda por separado en horizontal y vertical. En la sala de espera salen todos los botones.</p>}
          <p style={styles.hint}>{`Detectado ahora: ${MODES.find((m) => m[0] === detected)[1]}`}</p>
          <p style={styles.hint}>Táctil muestra el joystick y los botones en pantalla. Mixto los muestra y además deja usar teclado y ratón. Si la detección se equivoca (pasa), elige el tipo aquí y la detección se apaga sola; márcala otra vez para detectar de nuevo. Si tu equipo no tiene teclado, como una pizarra táctil, elige Táctil.</p>
        </div>

        <h3 style={styles.section}>Sonido</h3>
        <div style={styles.card}>
          <div style={styles.rowTop}><span>Volumen de sonidos</span><span>{Math.round((s.sfx ?? 0.6) * 100)}%</span></div>
          <input type="range" min="0" max="1" step="0.05" value={s.sfx ?? 0.6} onChange={(e) => setSettings({ sfx: parseFloat(e.target.value) })} style={{ width: '100%' }} />
          <p style={styles.hint}>Pasos, golpes, lanzas, habilidades y curas se oyen según distancia y piso. A 0% todo en silencio.</p>
          <div style={{ ...styles.rowTop, marginTop: 12 }}><span>Volumen del ambiente</span><span>{Math.round((s.ambient ?? 0.35) * 100)}%</span></div>
          <input type="range" min="0" max="1" step="0.05" value={s.ambient ?? 0.35} onChange={(e) => setSettings({ ambient: parseFloat(e.target.value) })} style={{ width: '100%' }} />
          <p style={styles.hint}>Zumbido de luces, goteras y monitores lejanos durante la partida, distinto según el mapa. A 0% se apaga.</p>
        </div>

        <h3 style={styles.section}>Accesibilidad</h3>
        <div style={styles.card}>
          <label style={styles.check}>
            <input type="checkbox" checked={Boolean(s.captions)} onChange={(e) => setSettings({ captions: e.target.checked })} />
            Subtítulos de sonidos
          </label>
          <p style={styles.hint}>Escribe en pantalla lo que suena, con una flecha hacia donde viene. Funciona aunque tengas el volumen a 0%.</p>
          <div style={{ ...styles.rowTop, marginTop: 12 }}><span>Ayuda para daltonismo</span></div>
          <div style={styles.presets}>
            {[['off', 'Sin ajuste'], ['deuter', 'Rojo y verde (deuteranopia)'], ['protan', 'Rojo y verde (protanopia)'], ['tritan', 'Azul y amarillo (tritanopia)']].map(([v, name]) => (
              <button key={v} type="button" onClick={() => setSettings({ palette: v })} style={styles.preset((s.palette || 'off') === v)}>{name}</button>
            ))}
          </div>
          <p style={styles.hint}>Corrige los colores de toda la pantalla para que rojo y verde (o azul y amarillo) se distingan mejor. Puede bajar un poco los FPS en equipos modestos.</p>
          <label style={{ ...styles.check, marginTop: 12 }}>
            <input type="checkbox" checked={Boolean(s.calm)} onChange={(e) => setSettings({ calm: e.target.checked })} />
            Reducir animaciones
          </label>
          <p style={styles.hint}>Quita pulsos, desplazamientos y la animación de las letras SKB. La cámara y el juego siguen igual.</p>
        </div>

        <h3 style={styles.section}>Modo de teclas</h3>
        <div style={styles.card}>
          {[['shiftMode', 'Shiftlock'], ['slowMode', 'Paso lento']].map(([key, label]) => (
            <div key={key} style={{ marginBottom: 8 }}>
              <div style={styles.rowTop}><span>{label}</span></div>
              <div style={styles.presets}>
                {[['toggle', 'Alternar'], ['hold', 'Mantener'], ['mixed', 'Mixto']].map(([v, name]) => (
                  <button key={v} type="button" onClick={() => setSettings({ [key]: v })} style={styles.preset(s[key] === v)}>{name}</button>
                ))}
              </div>
            </div>
          ))}
          <p style={styles.hint}>Alternar: pulsas para activar y pulsas otra vez para apagar. Mantener: activo solo mientras aprietas. Mixto: un toque rápido alterna y mantenerlo funciona como mantener.</p>
        </div>

        <h3 style={styles.section}>Controles (haz clic y pulsa la nueva tecla)</h3>
        <KeybindsEditor />

        <p style={styles.hint}>El idioma se cambia con los botones es / en / de arriba a la derecha. Sin misterio.</p>
      </div>
    </div>
  );
}

const styles = {
  backdrop: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 60, background: 'rgba(8, 12, 15, 0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 },
  panel: { width: '100%', maxWidth: 640, maxHeight: '88vh', overflowY: 'auto', background: '#1d2a33', border: '2px solid #4b606e', borderRadius: 6, boxShadow: '0 5px 0 rgba(0, 0, 0, 0.5)', padding: '16px 22px 22px', color: '#e9ecec' },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  title: { margin: 0, fontFamily: 'var(--display)', fontStretch: '72%', fontWeight: 800, fontSize: 28, lineHeight: 1.1, color: '#e6e4dc' },
  close: { ...btn.icon(false), fontSize: 18 },
  section: { margin: '24px 0 8px', paddingBottom: 6, borderBottom: '2px solid #33444f', fontFamily: 'var(--display)', fontStretch: '72%', fontWeight: 800, fontSize: 18, color: '#e6e4dc' },
  card: { background: '#131c22', border: '2px solid #33444f', borderRadius: 4, padding: 14 },
  rowTop: { display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 14 },
  presets: { display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  preset: (on) => ({ ...btn.secondary(on), padding: '5px 10px', fontSize: 12 }),
  list: { margin: '10px 0 0', paddingLeft: 18, fontSize: 13, color: '#c3ced4', lineHeight: 1.6 },
  hint: { fontSize: 13, color: '#9fb0ba', margin: '8px 0 0' },
  check: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 14 },
  reset: { ...btn.secondary(false), marginTop: 8 },
};
