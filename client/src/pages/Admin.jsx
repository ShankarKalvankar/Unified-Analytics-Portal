import { useState } from 'react';
import { UserPlus, Search, Trash2, Check, Pause, Play } from 'lucide-react';
import { post, patch, del, useApi, useAction } from '../api.js';
import { Page, Panel, Load, Table, Tabs, Tag, Select, ErrorNote, time } from '../ui.jsx';
export function Access({ me, refresh }) {
  const q = useApi('/admin', 5000), [tab, setTab] = useState('users'), a = useAction(), [find, setFind] = useState('');
  const go = (t) => { setTab(t); q.reload(); };
  const act = (fn) => a.run(async () => { const r = await fn(); q.setData(r); refresh(); return r; });
  return <Page title="User & Access Management" sub={me.roleId === 'super' ? 'Changes apply immediately, including to people already signed in.' : 'Adding, modifying, suspending or deleting a user needs the super user’s approval.'}>
    <Tabs value={tab} onChange={go} items={[{ id: 'users', label: 'Users' }, { id: 'modify', label: 'Modify user' }, { id: 'roles', label: 'Roles and permissions' }, { id: 'audit', label: 'Audit trail' }]} /><ErrorNote>{a.error}</ErrorNote>
    <Load q={q}>{(d) => tab === 'users' ? <UsersTab d={d} me={me} act={act} busy={a.busy} find={find} setFind={setFind} /> : tab === 'modify' ? <ModifyTab d={d} me={me} act={act} busy={a.busy} find={find} setFind={setFind} /> : tab === 'roles' ? <Roles d={d} act={act} busy={a.busy} /> : <Panel><Table page={25} columns={[['when', 'Time'], ['user', 'User'], ['role', 'Role'], ['action', 'Action'], ['detail', 'Detail'], ['outcome', 'Outcome']].map(([key, label]) => ({ key, label }))} rows={d.audit.map((x) => ({ ...x, when: time(x.at) }))} /></Panel>}</Load></Page>;
}
const LETTERS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newPassword = () => [...crypto.getRandomValues(new Uint32Array(12))].map((n) => LETTERS[n % LETTERS.length]).join('').replace(/(.{4})(?=.)/g, '$1-');
const suggest = (name) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 30);
const Credentials = ({ v, set, label = 'Password (8 or more characters)' }) => <><label className="field"><span>Username</span><input autoComplete="off" autoCapitalize="none" spellCheck="false" maxLength={30} value={v.username} onChange={(e) => set({ username: e.target.value })} /></label>
  <div className="field"><label htmlFor="new-pw">{label}</label><div className="pw-new"><input id="new-pw" autoComplete="off" spellCheck="false" maxLength={128} value={v.password} onChange={(e) => set({ password: e.target.value })} /><button type="button" className="btn alt" onClick={() => set({ password: newPassword() })}>Generate</button></div></div></>;
