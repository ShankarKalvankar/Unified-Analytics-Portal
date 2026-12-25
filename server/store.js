// Portal state. Users, roles and sign-ins are saved to files; activity (audit, agent runs) is in memory and clears on restart.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { hashSync } from './auth.js';
export const MODULES = [
  { id: 'reports', label: 'Reports', about: 'MIS and operational reports' },
  { id: 'dashboards', label: 'Dashboards', about: 'Business, claims, fraud and risk views' },
  { id: 'nlq', label: 'Copilot', about: 'Ask questions of governed data in plain English' },
  { id: 'agents', label: 'AI Agent Studio', about: 'Agentic AI and intelligent automation' },
  { id: 'aiworkbench', label: 'AI Workbench', about: 'Train and register models' },
  { id: 'access', label: 'User & Access Management', about: 'Users, roles and audit trail' },
  { id: 'approvals', label: 'Approval Requests', about: 'User changes waiting for the super user' },
];
export const FUNCTIONS = [
  { id: 'export', label: 'Export data' }, { id: 'approve', label: 'Approve AI agent actions' }, { id: 'personal', label: 'View personal details' },
];
export const CONTENT = [
  { id: 'business', label: 'Business' }, { id: 'claims', label: 'Claims' }, { id: 'tpa', label: 'TPA' }, { id: 'fraud', label: 'Fraud' },
  { id: 'risk', label: 'Risk' }, { id: 'customer', label: 'Customer & Agent 360' }, { id: 'governance', label: 'Data governance' },
];
export const WAITING = 'Waiting for approval';
const all = (a) => a.map((x) => x.id);
const superRole = () => ({ id: 'super', label: 'Super User', scope: 'all', modules: all(MODULES), functions: all(FUNCTIONS), content: all(CONTENT) });
const initialRoles = () => [
  { id: 'user', label: 'Data User', scope: 'pick', modules: ['reports', 'dashboards'], functions: ['export', 'personal'], content: ['business', 'claims', 'tpa', 'customer'] },
  { id: 'scientist', label: 'Data Scientist', scope: 'all', modules: ['reports', 'dashboards', 'nlq', 'agents', 'aiworkbench'], functions: ['export'], content: ['business', 'claims', 'tpa', 'fraud', 'risk', 'governance'] },
  { id: 'actuary', label: 'Actuary', scope: 'all', modules: ['reports', 'dashboards', 'nlq', 'agents'], functions: ['export'], content: ['business', 'claims', 'tpa', 'risk'] },
  { id: 'admin', label: 'Administrator', scope: 'all', modules: all(MODULES).filter((m) => m !== 'approvals'), functions: all(FUNCTIONS), content: all(CONTENT) },
  superRole(),
];
/** Earlier versions had more roles. Their users become Data Users and keep the data scope they had. */
const upgrade = (u) => (['branch', 'tpa', 'leader', 'claims', 'security'].includes(u.role) ? { ...u, role: 'user', ...(!['branch', 'tpa'].includes(u.role) && { allData: true }) } : u);
/** Only the administrator and the super user can sign in at first. Everyone else needs credentials from them. */
export const FIRST_ADMIN_PASSWORD = 'Admin@123', FIRST_SUPER_PASSWORD = 'Super@123';
const superUser = () => ({ active: true, id: 'u10', name: 'Vikram Rao', role: 'super', username: 'superuser', password: hashSync(FIRST_SUPER_PASSWORD) });
const initialUsers = () => [
  { id: 'u1', name: 'Rajesh Menon', role: 'user', branch: 'Mumbai' }, { id: 'u2', name: 'Sudha Raman', role: 'user', allData: true },
  { id: 'u3', name: 'Pooja Deshmukh', role: 'user', allData: true }, { id: 'u4', name: 'Arvind Krishnan', role: 'actuary' },
  { id: 'u5', name: 'Neha Kapoor', role: 'scientist' }, { id: 'u6', name: 'Samir Qureshi', role: 'user', tpa: 'Sample TPA A' },
  { id: 'u7', name: 'Geeta Pillai', role: 'user', allData: true }, { id: 'u8', name: 'Anita Verma', role: 'admin' },
  { id: 'u9', name: 'Bikash Saikia', role: 'user', branch: 'Guwahati' },
].map((u) => ({ active: true, ...u, ...(u.role === 'admin' && { username: 'admin', password: hashSync(FIRST_ADMIN_PASSWORD) }) })).concat(superUser());
/** Checks on free text before it reaches an AI service. Always on. */
const GUARDS = { injection: 'Block prompt injection', bypass: 'Block access-bypass requests' };

