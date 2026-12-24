import { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { post, useApi, useAction } from '../api.js';
import { Page, Panel, Load, Chart, Select, ErrorNote } from '../ui.jsx';
const EXAMPLES = [['Which region has the highest loss ratio?', 'business'], ['Show the monthly trend of motor claims', 'claims'], ['Top 3 branches by premium', 'business'], ['Average settlement time by TPA', 'tpa'], ['Open claims by line of business', 'claims'], ['Fraud alerts by branch', 'fraud']];
export function Nlq({ me }) {
  const [text, setText] = useState(''), [log, setLog] = useState([]), a = useAction(), end = useRef(null);
  const ask = async (question) => { if (!question.trim() || a.busy) return; const r = await a.run(() => post('/vda/nlq', { question })); if (r) { setLog((l) => [...l, { question, ...r }]); setText(''); } };
  useEffect(() => { if (log.length) end.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [log.length]);
  return <Page title="Natural Language Query" sub="Ask a question about the data your role can use.">
    <form className="ask" onSubmit={(e) => { e.preventDefault(); ask(text); }}><input aria-label="Your question" maxLength={300} placeholder="Type a question" value={text} onChange={(e) => setText(e.target.value)} /><button className="btn" disabled={!text.trim() || a.busy}><Send size={17} />Ask</button></form>
    <div className="chips">{EXAMPLES.filter(([, area]) => me.content.includes(area)).map(([e]) => <button key={e} disabled={a.busy} onClick={() => ask(e)}>{e}</button>)}</div><ErrorNote>{a.error}</ErrorNote>
    <div aria-live="polite">{log.map((x, i) => <div key={i} ref={i === log.length - 1 ? end : null} className="answer"><Panel title={x.question}><p className="lead">{x.answer}</p>{x.result?.rows.length > 0 && <Chart type={x.chart} columns={x.result.columns} rows={x.result.rows} />}</Panel></div>)}</div>
    <p className="muted">The demo matches keywords to governed measures. The live portal will use the VDA query service.</p></Page>;
}
export function Analytics() {
  const q = useApi('/vda/workbench');
  return <Page title="Analytics Workbench" sub="Choose a measure, prepare the data, and explore the result."><Load q={q}>{(d) => <Bench d={d} />}</Load></Page>;
}
function Bench({ d }) {
  const [spec, setSpec] = useState({ measure: 'incurred', by: 'lob', filters: {}, prep: [] }), [out, setOut] = useState(null), a = useAction();
  const run = async (next) => { setSpec(next); setOut(await a.run(() => post('/vda/workbench/query', next)) || null); };
  useEffect(() => { run(spec); }, []); // eslint-disable-line
  const dim = (id) => d.dimensions.find((x) => x.id === id).values;
  return <div className="split bench"><Panel title="Set up"><div className="stack"><Select label="Measure" value={spec.measure} onChange={(measure) => run({ ...spec, measure })} options={d.measures} /><Select label="Group by" value={spec.by} onChange={(by) => run({ ...spec, by })} options={d.dimensions} />
    {['region', 'lob', 'status'].map((k) => <Select key={k} label={d.dimensions.find((x) => x.id === k).label} all="All" value={spec.filters[k] || ''} onChange={(v) => run({ ...spec, filters: { ...spec.filters, [k]: v } })} options={dim(k)} />)}
    <fieldset><legend>Prepare claims data</legend>{d.prep.map((p) => <label className="check" key={p.id}><input type="checkbox" checked={spec.prep.includes(p.id)} onChange={(e) => run({ ...spec, prep: e.target.checked ? [...spec.prep, p.id] : spec.prep.filter((x) => x !== p.id) })} />{p.label}</label>)}</fieldset></div></Panel>
    <div><ErrorNote>{a.error}</ErrorNote>{out && <Panel title={`${out.columns[1].label} by ${out.columns[0].label.toLowerCase()}`}><p className="muted">{out.rowsAfter.toLocaleString('en-IN')} of {out.rowsBefore.toLocaleString('en-IN')} claim rows used after preparation.</p><Chart type={spec.by === 'month' ? 'line' : 'bar'} columns={out.columns} rows={out.rows} /></Panel>}</div></div>;
}
