import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

// Everything a referee taps goes into a list on the phone first, and is sent to the
// server in order. Without internet the list waits, also when the page is closed.

export const POINT_VALUE = { try: 5, conversion: 2, penalty: 3, 'drop-goal': 3, 'penalty-try': 7 };
const isTry = (type) => type === 'try' || type === 'penalty-try';
const key = (id) => `4game-queue-${id}`;

const read = (id) => {
  try { return JSON.parse(localStorage.getItem(key(id))) || []; } catch { return []; }
};
const write = (id, list) => {
  if (list.length) localStorage.setItem(key(id), JSON.stringify(list));
  else localStorage.removeItem(key(id));
};

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

// What the match looks like after one waiting action.
export function applyAction(m, { action, body }) {
  const add = (e, sign) => ({
    [`${e.team}Score`]: m[`${e.team}Score`] + sign * (POINT_VALUE[e.type] || 0),
    [`${e.team}Tries`]: m[`${e.team}Tries`] + sign * (isTry(e.type) ? 1 : 0)
  });
  const known = m.events.find((e) => e._id === body.id);
  if (action === 'start') return m.status === 'scheduled' ? { ...m, status: 'live', startedAt: body.at } : m;
  if (action === 'events' && !known) {
    const minute = Math.max(1, Math.floor((Date.parse(body.at) - Date.parse(m.startedAt)) / 60000) + 1);
    const e = { _id: body.id, type: body.type, team: body.team, minute, timestamp: body.at };
    return { ...m, ...add(e, 1), events: [...m.events, e] };
  }
  if (action === 'undo' && known) return { ...m, ...add(known, -1), events: m.events.filter((e) => e !== known) };
  if (action === 'player' && known) {
    return { ...m, events: m.events.map((e) => (e === known ? { ...e, player: body.player || undefined } : e)) };
  }
  if (action === 'end') {
    const winner = body.winner || (m.homeScore > m.awayScore ? 'home' : m.homeScore < m.awayScore ? 'away' : 'draw');
    return { ...m, status: 'completed', winner };
  }
  return m;
}

// The answer can get lost on the way back, so check if the server has the change already.
const isDone = (m, { action, body }) => {
  const e = m.events.find((x) => x._id === body.id);
  if (action === 'start') return m.status !== 'scheduled';
  if (action === 'events') return !!e;
  if (action === 'undo') return !e;
  if (action === 'end') return m.status === 'completed';
  return false;
};

export function useQueue(id, onServer) {
  const [queue, setQueue] = useState(() => read(id));
  const [offline, setOffline] = useState(false);
  const [refused, setRefused] = useState('');
  const busy = useRef(false);
  const server = useRef(onServer);
  server.current = onServer;

  const send = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      for (let list = read(id); list.length; list = read(id)) {
        const item = list[0];
        let m;
        try {
          m = await api('POST', `/matches/${id}/${item.action}`, item.body);
        } catch (e) {
          if (!e.status || e.status === 401 || e.status === 429 || e.status >= 500) { setOffline(true); return; }
          m = await api('GET', `/matches/${id}`).catch(() => null);
          if (!m) { setOffline(true); return; }
          if (!isDone(m, item)) {
            // The match changed on another device. What waits after this no longer fits.
            write(id, []);
            setRefused(e.message);
            server.current(m);
            setQueue([]);
            return;
          }
        }
        const rest = read(id).slice(1);
        write(id, rest);
        server.current(m);
        setQueue(rest);
        setOffline(false);
      }
    } finally { busy.current = false; }
  }, [id]);

  useEffect(() => {
    send();
    const timer = setInterval(send, 4000);
    window.addEventListener('online', send);
    return () => { clearInterval(timer); window.removeEventListener('online', send); };
  }, [send]);

  const push = (action, body = {}) => {
    const list = [...read(id), { action, body: { at: new Date().toISOString(), ...body } }];
    write(id, list);
    setQueue(list);
    setRefused('');
    send();
  };
  return { queue, push, refused, offline: offline && queue.length > 0 };
}

export const cacheMatch = (m) => {
  try { localStorage.setItem(`4game-match-${m._id}`, JSON.stringify(m)); } catch { /* storage is full */ }
};
export const cachedMatch = (id) => {
  try { return JSON.parse(localStorage.getItem(`4game-match-${id}`)); } catch { return null; }
};
