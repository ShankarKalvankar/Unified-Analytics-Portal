import express from 'express';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { hash, verify, readCredentials, readUsername } from './auth.js';
import { newSecret, matchStep, setupDetails } from './mfa.js';
import { createStore, MODULES, FUNCTIONS, CONTENT } from './store.js';
import { table, rows, MEASURES, DIMENSIONS, PREP_OPTIONS, QueryError, isOpen, canMeasure, canGroup } from './engine.js';
import { REPORTS, DASHBOARDS, runReport, runDashboard, search360, view360 } from './content.js';
import { ask } from './nlq.js';
import { AGENTS, FEATURES, runAgent, train } from './ai.js';

const SESSION_MS = 8 * 3600 * 1000, LOCK_MS = 5 * 60 * 1000, MAX_FAILURES = 5;
const text = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/** Without a dataFile, accounts live in memory only (used by the tests). now is the clock for authenticator codes. */
export function createApp({ dataFile, now = Date.now } = {}) {
  const app = express(), store = createStore(dataFile);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '50kb' }));
  app.use('/api', (req, res, next) => { req.body ??= {}; res.set('Cache-Control', 'no-store'); next(); });

  // ---- Sign-in: username and password, then an authenticator app code (a live system would use AD / SSO / ZTNA) ----
  const mfaKey = (u) => `mfa:${u.id}`, mfaLocked = (u) => store.failures.get(mfaKey(u))?.until > Date.now();
  const MFA_LOCK = 'Too many wrong codes. Wait 5 minutes, or ask your administrator to reset your MFA.';
  const startSession = (user, how) => {
    const token = randomBytes(24).toString('hex');
    store.sessions.set(token, { userId: user.id, expires: Date.now() + SESSION_MS });
    store.log(user, 'Sign in', how);
    return { token, user: store.profile(user) };
  };
  const endAccess = (u, keep) => {
    for (const [k, s] of store.sessions) if (s.userId === u.id && k !== keep) store.sessions.delete(k);
    for (const [k, c] of store.challenges) if (c.userId === u.id) store.challenges.delete(k);
  };
  app.post('/api/auth/login', async (req, res) => {
    const username = text(req.body.username, 60).toLowerCase(), password = typeof req.body.password === 'string' ? req.body.password.slice(0, 128) : '';
    if (!username || !password) return res.status(400).json({ error: 'Enter your username and password.' });
    const f = store.failures.get(username);
    if (f?.until > Date.now()) return res.status(429).json({ error: 'Too many wrong attempts. Wait 5 minutes, or ask your administrator to reset your password.' });
    const user = store.users.find((u) => u.username === username), ok = await verify(password, user?.password);
    if (!ok || !user.active) {
      if (store.failures.size > 1000) store.failures.clear();
      const count = (f && !f.until ? f.count : 0) + 1;
      store.failures.set(username, count >= MAX_FAILURES ? { until: Date.now() + LOCK_MS } : { count });
      store.log(user, 'Sign in', user ? 'Wrong password or inactive account' : 'Unknown username', 'Denied');
      return res.status(401).json({ error: 'The username or password is not correct.' });
    }
    store.failures.delete(username);
    for (const [k, c] of store.challenges) if (c.expires < Date.now()) store.challenges.delete(k);
    if (user.mfaOff) return res.json(startSession(user, 'Password only (MFA off)'));
    if (mfaLocked(user)) return res.status(429).json({ error: MFA_LOCK });
    const challenge = randomBytes(24).toString('hex'), secret = user.mfa ? undefined : newSecret();
    const setup = secret && await setupDetails(secret, user.username);
    store.challenges.set(challenge, { userId: user.id, secret, expires: Date.now() + (secret ? 2 : 1) * LOCK_MS });
    res.json({ challenge, setup });
  });
  app.post('/api/auth/verify', (req, res) => {
    const c = store.challenges.get(req.body.challenge), user = c && c.expires > Date.now() && store.users.find((u) => u.id === c.userId && u.active);
    // A setup challenge is only good while the user has no app linked.
    if (!user || !!c.secret === !!user.mfa) return res.status(401).json({ error: 'This login has timed out. Enter your username and password again.' });
    if (c.secret) {
      const step = matchStep(c.secret, String(req.body.code || ''), now());
      if (step === null) return res.status(400).json({ error: 'That code is not correct. Enter the code showing in the app now, and check that the phone time is set to automatic.' });
      user.mfa = { secret: c.secret, lastStep: step };
      store.challenges.delete(req.body.challenge); store.save();
      store.log(user, 'Set up MFA', 'Authenticator app linked');
      return res.json(startSession(user, 'Password and authenticator app'));
    }
    if (mfaLocked(user)) return res.status(429).json({ error: MFA_LOCK });
    const step = matchStep(user.mfa.secret, String(req.body.code || ''), now(), user.mfa.lastStep);
    if (step === null) {
      const f = store.failures.get(mfaKey(user)), count = (f && !f.until ? f.count : 0) + 1;
      store.failures.set(mfaKey(user), count >= MAX_FAILURES ? { until: Date.now() + LOCK_MS } : { count });
      store.log(user, 'Sign in', 'Wrong MFA code', 'Denied');
      return res.status(400).json({ error: 'That code is not correct or was already used. Wait for the next code in the app.' });
    }
    user.mfa.lastStep = step; store.failures.delete(mfaKey(user)); store.challenges.delete(req.body.challenge); store.save();
    res.json(startSession(user, 'Password and authenticator app'));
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
    store.traffic[m.source] = (store.traffic[m.source] || 0) + 1;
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
  app.get('/api/home', (req, res) => {
    const has = (a) => req.role.content.includes(a), { c, p } = rows({}, req.scope);
    const ids = [...(has('business') ? ['premium', 'lossRatio'] : []), ...(has('claims') ? ['openClaims', 'settleDays'] : []), ...(has('fraud') ? ['fraudAlerts'] : [])].slice(0, 4);
    res.json({
      kpis: ids.map((m) => ({ label: MEASURES[m].label, unit: MEASURES[m].unit, value: MEASURES[m].fn(c, p) })),
      oldest: has('claims') ? c.filter(isOpen).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5).map(({ id, date, lob, branch, status, amount }) => ({ id, date, lob, branch, status, amount })) : [],
    });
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
    const g = store.guard(req.user, q, 'Natural Language Query');
    store.log(req.user, 'Ask NLQ', g.masked, g.blocked ? 'Blocked' : 'Allowed');
    if (g.blocked) return res.json({ understood: false, denied: true, answer: `AI Security stopped this request (${g.rules.join(', ')}).` });
    res.json(ask(g.masked, req.scope, req.role.content));
  });
  const measuresFor = (req) => Object.entries(MEASURES).filter(([id]) => canMeasure(req.role.content, id));
  app.get('/api/vda/workbench', need('analytics'), (req, res) => res.json({
    measures: measuresFor(req).map(([id, m]) => ({ id, label: m.label })), dimensions: Object.entries(DIMENSIONS).filter(([id]) => canGroup(req.role.content, id)).map(([id, d]) => ({ id, label: d.label, values: d.values })),
    prep: PREP_OPTIONS,
  }));
  app.post('/api/vda/workbench/query', need('analytics'), (req, res) => {
    const { by, measure, filters, prep } = req.body;
    if (!measuresFor(req).some(([id]) => id === measure)) throw new QueryError('Choose a measure available to your role.');
    if (!canGroup(req.role.content, by) || filters?.tpa && !canGroup(req.role.content, 'tpa')) throw new QueryError('Your role does not include TPA data.');
    const out = table({ by, measures: [measure], filters: filters && typeof filters === 'object' ? filters : {}, prep }, req.scope);
    store.log(req.user, 'Run analysis', `${MEASURES[measure].label} by ${DIMENSIONS[by].label}`);
    res.json(out);
  });

  // ---- AI platform ----
  const publicRun = ({ userId, ...r }) => r;
  app.get('/api/ai/agents', need('agents'), (req, res) => res.json({ agents: AGENTS.filter((a) => req.role.content.includes(a.needs)), runs: store.runs.filter((r) => r.userId === req.user.id).map(publicRun) }));
  app.post('/api/ai/agents/:id/run', need('agents'), (req, res) => {
    const a = AGENTS.find((x) => x.id === req.params.id);
    if (!a || !req.role.content.includes(a.needs)) return deny(req, res, `Agent: ${a?.label || 'unknown'}`);
    const out = runAgent(a.id, req.scope, can(req, 'personal'));
    const run = { id: store.nextId('R'), userId: req.user.id, agent: a.label, at: new Date().toISOString(), state: out.action ? 'Waiting for approval' : 'Complete', ...out };
    store.runs.unshift(run); store.runs.length = Math.min(store.runs.length, 100);
    store.log(req.user, 'Run agent', a.label); res.json(publicRun(run));
  });
  app.post('/api/ai/runs/:id/decision', need('agents'), needFn('approve'), (req, res) => {
    const run = store.runs.find((r) => r.id === req.params.id && r.userId === req.user.id);
    if (!run) return res.status(404).json({ error: 'Run not found.' });
    if (run.state !== 'Waiting for approval') return res.status(409).json({ error: 'This run has already been decided.' });
    run.state = req.body.approve === true ? 'Approved' : 'Rejected';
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
  app.get('/api/ai/security', need('aisecurity'), (req, res) => res.json({ guards: store.guards, events: store.events }));
  app.patch('/api/ai/security/guards/:id', need('aisecurity'), (req, res) => {
    const g = store.guards.find((x) => x.id === req.params.id);
    if (!g || typeof req.body.on !== 'boolean') return res.status(400).json({ error: 'Invalid guardrail change.' });
    g.on = req.body.on; store.log(req.user, `Turn ${g.on ? 'on' : 'off'} guardrail`, g.label); res.json(store.guards);
  });
  app.post('/api/ai/security/test', need('aisecurity'), (req, res) => {
    const t = text(req.body.text); if (!t) throw new QueryError('Type some text to test.');
    res.json({ ...store.guard(req.user, t, 'Guardrail test'), events: store.events });
  });

  // ---- User & Access Management ----
  const adminState = () => ({ users: store.users.map(({ password, mfa, mfaOff, ...u }) => ({ ...u, hasLogin: !!password, mfa: { on: !mfaOff, linked: !!mfa } })), roles: store.roles, modules: MODULES, functions: FUNCTIONS, content: CONTENT, branches: DIMENSIONS.branch.values, tpas: DIMENSIONS.tpa.values, audit: store.audit });
  const place = (role, b) => {
    const list = role.scope === 'branch' ? DIMENSIONS.branch.values : role.scope === 'tpa' ? DIMENSIONS.tpa.values : null;
    if (list && !list.includes(b.place)) throw new QueryError(`${role.label} needs a ${role.scope === 'tpa' ? 'TPA' : 'branch'}.`);
    return { branch: undefined, tpa: undefined, ...(list && { [role.scope]: b.place }) };
  };
  app.get('/api/admin', need('access'), (req, res) => res.json(adminState()));
  const freeUsername = (username, id) => { if (store.users.some((u) => u.username === username && u.id !== id)) throw new QueryError(`The username "${username}" is already in use.`); };
  app.post('/api/admin/users', need('access'), async (req, res) => {
    const role = store.roles.find((r) => r.id === req.body.role), name = text(req.body.name, 60);
    if (!name || !role) throw new QueryError('Enter a name and choose a role.');
    const where = place(role, req.body), { username, password } = readCredentials(req.body), hashed = await hash(password);
    freeUsername(username);
    store.users.push({ id: `u${randomBytes(5).toString('hex')}`, name, role: role.id, active: true, ...where, username, password: hashed });
    store.save(); store.log(req.user, 'Add user', `${name} (${username}): ${role.label}`); res.json(adminState());
  });
  /** Turn MFA on or off for a user, or unlink a lost phone so the user links a new one at the next login. */
  app.post('/api/admin/users/:id/mfa', need('access'), (req, res) => {
    const u = store.users.find((x) => x.id === req.params.id), { on, reset } = req.body;
    if (!u) return res.status(404).json({ error: 'User not found.' });
    if (reset === true) { delete u.mfa; store.failures.delete(mfaKey(u)); store.log(req.user, 'Reset MFA', u.name); }
    else if (typeof on === 'boolean') { u.mfaOff = !on; store.log(req.user, on ? 'Turn on MFA' : 'Turn off MFA', u.name); }
    else throw new QueryError('Invalid MFA change.');
    if (reset === true || on) endAccess(u, req.token);
    store.save(); res.json(adminState());
  });
  app.patch('/api/admin/users/:id', need('access'), async (req, res) => {
    const u = store.users.find((x) => x.id === req.params.id);
    if (!u) return res.status(404).json({ error: 'User not found.' });
    const b = req.body, own = u.id === req.user.id;
    if (own && (typeof b.active === 'boolean' || b.role)) throw new QueryError('You cannot change your own access.');
    // Check everything first, so a refused edit changes nothing. Hash before the checks, as it is the only wait.
    const next = {}, first = !u.password, password = 'password' in b ? await hash(readCredentials({ username: u.username, ...b }).password) : undefined;
    if ('name' in b) { next.name = text(b.name, 60); if (!next.name) throw new QueryError('Enter a name.'); }
    if ('username' in b) {
      if (!u.password && !password) throw new QueryError('Enter a password too, so this user can log in.');
      next.username = readUsername(b); freeUsername(next.username, u.id);
    }
    const role = b.role && store.roles.find((r) => r.id === b.role);
    if (b.role && !role) throw new QueryError('Unknown role.');
    if (role) Object.assign(next, { role: role.id }, place(role, b));
    const changed = (k) => k in next && next[k] !== u[k], old = u.name;
    if (changed('name')) store.log(req.user, 'Edit user', `Name: ${old} to ${next.name}`);
    if (changed('username') && !first) { store.failures.delete(u.username); store.log(req.user, 'Edit user', `${next.name || old}: username ${u.username} to ${next.username}`); }
    if (['role', 'branch', 'tpa'].some(changed)) store.log(req.user, 'Change role', `${next.name || old}: ${role.label}${b.place && (next.branch || next.tpa) ? `, ${b.place}` : ''}`);
    Object.assign(u, next);
    if (password) { u.password = password; store.failures.delete(u.username); endAccess(u, req.token); store.log(req.user, first ? 'Create credentials' : 'Reset password', `${u.name} (${u.username})`); }
    if (typeof b.active === 'boolean') { u.active = b.active; store.log(req.user, u.active ? 'Activate user' : 'Deactivate user', u.name); }
    store.save(); res.json(adminState());
  });
  app.delete('/api/admin/users/:id', need('access'), (req, res) => {
    const u = store.users.find((x) => x.id === req.params.id);
    if (!u) return res.status(404).json({ error: 'User not found.' });
    if (u.id === req.user.id) throw new QueryError('You cannot delete your own account.');
    endAccess(u); store.failures.delete(u.username); store.failures.delete(mfaKey(u));
    store.users.splice(store.users.indexOf(u), 1);
    store.save(); store.log(req.user, 'Delete user', u.username ? `${u.name} (${u.username})` : u.name); res.json(adminState());
  });
  app.patch('/api/admin/roles/:id', need('access'), (req, res) => {
    const role = store.roles.find((r) => r.id === req.params.id), { kind, item, on } = req.body;
    const list = { modules: MODULES, functions: FUNCTIONS, content: CONTENT }[kind], x = list?.find((m) => m.id === item);
    if (!role || !x || typeof on !== 'boolean') throw new QueryError('Invalid role change.');
    if (role.id === req.role.id && item === 'access' && !on) throw new QueryError('You cannot remove access management from your own role.');
    role[kind] = on ? [...new Set([...role[kind], item])] : role[kind].filter((m) => m !== item);
    store.save(); store.log(req.user, on ? 'Grant permission' : 'Remove permission', `${role.label}: ${x.label}`); res.json(adminState());
  });
  app.post('/api/admin/reset', need('access'), (req, res) => { store.reset(); store.save(); store.log(req.user, 'Reset demo', 'Activity cleared and default permissions restored'); res.json(adminState()); });
  app.get('/api/solution', need('solution'), (req, res) => res.json({ traffic: store.traffic }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use(express.static(fileURLToPath(new URL('../client/dist', import.meta.url))));
  app.use((err, req, res, next) => {
    if (err instanceof QueryError) return res.status(400).json({ error: err.message });
    if (err.status && err.status < 500) return res.status(err.status).json({ error: 'The request could not be read.' });
    console.error(err); res.status(500).json({ error: 'Something went wrong on the server.' });
  });
  return app;
}
