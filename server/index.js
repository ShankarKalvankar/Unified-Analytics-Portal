import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
// With DATABASE_URL set (in the environment or in .env), everything is kept in PostgreSQL instead of data/access.json.
const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const port = Number(process.env.PORT) || 4000;
const dataFile = process.env.PORTAL_DATA || fileURLToPath(new URL('../data/access.json', import.meta.url));
const url = process.env.DATABASE_URL;
const store = url ? await (await import('./db.js')).openStore(url, dataFile).catch((err) => { console.error(`Could not open the database: ${err.message}`); process.exit(1); }) : undefined;
// There is no HTTPS, so listen on this computer only, unless HOST says otherwise (0.0.0.0 for the network).
createApp({ dataFile, store }).listen(port, process.env.HOST || '127.0.0.1', (err) => {
  if (err) { console.error(`Could not start on port ${port}: ${err.message}`); process.exit(1); }
  console.log(`OICL Unified Analytics Portal demo: http://localhost:${port}`);
  process.send?.('ready');
});
process.on('disconnect', () => process.exit()); // the npm start window was closed
