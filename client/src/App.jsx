import { useCallback, useEffect, useState } from 'react';
import { FileText, LayoutDashboard, MessageSquareText, Bot, BrainCircuit, UserCog, ClipboardCheck, House, LogOut, Menu, Lock } from 'lucide-react';
import { api, post, session } from './api.js';
import { Page } from './ui.jsx';
import { OICL_LOGO, AURIONPRO_LOGO } from './brand.js';
import Login from './pages/Login.jsx'; import Home from './pages/Home.jsx';
import { Access } from './pages/Admin.jsx'; import Approvals from './pages/Approvals.jsx';

export const ICONS = { reports: FileText, dashboards: LayoutDashboard, nlq: MessageSquareText, agents: Bot, aiworkbench: BrainCircuit, access: UserCog, approvals: ClipboardCheck };
/** The portal's own pages. Every other section opens another system. */
const PAGES = { access: Access, approvals: Approvals };
export const Brand = () => <span className="brand">{OICL_LOGO && <img src={OICL_LOGO} alt="The Oriental Insurance Company Limited" />}<b>OICL</b><span>Unified Analytics Portal</span></span>;
export const By = () => <span className="by">Delivered by {AURIONPRO_LOGO ? <img src={AURIONPRO_LOGO} alt="Aurionpro" /> : <b>Aurionpro</b>}</span>;
const readHash = () => window.location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);

/** These sections belong to other teams' systems, which are not connected yet, so only this screen shows. */
const Redirecting = ({ id, label }) => { const Icon = ICONS[id]; return <div className="redirect" role="status"><span className="ring"><Icon size={30} /></span><h1>Redirecting to {label}</h1><p>Please wait…</p></div>; };
function Denied({ id }) {
  useEffect(() => { api(`/check/${encodeURIComponent(id)}`).catch(() => {}); }, [id]);
  return <Page title="You do not have access to this page"><div className="denied"><Lock size={28} /><p>This module is not assigned to your role. The attempt has been recorded in the audit trail.</p><a className="btn" href="#/">Go to home</a></div></Page>;
}
export default function App() {
  const [me, setMe] = useState(null), [ready, setReady] = useState(!session.get()), [route, setRoute] = useState(readHash), [open, setOpen] = useState(false), [failed, setFailed] = useState(null);
  const refresh = useCallback(() => (session.get() ? api('/me').then((x) => { setMe(x); setFailed(null); }).catch((e) => { if (e.status !== 401) setFailed(e.message); }).finally(() => setReady(true)) : undefined), []);
  useEffect(() => {
    refresh();
    // Re-read the profile on every navigation so permission changes show without signing in again.
    const nav = () => { setRoute(readHash()); setOpen(false); window.scrollTo(0, 0); refresh(); }, out = () => { setMe(null); setReady(true); };
    window.addEventListener('hashchange', nav); window.addEventListener('signed-out', out); window.addEventListener('focus', refresh);
    return () => { window.removeEventListener('hashchange', nav); window.removeEventListener('signed-out', out); window.removeEventListener('focus', refresh); };
  }, [refresh]);
  if (!ready) return <p className="muted pad" role="status">Loading…</p>;
  if (!me && failed) return <div className="pad"><p role="alert">{failed}</p><button className="btn" onClick={refresh}>Try again</button></div>;
  if (!me) return <Login onLogin={(r) => { session.set(r.token); window.location.hash = '#/'; setRoute(['']); setMe(r.user); }} />;
  const [id] = route, allowed = me.modules.some((m) => m.id === id);
  const View = PAGES[id], scope = Object.values(me.scope)[0];
  const signOut = async () => { await post('/auth/logout').catch(() => {}); session.set(null); setMe(null); };
  const Item = ({ to, icon: Icon, children, on }) => <a href={`#/${to}`} aria-current={on ? 'page' : undefined}><Icon size={19} />{children}</a>;
  return <div className="shell">
    <header className="top"><button className="menu" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}><Menu size={22} /></button><a href="#/" className="home-link"><Brand /></a>
      <div className="who"><span><b>{me.name}</b><small>{me.role}{scope ? `, ${scope}` : ''}</small></span><button onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut size={19} /></button></div></header>
    <nav className={open ? 'open' : ''} aria-label="Modules"><Item to="" icon={House} on={!id}>Home</Item>{me.modules.map((m) => <Item key={m.id} to={m.id} icon={ICONS[m.id]} on={id === m.id}>{m.label}{m.id === 'approvals' && me.waiting > 0 && <span className="count" aria-label={`${me.waiting} waiting`}>{me.waiting}</span>}</Item>)}<By /></nav>
    <div className="content">{!id ? <Home me={me} /> : !ICONS[id] ? <Page title="Page not found"><a className="btn" href="#/">Go to home</a></Page> : !allowed ? <Denied id={id} /> : !View ? <Redirecting id={id} label={me.modules.find((m) => m.id === id).label} /> : <View me={me} refresh={refresh} />}</div>
  </div>;
}
