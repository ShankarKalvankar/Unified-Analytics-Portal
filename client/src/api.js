import { useCallback, useEffect, useRef, useState } from 'react';
const KEY = 'oicl-demo-session';
export const session = { get: () => sessionStorage.getItem(KEY), set: (t) => (t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY)) };
async function request(path, { method = 'GET', body } = {}) {
  let r;
  try { r = await fetch(`/api${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.get() || ''}` }, body: body && JSON.stringify(body) }); }
  catch { throw new Error('Cannot reach the portal server. Check that it is running.'); }
  if (!r.ok) {
    const e = new Error((await r.json().catch(() => ({}))).error || 'The request failed.'); e.status = r.status;
    if (r.status === 401 && !path.startsWith('/auth/')) { session.set(null); window.dispatchEvent(new Event('signed-out')); }
    throw e;
  }
  return r;
}
export const api = async (path, opts) => (await request(path, opts)).json();
export const post = (path, body = {}) => api(path, { method: 'POST', body });
export const del = (path) => api(path, { method: 'DELETE' });
export const patch = (path, body) => api(path, { method: 'PATCH', body });
/** With `every` (milliseconds), it also checks for new data quietly in the background. */
export function useApi(path, every) {
  const [s, set] = useState({ data: null, error: null, loading: true }); const n = useRef(0);
  const load = useCallback(() => {
    const id = ++n.current; set((x) => ({ ...x, loading: true, error: null }));
    api(path).then((data) => id === n.current && set({ data, error: null, loading: false }), (e) => id === n.current && set({ data: null, error: e.message, loading: false }));
  }, [path]);
  useEffect(() => { load(); return () => { n.current++; }; }, [load]);
  useEffect(() => {
    if (!every) return;
    const t = setInterval(() => { const id = n.current; if (!document.hidden) api(path).then((data) => id === n.current && set({ data, error: null, loading: false }), () => {}); }, every);
    return () => clearInterval(t);
  }, [path, every]);
  return { ...s, reload: load, setData: (data) => { n.current++; set({ data, error: null, loading: false }); } };
}
/** Wraps a button action with busy and error state. */
export function useAction() {
  const [busy, setBusy] = useState(false), [error, setError] = useState(null);
  const run = async (fn) => { setBusy(true); setError(null); try { return await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  return { busy, error, run };
}
