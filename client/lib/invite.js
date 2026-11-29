const KEY = 'asym_invite';
const TTL = 10 * 60 * 1000;
const ROOM_RE = /^[\p{L}\p{N}_ -]{1,32}$/u;

function clean(value) {
  const id = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return ROOM_RE.test(id) ? id : '';
}

export function readInvite() {
  if (typeof window === 'undefined') return '';
  let fromUrl = '';
  try {
    const q = new URLSearchParams(window.location.search);
    fromUrl = clean(q.get('sala') || q.get('room') || '');
  } catch {}
  if (fromUrl) {
    try { localStorage.setItem(KEY, JSON.stringify({ id: fromUrl, at: Date.now() })); } catch {}
    return fromUrl;
  }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && clean(saved.id) && Date.now() - saved.at < TTL) return saved.id;
    localStorage.removeItem(KEY);
  } catch {}
  return '';
}

export function clearInvite() {
  try { localStorage.removeItem(KEY); } catch {}
}

export function inviteUrl(roomId) {
  const u = new URL(window.location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('sala', roomId);
  return u.toString();
}

export function showRoomInUrl(roomId) {
  try {
    const u = new URL(window.location.href);
    u.searchParams.delete('room');
    if (roomId) u.searchParams.set('sala', roomId);
    else u.searchParams.delete('sala');
    window.history.replaceState(null, '', u.toString());
  } catch {}
}
