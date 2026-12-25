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
const TONE = { Settled: 'good', Complete: 'good', Allowed: 'good', Approved: 'good', Active: 'good', 'Under review': 'info', 'Pending documents': 'warn', 'Waiting for approval': 'warn', 'No credentials': 'warn', Masked: 'warn', Rejected: 'bad', Suspended: 'bad', Denied: 'bad', Blocked: 'bad', Fraud: 'bad', 'Not fraud': 'good' };
export const Tag = ({ children }) => <span className={`tag ${TONE[children] || ''}`}>{children}</span>;

export function Table({ columns, rows, page = 15, empty = 'No records match.' }) {
  const [shown, setShown] = useState(page);
  if (!rows.length) return <p className="muted pad">{empty}</p>;
  return <><div className="scroll" tabIndex={0} role="region" aria-label="Data table"><table><thead><tr>{columns.map((c) => <th key={c.key} scope="col" className={numeric(c.unit) ? 'num' : ''}>{c.label}</th>)}</tr></thead>
    <tbody>{rows.slice(0, shown).map((r, i) => <tr key={r.id ?? i}>{columns.map((c) => <td key={c.key} className={numeric(c.unit) ? 'num' : ''}>{['status', 'outcome'].includes(c.key) ? <Tag>{r[c.key]}</Tag> : fmt(r[c.key], c.unit, true)}</td>)}</tr>)}</tbody></table></div>
    {rows.length > page && <div className="more"><span>Showing {Math.min(shown, rows.length)} of {rows.length}</span>{shown < rows.length && <button className="link" onClick={() => setShown(shown + 50)}>Show more</button>}</div>}</>;
}

export const Select = ({ label, value, onChange, options, all, ...rest }) => <label className="field"><span>{label}</span><select value={value} onChange={(e) => onChange(e.target.value)} {...rest}>{all && <option value="">{all}</option>}{options.map((o) => typeof o === 'string' ? <option key={o}>{o}</option> : <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>;
export const Tabs = ({ value, onChange, items }) => <div className="tabs" role="group" aria-label="Views">{items.map((t) => <button key={t.id} aria-pressed={value === t.id} onClick={() => onChange(t.id)}>{t.label}</button>)}</div>;
