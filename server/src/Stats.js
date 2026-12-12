const { GAME_DURATION_MS } = require('./Constants');

const LEADERBOARD_MIN_MATCHES = 3;
const LEADERBOARD_TTL_MS = 30 * 1000;

let board = { at: 0, rows: null };

function outcomeFor(role, curatorWon, status) {
  if (role === 'curator') return curatorWon ? 'won' : 'lost';
  if (role === 'boss') return 'lost';
  if (status === 'self_won') return 'won';
  if (status === 'timeout') return 'survived';
  return 'lost';
}

function buildSummary(room, patientResults, curatorWon, reason) {
  const gs = room.gameState;
  if (room.tutorial || gs.adminUsed) return null;
  const humans = [...room.players.entries()].filter(([, p]) => !p.isBot);
  if (humans.length === 0) return null;
  const players = humans.map(([id, p]) => {
    const role = p.isBoss ? 'boss' : p.isAsymRole ? 'curator' : 'patient';
    const status = patientResults[id] ? patientResults[id].status : null;
    const book = (gs.desgracias && gs.desgracias[id]) || {};
    return {
      userId: id,
      name: p.name || 'Jugador',
      isAccount: Boolean(p.account),
      role,
      characterId: role === 'curator' ? p.characterId || null : null,
      outcome: outcomeFor(role, curatorWon, status),
      desgracias: Math.round(Object.values(book).reduce((a, b) => a + b, 0)),
    };
  });
  const statuses = Object.values(patientResults);
  return {
    mapId: room.mapId || null,
    mode: room.mode || null,
    reason: reason || null,
    curatorWon: Boolean(curatorWon),
    durationMs: Math.max(0, Math.min(GAME_DURATION_MS, Math.round(GAME_DURATION_MS - (gs.timeRemainingMs || 0)))),
    patients: statuses.length,
    eliminated: statuses.filter((r) => r.status === 'eliminated').length,
    players,
  };
}

function db() {
  if (!process.env.DATABASE_URL) return null;
  return require('./auth/db');
}

async function record(summary) {
  const d = db();
  if (!d || !summary) return false;
  await d.ensureReady();
  const client = await d.pool.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query(
      'INSERT INTO match_results (map_id, mode, reason, curator_won, duration_ms, patients, eliminated) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
      [summary.mapId, summary.mode, summary.reason, summary.curatorWon, summary.durationMs, summary.patients, summary.eliminated],
    );
    const matchId = r.rows[0].id;
    for (const p of summary.players) {
      await client.query(
        'INSERT INTO match_players (match_id, user_id, user_name, is_account, role, character_id, outcome, desgracias) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING',
        [matchId, p.userId, p.name, p.isAccount, p.role, p.characterId, p.outcome, p.desgracias],
      );
    }
    await client.query('COMMIT');
    board = { at: 0, rows: null };
    return true;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    throw err;
  } finally {
    client.release();
  }
}

async function leaderboard(limit = 20) {
  const d = db();
  if (!d) return [];
  if (board.rows && Date.now() - board.at < LEADERBOARD_TTL_MS) return board.rows.slice(0, limit);
  await d.ensureReady();
  const res = await d.pool.query(
    `SELECT (array_agg(mp.user_name ORDER BY mr.finished_at DESC))[1] AS name,
            COUNT(*)::int AS matches,
            COUNT(*) FILTER (WHERE mp.outcome = 'won')::int AS wins,
            COUNT(*) FILTER (WHERE mp.outcome = 'won' AND mp.role = 'curator')::int AS curator_wins,
            COALESCE(SUM(mp.desgracias), 0)::int AS desgracias
       FROM match_players mp JOIN match_results mr ON mr.id = mp.match_id
      WHERE mp.is_account
      GROUP BY mp.user_id
     HAVING COUNT(*) >= $1
      ORDER BY wins DESC, (COUNT(*) FILTER (WHERE mp.outcome = 'won'))::float / COUNT(*) DESC, matches DESC
      LIMIT 50`,
    [LEADERBOARD_MIN_MATCHES],
  );
  const rows = res.rows.map((r) => ({ name: r.name, matches: r.matches, wins: r.wins, winRate: r.matches ? Math.round((r.wins / r.matches) * 100) : 0, curatorWins: r.curator_wins, desgracias: r.desgracias }));
  board = { at: Date.now(), rows };
  return rows.slice(0, limit);
}

async function profile(userId) {
  const d = db();
  if (!d) return null;
  await d.ensureReady();
  const totals = await d.pool.query(
    `SELECT COUNT(*)::int AS matches,
            COUNT(*) FILTER (WHERE outcome = 'won')::int AS wins,
            COUNT(*) FILTER (WHERE outcome = 'survived')::int AS survived,
            COUNT(*) FILTER (WHERE role = 'curator')::int AS as_curator,
            COUNT(*) FILTER (WHERE role = 'curator' AND outcome = 'won')::int AS curator_wins,
            COUNT(*) FILTER (WHERE role = 'patient')::int AS as_patient,
            COUNT(*) FILTER (WHERE role = 'patient' AND outcome = 'won')::int AS patient_wins,
            COALESCE(SUM(desgracias), 0)::int AS desgracias
       FROM match_players WHERE user_id = $1`,
    [userId],
  );
  const chars = await d.pool.query(
    `SELECT character_id, COUNT(*)::int AS matches, COUNT(*) FILTER (WHERE outcome = 'won')::int AS wins
       FROM match_players WHERE user_id = $1 AND role = 'curator' AND character_id IS NOT NULL
      GROUP BY character_id ORDER BY matches DESC`,
    [userId],
  );
  const recent = await d.pool.query(
    `SELECT mr.finished_at, mr.map_id, mr.duration_ms, mp.role, mp.character_id, mp.outcome, mp.desgracias
       FROM match_players mp JOIN match_results mr ON mr.id = mp.match_id
      WHERE mp.user_id = $1 ORDER BY mr.finished_at DESC LIMIT 10`,
    [userId],
  );
  const t = totals.rows[0];
  return {
    matches: t.matches,
    wins: t.wins,
    survived: t.survived,
    asCurator: t.as_curator,
    curatorWins: t.curator_wins,
    asPatient: t.as_patient,
    patientWins: t.patient_wins,
    desgracias: t.desgracias,
    characters: chars.rows.map((r) => ({ id: r.character_id, matches: r.matches, wins: r.wins })),
    recent: recent.rows.map((r) => ({ at: r.finished_at, mapId: r.map_id, durationMs: r.duration_ms, role: r.role, characterId: r.character_id, outcome: r.outcome, desgracias: r.desgracias })),
  };
}

module.exports = { buildSummary, record, leaderboard, profile, outcomeFor };
