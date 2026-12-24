import { useState } from 'react';
import { ArrowLeft, CircleAlert } from 'lucide-react';

const nf = (d) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d });
export const month = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
export function fmt(v, unit, full) {
  if (v == null) return '–';
  if (unit === 'inr') return full ? `₹${nf(0).format(v)}` : v >= 1e7 ? `₹${nf(2).format(v / 1e7)} cr` : v >= 1e5 ? `₹${nf(1).format(v / 1e5)} lakh` : `₹${nf(0).format(v)}`;
  if (unit === 'pct') return `${nf(1).format(v)}%`;
  if (unit === 'days') return `${nf(1).format(v)} days`;
  if (unit === 'count') return nf(0).format(v);
  if (unit === 'month') return month(v);
  if (unit === 'date') return new Date(`${v}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return v;
}
const numeric = (u) => ['inr', 'pct', 'days', 'count'].includes(u);
export const time = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export const Page = ({ title, sub, actions, back, children }) => (
  <main className="page"><header className="page-head"><div>{back && <a className="back" href={back}><ArrowLeft size={16} />Back</a>}<h1>{title}</h1>{sub && <p>{sub}</p>}</div>{actions && <div className="actions">{actions}</div>}</header>{children}</main>
);
export const Panel = ({ title, actions, children, className = '' }) => (
  <section className={`panel ${className}`}>{title && <header><h2>{title}</h2>{actions}</header>}{children}</section>
);
export const ErrorNote = ({ children, retry }) => children ? <div className="note error" role="alert"><CircleAlert size={18} /><span>{children}</span>{retry && <button className="link" onClick={retry}>Try again</button>}</div> : null;
export function Load({ q, children }) {
  if (q.error) return <ErrorNote retry={q.reload}>{q.error}</ErrorNote>;
  if (!q.data) return <p className="muted" role="status">Loading…</p>;
  return <div className={q.loading ? 'refreshing' : undefined}>{children(q.data)}</div>;
}
export const Kpis = ({ items }) => items.length ? <dl className="kpis">{items.map((k) => <div key={k.label}><dt>{k.label}</dt><dd>{fmt(k.value, k.unit)}</dd></div>)}</dl> : null;
const TONE = { Settled: 'good', Allowed: 'good', Approved: 'good', Active: 'good', 'Under review': 'info', 'Pending documents': 'warn', 'Waiting for approval': 'warn', 'No credentials': 'warn', Masked: 'warn', Rejected: 'bad', Denied: 'bad', Blocked: 'bad', Fraud: 'bad', 'Not fraud': 'good' };
export const Tag = ({ children }) => <span className={`tag ${TONE[children] || ''}`}>{children}</span>;

export function Table({ columns, rows, page = 15, empty = 'No records match.' }) {
  const [shown, setShown] = useState(page);
  if (!rows.length) return <p className="muted pad">{empty}</p>;
  return <><div className="scroll" tabIndex={0} role="region" aria-label="Data table"><table><thead><tr>{columns.map((c) => <th key={c.key} scope="col" className={numeric(c.unit) ? 'num' : ''}>{c.label}</th>)}</tr></thead>
    <tbody>{rows.slice(0, shown).map((r, i) => <tr key={r.id ?? i}>{columns.map((c) => <td key={c.key} className={numeric(c.unit) ? 'num' : ''}>{['status', 'outcome'].includes(c.key) ? <Tag>{r[c.key]}</Tag> : fmt(r[c.key], c.unit, true)}</td>)}</tr>)}</tbody></table></div>
    {rows.length > page && <div className="more"><span>Showing {Math.min(shown, rows.length)} of {rows.length}</span>{shown < rows.length && <button className="link" onClick={() => setShown(shown + 50)}>Show more</button>}</div>}</>;
}

function Bars({ columns: [dim, m], rows }) {
  const max = Math.max(...rows.map((r) => r[m.key] || 0), 1);
  return <div className="bars" role="img" aria-label={`${m.label} by ${dim.label}: ${rows.map((r) => `${fmt(r[dim.key], dim.unit)} ${fmt(r[m.key], m.unit)}`).join(', ')}`}>
    {rows.map((r) => <div className="bar" key={r[dim.key]} title={`${fmt(r[dim.key], dim.unit)}: ${fmt(r[m.key], m.unit, true)}`}><span>{fmt(r[dim.key], dim.unit)}</span><div><i style={{ width: `${((r[m.key] || 0) / max) * 100}%` }} /></div><b>{fmt(r[m.key], m.unit)}</b></div>)}</div>;
}
function nice(max) { const p = 10 ** Math.floor(Math.log10(max || 1)); return [1, 2, 4, 5, 8, 10].find((k) => k * p >= max) * p; }
const COLORS = ['var(--s1)', 'var(--s2)'];
function Lines({ columns: [dim, ...ms], rows }) {
  const [at, setAt] = useState(null);
  const W = 720, H = 250, L = 72, R = 14, T = 12, B = 30, unit = ms[0].unit;
  const top = nice(Math.max(...rows.flatMap((r) => ms.map((m) => r[m.key] || 0))));
  const x = (i) => L + (i * (W - L - R)) / Math.max(1, rows.length - 1), y = (v) => H - B - ((v || 0) / top) * (H - T - B);
  const move = (e) => { const b = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(rows.length - 1, Math.round((((e.clientX - b.left) / b.width) * W - L) / ((W - L - R) / Math.max(1, rows.length - 1)))))); };
  const key = (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setAt((a) => Math.max(0, Math.min(rows.length - 1, (a ?? -1) + (e.key === 'ArrowRight' ? 1 : -1)))); } };
  return <div className="lines">{ms.length > 1 && <ul className="legend">{ms.map((m, i) => <li key={m.key}><i style={{ background: COLORS[i] }} />{m.label}</li>)}</ul>}
    <div className="plot"><svg viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={`${ms.map((m) => m.label).join(' and ')} by month. Use left and right arrow keys to read values.`} onPointerMove={move} onPointerLeave={() => setAt(null)} onKeyDown={key} onBlur={() => setAt(null)}>
      {[0, 0.5, 1].map((k) => <g key={k}><line x1={L} x2={W - R} y1={y(top * k)} y2={y(top * k)} className="grid" /><text x={L - 8} y={y(top * k) + 4} textAnchor="end">{fmt(top * k, unit)}</text></g>)}
      {rows.map((r, i) => (i % 2 === 0 || rows.length < 7) && <text key={i} x={x(i)} y={H - 8} textAnchor="middle">{month(r[dim.key])}</text>)}
      {at != null && <line x1={x(at)} x2={x(at)} y1={T} y2={H - B} className="cross" />}
      {ms.map((m, s) => <g key={m.key}><polyline fill="none" stroke={COLORS[s]} strokeWidth="2.5" strokeLinejoin="round" points={rows.map((r, i) => `${x(i)},${y(r[m.key])}`).join(' ')} />{(at != null || rows.length === 1) && <circle cx={x(at ?? 0)} cy={y(rows[at ?? 0]?.[m.key])} r="5" fill={COLORS[s]} stroke="#fff" strokeWidth="2" />}</g>)}
    </svg>{at != null && rows[at] && <div className="tip" role="status" style={{ left: `${(x(at) / W) * 100}%`, transform: `translateX(${at > rows.length / 2 ? 'calc(-100% - 12px)' : '12px'})` }}><strong>{month(rows[at][dim.key])}</strong>{ms.map((m, s) => <span key={m.key}><i style={{ background: COLORS[s] }} />{m.label}<b>{fmt(rows[at][m.key], m.unit)}</b></span>)}</div>}</div></div>;
}
export function Chart({ type, columns, rows }) {
  const [asTable, setAsTable] = useState(false);
  if (type === 'table' || !rows.length) return <Table columns={columns} rows={rows} />;
  return <>{asTable ? <Table columns={columns} rows={rows} /> : type === 'line' ? <Lines columns={columns} rows={rows} /> : <Bars columns={columns} rows={rows} />}
    <button className="link small" onClick={() => setAsTable(!asTable)}>{asTable ? 'Show chart' : 'Show table'}</button></>;
}
export const Select = ({ label, value, onChange, options, all, ...rest }) => <label className="field"><span>{label}</span><select value={value} onChange={(e) => onChange(e.target.value)} {...rest}>{all && <option value="">{all}</option>}{options.map((o) => typeof o === 'string' ? <option key={o}>{o}</option> : <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>;
export const Tabs = ({ value, onChange, items }) => <div className="tabs" role="group" aria-label="Views">{items.map((t) => <button key={t.id} aria-pressed={value === t.id} onClick={() => onChange(t.id)}>{t.label}</button>)}</div>;
const REGION = { North: ['Delhi', 'Chandigarh'], West: ['Mumbai', 'Ahmedabad'], South: ['Chennai', 'Bengaluru'], East: ['Kolkata', 'Guwahati'] };
export function Filters({ me, value, onChange }) {
  const set = (k) => (v) => onChange({ ...value, [k]: v, ...(k === 'region' && { branch: '' }) });
  return <div className="filters">{!me.scope.branch && <><Select label="Region" all="All regions" value={value.region || ''} onChange={set('region')} options={Object.keys(REGION)} /><Select label="Branch" all="All branches" value={value.branch || ''} onChange={set('branch')} options={value.region ? REGION[value.region] : Object.values(REGION).flat()} /></>}
    {!me.scope.tpa && <Select label="Line of business" all="All lines" value={value.lob || ''} onChange={set('lob')} options={['Motor', 'Health', 'Fire', 'Marine', 'Miscellaneous']} />}</div>;
}
export const query = (f) => { const s = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString(); return s ? `?${s}` : ''; };
