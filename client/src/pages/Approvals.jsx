import { Check, X } from 'lucide-react';
import { post, useApi, useAction } from '../api.js';
import { Page, Panel, Load, Table, Tag, ErrorNote, time } from '../ui.jsx';
const WAITING = 'Waiting for approval';
const change = (c) => `${c.label}: ${[c.from, c.to].filter(Boolean).join(' → ')}`;
export default function Approvals({ me, refresh }) {
  const q = useApi('/approvals', 5000), a = useAction(), boss = me.roleId === 'super';
  const decide = (x, approve) => a.run(async () => { if (x.run) { await post(`/ai/runs/${x.id}/decision`, { approve }); q.reload(); } else q.setData(await post(`/approvals/${x.id}`, { approve })); refresh(); });
  return <Page title="Approval Requests" sub={boss ? 'Review each request. When you approve it, the change is made at once.' : 'Your user changes wait here until the super user approves them.'}><ErrorNote>{a.error}</ErrorNote>
    <Load q={q}>{(d) => {
      const list = [...d.requests.map((r) => ({ ...r, title: `${r.kind}: ${r.user}`, lines: r.changes.map(change) })), ...d.runs.map((r) => ({ ...r, run: true, title: `${r.agent}: ${r.action}`, lines: [r.summary] }))].sort((x, y) => y.at.localeCompare(x.at));
      const open = list.filter((x) => x.status === WAITING), closed = list.filter((x) => x.status !== WAITING);
      return <><Panel title={`Waiting for approval (${open.length})`}>{open.length ? <ul className="requests">{open.map((x) => <li key={x.id}><div><b>{x.title}</b>{x.lines.map((l) => <span key={l}>{l}</span>)}<small>Requested by {x.by}, {time(x.at)}</small></div>
        {boss ? <div className="actions"><button className="btn" disabled={a.busy} aria-label={`Approve ${x.title}`} onClick={() => decide(x, true)}><Check size={16} />Approve</button><button className="btn alt" disabled={a.busy} aria-label={`Reject ${x.title}`} onClick={() => decide(x, false)}><X size={16} />Reject</button></div> : <Tag>{x.status}</Tag>}</li>)}</ul> : <p className="muted">No requests are waiting.</p>}</Panel>
        <Panel title="Completed requests"><Table empty="No requests have been decided yet." columns={[['title', 'Request'], ['what', 'Details'], ['by', 'Requested by'], ['when', 'Requested'], ['decidedBy', 'Approved by'], ['status', 'Status']].map(([key, label]) => ({ key, label }))} rows={closed.map((x) => ({ ...x, what: x.lines.join(', '), when: time(x.at), status: x.status === 'Approved' ? 'Complete' : x.status }))} /></Panel></>;
    }}</Load></Page>;
}
