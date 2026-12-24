import { useState } from 'react';
import { post, useAction } from '../api.js';
import { ErrorNote } from '../ui.jsx';
import { OICL_LOGO } from '../brand.js';

function SignIn({ onLogin }) {
  const [username, setUsername] = useState(''), [password, setPassword] = useState(''), [show, setShow] = useState(false), [help, setHelp] = useState(false), a = useAction();
  const submit = (e) => { e.preventDefault(); a.run(async () => { const r = await post('/auth/login', { username, password }); onLogin(r); }); };
  return <form onSubmit={submit}><h1>Sign in</h1>
    <label className="field"><span>Username</span><input autoFocus autoComplete="username" autoCapitalize="none" spellCheck="false" maxLength={30} value={username} onChange={(e) => setUsername(e.target.value)} /></label>
    <label className="field"><span>Password</span><input type={show ? 'text' : 'password'} autoComplete="current-password" maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
    <div className="row"><label className="check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />Show password</label><button type="button" className="link" aria-expanded={help} onClick={() => setHelp(!help)}>Having trouble?</button></div>
    {help && <p className="help">If you forgot your password, contact your portal administrator.</p>}
    <ErrorNote>{a.error}</ErrorNote><button className="btn" disabled={!username.trim() || !password || a.busy}>{a.busy ? 'Checking…' : 'Sign in'}</button></form>;
}
/** Sun rays. */
const RAYS = Array.from({ length: 19 }, (_, i) => { const at = (deg) => { const r = (deg * Math.PI) / 180; return `${(600 - 1100 * Math.cos(r)).toFixed(1)} ${(600 - 1100 * Math.sin(r)).toFixed(1)}`; }; return `M600 600L${at(i * 5)}L${at(i * 5 + 2.2)}Z`; });
const Rays = () => <svg className="rays" viewBox="0 0 600 600" preserveAspectRatio="xMaxYMax slice" aria-hidden="true"><defs><radialGradient id="ray" gradientUnits="userSpaceOnUse" cx="600" cy="600" r="620"><stop offset="0" stopColor="#ffb82e" /><stop offset=".45" stopColor="#ffb82e" stopOpacity=".4" /><stop offset="1" stopColor="#ffb82e" stopOpacity="0" /></radialGradient></defs>
  {RAYS.map((p) => <path key={p} d={p} fill="url(#ray)" />)}<circle cx="600" cy="600" r="150" fill="#ffb82e" /></svg>;
/** Soft waves along the bottom of the page. */
const Waves = () => <svg className="waves" viewBox="0 0 1600 600" preserveAspectRatio="none" aria-hidden="true"><path d="M0 210C260 60 520 60 800 180S1340 330 1600 130V600H0Z" /><path d="M0 330C300 200 560 250 840 330S1360 420 1600 270V600H0Z" /><path d="M0 470C280 360 600 400 860 460S1380 520 1600 420V600H0Z" /></svg>;

export default function Login({ onLogin }) {
  return <main className="signin"><Waves /><img className="seal" src={OICL_LOGO} alt="The Oriental Insurance Company Limited" />
    <div className="signin-grid"><section className="signin-card" aria-label="Sign in"><SignIn onLogin={onLogin} /></section>
      <aside className="signin-side"><Rays /><div><h2>The Oriental Insurance Company Limited</h2><p>Unified Analytics Portal</p><p className="tag-line">Reports, analytics and AI in one place</p></div></aside></div></main>;
}
