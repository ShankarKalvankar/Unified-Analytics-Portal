import { Page } from '../ui.jsx';
import { ICONS } from '../App.jsx';
export default function Home({ me }) {
  const scope = Object.values(me.scope)[0];
  return <Page title={`Welcome, ${me.name.split(' ')[0]}`} sub={`You are signed in as ${me.role}.${scope ? ` You see data for ${scope} only.` : ''}`}>
    <h2 className="section">Your modules</h2><div className="modules">{me.modules.map((m) => { const I = ICONS[m.id]; return <a key={m.id} href={`#/${m.id}`}><I size={24} /><b>{m.label}</b><span>{m.about}</span></a>; })}</div>
  </Page>;
}
