import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(new URL('../../bancada-visual/package.json', import.meta.url))('playwright');
fs.mkdirSync('test/shots', { recursive: true });
const srv = spawn(process.execPath, ['server.mjs', '--local'], { env: { ...process.env, PORT: '8099' } });
const errors = [];
let browser;
try {
  const url = await new Promise((r) => srv.stdout.on('data', (d) => { const m = String(d).match(/http:\S+\/play\?k=\w+/); if (m) r(m[0]); }));
  browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const tv = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage();
  const ph = await (await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true })).newPage();
  for (const [n, p] of [['tv', tv], ['phone', ph]]) { p.on('pageerror', (e) => errors.push(`${n}: ${e.message}`)); p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(`${n}: ${m.text()}`)); }
  const st = () => tv.evaluate(() => window.__game.s);
  await tv.addInitScript(() => { localStorage[`${screen.width}x${screen.height}:sens`] ??= '1'; });
  await tv.goto('http://localhost:8099/?practice&test=16000'); await tv.waitForSelector('#qr svg', { timeout: 8000 }); await tv.screenshot({ path: 'test/shots/1-join.png' });
  await ph.goto(url); await ph.screenshot({ path: 'test/shots/2-phone-start.png' });
  await ph.tap('#start');
  await ph.evaluate(() => {
    window.aim = { u: 0.5, v: 0.5, drift: 0 }; const cur = { u: 0.5, v: 0.5 };
    setInterval(() => {
      cur.u += (aim.u - cur.u) * 0.35; cur.v += (aim.v - cur.v) * 0.35;
      const x = cur.u - 0.5, y = (0.5 - cur.v) * 9 / 16, D = 180 / Math.PI, n = () => (Math.random() - 0.5) * 0.06;
      const yaw = 170 + aim.drift + Math.atan2(x, 1.5) * D, pitch = 12 + Math.atan2(y, Math.hypot(x, 1.5)) * D;
      dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: ((-yaw % 360) + 360) % 360 + n(), beta: pitch + n(), gamma: 35 }));
    }, 16);
  });
  const point = (u, v) => ph.evaluate(([u, v]) => { aim.u = u; aim.v = v; }, [u, v]);
  const fire = () => ph.tap('#fire');
  const until = async (f, what, ms = 8000) => { const e = Date.now() + ms; for (;;) { const s = await st(); if (f(s)) return s; if (Date.now() > e) throw new Error('timeout ' + what + JSON.stringify(s)); await new Promise((r) => setTimeout(r, 20)); } };
  await until((s) => s.mode === 'corner0', 'corner0'); await until((s) => s.direct, 'webrtc'); console.log('WebRTC direct: ok');
  await point(0.1, 0.12); await ph.waitForTimeout(600); await tv.screenshot({ path: 'test/shots/3-corner.png' }); await fire();
  await until((s) => s.mode === 'corner1', 'corner1'); await point(0.9, 0.88); await ph.waitForTimeout(600); await fire();
  await until((s) => s.mode === 'play', 'play');
  let worst = 0;
  for (const [u, v] of [[0.5, 0.5], [0.05, 0.05], [0.95, 0.1], [0.2, 0.8], [0.7, 0.3]]) { await point(u, v); await ph.waitForTimeout(500); const s = await st(); worst = Math.max(worst, Math.hypot((s.cursor.x - u) * s.W, (s.cursor.y - v) * s.H)); }
  console.log(`aim error, worst of 5 points: ${worst.toFixed(1)} px of 1440`); assert.ok(worst < 20);
  const before = (await st()).stats;
  for (let i = 0; i < 8; i++) { const s = await until((x) => x.targets.some((t) => !t.amp) || x.mode !== 'play', 'target', 20000); const t = s.targets.find((x) => !x.amp); if (!t) break; await point(t.x / s.W, t.y / s.H); await ph.waitForTimeout(330); if (i === 4) await tv.screenshot({ path: 'test/shots/4-play.png' }); await fire(); await ph.waitForTimeout(60); }
  const a = (await st()).stats; console.log(`shots ${a.shots - before.shots}, hits ${a.hits - before.hits}`);
  assert.equal(a.shots - before.shots, 8); assert.ok(a.hits - before.hits >= 7);
  await ph.evaluate(() => { aim.drift = 6; }); await point(0.5, 0.5); await ph.waitForTimeout(400);
  const off = (await st()).cursor.x; await ph.tap('#center'); await ph.waitForTimeout(250); const on = (await st()).cursor.x;
  console.log(`6 deg drift: x ${off.toFixed(3)} -> recentred ${on.toFixed(3)}`); assert.ok(Math.abs(on - 0.5) < 0.01);
  const s = await st(); console.log(`one-way ${(s.rtt / 2).toFixed(1)} ms`);
  await ph.screenshot({ path: 'test/shots/5-phone-play.png' });
  await ph.reload(); await ph.tap('#start'); await until((x) => x.mode === 'center', 'resume'); console.log('phone reload keeps calibration: ok');
  await ph.evaluate(() => setInterval(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 40, beta: 5, gamma: 0 })), 16));
  await ph.waitForTimeout(500); await fire(); await until((x) => x.mode === 'play', 'continue');
  assert.ok((await st()).stats.hits >= 7, 'round survives the reload');
  await until((x) => x.mode === 'over', 'end', 50000); await tv.waitForTimeout(1400); await tv.screenshot({ path: 'test/shots/6-over.png' });
  await fire(); await until((x) => x.mode === 'play' && x.stats.shots === 0, 'replay'); console.log('replay: ok');
  await tv.reload(); await until((x) => x.mode === 'join', 'join'); await ph.reload(); await ph.tap('#start'); await until((x) => x.mode === 'center', 'one-shot start'); await tv.screenshot({ path: 'test/shots/7-center.png' });
  await ph.evaluate(() => setInterval(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 40, beta: 5, gamma: 0 })), 16));
  await ph.waitForTimeout(400); await fire(); await until((x) => x.mode === 'play', 'one-shot play'); console.log('second session needs one shot: ok');
  const x0 = (await st()).cal.halfYaw; await ph.tap('#more'); await until((x) => x.sens === 1.1 && x.cal.halfYaw < x0, 'sens up'); await ph.tap('#less'); await until((x) => x.sens === 1 && Math.abs(x.cal.halfYaw - x0) < 1e-6, 'sens down'); console.log('sensitivity buttons: ok');
  await ph.tap('#recal'); await until((x) => x.mode === 'corner0', 'recal');
  await tv.goto('http://localhost:8099/?practice&test=16000&tv'); await ph.reload(); await ph.tap('#start'); await until((x) => x.mode === 'corner0', 'tv calibrates'); console.log('TV always asks for its own calibration: ok');
  await tv.goto('http://localhost:8099/?practice&test=16000');
  await ph.close(); await tv.reload(); await tv.waitForSelector('#qr svg', { timeout: 8000 }); await tv.mouse.click(700, 400); assert.equal((await st()).mode, 'join'); await tv.keyboard.press('m'); await until((x) => x.mode === 'play', 'mouse'); await tv.mouse.click(300, 300); assert.equal((await st()).stats.shots, 1); console.log('mouse: ok');
  assert.deepEqual(errors, []); console.log('ALL OK');
} catch (e) { console.error(e, errors); process.exitCode = 1; } finally { await browser?.close(); srv.kill(); }
