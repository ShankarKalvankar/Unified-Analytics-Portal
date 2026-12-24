import { useApi } from '../api.js';
import { Page, Panel, Load, Kpis, Table } from '../ui.jsx';
import { ICONS } from '../App.jsx';
const COLS = [['id', 'Claim'], ['date', 'Reported', 'date'], ['lob', 'Line'], ['branch', 'Branch'], ['status', 'Status'], ['amount', 'Amount', 'inr']].map(([key, label, unit]) => ({ key, label, unit }));
export default function Home({ me }) {
  const q = useApi('/home'), scope = Object.values(me.scope)[0];
  return <Page title={`Welcome, ${me.name.split(' ')[0]}`} sub={`You are signed in as ${me.role}. ${scope ? `You see data for ${scope} only.` : 'You see data for all branches.'}`}>
    <Load q={q}>{(d) => <Kpis items={d.kpis} />}</Load>
    <h2 className="section">Your modules</h2><div className="modules">{me.modules.map((m) => { const I = ICONS[m.id]; return <a key={m.id} href={`#/${m.id}`}><I size={24} /><b>{m.label}</b><span>{m.about}</span></a>; })}</div>
    {q.data?.oldest.length > 0 && <Panel title="Oldest open claims"><Table columns={COLS} rows={q.data.oldest} /></Panel>}
  </Page>;
}