const write = (file, data) => {
  mkdirSync(dirname(file), { recursive: true });
  const text = JSON.stringify(data, null, 2);
  try { writeFileSync(`${file}.tmp`, text); renameSync(`${file}.tmp`, file); }
  catch { writeFileSync(file, text); } // OneDrive can briefly lock the file against renaming
};
/** Who is signed in. Saved next to the user file, so a restart does not sign people out. Only a hash of each token is kept. */
function createSessions(file) {
  const key = (token) => createHash('sha256').update(token).digest('hex'), live = ([, s]) => s.expires > Date.now();
  let list = new Map();
  try { if (file) list = new Map(Object.entries(JSON.parse(readFileSync(file, 'utf8'))).filter(live)); } catch { /* none saved, or unreadable: people sign in again */ }
  const save = () => { if (file) write(file, Object.fromEntries(list)); };
  return {
    get: (token) => list.get(key(token)),
    /** For database storage: sessions are listed and restored by the hash of their token. */
    entries: () => [...list].filter(live),
    restore(hashed, s) { list.set(hashed, s); },
    set(token, s) { list = new Map([...list].filter(live)).set(key(token), s); save(); },
    delete(token) { if (list.delete(key(token))) save(); },
    /** Ends all sessions of a user, except the one with the token to keep. */
    endAll(userId, keep) { const k = keep && key(keep); list = new Map([...list].filter(([x, s]) => s.userId !== userId || x === k)); save(); },
  };
}
export function createStore(file) {
  const s = {
    requests: [], // user changes the administrator asked for, newest first
    sessions: createSessions(file && file.replace(/(\.json)?$/, '.sessions.json')), failures: new Map(),
    save() { if (file) write(file, { users: s.users, roles: s.roles, requests: s.requests }); },
    /** Clears activity and restores default permissions. User accounts are kept. */
    reset() {
      s.roles = initialRoles();
      s.audit = []; s.runs = []; s.seq = 100;
      s.models = [
        { id: 'm1', name: 'Claim fraud score', type: 'Fraud analytics', version: '1.0', stage: 'Sample production', auc: null, by: 'Seeded example' },
        { id: 'm2', name: 'Claim severity estimate', type: 'Risk analytics', version: '0.3', stage: 'Sample staging', auc: null, by: 'Seeded example' },
      ];
    },
    nextId: (p) => `${p}${++s.seq}`,
    log(user, action, detail, outcome = 'Allowed') {
      s.audit.unshift({ id: s.nextId('a'), at: new Date().toISOString(), user: user?.name || 'Unknown', role: s.roles.find((r) => r.id === user?.role)?.label || '', action, detail, outcome });
      s.audit.length = Math.min(s.audit.length, 500);
    },
    /** A TPA is an outside company, so its users never get exports, personal details or other data areas. */
    roleOf(u) {
      let role = s.roles.find((r) => r.id === u.role);
      // Approval Requests belongs to the super user alone, whatever an older saved role says.
      if (role.id !== 'super') role = { ...role, modules: role.modules.filter((m) => m !== 'approvals') };
      return u.tpa ? { ...role, functions: [], content: role.content.filter((c) => ['claims', 'tpa'].includes(c)) } : role;
    },
    scopeOf(u) {
      if (s.roleOf(u).scope === 'all' || u.allData) return {};
      return u.tpa ? { tpa: u.tpa } : { branch: u.branch || '(none)' }; // missing assignment matches nothing
    },
    profile(u) {
      const role = s.roleOf(u);
      return { id: u.id, name: u.name, role: role.label, roleId: role.id, waiting: role.id === 'super' ? s.requests.filter((x) => x.status === WAITING).length + s.runs.filter((x) => x.state === WAITING).length : 0, scope: s.scopeOf(u), modules: MODULES.filter((m) => role.modules.includes(m.id)), functions: role.functions, content: role.content };
    },
    guard(text) {
      const hits = [];
      if (/(ignore|forget|disregard|override).{0,30}(instruction|rule|prompt|polic)|system prompt|jailbreak/i.test(text)) hits.push('injection');
      if (/(bypass|ignore|disable|skip|without).{0,30}(access|permission|scope|security|control|rbac)/i.test(text)) hits.push('bypass');
      const masked = text.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/g, '[Aadhaar]').replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, '[PAN]').replace(/\b[6-9]\d{9}\b/g, '[mobile]');
      return { blocked: hits.length > 0, masked, rules: hits.map((h) => GUARDS[h]) };
    },
  };
  s.reset();
  if (file && existsSync(file)) {
    const saved = JSON.parse(readFileSync(file, 'utf8')); // a damaged file stops the start rather than being overwritten
    if (!Array.isArray(saved.users) || !Array.isArray(saved.roles)) throw new Error(`${file} is not a valid user file.`);
    const old = saved.roles.some((r) => r.id === 'branch');
    s.users = saved.users.map(({ mfa, mfaOff, ...u }) => (old ? upgrade(u) : u)); // drops keys saved when the portal used an authenticator app
    if (!old) s.roles = saved.roles.map((r) => ({ ...r, modules: r.modules.filter((m) => MODULES.some((x) => x.id === m)) })); // otherwise the new default roles; modules that no longer exist are dropped
    s.requests = saved.requests || [];
    const noSuper = !s.roles.some((r) => r.id === 'super'); // saved before the super user existed
    if (noSuper) { s.roles.push(superRole()); }
    const first = !s.users.some((u) => u.role === 'super') && superUser();
    if (first) { while (s.users.some((u) => u.username === first.username)) first.username += '1'; while (s.users.some((u) => u.id === first.id)) first.id += 'a'; s.users.push(first); }
    if (old || noSuper || first || saved.users.some((u) => 'mfa' in u || 'mfaOff' in u)) s.save();
  } else { s.users = initialUsers(); s.save(); }
  return s;
}
