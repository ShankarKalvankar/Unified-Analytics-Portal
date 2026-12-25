// PostgreSQL storage. The portal works from memory; every change is written to the database before the reply is sent.
// One portal process per database.
import pg from 'pg';
import { createStore } from './store.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (position int, id text PRIMARY KEY, name text NOT NULL, role text NOT NULL, active boolean NOT NULL,
  branch text, tpa text, all_data boolean, username text UNIQUE, password_hash text);
CREATE TABLE IF NOT EXISTS roles (position int, id text PRIMARY KEY, label text NOT NULL, scope text NOT NULL,
  modules text[] NOT NULL, functions text[] NOT NULL, content text[] NOT NULL);
CREATE TABLE IF NOT EXISTS requests (position int, id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token_hash text PRIMARY KEY, user_id text NOT NULL, expires timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS audit (seq bigserial, id text NOT NULL, at timestamptz NOT NULL, user_name text NOT NULL, role text NOT NULL,
  action text NOT NULL, detail text, outcome text NOT NULL, PRIMARY KEY (id, at));
CREATE TABLE IF NOT EXISTS agent_runs (position int, id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS models (position int, id text PRIMARY KEY, data jsonb NOT NULL);`;

/** How each list in memory maps to its table. */
const documents = { columns: ['position', 'id', 'data'], row: (x, i) => [i, x.id, JSON.stringify(x)] };
const TABLES = {
  users: { columns: ['position', 'id', 'name', 'role', 'active', 'branch', 'tpa', 'all_data', 'username', 'password_hash'],
    row: (u, i) => [i, u.id, u.name, u.role, u.active, u.branch ?? null, u.tpa ?? null, u.allData ?? null, u.username ?? null, u.password ?? null] },
  roles: { columns: ['position', 'id', 'label', 'scope', 'modules', 'functions', 'content'],
    row: (r, i) => [i, r.id, r.label, r.scope, r.modules, r.functions, r.content] },
  requests: documents,
  sessions: { columns: ['token_hash', 'user_id', 'expires'], row: ([key, s]) => [key, s.userId, new Date(s.expires).toISOString()] },
  agent_runs: documents,
  models: documents,
};
const lists = (s) => ({ users: s.users, roles: s.roles, requests: s.requests, sessions: s.sessions.entries(), agent_runs: s.runs, models: s.models });
const insert = (table, columns) => `INSERT INTO ${table} (${columns.join()}) VALUES (${columns.map((_, i) => `$${i + 1}`).join()})`;

async function load(pool, s) {
  const rows = async (sql) => (await pool.query(sql)).rows;
  const data = async (table) => (await rows(`SELECT data FROM ${table} ORDER BY position`)).map((r) => r.data);
  s.users = (await rows('SELECT * FROM users ORDER BY position')).map(({ position, all_data, password_hash, ...u }) =>
    Object.fromEntries(Object.entries({ ...u, allData: all_data, password: password_hash }).filter(([, v]) => v !== null)));
  s.roles = (await rows('SELECT * FROM roles ORDER BY position')).map(({ position, ...r }) => r);
  s.requests = await data('requests');
  s.runs = await data('agent_runs');
  s.models = await data('models');
  for (const x of await rows('SELECT * FROM sessions WHERE expires > now()')) s.sessions.restore(x.token_hash, { userId: x.user_id, expires: x.expires.getTime() });
  s.audit = (await rows('SELECT * FROM audit ORDER BY seq DESC LIMIT 500')).map((a) =>
    ({ id: a.id, at: a.at.toISOString(), user: a.user_name, role: a.role, action: a.action, detail: a.detail, outcome: a.outcome }));
  // New ids carry on from the highest one used before.
  const last = await rows(`SELECT max(substring(id FROM '^[aRm]([0-9]+)$')::int) AS n FROM
    (SELECT id FROM audit UNION ALL SELECT id FROM agent_runs UNION ALL SELECT id FROM models) x`);
  s.seq = Math.max(s.seq, last[0].n || 0);
}

/**
 * Opens the store kept in PostgreSQL. An empty database is filled from importFile (the JSON user file) if it exists,
 * otherwise with the starting accounts.
 */
export async function openStore(url, importFile) {
  const pool = new pg.Pool({ connectionString: url });
  pool.on('error', (err) => console.error(`Database connection lost: ${err.message}`));
  await pool.query(SCHEMA);
  const empty = !(await pool.query('SELECT 1 FROM users LIMIT 1')).rowCount;
  const s = createStore(empty ? importFile : undefined);
  s.save = () => {}; // the JSON file is no longer written
  if (!empty) await load(pool, s);

  const saved = {}, logged = new Set(empty ? [] : s.audit);
  async function write(rows, entries) {
    const changed = Object.keys(rows).filter((t) => JSON.stringify(rows[t]) !== saved[t]);
    if (!changed.length && !entries.length) return;
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      for (const t of changed) {
        await db.query(`DELETE FROM ${t}`);
        for (const row of rows[t]) await db.query(insert(t, TABLES[t].columns), row);
      }
      // The audit trail is only ever added to.
      for (const a of entries) await db.query(insert('audit', ['id', 'at', 'user_name', 'role', 'action', 'detail', 'outcome']), [a.id, a.at, a.user, a.role, a.action, a.detail, a.outcome]);
      await db.query('COMMIT');
    } catch (err) {
      await db.query('ROLLBACK').catch(() => {});
      throw err;
    } finally { db.release(); }
    for (const t of changed) saved[t] = JSON.stringify(rows[t]);
    for (const a of entries) logged.add(a);
  }
  let queue = Promise.resolve();
  /** Writes whatever has changed. Calls run one after another, so an older state never overwrites a newer one. */
  s.flush = () => {
    const current = lists(s);
    const rows = Object.fromEntries(Object.entries(TABLES).map(([t, { row }]) => [t, current[t].map(row)]));
    const audit = [...s.audit].reverse();
    const run = queue.then(() => write(rows, audit.filter((a) => !logged.has(a))));
    queue = run.catch(() => {});
    return run;
  };
  s.close = async () => { await queue; await pool.end(); };
  await s.flush();
  return s;
}
