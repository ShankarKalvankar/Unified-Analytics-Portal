// Needs an empty, disposable database: its tables are dropped. Skipped unless TEST_DATABASE_URL is set.
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { createApp } from '../server/app.js';
import { openStore } from '../server/db.js';

const url = process.env.TEST_DATABASE_URL;
test('users, sign-ins, activity and models survive a restart in PostgreSQL', { skip: !url }, async () => {
  const clean = async () => { const db = new pg.Client({ connectionString: url }); await db.connect(); await db.query('DROP TABLE IF EXISTS users, roles, requests, sessions, audit, agent_runs, models'); await db.end(); };
  const start = async () => {
    const store = await openStore(url);
    const server = await new Promise((ok) => { const x = createApp({ store }).listen(0, '127.0.0.1', () => ok(x)); });
    const call = async (token, path, method = 'GET', body) => {
      const r = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
      return { status: r.status, d: await r.json() };
    };
    return { store, call, stop: async () => { server.closeAllConnections(); server.close(); await store.close(); } };
  };
  await clean();
  let app = await start();
  const { token } = (await app.call('', '/auth/login', 'POST', { username: 'superuser', password: 'Super@123' })).d;
  assert.equal((await app.call(token, '/admin/users/u1', 'PATCH', { username: 'rajesh', password: 'Portal-test-1' })).status, 200);
  assert.equal((await app.call(token, '/ai/workbench/models', 'POST', { name: 'Kept model', features: ['amount'], threshold: 0.5 })).status, 200);
  const before = { users: app.store.users, roles: app.store.roles, audit: app.store.audit, models: app.store.models };
  await app.stop();

  app = await start();
  assert.deepEqual({ users: app.store.users, roles: app.store.roles, audit: app.store.audit, models: app.store.models }, before);
  assert.equal((await app.call(token, '/me')).status, 200, 'still signed in');
  assert.equal((await app.call('', '/auth/login', 'POST', { username: 'rajesh', password: 'Portal-test-1' })).status, 200);
  assert.equal(new Set(app.store.audit.map((a) => a.id)).size, app.store.audit.length, 'no id is used twice');
  await app.stop();
  await clean();
});
