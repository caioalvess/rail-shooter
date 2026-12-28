import { spawn } from 'node:child_process';
import fs from 'node:fs';
const PORT = '8097', state = `.tunnel-${PORT}.json`;
fs.rmSync(state, { force: true });
const launch = () => new Promise((res, rej) => {
  const t = Date.now(), p = spawn(process.execPath, ['server.mjs', '--no-open'], { env: { ...process.env, PORT } });
  const lim = setTimeout(() => { p.kill(); rej(new Error('no link in 50 s')); }, 50000);
  p.stdout.on('data', (d) => { const m = String(d).match(/https:\S+/); if (m) { clearTimeout(lim); res({ url: m[0], s: (Date.now() - t) / 1000, p }); } });
});
let code = 1;
try {
  const a = await launch(); console.log(`first: ${a.s.toFixed(1)} s`); a.p.kill(); await new Promise((r) => a.p.on('exit', r));
  const b = await launch(); console.log(`second: ${b.s.toFixed(1)} s, same link: ${a.url === b.url}`);
  const r = await fetch(b.url); console.log('page through the internet:', r.status); b.p.kill();
  code = a.url === b.url && b.s < 4 && r.status === 200 ? 0 : 1;
} catch (e) { console.error(e.message); }
try { process.kill(JSON.parse(fs.readFileSync(state)).pid); } catch {}
fs.rmSync(state, { force: true }); console.log(code ? 'FAILED' : 'REOPEN OK'); process.exit(code);
