const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';
const TOKEN_KEY = 'asym_game_token';
const DISPLAY_NAME_KEY = 'asym_game_display_name';

export function getStoredToken() {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredDisplayName() {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(DISPLAY_NAME_KEY);
}

export function storeSession(token, displayName) {
  localStorage.setItem(TOKEN_KEY, token);
  if (displayName) localStorage.setItem(DISPLAY_NAME_KEY, displayName);
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(DISPLAY_NAME_KEY);
}

export function decodeTokenPayload(token) {
  try {
    const [, payloadB64] = token.split('.');
    return JSON.parse(atob(payloadB64.replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return null;
  }
}

export async function loginAsGuest(displayName) {
  const response = await fetch(`${SERVER_URL}/auth/guest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName }),
  });
  if (!response.ok) throw new Error('No se pudo crear la sesión de invitado. Ni modo.');
  const data = await response.json();
  storeSession(data.token, data.displayName);
  return data.token;
}

const KEEP_ALIVE_MS = 4 * 60 * 1000;
const RETRY_MS = 5000;
const SLOW_MS = 3000;
const PING_TIMEOUT_MS = 70000;

export async function pingServer() {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), PING_TIMEOUT_MS) : null;
  try {
    const response = await fetch(`${SERVER_URL}/health`, { cache: 'no-store', signal: ctrl?.signal });
    if (!response.ok) return { ok: false, db: null };
    const body = await response.json().catch(() => ({}));
    return { ok: true, db: typeof body.db === 'boolean' ? body.db : null };
  } catch {
    return { ok: false, db: null };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function watchServer(onWaking, onDb) {
  let stopped = false;
  let timer = null;
  async function run() {
    if (stopped) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      timer = setTimeout(run, KEEP_ALIVE_MS);
      return;
    }
    const slow = setTimeout(() => { if (!stopped) onWaking(true); }, SLOW_MS);
    const { ok, db } = await pingServer();
    clearTimeout(slow);
    if (stopped) return;
    onWaking(!ok);
    if (ok && onDb) onDb(db);
    timer = setTimeout(run, ok ? KEEP_ALIVE_MS : RETRY_MS);
  }
  run();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}

export function redirectToOAuthLogin(provider) {
  window.location.href = `${SERVER_URL}/auth/${provider}`;
}

export async function updateDisplayName(token, newDisplayName) {
  const response = await fetch(`${SERVER_URL}/auth/update-name`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, displayName: newDisplayName }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'No se pudo actualizar el nombre. Ni modo.');
  // El nombre viaja embebido en el JWT, así que el servidor devuelve un
  // token nuevo ya firmado con el nombre actualizado, hay que reemplazar
  // el viejo o las próximas conexiones seguirían mandando el nombre
  // anterior.
  storeSession(data.token, data.displayName);
  return data.token;
}
