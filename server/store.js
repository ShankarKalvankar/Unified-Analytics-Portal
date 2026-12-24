// Portal state. Users and roles are saved to a file; activity (audit, agent runs) is in memory and clears on restart.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { hashSync } from './auth.js';
export const MODULES = [
  { id: 'reports', label: 'Reports', source: 'VDA', about: 'MIS and operational reports' },
  { id: 'dashboards', label: 'Dashboards', source: 'VDA', about: 'Business, claims, fraud and risk views' },
  { id: 'nlq', label: 'Natural Language Query', source: 'VDA', about: 'Ask questions of governed data in plain English' },
  { id: 'analytics', label: 'Analytics Workbench', source: 'VDA', about: 'Explore and prepare data' },
  { id: 'agents', label: 'AI Agents', source: 'AI platform', about: 'Agentic AI and intelligent automation' },
  { id: 'aiworkbench', label: 'AI Workbench', source: 'AI platform', about: 'Train and register models' },
  { id: 'aisecurity', label: 'AI Security', source: 'AI platform', about: 'Guardrails and blocked requests' },
  { id: 'access', label: 'User & Access Management', source: 'Portal', about: 'Users, roles and audit trail' },
  { id: 'solution', label: 'Solution Map', source: 'Portal', about: 'How the portal connects to each platform' },
];
export const FUNCTIONS = [
  { id: 'export', label: 'Export data' }, { id: 'approve', label: 'Approve AI agent actions' }, { id: 'personal', label: 'View personal details' },
];
export const CONTENT = [
  { id: 'business', label: 'Business' }, { id: 'claims', label: 'Claims' }, { id: 'tpa', label: 'TPA' }, { id: 'fraud', label: 'Fraud' },
  { id: 'risk', label: 'Risk' }, { id: 'customer', label: 'Customer & Agent 360' }, { id: 'governance', label: 'Data governance' },
];
const all = (a) => a.map((x) => x.id);
const initialRoles = () => [
  { id: 'branch', label: 'Branch Manager', category: 'OICL Employees', scope: 'branch', modules: ['reports', 'dashboards'], functions: ['export', 'personal'], content: ['business', 'claims', 'customer'] },
  { id: 'leader', label: 'Head Office Leadership', category: 'OICL Employees', scope: 'all', modules: ['reports', 'dashboards', 'nlq', 'agents'], functions: ['export', 'approve'], content: ['business', 'claims', 'tpa', 'fraud', 'risk'] },
  { id: 'claims', label: 'Claims & Fraud Officer', category: 'OICL Employees', scope: 'all', modules: ['reports', 'dashboards', 'nlq', 'agents'], functions: ['export', 'approve', 'personal'], content: ['claims', 'tpa', 'fraud', 'customer'] },
  { id: 'actuary', label: 'Actuary', category: 'Analytical Users', scope: 'all', modules: ['reports', 'dashboards', 'nlq', 'analytics'], functions: ['export'], content: ['business', 'claims', 'tpa', 'risk'] },
  { id: 'scientist', label: 'Data Scientist', category: 'Analytical Users', scope: 'all', modules: ['reports', 'dashboards', 'nlq', 'analytics', 'agents', 'aiworkbench', 'solution'], functions: ['export'], content: ['business', 'claims', 'tpa', 'fraud', 'risk', 'governance'] },
  { id: 'tpa', label: 'TPA User', category: 'TPAs / External Party', scope: 'tpa', modules: ['reports', 'dashboards'], functions: [], content: ['claims', 'tpa'] },
  { id: 'security', label: 'Security & Governance Officer', category: 'OICL Employees', scope: 'all', modules: ['dashboards', 'aisecurity', 'solution'], functions: [], content: ['governance'] },
  { id: 'admin', label: 'Portal Administrator', category: 'OICL Employees', scope: 'all', modules: all(MODULES), functions: all(FUNCTIONS), content: all(CONTENT) },
];
/** Only the administrator can sign in at first. Everyone else needs credentials from the administrator. */
export const FIRST_ADMIN_PASSWORD = 'Admin@123';
const initialUsers = () => [
  { id: 'u1', name: 'Rajesh Menon', role: 'branch', branch: 'Mumbai' }, { id: 'u2', name: 'Sudha Raman', role: 'leader' },
  { id: 'u3', name: 'Pooja Deshmukh', role: 'claims' }, { id: 'u4', name: 'Arvind Krishnan', role: 'actuary' },
  { id: 'u5', name: 'Neha Kapoor', role: 'scientist' }, { id: 'u6', name: 'Samir Qureshi', role: 'tpa', tpa: 'Sample TPA A' },
  { id: 'u7', name: 'Geeta Pillai', role: 'security' }, { id: 'u8', name: 'Anita Verma', role: 'admin' },
  { id: 'u9', name: 'Bikash Saikia', role: 'branch', branch: 'Guwahati' },
].map((u) => ({ active: true, ...u, ...(u.role === 'admin' && { username: 'admin', password: hashSync(FIRST_ADMIN_PASSWORD) }) }));
const initialGuards = () => [
  { id: 'injection', label: 'Block prompt injection', about: 'Stops attempts to override instructions or reveal the system prompt.', on: true },
  { id: 'bypass', label: 'Block access-bypass requests', about: 'Stops requests to ignore permissions or data scope.', on: true },
  { id: 'pii', label: 'Mask personal identifiers', about: 'Masks Aadhaar, PAN, mobile and email before text reaches a model.', on: true },
];

