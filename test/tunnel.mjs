import { spawn } from 'node:child_process';
import { Resolver } from 'node:dns/promises';
import https from 'node:https';
import WebSocket from 'ws';
const t0 = Date.now();
const srv = spawn(process.execPath, ['server.mjs', '--no-open'], { env: { ...process.env, PORT: '8097' } });
srv.stderr.on('data', (d) => process.stderr.write(d));
const done = (c) => { spawn('taskkill', ['/pid', srv.pid, '/t', '/f']).on('exit', () => process.exit(c)); };
setTimeout(() => { console.error('timeout'); done(1); }, 50000);
const url = new URL(await new Promise((r) => srv.stdout.on('data', (d) => { const m = String(d).match(/https:\S+/); if (m) r(m[0]); })));
console.log(`QR ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const dns = new Resolver(); dns.setServers(['1.1.1.1']);
const ip = (await dns.resolve4(url.hostname))[0];
const lookup = (h, o, cb) => (o.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4));
let ok = true;
for (const [p, want] of [['/play', 200], ['/phone.js', 200], ['/aim.js', 200], ['/', 404], ['/screen.js', 404]]) {
  const got = await new Promise((r) => https.get({ host: url.hostname, path: p, lookup }, (x) => { x.resume(); r(x.statusCode); }).on('error', (e) => r(e.message)));
  console.log(p, got); ok &&= got === want;
}
const sock = (q) => new Promise((r) => { const w = new WebSocket(`wss://${url.host}/?${q}`, { lookup }); let s = 'open'; w.on('close', (c) => { s = c; }); w.on('error', (e) => r(e.message)); w.on('open', () => setTimeout(() => r(s), 1200)); });
for (const [n, q, want] of [['phone', `role=phone&k=${url.searchParams.get('k')}`, 'open'], ['wrong key', 'role=phone&k=x', 4003], ['remote screen', 'role=screen', 4003]]) { const got = await sock(q); console.log(n, got); ok &&= got === want; }
console.log(ok ? 'TUNNEL OK' : 'TUNNEL FAILED'); done(ok ? 0 : 1);
