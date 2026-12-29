import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8090);
const LOG = path.join(ROOT, 'logs', `${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`);
fs.mkdirSync(path.dirname(LOG), { recursive: true });
const LOCAL_ONLY = process.argv.includes('--local');
let KEY = crypto.randomBytes(6).toString('hex');
const FILES = { '/': 'screen.html', '/play': 'phone.html', '/screen.js': 'screen.js', '/phone.js': 'phone.js', '/aim.js': 'aim.js',
  '/stage.js': 'stage.js', '/stage1.js': 'stage1.js', '/practice.js': 'practice.js', '/view.js': 'view.js',
  '/hands.js': 'hands.js', '/fx.js': 'fx.js', '/models/hand.glb': 'models/hand.glb', '/models/sleeve.glb': 'models/sleeve.glb', '/hero.js': 'hero.js', '/hero-art.js': 'hero-art.js',
  ...Object.fromEntries(['loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js'].map((f) => [`/jsm/${f}`, `../node_modules/three/examples/jsm/${f}`])),
  '/three.module.js': '../node_modules/three/build/three.module.js', '/three.core.js': '../node_modules/three/build/three.core.js' };
const PHONE = new Set(['/play', '/phone.js', '/aim.js']);
let screen = null, phone = null, link = null, qrShown = false;

const viaTunnel = (req) => Boolean(req.headers['cf-connecting-ip'] || req.headers['cf-ray']);
const send = (ws, m) => ws?.readyState === 1 && ws.send(JSON.stringify(m));

const server = http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  if (p === '/status' && !viaTunnel(req)) return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ link: Boolean(link), screen: Boolean(screen), qrShown, phone: Boolean(phone) }));
  const f = FILES[p];
  if (!f || (viaTunnel(req) && !PHONE.has(p))) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': f.endsWith('.glb') ? 'model/gltf-binary' : f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  fs.createReadStream(path.join(ROOT, 'public', f)).pipe(res);
});

const wss = new WebSocketServer({ server, perMessageDeflate: false, maxPayload: 65536 });
wss.on('connection', (ws, req) => {
  req.socket.setNoDelay(true);
  ws.on('error', () => {});
  const q = new URL(req.url, 'http://x').searchParams;
  if (q.get('role') === 'screen') {
    const localOrigin = [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`].includes(req.headers.origin);
    if (viaTunnel(req) || !localOrigin) return ws.close(4003);
    screen?.close(4001);
    screen = ws;
    if (link) send(ws, link);
    if (phone) send(ws, { k: 'joined' });
    ws.on('message', (d) => {
      const s = d.toString();
      if (s === '{"k":"qrShown"}') { qrShown = true; return; }
      if (s.startsWith('{"k":"rec"')) return fs.appendFile(LOG.replace('.jsonl', '.rec'), s + '\n', () => {});
      if (s.startsWith('{"k":"tel"')) return fs.appendFile(LOG, s + '\n', () => {});
      if (phone?.readyState === 1) phone.send(s);
    });
    ws.on('close', () => { if (screen === ws) screen = null; });
  } else {
    if (q.get('k') !== KEY) return ws.close(4003);
    phone?.close(4001);
    phone = ws;
    send(screen, { k: 'joined' });
    ws.on('message', (d) => screen?.readyState === 1 && screen.send(d.toString()));
    ws.on('close', () => { if (phone === ws) { phone = null; send(screen, { k: 'left' }); } });
  }
});

async function publish(base) {
  const url = `${base}/play?k=${KEY}`;
  link = { k: 'link', url, qr: await QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'L' }) };
  send(screen, link);
  console.log(`\n  Celular: ${url}\n  Feche esta janela para encerrar.\n`);
}

function openScreen() {
  const url = `http://localhost:${PORT}${process.argv.includes('--tv') ? '/?tv' : ''}`;
  const chrome = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]
    .filter(Boolean).map((d) => path.join(d, 'Google/Chrome/Application/chrome.exe')).find(fs.existsSync);
  if (!chrome) return spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore' });
  spawnSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*rail-shooter*.browser*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { stdio: 'ignore', windowsHide: true });
  const began = Date.now();
  const win = spawn(chrome, [`--app=${url}`, '--start-fullscreen', '--no-first-run', '--hide-crash-restore-bubble', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns',
    `--user-data-dir=${path.join(ROOT, '.browser')}`], { stdio: 'ignore', detached: true });
  win.on('exit', () => { if (Date.now() - began > 5000) process.exit(0); });
}

const STATE = path.join(ROOT, `.tunnel-${PORT}.json`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const metrics = async (port, p) => { try { return await (await fetch(`http://127.0.0.1:${port}/${p}`, { signal: AbortSignal.timeout(1500) })).json(); } catch { return null; } };

function startTunnel(port) {
  const cf = spawn(path.join(ROOT, 'bin/cloudflared.exe'), ['tunnel', '--no-autoupdate', '--metrics', `127.0.0.1:${port}`, '--url', `http://localhost:${PORT}`], { stdio: 'ignore', detached: true, windowsHide: true });
  cf.on('error', (e) => console.error(e.message));
  cf.unref();
  return { port, pid: cf.pid, kill: () => cf.kill() };
}

async function tunnel() {
  let old = null;
  try { old = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch {}
  if (old && (await metrics(old.port, 'ready'))?.readyConnections && (await metrics(old.port, 'quicktunnel'))?.hostname === old.host) {
    KEY = old.key;
    return publish(`https://${old.host}`);
  }
  const pub = new Resolver({ timeout: 2000, tries: 2 });
  let servers = [];
  while (!servers.length) {
    try { servers = (await Promise.all((await pub.resolveNs('trycloudflare.com')).map((n) => pub.resolve4(n)))).flat(); } catch { await sleep(1000); }
  }
  const exists = async (host) => (await Promise.all(servers.map((ip) => {
    const d = new Resolver({ timeout: 1500, tries: 1 });
    d.setServers([ip]);
    return d.resolve4(host).then(() => true, () => false);
  }))).every(Boolean);

  const base = PORT + 12000, began = Date.now(), runs = [startTunnel(base)];
  for (;;) {
    for (const t of runs) {
      t.host ??= (await metrics(t.port, 'quicktunnel'))?.hostname || undefined;
      if (!t.host || !(await metrics(t.port, 'ready'))?.readyConnections || !(await exists(t.host))) continue;
      for (const o of runs) if (o !== t) o.kill();
      fs.writeFileSync(STATE, JSON.stringify({ host: t.host, port: t.port, pid: t.pid, key: KEY }));
      return publish(`https://${t.host}`);
    }
    if (runs.length < 3 && Date.now() - began > 12000 * runs.length) runs.push(startTunnel(base + runs.length));
    if (Date.now() - began > 120000) { for (const o of runs) o.kill(); send(screen, { k: 'tunnelError' }); return; }
    await sleep(300);
  }
}

for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(0));
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Porta ${PORT} ocupada: o jogo ja esta aberto em outra janela.` : e); process.exit(1); });
server.listen(PORT, 'localhost', () => {
  if (LOCAL_ONLY) return publish(`http://localhost:${PORT}`);
  tunnel();
  spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'wifi-guard.ps1'), '-Parent', String(process.pid), '-Log', LOG.replace('.jsonl', '.wifi')], { stdio: 'ignore', windowsHide: true }).on('error', () => {});
  if (!process.argv.includes('--no-open')) openScreen();
});
