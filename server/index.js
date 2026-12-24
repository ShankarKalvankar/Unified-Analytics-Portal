import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
// There is no HTTPS, so listen on this computer only.
const port = Number(process.env.PORT) || 4000;
const dataFile = process.env.PORTAL_DATA || fileURLToPath(new URL('../data/access.json', import.meta.url));
createApp({ dataFile }).listen(port, '127.0.0.1', (err) => {
  if (err) { console.error(`Could not start on port ${port}: ${err.message}`); process.exit(1); }
  console.log(`OICL Unified Analytics Portal demo: http://localhost:${port}`);
  process.send?.('ready');
});
process.on('disconnect', () => process.exit()); // the npm start window was closed
