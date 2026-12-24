// Emergency reset when the administrator's phone is lost: npm run reset-mfa -- <username>
import { existsSync } from 'node:fs';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.js';
const file = process.env.PORTAL_DATA || fileURLToPath(new URL('../data/access.json', import.meta.url)), port = Number(process.env.PORT) || 4000;
const username = (process.argv[2] || '').trim().toLowerCase();
const stop = (m) => { console.error(m); process.exit(1); };
if (!username) stop('Type the username, for example: npm run reset-mfa -- admin');
if (!existsSync(file)) stop('No accounts are saved yet, so there is nothing to reset.');
// A running portal holds the accounts in memory and would undo this change.
if (await new Promise((done) => { const s = connect(port, '127.0.0.1'); s.on('connect', () => { s.destroy(); done(true); }); s.on('error', () => done(false)); })) stop('Stop the portal first (Ctrl+C in its window), then run this again.');
const store = createStore(file), user = store.users.find((u) => u.username === username);
if (!user) stop(`There is no user called "${username}".`);
delete user.mfa; store.save();
console.log(`Done. "${username}" will link a new phone at the next login.`);