const roleName = (d, u) => d.roles.find((r) => r.id === u.role).label;
const matching = (d, find) => { const t = find.trim().toLowerCase(); return d.users.filter((u) => [u.name, u.username || '', roleName(d, u)].some((x) => x.toLowerCase().includes(t))); };
const ready = (v) => v.username.trim().length > 2 && v.password.length > 7;
const SearchBox = ({ value, onChange }) => <label className="search"><Search size={17} /><input type="search" aria-label="Search users" placeholder="Search users" maxLength={60} value={value} onChange={(e) => onChange(e.target.value)} /></label>;
/** Shows new login details once, right after they are set. */
function Created({ who, onClose }) {
  const [copied, setCopied] = useState(false);
  return <div className="note created" role="status"><div><b>{who.sent ? `Sent for approval. ${who.name} can use these details after the super user approves.` : `${who.name} can now sign in.`}</b><span>Username: <code>{who.username}</code></span><span>Password: <code>{who.password}</code></span><small>Copy this now. The password cannot be shown again.</small></div><div className="actions"><button className="btn" onClick={() => navigator.clipboard.writeText(`Username: ${who.username}\nPassword: ${who.password}`).then(() => setCopied(true), () => {})}>{copied ? 'Copied' : 'Copy'}</button><button className="btn alt" onClick={onClose}>Close</button></div></div>;
}
/** The change was sent to the super user, not made yet. */
const Sent = ({ children }) => <p className="note" role="status"><span>{children}</span></p>;
const details = (v, r) => ({ sent: r.sent, name: v.name.trim(), username: v.username.trim().toLowerCase(), password: v.password });
function UsersTab({ d, me, act, busy, find, setFind }) {
  const blank = { name: '', username: '', password: '', role: 'user' }, list = matching(d, find);
  const [f, setF] = useState(blank), [typed, setTyped] = useState(false), [gone, setGone] = useState(null), [done, setDone] = useState(null), [asked, setAsked] = useState(null);
  const add = async (e) => { e.preventDefault(); const r = await act(() => post('/admin/users', f)); if (r) { setAsked(null); setDone(details(f, r)); setF(blank); setTyped(false); } };
  const change = async (u, what) => { const r = await act(() => (what === 'delete' ? del(`/admin/users/${u.id}`) : patch(`/admin/users/${u.id}`, { active: what === 'activate' }))); if (r) { setGone(null); setAsked(r.sent ? `${what} ${u.name}` : null); if (what === 'delete' && done?.username === u.username) setDone(null); } };
  const why = (what) => (me.roleId !== 'super' ? 'The super user must approve it.' : what === 'delete' ? 'This cannot be undone.' : 'They cannot sign in until you activate them again.');
  return <>{done && <Created key={done.username} who={done} onClose={() => setDone(null)} />}{asked && <Sent>The request to {asked} was sent to the super user.</Sent>}
    <Panel title="Add a user"><form className="filters" onSubmit={add}><label className="field"><span>Name</span><input maxLength={60} autoComplete="off" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value, ...(!typed && { username: suggest(e.target.value) }) })} /></label><Select label="Role" value={f.role} onChange={(role) => setF({ ...f, role })} options={d.roles} /><Credentials v={f} set={(x) => { if ('username' in x) setTyped(true); setF({ ...f, ...x }); }} /><button className="btn" disabled={!f.name.trim() || !ready(f) || busy}><UserPlus size={16} />Add user</button></form></Panel>
    <Panel><SearchBox value={find} onChange={setFind} />{!list.length ? <p className="muted pad">No users match your search.</p> : <div className="scroll" tabIndex={0} role="region" aria-label="Users"><table><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Status</th><th><span className="sr">Actions</span></th></tr></thead><tbody>{list.map((u) => { const own = u.id === me.id; return <tr key={u.id}><td><b>{u.name}</b>{own && <span className="muted"> (you)</span>}</td><td>{u.username || <span className="muted">None</span>}</td><td>{roleName(d, u)}</td><td><Tag>{!u.active ? 'Suspended' : u.hasLogin ? 'Active' : 'No credentials'}</Tag>{d.waiting.includes(u.id) && <> <Tag>Waiting for approval</Tag></>}</td><td><div className="row-actions">{gone?.id === u.id ? <div role="alert" className="confirm"><b>{gone.what === 'delete' ? 'Delete' : 'Suspend'} this user?</b><small>{why(gone.what)}</small><span><button className="btn small danger" autoFocus disabled={busy} onClick={() => change(u, gone.what)}>{gone.what === 'delete' ? 'Delete' : 'Suspend'}</button><button className="btn alt small" onClick={() => setGone(null)}>Cancel</button></span></div>
      : !own && (u.role !== 'super' || me.roleId === 'super') && <>{u.active ? <button className="btn alt small" disabled={busy || d.waiting.includes(u.id)} aria-label={`Suspend ${u.name}`} onClick={() => setGone({ id: u.id, what: 'suspend' })}><Pause size={14} />Suspend</button> : <button className="btn alt small" disabled={busy || d.waiting.includes(u.id)} aria-label={`Activate ${u.name}`} onClick={() => change(u, 'activate')}><Play size={14} />Activate</button>}<button className="btn alt small del" disabled={busy || d.waiting.includes(u.id)} aria-label={`Delete ${u.name}`} onClick={() => setGone({ id: u.id, what: 'delete' })}><Trash2 size={14} />Delete</button></>}</div></td></tr>; })}</tbody></table></div>}</Panel></>;
}
function ModifyTab({ d, me, act, busy, find, setFind }) {
  const [v, setV] = useState(null), [note, setNote] = useState(null), list = matching(d, find);
  const choose = (u) => { setNote(null); setV({ id: u.id, title: u.name, own: u.id === me.id, had: u.hasLogin, name: u.name, username: u.username || '', password: '', role: u.role }); };
  const set = (x) => setV({ ...v, ...x });
  const save = async (e) => {
    e.preventDefault(); const { id, own, had, name, username, password, role } = v;
    const r = await act(() => patch(`/admin/users/${id}`, { name, ...((had || password) && { username }), ...(password && { password }), ...(!own && { role }) }));
    if (r) { setNote(details(v, r)); setV(null); }
  };
  // Username and password are optional only while a user has no credentials, and then both are needed or neither.
  const ok = v && v.name.trim() && !busy && (v.had ? v.username.trim().length > 2 && (!v.password || v.password.length > 7) : !v.username.trim() && !v.password || ready(v));
  return <div className="split"><Panel title="Choose a user"><SearchBox value={find} onChange={setFind} />{list.length ? <div className="pick">{list.map((u) => <button key={u.id} aria-pressed={v?.id === u.id} onClick={() => choose(u)}><b>{u.name}{u.id === me.id && ' (you)'}</b><small>{u.username || 'No credentials'}, {roleName(d, u)}</small></button>)}</div> : <p className="muted pad">No users match your search.</p>}</Panel>
    <div>{note && (note.password ? <Created key={note.username} who={note} onClose={() => setNote(null)} /> : note.sent ? <Sent>Changes to {note.name} were sent to the super user.</Sent> : <p className="note" role="status">Changes to {note.name} are saved.</p>)}
      {v ? <Panel key={v.id} title={`Modify ${v.title}`}><form className="stack modify" onSubmit={save}><label className="field"><span>Name</span><input autoFocus maxLength={60} autoComplete="off" value={v.name} onChange={(e) => set({ name: e.target.value })} /></label><Select label="Role" disabled={v.own} value={v.role} onChange={(role) => set({ role })} options={d.roles} />{v.own && <p className="muted">You cannot change your own role. Another administrator can do it.</p>}<Credentials v={v} set={set} label={v.had ? 'New password (blank keeps the current one)' : undefined} /><div className="actions"><button className="btn" disabled={!ok}><Check size={16} />Save changes</button><button type="button" className="btn alt" onClick={() => setV(null)}>Cancel</button></div></form></Panel>
        : !note && <Panel><p className="muted">Choose a user from the list to change their name, role, username or password.</p></Panel>}</div></div>;
}
function Roles({ d, act, busy }) {
  return <><p className="note">This mapping is a proposal. OICL will confirm the final roles and permissions during detailed design.</p><Panel><div className="scroll" tabIndex={0} role="region" aria-label="Permission matrix"><table className="matrix"><thead><tr><th>Permission</th>{d.roles.map((r) => <th key={r.id} scope="col">{r.label}</th>)}</tr></thead>{[['modules', 'Modules'], ['functions', 'Functions'], ['content', 'Data areas']].map(([kind, label]) => <tbody key={kind}><tr className="group"><th colSpan={d.roles.length + 1}>{label}</th></tr>{d[kind].map((m) => <tr key={m.id}><th scope="row">{m.label}</th>{d.roles.map((r) => <td key={r.id}><input type="checkbox" aria-label={`${m.label} for ${r.label}`} disabled={busy || r.id === 'super'} checked={r[kind].includes(m.id)} onChange={(e) => { const on = e.target.checked; act(() => patch(`/admin/roles/${r.id}`, { kind, item: m.id, on })); }} /></td>)}</tr>)}</tbody>)}</table></div></Panel></>;
}
