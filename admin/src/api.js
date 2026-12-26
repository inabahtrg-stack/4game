import { tr } from './i18n';
import { useCallback, useEffect, useRef, useState } from 'react';

const BASE = (process.env.REACT_APP_API_URL || 'http://localhost:3000').replace(/\/+$/, '').replace(/\/api\/v1$/, '');

export const session = {
  read() {
    try { return JSON.parse(localStorage.getItem('4game-session')); } catch { return null; }
  },
  write(value) {
    if (value) localStorage.setItem('4game-session', JSON.stringify(value));
    else localStorage.removeItem('4game-session');
    window.dispatchEvent(new Event('4game-session'));
  }
};

export async function api(method, path, body) {
  const token = session.read()?.token;
  let res;
  try {
    res = await fetch(`${BASE}/api/v1${path}`, {
      method,
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body)
    });
  } catch {
    throw new Error(tr('Cannot reach the server. Check your internet connection and try again.'));
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token && path !== '/auth/login') session.write(null);
  if (!res.ok) {
    const error = new Error(tr(data.error || 'Something went wrong. Please try again.'));
    error.status = res.status;
    throw error;
  }
  return data;
}

// Loads data, and loads it again every `every` seconds while the page is visible.
export function useLoad(path, every) {
  const [state, setState] = useState({ path: null });
  const latest = useRef(path);
  latest.current = path;
  const reload = useCallback(async () => {
    if (!path) return;
    try {
      const data = await api('GET', path);
      if (latest.current === path) setState({ path, data });
    } catch (e) {
      // Keep showing the last data when a background refresh fails.
      if (latest.current === path) setState((s) => ({ path, data: s.path === path ? s.data : undefined, error: e.message }));
    }
  }, [path]);
  useEffect(() => {
    reload();
    if (!every) return undefined;
    const timer = setInterval(() => { if (!document.hidden) reload(); }, every * 1000);
    return () => clearInterval(timer);
  }, [reload, every]);
  const setData = useCallback((data) => setState({ path: latest.current, data }), []);
  const fresh = state.path === path ? state : {};
  return { data: fresh.data, error: fresh.error, reload, setData };
}

// Runs an action once at a time and keeps its error message.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  const run = async (fn) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError('');
    try { await fn(); return true; } catch (e) { setError(e.message); return false; } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { busy, error, run };
}
