import { useEffect, useState } from 'react';
import { LayoutDashboard, MessageSquareText, Bot, ShieldAlert, Contact, UserCog, Pause, Play, Check, Lock, Clock } from 'lucide-react';
const d = (s) => ({ '--d': `${s}s` });
const Bars = ({ rows, max, from = 0.2 }) => <div className="sc-bars">{rows.map(([label, v, shown], i) => <div key={label} style={d(from + i * 0.14)}><span>{label}</span><div><i style={{ width: `${(v / max) * 100}%` }} /></div><b>{shown}</b></div>)}</div>;
// The login page is public, so its figures are made up and must not match the portal data.
const Dash = () => <><p className="sc-title">Loss ratio by line of business</p><Bars max={100} rows={[['Health', 80, '80%'], ['Motor', 70, '70%'], ['Marine', 65, '65%'], ['Miscellaneous', 50, '50%'], ['Fire', 45, '45%']]} /></>;
const Ask = () => <><p className="sc-ask"><MessageSquareText size={19} /><span>Top 3 branches by premium</span></p><p className="sc-title sc-in" style={d(1.7)}>Mumbai has the highest premium.</p><Bars from={2} max={5.2} rows={[['Mumbai', 5, '₹5 cr'], ['Delhi', 4, '₹4 cr'], ['Bengaluru', 3, '₹3 cr']]} /></>;
const Agent = () => <><p className="sc-title">Fraud investigation agent</p><ol className="sc-steps">{['Read the open claims', 'Compare fraud scores', 'Check missing documents', 'Prepare the referral'].map((s, i) => <li key={s} style={d(0.3 + i * 0.7)}><i><Check size={14} /></i>{s}</li>)}</ol><p className="sc-wait sc-in" style={d(3.3)}><Clock size={17} />Waiting for a person to approve</p></>;
const FLAGGED = new Set([7, 16, 22, 31, 45, 50, 58, 67, 74, 83, 88]);
const Fraud = () => <><p className="sc-title"><b>60</b> of 500 claims flagged for review</p><div className="sc-dots">{Array.from({ length: 90 }, (_, i) => <i key={i} className={FLAGGED.has(i) ? 'hit' : ''} style={d((i % 18) * 0.06)} />)}</div><p className="sc-key"><i className="hit" />Flagged<i />Not flagged</p></>;
const NODES = [['Policies', 90, 52], ['Claims', 430, 52], ['Agent', 90, 208], ['Branch', 430, 208]];
const Cust = () => <svg className="sc-net" viewBox="0 0 520 260">{NODES.map(([l, x, y], i) => <g key={l}><path d={`M260 130L${x} ${y}`} pathLength="1" style={d(0.4 + i * 0.25)} /><g className="sc-in" style={d(0.8 + i * 0.25)}><rect x={x - 66} y={y - 23} width="132" height="46" rx="8" /><text x={x} y={y + 6}>{l}</text></g></g>)}<circle cx="260" cy="130" r="52" /><text className="mid" x="260" y="136">Customer</text></svg>;
const MODS = ['Reports', 'Dashboards', 'Language query', 'Analytics', 'AI Agents', 'AI Workbench'];
const Access = () => <div className="sc-roles">{[['Branch Manager', 2], ['Actuary', 4], ['Data Scientist', 6]].map(([r, n], k) => <div key={r}><p>{r}</p><ul>{MODS.map((m, i) => <li key={m} className={i < n ? 'on' : ''} style={d(0.3 + k * 0.7 + i * 0.09)}>{i >= n && <Lock size={12} />}{m}</li>)}</ul></div>)}</div>;
const SCENES = [
  ['Dashboards', LayoutDashboard, 'See the business in one place', 'Reports and dashboards for premium, claims, fraud and risk.', Dash, 'c-blue'],
  ['Ask', MessageSquareText, 'Ask in plain English', 'Type a question and get a governed answer with a chart.', Ask, 'c-blue'],
  ['AI Agents', Bot, 'Let AI agents do the groundwork', 'Agents prepare the work. An authorised person approves it.', Agent, 'c-orange'],
  ['Fraud', ShieldAlert, 'Find risky claims early', 'Every claim gets a fraud score, so officers know where to look first.', Fraud, 'c-orange'],
  ['360 view', Contact, 'Know the whole customer', 'Policies, claims, agent and branch linked in one view.', Cust, 'c-blue'],
  ['Access', UserCog, 'Show each person only what they need', 'The administrator decides which modules and data each role can use.', Access, 'c-teal'],
];
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export default function Showcase() {
  const [at, setAt] = useState(0), [play, setPlay] = useState(() => !still());
  useEffect(() => { if (!play) return; const t = setTimeout(() => setAt((at + 1) % SCENES.length), 6500); return () => clearTimeout(t); }, [at, play]);
  const [, , title, about, Scene, tone] = SCENES[at];
  return <section className="showcase" aria-label="What the portal does">
    <div className={`stage ${tone}`} key={at}><div className="stage-text"><h2>{title}</h2><p>{about}</p></div><div className="scene" aria-hidden="true"><Scene /></div></div>
    <div className="stage-nav">{SCENES.map(([label, Icon, , , , c], i) => <button key={label} className={c} aria-pressed={i === at} onClick={() => { setAt(i); setPlay(false); }}><Icon size={26} strokeWidth={1.6} />{label}{i === at && play && <i key={at} className="run" />}</button>)}</div>
    <button className="pause" aria-label={play ? 'Pause animation' : 'Play animation'} onClick={() => setPlay(!play)}>{play ? <Pause size={18} /> : <Play size={18} />}</button>
  </section>;
}
