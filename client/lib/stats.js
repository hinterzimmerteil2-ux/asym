import { getStoredToken } from './session';

const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3001';

async function get(path, auth) {
  const headers = {};
  const token = getStoredToken();
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${SERVER_URL}${path}`, { headers });
  if (!res.ok) throw new Error('stats');
  return res.json();
}

export const fetchProfile = () => get('/profile', true);
export const fetchLeaderboard = () => get('/leaderboard', false);
