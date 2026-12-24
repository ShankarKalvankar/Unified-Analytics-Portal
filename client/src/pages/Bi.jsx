import { useEffect, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { api, download, useApi, useAction } from '../api.js';
import { Page, Panel, Load, Kpis, Table, Chart, Filters, Tabs, ErrorNote, query } from '../ui.jsx';
const AREA = { business: 'Business', claims: 'Claims', tpa: 'TPA', fraud: 'Fraud' };
export function Reports() {
  const q = useApi('/vda/reports');
  return <Page title="Reports" sub="Reports available to your role."><Load q={q}>{(l) => l.length ? <div className="list">{l.map((r) => <a key={r.id} href={`#/reports/${r.id}`}><b>{r.name}</b><span>{AREA[r.area]}</span><span>{r.frequency}</span></a>)}</div> : <p className="muted">No reports are assigned to your role yet.</p>}</Load></Page>;
}
export function Report({ id, me }) {
  const [f, setF] = useState({}), path = `/vda/reports/${encodeURIComponent(id)}`, q = useApi(path + query(f)), a = useAction();
  return <Page back="#/reports" title={q.data?.name || 'Report'} actions={me.functions.includes('export') && q.data && <button className="btn" disabled={a.busy} onClick={() => a.run(() => download(`${path}/export${query(f)}`, `${id}-report.csv`))}><Download size={17} />Export CSV</button>}>
    <Filters me={me} value={f} onChange={setF} /><ErrorNote>{a.error}</ErrorNote><Load q={q}>{(d) => <Panel><Table key={JSON.stringify(f)} columns={d.columns} rows={d.rows} page={20} /></Panel>}</Load></Page>;
}
export function Dashboards({ me, sub }) {
  const list = useApi('/vda/dashboards');
  return <Page title="Dashboards"><Load q={list}>{(l) => { if (!l.length) return <p className="muted">No dashboards are assigned to your role yet.</p>; const cur = l.find((d) => d.id === sub) || l[0];
    return <><Tabs value={cur.id} onChange={(id) => { window.location.hash = `#/dashboards/${id}`; }} items={l.map((d) => ({ id: d.id, label: d.name }))} />{cur.id.endsWith('360') ? <View360 key={cur.id} kind={cur.id.replace('360', '')} /> : <Board key={cur.id} id={cur.id} me={me} />}</>; }}</Load></Page>;
}
function Board({ id, me }) {
  const [f, setF] = useState({}), q = useApi(`/vda/dashboards/${id}${query(f)}`);
  return <>{id !== 'governance' && <Filters me={me} value={f} onChange={setF} />}<Load q={q}>{(d) => <><Kpis items={d.kpis} />{d.note && <p className="note">{d.note}</p>}<div className="board">{d.panels.map((p, i) => <Panel key={p.title} title={p.title} className={i === 0 || p.type === 'table' ? 'wide' : ''}><Chart {...p} /></Panel>)}</div></>}</Load></>;
}
const cols = (a) => a.map(([key, label, unit]) => ({ key, label, unit }));
function View360({ kind }) {
  const [text, setText] = useState(''), [q, setQ] = useState(''), [id, setId] = useState(null), [d, setD] = useState(null), [err, setErr] = useState(null);
  useEffect(() => { const t = setTimeout(() => setQ(text), 250); return () => clearTimeout(t); }, [text]);
  const list = useApi(`/vda/360/${kind}?q=${encodeURIComponent(q)}`), first = list.data?.[0]?.id, sel = id || first;
  useEffect(() => { if (!sel) return; let live = true; setErr(null); api(`/vda/360/${kind}/${sel}`).then((x) => live && setD(x), (e) => live && setErr(e.message)); return () => { live = false; }; }, [kind, sel]);
  return <div className="split"><Panel><label className="search"><Search size={17} /><input aria-label={`Search ${kind}s`} placeholder="Search by name or ID" value={text} onChange={(e) => { setText(e.target.value); setId(null); }} /></label><Load q={list}>{(l) => l.length ? <div className="pick">{l.map((x) => <button key={x.id} aria-pressed={x.id === sel} onClick={() => setId(x.id)}><b>{x.name}</b><small>{x.id}, {x.branch}</small></button>)}</div> : <p className="muted pad">No match.</p>}</Load></Panel>
    <div><ErrorNote>{err}</ErrorNote>{d && list.data?.length > 0 && <><Panel title={d.name}><p className="facts">{[d.id, `${d.branch} branch`, d.since && `Customer since ${d.since}`, d.agent && `Agent: ${d.agent}`, d.mobile && `Mobile: ${d.mobile}`].filter(Boolean).map((x) => <span key={x}>{x}</span>)}</p><Kpis items={d.kpis} /></Panel><Panel title="Policies"><Table columns={cols([['id', 'Policy'], ['lob', 'Line'], ['month', 'Issued', 'month'], ['premium', 'Premium', 'inr']])} rows={d.policies} empty="No policies." /></Panel><Panel title="Recent claims"><Table columns={cols([['id', 'Claim'], ['lob', 'Line'], ['date', 'Reported', 'date'], ['status', 'Status'], ['amount', 'Amount', 'inr']])} rows={d.claims} empty="No claims in this period." /></Panel></>}</div></div>;
}
