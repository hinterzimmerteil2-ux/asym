import { useEffect, useState } from 'react';
import { btn, UI } from '../lib/ui';
import { fetchLeaderboard, fetchProfile } from '../lib/stats';

const OUTCOME = { won: ['Victoria', '#62c9a0'], survived: ['Sobrevivió', '#f0b429'], lost: ['Derrota', '#e0707a'] };
const ROLE = { curator: 'Curador', patient: 'Paciente', boss: 'Jefe' };

function duration(ms) {
  const s = Math.round((ms || 0) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function Stat({ value, label }) {
  return (
    <div style={styles.stat}>
      <div style={styles.statValue}>{value}</div>
      <div style={styles.statLabel}>{label}</div>
    </div>
  );
}

export default function ProfilePanel({ characters, onClose }) {
  const [tab, setTab] = useState('profile');
  const [profile, setProfile] = useState(undefined);
  const [account, setAccount] = useState(true);
  const [leaders, setLeaders] = useState(undefined);

  useEffect(() => {
    let live = true;
    fetchProfile().then((d) => { if (live) { setProfile(d.profile); setAccount(d.account); } }).catch(() => { if (live) setProfile(null); });
    fetchLeaderboard().then((d) => { if (live) setLeaders(d.leaders || []); }).catch(() => { if (live) setLeaders(null); });
    return () => { live = false; };
  }, []);

  const nameOf = (id) => (characters.find((c) => c.id === id) || {}).displayName || id;
  const rate = (w, m) => (m ? Math.round((w / m) * 100) : 0);

  return (
    <div style={styles.backdrop} onClick={onClose}>
      <div style={styles.panel} className="lb-skin" onClick={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <h2 style={styles.title}>Perfil y ranking</h2>
          <div style={styles.tabs}>
            <button type="button" onClick={() => setTab('profile')} style={btn.secondary(tab === 'profile')}>Perfil</button>
            <button type="button" onClick={() => setTab('ranking')} style={btn.secondary(tab === 'ranking')}>Ranking</button>
          </div>
          <button type="button" onClick={onClose} style={btn.icon(false)} aria-label="Cerrar">×</button>
        </div>

        {tab === 'profile' && (
          <div style={styles.body}>
            {!account && <p style={styles.note}>Eres invitado: tus partidas se guardan, pero solo las cuentas entran al ranking.</p>}
            {profile === undefined && <p style={styles.note}>Cargando...</p>}
            {profile === null && <p style={styles.note}>No se pudo cargar. Prueba de nuevo en un rato.</p>}
            {profile && profile.matches === 0 && <p style={styles.note}>Aún no hay partidas registradas.</p>}
            {profile && profile.matches > 0 && (
              <>
                <div style={styles.stats}>
                  <Stat value={profile.matches} label="Partidas" />
                  <Stat value={profile.wins} label="Victorias" />
                  <Stat value={`${rate(profile.wins, profile.matches)}%`} label="% de victorias" />
                  <Stat value={profile.survived} label="Sobrevivió" />
                  <Stat value={`${profile.curatorWins}/${profile.asCurator}`} label="Como Curador" />
                  <Stat value={`${profile.patientWins}/${profile.asPatient}`} label="Como Paciente" />
                  <Stat value={profile.desgracias} label="Desgracias" />
                </div>
                {profile.characters.length > 0 && (
                  <section style={styles.group}>
                    <h3 style={styles.groupTitle}>Por Curador</h3>
                    {profile.characters.map((c) => (
                      <div key={c.id} style={styles.row}>
                        <span style={styles.grow}>{nameOf(c.id)}</span>
                        <span>{c.wins}/{c.matches}</span>
                      </div>
                    ))}
                  </section>
                )}
                <section style={styles.group}>
                  <h3 style={styles.groupTitle}>Partidas recientes</h3>
                  {profile.recent.map((r, i) => {
                    const [label, color] = OUTCOME[r.outcome] || OUTCOME.lost;
                    return (
                      <div key={i} style={styles.row}>
                        <span style={{ ...styles.badge, color }}>{label}</span>
                        <span style={styles.grow}>
                          <span>{ROLE[r.role] || r.role}</span>
                          {r.characterId ? <span style={styles.dim}> {nameOf(r.characterId)}</span> : null}
                        </span>
                        <span style={styles.dim}>{duration(r.durationMs)}</span>
                        <span style={styles.dim}>{new Date(r.at).toLocaleDateString()}</span>
                      </div>
                    );
                  })}
                </section>
              </>
            )}
          </div>
        )}

        {tab === 'ranking' && (
          <div style={styles.body}>
            <p style={styles.note}>Mínimo 3 partidas para aparecer en el ranking.</p>
            {leaders === undefined && <p style={styles.note}>Cargando...</p>}
            {leaders === null && <p style={styles.note}>No se pudo cargar. Prueba de nuevo en un rato.</p>}
            {leaders && leaders.length === 0 && <p style={styles.note}>Aún no hay partidas registradas.</p>}
            {leaders && leaders.length > 0 && (
              <div style={styles.group}>
                <div style={{ ...styles.row, ...styles.head }}>
                  <span style={styles.rank}>#</span>
                  <span style={styles.grow}>Jugador</span>
                  <span style={styles.num}>Victorias</span>
                  <span style={styles.num}>Partidas</span>
                  <span style={styles.num}>%</span>
                </div>
                {leaders.map((l, i) => (
                  <div key={`${l.name}-${i}`} style={styles.row}>
                    <span style={styles.rank}>{i + 1}</span>
                    <span style={styles.grow}>{l.name}</span>
                    <span style={styles.num}>{l.wins}</span>
                    <span style={styles.num}>{l.matches}</span>
                    <span style={styles.num}>{l.winRate}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  backdrop: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50, background: 'rgba(10, 6, 8, 0.74)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 },
  panel: { width: '100%', maxWidth: 560, maxHeight: '88vh', overflowY: 'auto', overscrollBehavior: 'contain', touchAction: 'pan-y', padding: '18px 20px 22px', color: UI.text, boxSizing: 'border-box' },
  header: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  title: { margin: 0, fontSize: 20, flex: 1 },
  tabs: { display: 'flex', gap: 6 },
  body: { display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 },
  note: { margin: 0, fontSize: 13, color: UI.muted },
  stats: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 8 },
  stat: { padding: '8px 10px', border: `1px solid ${UI.line}`, background: UI.panel },
  statValue: { fontSize: 20, fontWeight: 700 },
  statLabel: { fontSize: 12, color: UI.muted },
  group: { display: 'flex', flexDirection: 'column', gap: 4 },
  groupTitle: { margin: '6px 0 2px', fontSize: 14 },
  row: { display: 'flex', alignItems: 'center', gap: 10, padding: '5px 8px', border: `1px solid ${UI.line}`, background: UI.panel, fontSize: 13 },
  head: { background: 'transparent', color: UI.muted, fontSize: 12 },
  grow: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  dim: { color: UI.muted },
  badge: { width: 82, fontWeight: 700 },
  rank: { width: 26, textAlign: 'right', color: UI.muted },
  num: { width: 64, textAlign: 'right' },
};
