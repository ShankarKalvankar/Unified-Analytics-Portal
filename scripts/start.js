// npm start: installs and builds only when needed, starts the portal and opens the browser.
// While it runs, saved code changes are applied by themselves: refresh the browser to see them. Set NO_OPEN=1 to skip the browser.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const url = `http://localhost:${Number(process.env.PORT) || 4000}`;
const stop = (msg) => { console.error(`\n${msg}`); process.exit(1); };
const run = (cmd, fail) => { if (spawnSync(cmd, { shell: true, stdio: 'inherit' }).status !== 0) stop(fail); };
const page = async () => { try { return await (await fetch(url, { signal: AbortSignal.timeout(2000) })).text(); } catch { return null; } };
const open = () => {
  if (process.env.NO_OPEN) return;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true }).on('error', () => {}).unref();
};
const newest = (path) => (statSync(path).isDirectory() ? Math.max(0, ...readdirSync(path).map((f) => newest(`${path}/${f}`))) : statSync(path).mtimeMs);

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 20 || (major === 20 && minor < 19) || (major === 22 && minor < 12) || major === 21) stop('Please install Node.js 22.12 or later: https://nodejs.org');
const running = await page();
if (running?.includes('OICL')) { console.log(`The portal is already running: ${url}`); open(); process.exit(0); }
if (running !== null) stop(`Another program is using ${url}. Close it, then run npm start again.`);
if (!existsSync('node_modules/vite') || !existsSync('node_modules/express') || !existsSync('node_modules/pg')) { console.log('First run: installing packages. This needs internet.'); run('npm install --no-audit --no-fund', 'Installing the packages failed. Check the internet connection and run npm start again.'); }
const built = 'client/dist/index.html';
if (!existsSync(built) || Math.max(...['client/src', 'client/public', 'client/index.html', 'client/vite.config.js', 'package-lock.json'].map(newest)) > statSync(built).mtimeMs) { console.log('Preparing the screens...'); run('npm run build', 'Preparing the screens failed. See the message above.'); }

// The portal runs as a child process, so new server code can be loaded without stopping this window.
let child, ready = false;
const serve = () => new Promise((ok) => {
  const c = child = spawn(process.execPath, ['server/index.js'], { stdio: ['inherit', 'inherit', 'inherit', 'ipc'] });
  ready = false;
  c.once('message', () => { ready = true; ok(true); });
  c.once('exit', (code) => { if (c !== child) return; if (ready) process.exit(0); /* npm stop */ ok(false); });
});
const replace = async () => { const old = child; child = null; if (old && old.exitCode === null && old.signalCode === null) await new Promise((r) => { old.once('exit', r); old.kill(); }); return serve(); };
const build = () => new Promise((ok) => { spawn('npm run build', { shell: true, stdio: ['ignore', 'ignore', 'inherit'] }).once('exit', (code) => ok(code === 0)); });
const stamp = (path) => { try { return statSync(path).isDirectory() ? readdirSync(path).map((f) => stamp(`${path}/${f}`)).join() : `${path}:${statSync(path).mtimeMs}`; } catch { return ''; } };
const PARTS = [{ paths: ['client/src', 'client/public', 'client/index.html'], name: 'screens', apply: build }, { paths: ['server'], name: 'server', apply: replace }];
const look = (p) => p.paths.map(stamp).join();
for (const p of PARTS) p.seen = p.last = look(p);

if (!await serve()) process.exit(1);
console.log('To stop the portal, press Ctrl+C here or run npm stop in any terminal.'); open();
for (;;) {
  await new Promise((r) => setTimeout(r, 1000));
  const due = PARTS.filter((p) => { const now = look(p), settled = now === p.last; p.last = now; return settled && now !== p.seen; }); // wait until saving has finished
  await Promise.all(due.map(async (p) => { p.seen = p.last; console.log(await p.apply() ? `Updated the ${p.name}. Refresh the browser to see it.` : `The ${p.name} could not be updated. Fix the error above and save again.`); }));
}
