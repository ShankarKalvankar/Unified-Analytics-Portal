// npm stop: stops the portal on its port, whichever window started it. Never stops another program.
import { execFileSync } from 'node:child_process';
const port = Number(process.env.PORT) || 4000, url = `http://127.0.0.1:${port}`;
const page = async () => { try { return await (await fetch(url, { signal: AbortSignal.timeout(2000) })).text(); } catch { return null; } };
const quit = (msg, code) => { console.log(msg); process.exit(code); };
const html = await page();
if (html === null) quit('The portal is not running.', 0);
if (!html.includes('OICL Unified Analytics Portal')) quit(`Port ${port} is used by another program, so nothing was stopped.`, 1);
let pid;
try {
  pid = process.platform === 'win32'
    ? execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8' }).split('\n').map((l) => l.trim().split(/\s+/)).find((c) => c[1] === `127.0.0.1:${port}` && c[2] === '0.0.0.0:0')?.[4]
    : execFileSync('lsof', ['-ti', `tcp@127.0.0.1:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' }).trim().split('\n')[0];
} catch { /* reported below */ }
if (!Number(pid)) quit('Could not find the portal process. Press Ctrl+C in the window where it runs.', 1);
try { process.kill(Number(pid)); } catch { quit('Could not stop the portal. Press Ctrl+C in the window where it runs.', 1); }
for (let i = 0; i < 12; i++) { if (await page() === null) quit('The portal is stopped. Run npm start to start it again.', 0); await new Promise((r) => setTimeout(r, 250)); }
quit('The portal did not stop. Press Ctrl+C in the window where it runs.', 1);
