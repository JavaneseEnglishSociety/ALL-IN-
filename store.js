// store.js — local persistence (LocalStorage).
//
// IMPORTANT: profiles and statistics live only in THIS browser. There are no
// accounts and no server, so nothing here syncs across devices, and clearing
// site data erases it. Chip balances are never stored here — they exist only
// inside a running room, controlled by that room's host.

const KEY = 'allin.v1';

const defaults = () => ({
  profile: { name: '', avatar: Math.floor(Math.random() * 12), color: '#8c2a2f', sid: randomSid() },
  prefs: { sound: true, volume: 0.7, ambience: false, reducedMotion: false, chatOpen: true },
  stats: {
    played: 0, won: 0, net: 0, biggestPot: 0, streak: 0, bestStreak: 0,
    perGame: {}, recent: [], people: [],
  },
  lastRoom: null,
});

function randomSid() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

let cache = null;
const listeners = new Set();

export function load() {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    const d = defaults();
    cache = raw
      ? { ...d, ...raw, profile: { ...d.profile, ...raw.profile }, prefs: { ...d.prefs, ...raw.prefs }, stats: { ...d.stats, ...raw.stats } }
      : d;
  } catch {
    cache = defaults();
  }
  if (!cache.profile.sid) cache.profile.sid = randomSid();
  return cache;
}

export function save(patch) {
  cache = { ...load(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {}
  listeners.forEach((fn) => fn(cache));
  return cache;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const getProfile = () => load().profile;
export const setProfile = (p) => save({ profile: { ...load().profile, ...p } });
export const getPrefs = () => load().prefs;
export const setPrefs = (p) => save({ prefs: { ...load().prefs, ...p } });

/** Record one settled round for the local player. */
export function recordRound(rec, myPid, others) {
  const st = structuredClone(load().stats);
  const me = rec.entries.find((e) => e.pid === myPid);
  if (!me) return;
  st.played++;
  st.net += me.net;
  const g = (st.perGame[rec.game] ||= { played: 0, won: 0, net: 0 });
  g.played++;
  g.net += me.net;
  if (me.won) {
    st.won++;
    g.won++;
    st.streak++;
    st.bestStreak = Math.max(st.bestStreak, st.streak);
    st.biggestPot = Math.max(st.biggestPot, rec.pot || 0, me.net);
  } else st.streak = 0;
  st.recent.unshift({ game: rec.game, net: me.net, won: me.won, pot: rec.pot || 0, at: rec.at || Date.now(), with: others.slice(0, 6) });
  st.recent = st.recent.slice(0, 40);
  for (const name of others) {
    if (!name) continue;
    const i = st.people.findIndex((p) => p.name === name);
    if (i >= 0) st.people.splice(i, 1);
    st.people.unshift({ name, at: Date.now() });
  }
  st.people = st.people.slice(0, 12);
  save({ stats: st });
}

export function favoriteGame(stats) {
  let best = null;
  for (const [id, g] of Object.entries(stats.perGame || {})) if (!best || g.played > best[1].played) best = [id, g];
  return best?.[0] || null;
}

export function resetStats() {
  save({ stats: defaults().stats });
}
