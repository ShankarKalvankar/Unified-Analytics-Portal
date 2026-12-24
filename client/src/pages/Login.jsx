import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, LogIn, X, Check, ChevronDown } from 'lucide-react';
import { post, useAction } from '../api.js';
import { ErrorNote } from '../ui.jsx';
import { Brand, By, ICONS } from '../App.jsx';
import Showcase from './Showcase.jsx';

function LoginBox({ onLogin, onClose }) {
  const box = useRef(null), [username, setUsername] = useState(''), [password, setPassword] = useState(''), [show, setShow] = useState(false), [challenge, setChallenge] = useState(null), [code, setCode] = useState(''), a = useAction();
  useEffect(() => { const d = box.current; d.showModal(); return () => d.close(); }, []);
  const back = () => { setChallenge(null); setCode(''); setPassword(''); };
  const first = (e) => { e.preventDefault(); a.run(async () => { const r = await post('/auth/login', { username, password }); if (r.token) return onLogin(r); setChallenge(r); setPassword(''); setShow(false); }); };
  const second = (e) => { e.preventDefault(); a.run(async () => { try { onLogin(await post('/auth/verify', { challenge: challenge.challenge, code })); } catch (err) { if (err.status === 401) back(); else setCode(''); throw err; } }); };
  return <dialog ref={box} className="login-box" aria-labelledby="login-title" onCancel={(e) => { e.preventDefault(); onClose(); }}><button type="button" className="close" aria-label="Close" onClick={onClose}><X size={20} /></button>
    {!challenge ? <form key="1" onSubmit={first}><h2 id="login-title">Login</h2>
      <label className="field"><span>Username</span><input autoFocus autoComplete="username" autoCapitalize="none" spellCheck="false" maxLength={30} value={username} onChange={(e) => setUsername(e.target.value)} /></label>
      <div className="field"><label htmlFor="pw">Password</label><div className="pw"><input id="pw" type={show ? 'text' : 'password'} autoComplete="current-password" maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} /><button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? <EyeOff size={19} /> : <Eye size={19} />}</button></div></div>
      <ErrorNote>{a.error}</ErrorNote><button className="btn" disabled={!username.trim() || !password || a.busy}>{a.busy ? 'Checking…' : 'Login'}</button></form>
      : <form key="2" onSubmit={second}>{challenge.setup ? <><h2 id="login-title">Link your phone</h2><ol className="setup"><li>Open Microsoft Authenticator or Google Authenticator on your phone.</li><li>Add an account and scan this QR code.</li><li>Type the 6-digit code the app shows.</li></ol>
          <img className="qr" src={challenge.setup.qr} alt="QR code for the authenticator app" /><details><summary>Cannot scan? Type this key in the app</summary><code>{challenge.setup.key}</code></details></>
          : <><h2 id="login-title">Verify it is you</h2><p>Enter the code from your authenticator app.</p></>}
        <label className="field"><span>6-digit code</span><input className="code" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></label>
        <ErrorNote>{a.error}</ErrorNote><button className="btn" disabled={code.length !== 6 || a.busy}>Verify</button><button type="button" className="link" onClick={back}>Back</button></form>}</dialog>;
}
const MODULES = [
  ['Reports and analytics', [['reports', 'Reports', 'MIS and operational reports'], ['dashboards', 'Dashboards', 'Business, claims, fraud and risk views'], ['nlq', 'Natural Language Query', 'Questions answered in plain English'], ['analytics', 'Analytics Workbench', 'Explore and prepare data']]],
  ['Artificial intelligence', [['agents', 'AI Agents', 'Agentic AI and intelligent automation'], ['aiworkbench', 'AI Workbench', 'Train and register models'], ['aisecurity', 'AI Security', 'Guardrails and blocked requests']]],
  ['Access and control', [['access', 'User & Access Management', 'Users, roles and audit trail'], ['solution', 'Solution Map', 'How the portal connects to each platform']]],
];
/** What each module is, and what it gives you. Keep in step with the module pages. */
const DETAILS = {
  reports: ['Ready-made reports for daily, weekly, monthly and quarterly work. Filter them by region, branch and line of business.', ['Monthly business and branch performance', 'Line of business profitability', 'Claims settlement time and open claims', 'TPA scorecard and fraud alert register', 'CSV export for permitted roles']],
  dashboards: ['Live views of key figures and charts, so you can see at a glance how the business is doing.', ['Business overview and claims operations', 'Fraud analytics and risk analytics', 'Customer 360 and Agent 360', 'Data governance and quality']],
  nlq: ['Type a question in everyday English instead of building a report.', ['A short written answer with a chart or table', 'Only data your role is allowed to see'], 'Which region has the highest loss ratio?'],
  analytics: ['A workspace where analysts build their own analysis without writing code.', ['Choose a measure and how to group it', 'Prepare claims data, such as leaving out rejected claims', 'See the result as a chart or table']],
  agents: ['Assistants that do the groundwork on a task and show every step they took.', ['Claims triage: ranks open claims', 'Fraud investigation: explains high-risk claims', 'Management briefing: drafts a claims summary', 'Renewal reminders: prepares the reminder queue', 'Proposed actions wait for an authorised person']],
  aiworkbench: ['A place for data scientists to build and test fraud models.', ['Choose which claim details the model learns from', 'Train it and test it on claims it has not seen', 'See which claims it flags as possible fraud', 'Register the model as a draft']],
  aisecurity: ['Protection for every question typed into the portal.', ['Blocks attempts to trick the AI', 'Blocks requests to get around access rules', 'Hides Aadhaar, PAN, mobile and email details', 'Lists every blocked or masked request']],
  access: ['Where the administrator decides who can log in and what they can see.', ['Create users and reset passwords', 'Set modules and data for each role', 'Limit a user to one branch or TPA', 'Audit trail of logins, views and changes']],
  solution: ['A single picture of how the portal, data and AI platforms fit together.', ['Path from source systems to the portal', 'Security and governance across every layer', 'Links to the matching modules']],
};
function Modules() {
  const [open, setOpen] = useState(null);
  return <div className="mods">{MODULES.map(([group, items], g) => <div key={group} className={['c-blue', 'c-orange', 'c-teal'][g]}><h3>{group}</h3><ul>{items.map(([id, name, about]) => { const Icon = ICONS[id], on = open === id, [what, gives, example] = DETAILS[id];
    return <li key={id} className={on ? 'on' : ''}><button aria-expanded={on} aria-controls={`about-${id}`} onClick={() => setOpen(on ? null : id)}><Icon size={22} /><span><b>{name}</b><span>{about}</span></span><ChevronDown size={20} className="chev" /></button>
      <div id={`about-${id}`} className="mod-more" hidden={!on}><div><p>{what}</p><h4>What you get</h4><ul>{gives.map((g) => <li key={g}><Check size={17} />{g}</li>)}</ul>{example && <p className="eg">Example: “{example}”</p>}</div></div></li>; })}</ul></div>)}</div>;
}
export default function Login({ onLogin }) {
  const [open, setOpen] = useState(false);
  return <div className="front"><header className="front-top"><Brand /><button className="btn" onClick={() => setOpen(true)}><LogIn size={16} />Login</button></header>
    <p className="motto wide">The Oriental Insurance Company Limited</p>
    <main><section className="hero"><div className="wide"><h1>One entry point for reports, analytics and AI</h1><p className="lead">See premium, claims, fraud and risk in one place. Ask questions in plain English, and let AI agents prepare the work for you to approve.</p><Showcase /></div></section>
      <section className="block"><div className="wide"><h2>Nine modules, <span>one login</span></h2><Modules /></div></section></main>
    <footer className="front-foot"><div className="wide"><By /></div></footer>
    {open && <LoginBox onLogin={onLogin} onClose={() => setOpen(false)} />}</div>;
}
