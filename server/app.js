import express from 'express';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { hash, verify, readCredentials, readUsername } from './auth.js';
import { createStore, MODULES, FUNCTIONS, CONTENT, WAITING } from './store.js';
import { DIMENSIONS, QueryError } from './engine.js';
import { REPORTS, DASHBOARDS, runReport, runDashboard, search360, view360 } from './content.js';
import { ask } from './nlq.js';
import { AGENTS, FEATURES, runAgent, train } from './ai.js';

const ALL_DATA = 'All data';
const SESSION_MS = 8 * 3600 * 1000, LOCK_MS = 5 * 60 * 1000, MAX_FAILURES = 5;
const text = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/** Pass a store (database), or a dataFile. Without either, accounts live in memory only (used by the tests). */
export function createApp({ dataFile, store = createStore(dataFile) } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '50kb' }));
  app.use('/api', (req, res, next) => { req.body ??= {}; res.set('Cache-Control', 'no-store'); next(); });
  // With a database, a reply is held back until the changes behind it are saved.
  if (store.flush) app.use('/api', (req, res, next) => {
    const send = res.send.bind(res);
    res.send = (body) => {
      res.send = send;
      store.flush().then(() => send(body), (err) => {
        console.error(`Could not save to the database: ${err.message}`);
        res.status(500).type('json');
        send(JSON.stringify({ error: 'The change could not be saved. Please try again.' }));
      });
      return res;
    };
    next();
  });

  // ---- Sign-in: username and password (a live system would use AD / SSO / ZTNA and MFA) ----
  const startSession = (user) => {
    const token = randomBytes(24).toString('hex');
    store.sessions.set(token, { userId: user.id, expires: Date.now() + SESSION_MS });
    store.log(user, 'Sign in', '');
    return { token, user: store.profile(user) };
  };
  const endAccess = (u, keep) => store.sessions.endAll(u.id, keep);
  app.post('/api/auth/login', async (req, res) => {
    const username = text(req.body.username, 60).toLowerCase(), password = typeof req.body.password === 'string' ? req.body.password.slice(0, 128) : '';
    if (!username || !password) return res.status(400).json({ error: 'Enter your username and password.' });
    const f = store.failures.get(username);
    if (f?.until > Date.now()) return res.status(429).json({ error: 'Too many wrong attempts. Wait 5 minutes, or ask your administrator to reset your password.' });
    const user = store.users.find((u) => u.username === username), ok = await verify(password, user?.password);
    if (ok && !user.active) {
      store.log(user, 'Sign in', 'Suspended account', 'Denied');
      return res.status(403).json({ error: 'Your account is suspended. Please contact your administrator.' });
    }
    if (!ok) {
      if (store.failures.size > 1000) store.failures.clear();
      const count = (f && !f.until ? f.count : 0) + 1;
      store.failures.set(username, count >= MAX_FAILURES ? { until: Date.now() + LOCK_MS } : { count });
      store.log(user, 'Sign in', user ? 'Wrong password' : 'Unknown username', 'Denied');
      return res.status(401).json({ error: 'The username or password is not correct.' });
    }
    store.failures.delete(username);
    res.json(startSession(user));
  });

  // ---- Simulated API gateway: authenticate, authorise, route, log ----
  app.use('/api', (req, res, next) => {
    const token = (req.get('authorization') || '').replace(/^Bearer /, ''), session = store.sessions.get(token);
    const user = session && session.expires > Date.now() && store.users.find((u) => u.id === session.userId && u.active);
    if (!user) { store.sessions.delete(token); return res.status(401).json({ error: 'Your session has ended. Please sign in again.' }); }
    Object.assign(req, { token, user, role: store.roleOf(user), scope: store.scopeOf(user) });
    next();
  });
  const can = (req, fn) => req.role.functions.includes(fn);
  const deny = (req, res, what) => { store.log(req.user, 'Access attempt', what, 'Denied'); return res.status(403).json({ error: 'Your role does not have access to this.' }); };
  const need = (id) => (req, res, next) => {
    const m = MODULES.find((x) => x.id === id);
    if (!req.role.modules.includes(id)) return deny(req, res, m.label);
    next();
  };
  const needFn = (id) => (req, res, next) => (can(req, id) ? next() : deny(req, res, FUNCTIONS.find((f) => f.id === id).label));
  const pickFilters = (q) => Object.fromEntries(['region', 'branch', 'lob'].filter((k) => typeof q[k] === 'string' && q[k]).map((k) => [k, q[k]]));

  app.post('/api/auth/logout', (req, res) => { store.sessions.delete(req.token); store.log(req.user, 'Sign out', ''); res.json({ ok: true }); });
  app.get('/api/me', (req, res) => res.json(store.profile(req.user)));
  app.get('/api/check/:module', (req, res) => {
    const m = MODULES.find((x) => x.id === req.params.module);
    if (!m) return res.status(404).json({ error: 'Page not found.' });
    if (!req.role.modules.includes(m.id)) return deny(req, res, m.label);
    res.json({ ok: true });
  });

  // ---- VDA ----
  const mayRead = (req, x) => x && req.role.content.includes(x.area);
  app.get('/api/vda/reports', need('reports'), (req, res) => res.json(REPORTS.filter((x) => mayRead(req, x)).map(({ id, area, name, frequency }) => ({ id, area, name, frequency }))));
  app.get('/api/vda/reports/:id', need('reports'), (req, res) => {
    const rep = REPORTS.find((x) => x.id === req.params.id);
    if (!mayRead(req, rep)) return deny(req, res, `Report: ${rep?.name || 'unknown'}`);
    const out = runReport(rep, pickFilters(req.query), req.scope, can(req, 'personal'));
    store.log(req.user, 'View report', rep.name);
    res.json({ name: rep.name, ...out });
  });
  app.get('/api/vda/reports/:id/export', need('reports'), needFn('export'), (req, res) => {
    const rep = REPORTS.find((x) => x.id === req.params.id);
    if (!mayRead(req, rep)) return deny(req, res, `Report: ${rep?.name || 'unknown'}`);
    const { columns, rows: list } = runReport(rep, pickFilters(req.query), req.scope, can(req, 'personal'));
    const cell = (v) => `"${String(typeof v === 'number' ? Math.round(v * 100) / 100 : v ?? '').replace(/"/g, '""')}"`;
    store.log(req.user, 'Export report', rep.name);
    res.type('text/csv').send('\ufeff' + [columns.map((c) => cell(c.label)), ...list.map((r) => columns.map((c) => cell(r[c.key])))].map((r) => r.join(',')).join('\r\n'));
  });
  app.get('/api/vda/dashboards', need('dashboards'), (req, res) => res.json(DASHBOARDS.filter((x) => mayRead(req, x))));
  app.get('/api/vda/dashboards/:id', need('dashboards'), (req, res) => {
    const d = DASHBOARDS.find((x) => x.id === req.params.id && !x.id.endsWith('360'));
    if (!mayRead(req, d)) return deny(req, res, `Dashboard: ${d?.name || 'unknown'}`);
    const out = runDashboard(d.id, pickFilters(req.query), req.scope);
    store.log(req.user, 'View dashboard', d.name);
    res.json(out);
  });
  const need360 = (req, res, next) => (!['customer', 'agent'].includes(req.params.kind) ? res.status(404).json({ error: 'Not found.' }) : !req.role.content.includes('customer') || req.scope.tpa ? deny(req, res, 'Customer & Agent 360') : next());
  app.get('/api/vda/360/:kind', need('dashboards'), need360, (req, res) => res.json(search360(req.params.kind, req.query.q, req.scope, can(req, 'personal'))));
  app.get('/api/vda/360/:kind/:id', need('dashboards'), need360, (req, res) => {
    const v = view360(req.params.kind, req.params.id, req.scope, can(req, 'personal'));
    if (!v) return res.status(404).json({ error: 'No record found within your data scope.' });
    store.log(req.user, `View ${req.params.kind} 360`, v.id);
    res.json(v);
  });
  app.post('/api/vda/nlq', need('nlq'), (req, res) => {
    const q = text(req.body.question);
    if (!q) throw new QueryError('Type a question first.');
    const g = store.guard(q);
    store.log(req.user, 'Ask Copilot', g.masked, g.blocked ? 'Blocked' : 'Allowed');
    if (g.blocked) return res.json({ understood: false, denied: true, answer: `This request was stopped for security reasons (${g.rules.join(', ')}).` });
    res.json(ask(g.masked, req.scope, req.role.content));
  });

  // ---- AI platform ----
  const publicRun = ({ userId, ...r }) => r;
  app.get('/api/ai/agents', need('agents'), (req, res) => res.json({ agents: AGENTS.filter((a) => req.role.content.includes(a.needs)), runs: store.runs.filter((r) => r.userId === req.user.id).map(publicRun) }));
  app.post('/api/ai/agents/:id/run', need('agents'), (req, res) => {
    const a = AGENTS.find((x) => x.id === req.params.id);
    if (!a || !req.role.content.includes(a.needs)) return deny(req, res, `Agent: ${a?.label || 'unknown'}`);
    const out = runAgent(a.id, req.scope, can(req, 'personal'));
    const run = { id: store.nextId('R'), userId: req.user.id, by: req.user.name, agent: a.label, at: new Date().toISOString(), state: out.action ? WAITING : 'Complete', ...out };
    store.runs.unshift(run); store.runs.length = Math.min(store.runs.length, 100);
    store.log(req.user, 'Run agent', a.label); res.json(publicRun(run));
  });
  app.post('/api/ai/runs/:id/decision', need('agents'), needFn('approve'), (req, res) => {
    const run = store.runs.find((r) => r.id === req.params.id && (r.userId === req.user.id || req.role.id === 'super'));
    if (!run) return res.status(404).json({ error: 'Run not found.' });
    if (run.state !== WAITING) return res.status(409).json({ error: 'This run has already been decided.' });
    run.state = req.body.approve === true ? 'Approved' : 'Rejected';
    run.decidedBy = req.user.name;
    store.log(req.user, `${run.state} agent action`, `${run.agent}: ${run.action}`); res.json(publicRun(run));
  });
  app.get('/api/ai/workbench', need('aiworkbench'), (req, res) => res.json({ models: store.models, features: FEATURES.map(({ id, label }) => ({ id, label })) }));
  app.post('/api/ai/workbench/train', need('aiworkbench'), (req, res) => {
    const out = train(req.body.features, req.body.threshold), scope = Object.entries(req.scope);
    // Claim-level results only for roles with fraud data, and only within the user's own scope.
    out.cases = req.role.content.includes('fraud') ? out.cases.filter((c) => scope.every(([k, v]) => c[k] === v)).map(({ tpa, ...c }) => c) : null;
    store.log(req.user, 'Train model', `Test AUC ${out.auc.toFixed(3)}`); res.json(out);
  });
  app.post('/api/ai/workbench/models', need('aiworkbench'), (req, res) => {
    const name = text(req.body.name, 60);
    if (!name) throw new QueryError('Give the model a name.');
    const out = train(req.body.features, req.body.threshold); // metric always computed here, never taken from the browser
    store.models.push({ id: store.nextId('m'), name, type: 'Fraud analytics', version: '0.1', stage: 'Draft', auc: out.auc, by: req.user.name });
    store.log(req.user, 'Register model', name); res.json(store.models);
  });

  // ---- User & Access Management ----
  const adminState = () => ({ users: store.users.map(({ password, ...u }) => ({ ...u, hasLogin: !!password })), roles: store.roles, modules: MODULES.filter((m) => m.id !== 'approvals'), functions: FUNCTIONS, content: CONTENT, waiting: store.requests.filter((r) => r.status === WAITING && r.userId).map((r) => r.userId), audit: store.audit });
  /** The screens do not ask for a data scope: a user keeps the one they have, and a new Data User sees all data. */
  const place = (role, b, u) => {
    if (b.place === undefined && u?.role === role.id) return {};
    const none = { branch: null, tpa: null, allData: null };
    if (role.scope !== 'pick') return none;
    if (b.place === undefined || b.place === ALL_DATA) return { ...none, allData: true };
    const kind = ['branch', 'tpa'].find((k) => DIMENSIONS[k].values.includes(b.place));
    if (!kind) throw new QueryError(`${role.label} needs a data scope.`);
    return { ...none, [kind]: b.place };
  };
  app.get('/api/admin', need('access'), (req, res) => res.json(adminState()));
  const roleLabel = (id) => store.roles.find((r) => r.id === id)?.label;
  const freeUsername = (username, userId, requestId) => {
    if (store.users.some((u) => u.username === username && u.id !== userId)) throw new QueryError(`The username "${username}" is already in use.`);
    if (store.requests.some((r) => r.status === WAITING && r.next?.username === username && r.id !== requestId && (!userId || r.userId !== userId))) throw new QueryError(`The username "${username}" is already in a request waiting for approval.`);
  };
  /** Things may have changed since a request was made, so this runs again when it is approved. Returns the user to change. */
  const checkChange = ({ kind, userId, next }, requestId) => {
    const u = store.users.find((x) => x.id === userId);
    if (kind !== 'Add user' && !u) throw new QueryError('This user no longer exists.');
    if (next?.username) freeUsername(next.username, userId, requestId);
    return u;
  };
  const describe = ({ kind, next }, u) => {
    if (kind === 'Delete user') return [{ label: 'Username', from: u.username || 'None' }, { label: 'Role', from: roleLabel(u.role) }];
    const show = { name: String, username: String, role: roleLabel, active: (v) => (v ? 'Active' : 'Suspended') };
    return [['name', 'Name'], ['username', 'Username'], ['role', 'Role'], ...(u ? [['active', 'Status']] : [])].filter(([k]) => k in next).map(([k, label]) => ({ label, ...(u && { from: u[k] == null ? 'None' : show[k](u[k]) }), to: show[k](next[k]) })).concat(next.password ? [{ label: 'Password', to: 'New password' }] : []);
  };
  const applyChange = (change, u, by, token) => {
    const { kind, next } = change;
    if (kind === 'Add user') { store.users.push({ id: `u${randomBytes(5).toString('hex')}`, ...next }); store.log(by, 'Add user', `${next.name} (${next.username}): ${roleLabel(next.role)}`); }
    else if (kind === 'Delete user') { endAccess(u); store.failures.delete(u.username); store.users.splice(store.users.indexOf(u), 1); store.log(by, 'Delete user', u.username ? `${u.name} (${u.username})` : u.name); }
    else {
      const name = next.name || u.name, first = !u.password;
      if (next.name) store.log(by, 'Edit user', `Name: ${u.name} to ${next.name}`);
      if (next.username && !first) { store.failures.delete(u.username); store.log(by, 'Edit user', `${name}: username ${u.username} to ${next.username}`); }
      if (['role', 'branch', 'tpa', 'allData'].some((k) => k in next)) store.log(by, 'Change role', `${name}: ${roleLabel(next.role || u.role)}`);
      Object.assign(u, next);
      if (next.password) { store.failures.delete(u.username); endAccess(u, token); store.log(by, first ? 'Create credentials' : 'Reset password', `${u.name} (${u.username})`); }
      if ('active' in next) { if (!u.active) endAccess(u); store.log(by, u.active ? 'Activate user' : 'Suspend user', u.name); }
    }
  };
  /** The super user's changes apply at once. Everyone else's become a request for the super user. */
  const submit = (req, res, change) => {
    const u = checkChange(change);
    if (req.role.id === 'super') { applyChange(change, u, req.user, req.token); store.save(); return res.json(adminState()); }
    if (u?.role === 'super') throw new QueryError('Only a super user can change this account.');
    if (u && store.requests.some((r) => r.status === WAITING && r.userId === u.id)) throw new QueryError(`A request for ${u.name} is already waiting for approval.`);
    store.requests.unshift({ id: `q${randomBytes(5).toString('hex')}`, at: new Date().toISOString(), by: req.user.name, ...change, user: u?.name || change.next.name, changes: describe(change, u), status: WAITING });
    let done = 0; store.requests = store.requests.filter((r) => r.status === WAITING || ++done <= 200);
    store.save(); store.log(req.user, 'Request approval', `${change.kind}: ${store.requests[0].user}`); res.json({ ...adminState(), sent: true });
  };
  app.post('/api/admin/users', need('access'), async (req, res) => {
    const role = store.roles.find((r) => r.id === req.body.role), name = text(req.body.name, 60);
    if (!name || !role) throw new QueryError('Enter a name and choose a role.');
    const where = place(role, req.body), { username, password } = readCredentials(req.body);
    submit(req, res, { kind: 'Add user', next: { name, role: role.id, active: true, ...where, username, password: await hash(password) } });
  });
  app.patch('/api/admin/users/:id', need('access'), async (req, res) => {
    const find = () => store.users.find((x) => x.id === req.params.id), b = req.body;
    if (!find()) return res.status(404).json({ error: 'User not found.' });
    // Check everything first, so a refused edit changes nothing. Hash before the checks, as it is the only wait.
    const password = 'password' in b ? await hash(readCredentials({ username: find().username, ...b }).password) : undefined, u = find(), next = {};
    if (!u) return res.status(404).json({ error: 'User not found.' });
    if ('name' in b) { next.name = text(b.name, 60); if (!next.name) throw new QueryError('Enter a name.'); }
    if ('username' in b) {
      if (!u.password && !password) throw new QueryError('Enter a password too, so this user can log in.');
      next.username = readUsername(b);
    }
    const role = b.role && store.roles.find((r) => r.id === b.role);
    if (b.role && !role) throw new QueryError('Unknown role.');
    if (role) Object.assign(next, { role: role.id }, place(role, b, u));
    if (typeof b.active === 'boolean') next.active = b.active;
    for (const k of Object.keys(next)) if ((next[k] ?? null) === (u[k] ?? null)) delete next[k];
    if (u.id === req.user.id && ('active' in next || 'role' in next)) throw new QueryError('You cannot change your own access.');
    if (password) next.password = password;
    if (!Object.keys(next).length) throw new QueryError('Nothing has been changed yet.');
    const onlyStatus = Object.keys(next).join() === 'active';
    submit(req, res, { kind: !onlyStatus ? 'Modify user' : next.active ? 'Activate user' : 'Suspend user', userId: u.id, next });
  });
  app.delete('/api/admin/users/:id', need('access'), (req, res) => {
    if (!store.users.some((x) => x.id === req.params.id)) return res.status(404).json({ error: 'User not found.' });
    if (req.params.id === req.user.id) throw new QueryError('You cannot delete your own account.');
    submit(req, res, { kind: 'Delete user', userId: req.params.id });
  });

  // ---- Approval requests: the administrator asks, the super user decides ----
  const approvals = () => ({ requests: store.requests.map(({ next, userId, ...r }) => r), runs: store.runs.filter((r) => r.action).map(({ id, at, by, agent, action, summary, state, decidedBy }) => ({ id, at, by, agent, action, summary, decidedBy, status: state })) });
  app.get('/api/approvals', need('approvals'), (req, res) => res.json(approvals()));
  app.post('/api/approvals/:id', need('approvals'), (req, res) => {
    if (req.role.id !== 'super') return deny(req, res, 'Approve a user request');
    const r = store.requests.find((x) => x.id === req.params.id);
    if (!r) return res.status(404).json({ error: 'Request not found.' });
    if (r.status !== WAITING) return res.status(409).json({ error: 'This request has already been decided.' });
    if (typeof req.body.approve !== 'boolean') throw new QueryError('Choose approve or reject.');
    const u = req.body.approve && checkChange(r, r.id);
    store.log(req.user, `${req.body.approve ? 'Approve' : 'Reject'} request`, `${r.kind}: ${r.user}, asked by ${r.by}`);
    if (req.body.approve) applyChange(r, u, req.user, req.token);
    delete r.next; // the password hash is no longer needed here
    Object.assign(r, { status: req.body.approve ? 'Complete' : 'Rejected', decidedBy: req.user.name, decidedAt: new Date().toISOString() });
    store.save(); res.json(approvals());
  });
  app.patch('/api/admin/roles/:id', need('access'), (req, res) => {
    const role = store.roles.find((r) => r.id === req.params.id), { kind, item, on } = req.body;
    const list = { modules: MODULES, functions: FUNCTIONS, content: CONTENT }[kind], x = list?.find((m) => m.id === item);
    if (role?.id === 'super') throw new QueryError('The Super User always has full access.');
    if (!role || !x || item === 'approvals' || typeof on !== 'boolean') throw new QueryError('Invalid role change.');
    if (role.id === req.role.id && item === 'access' && !on) throw new QueryError('You cannot remove access management from your own role.');
    role[kind] = on ? [...new Set([...role[kind], item])] : role[kind].filter((m) => m !== item);
    store.save(); store.log(req.user, on ? 'Grant permission' : 'Remove permission', `${role.label}: ${x.label}`); res.json(adminState());
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use(express.static(fileURLToPath(new URL('../client/dist', import.meta.url))));
  app.use((err, req, res, next) => {
    if (err instanceof QueryError) return res.status(400).json({ error: err.message });
    if (err.status && err.status < 500) return res.status(err.status).json({ error: 'The request could not be read.' });
    console.error(err); res.status(500).json({ error: 'Something went wrong on the server.' });
  });
  return app;
}