export function createStore(file) {
  const s = {
    sessions: new Map(), challenges: new Map(), failures: new Map(),
    save() {
      if (!file) return;
      mkdirSync(dirname(file), { recursive: true });
      const text = JSON.stringify({ users: s.users, roles: s.roles }, null, 2);
      try { writeFileSync(`${file}.tmp`, text); renameSync(`${file}.tmp`, file); }
      catch { writeFileSync(file, text); } // OneDrive can briefly lock the file against renaming
    },
    /** Clears activity and restores default permissions. User accounts are kept. */
    reset() {
      s.roles = initialRoles(); s.guards = initialGuards();
      s.audit = []; s.events = []; s.runs = []; s.traffic = {}; s.seq = 100;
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
    roleOf: (u) => s.roles.find((r) => r.id === u.role),
    scopeOf(u) {
      const kind = s.roleOf(u).scope;
      return kind === 'all' ? {} : { [kind]: u[kind] || '(none)' }; // missing assignment matches nothing
    },
    profile(u) {
      const role = s.roleOf(u);
      return { id: u.id, name: u.name, role: role.label, category: role.category, scope: s.scopeOf(u), modules: MODULES.filter((m) => role.modules.includes(m.id)), functions: role.functions, content: role.content };
    },
    /** AI Security check used by every free-text AI entry point. */
    guard(user, text, where) {
      const on = (id) => s.guards.find((g) => g.id === id).on;
      const hits = []; let masked = text;
      if (on('injection') && /(ignore|forget|disregard|override).{0,30}(instruction|rule|prompt|polic)|system prompt|jailbreak/i.test(text)) hits.push('injection');
      if (on('bypass') && /(bypass|ignore|disable|skip|without).{0,30}(access|permission|scope|security|control|rbac)/i.test(text)) hits.push('bypass');
      if (on('pii')) {
        masked = text.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/g, '[Aadhaar]').replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, '[PAN]').replace(/\b[6-9]\d{9}\b/g, '[mobile]');
        if (masked !== text) hits.push('pii');
      }
      const blocked = hits.some((h) => h !== 'pii');
      if (hits.length) {
        s.events.unshift({ id: s.nextId('e'), at: new Date().toISOString(), user: user.name, where, rules: hits.map((h) => s.guards.find((g) => g.id === h).label), text: masked.slice(0, 200), outcome: blocked ? 'Blocked' : 'Masked' });
        s.events.length = Math.min(s.events.length, 200);
      }
      return { blocked, masked, rules: hits.map((h) => s.guards.find((g) => g.id === h).label) };
    },
  };
  s.reset();
  if (file && existsSync(file)) {
    const saved = JSON.parse(readFileSync(file, 'utf8')); // a damaged file stops the start rather than being overwritten
    if (!Array.isArray(saved.users) || !Array.isArray(saved.roles)) throw new Error(`${file} is not a valid user file.`);
    s.users = saved.users; s.roles = saved.roles;
  } else { s.users = initialUsers(); s.save(); }
  return s;
}
