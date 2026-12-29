import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(new URL('../../bancada-visual/package.json', import.meta.url))('playwright');
fs.mkdirSync('test/shots', { recursive: true });
const PORT = '8098', srv = spawn(process.execPath, ['server.mjs', '--local'], { env: { ...process.env, PORT } });
const errors = [];
let browser;
try {
  const url = await new Promise((r) => srv.stdout.on('data', (d) => { const m = String(d).match(/http:\S+\/play\?k=\w+/); if (m) r(m[0]); }));
  browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const tv = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const ph = await (await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true })).newPage();
  for (const [n, p] of [['tv', tv], ['phone', ph]]) { p.on('pageerror', (e) => errors.push(`${n}: ${e.message}`)); p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(`${n}: ${m.text()}`)); }
  await tv.addInitScript(() => { window.reach = { left: [9, -9], right: [9, -9] }; const t = setInterval(() => { const h = window.__game?.view?.hands; if (h?.left) for (const side of ['left', 'right']) { const x = h[side].root.position.x, r = window.reach[side]; r[0] = Math.min(r[0], x); r[1] = Math.max(r[1], x); } }, 16); });
  const st = () => tv.evaluate(() => window.__game.s), nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = (name) => tv.screenshot({ path: `test/shots/${name}.png` });
  const until = async (f, what, ms = 10000) => { const e = Date.now() + ms; for (;;) { const s = await st(); if (f(s)) return s; if (Date.now() > e) throw new Error('timeout ' + what + JSON.stringify(s)); await nap(20); } };
  await tv.goto(`http://localhost:${PORT}/?tv&test`); await tv.waitForSelector('#qr svg', { timeout: 8000 });
  await ph.goto(url); await ph.tap('#start');
  await ph.evaluate(() => {
    window.aim = { u: 0.5, v: 0.5, roll: 0 }; const cur = { u: 0.5, v: 0.5 };
    setInterval(() => {
      cur.u += (aim.u - cur.u) * 0.35; cur.v += (aim.v - cur.v) * 0.35;
      const x = cur.u - 0.5, y = (0.5 - cur.v) * 9 / 16, D = 180 / Math.PI, n = () => (Math.random() - 0.5) * 0.06;
      dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: ((-170 - Math.atan2(x, 1.5) * D) % 360 + 360) % 360 + n(), beta: 12 + Math.atan2(y, Math.hypot(x, 1.5)) * D + n(), gamma: 35 + aim.roll }));
    }, 16);
  });
  const point = (u, v) => ph.evaluate(([u, v]) => { aim.u = u; aim.v = v; }, [u, v]);
  const twist = (r) => ph.evaluate((r) => { aim.roll = r; }, r);
  const fire = () => ph.tap('#fire');
  const collect = async () => { const m = (await st()).motes.find((x) => x.ready && !x.flying); if (m) { await point(m.x, m.y); await nap(230); } else await nap(40); };
  await until((s) => s.mode === 'corner0' && s.direct, 'corner0');
  await point(0.1, 0.12); await nap(600); await fire(); await until((s) => s.mode === 'corner1', 'corner1');
  await point(0.9, 0.88); await nap(600); await fire(); await until((s) => s.mode === 'play', 'play');
  await point(0.5, 0.5); await nap(300);
  const cal = (await st()).cal;
  for (let i = 0; i < 9; i++) { await fire(); await nap(20); }
  await nap(60); assert.equal((await st()).energy, 0); await point(0.5, 0.9); await nap(700); await shot('s0-empty');
  const dryAt = Date.now(); while ((await st()).energy < 4) { if (Date.now() - dryAt > 4000) throw new Error('energy did not come'); await collect(); }
  console.log(`empty, then 4 energies pulled back with the aim in ${Date.now() - dryAt} ms: ok`); await shot('s0-pull');
  for (const [v, ms] of [[1.4, 900], [2.4, 700], [0.5, 500]]) { await point(0.6, v); await nap(ms); }
  await point(0.5, 0.5); await nap(400); const back = await st();
  assert.ok(Math.abs(back.cal.pitch - cal.pitch) < 0.05 && Math.abs(back.cal.yaw - cal.yaw) < 0.05, `${back.cal.pitch} ${cal.pitch}`);
  assert.ok(Math.hypot(back.cursor.x - 0.5, back.cursor.y - 0.5) < 0.02); console.log('lowering the phone in steps leaves the aim intact: ok');

  for (const [r, name] of [[-20, 'ray'], [-40, 'fire'], [-22, 'fire'], [0, 'ray'], [40, 'ice'], [0, 'ray']]) {
    await twist(r); await nap(200); const s = await st(); assert.equal(s.power, name, `twist ${r}`); assert.ok(Math.hypot(s.cursor.x - back.cursor.x, s.cursor.y - back.cursor.y) < 0.01, `twist ${r} moves the aim`);
  }
  console.log('wrist twist picks the power and never moves the aim: ok');
  await until((s) => s.enemies.some((e) => e.phase === 'aim'), 'first enemy', 12000);
  { const e = (await st()).enemies[0], had = (await st()).energy; await twist(40); await point(e.x, e.y); await nap(350); await fire(); await nap(70); await shot('s-ice'); assert.ok(await tv.evaluate(() => window.__game.game.enemies[0].frozen > 0)); assert.ok((await st()).energy <= had - 1);
    await tv.evaluate(() => { window.__game.game.energy = 8; }); await twist(-40); await nap(420); await fire(); await until((s) => s.stats.kills === 1, 'fire kill', 2000); await nap(90); await shot('s-fire'); await twist(0); console.log('freeze, then burn, with the phone: ok'); }
  await until((s) => s.enemies.some((e) => e.phase === 'aim'), 'next enemy', 12000);
  { const pace = () => tv.evaluate(() => ({ pace: window.__game.pace, rite: window.__game.rite, charged: window.__game.charged, shots: window.__game.game.stats.shots, energy: window.__game.game.energy, motes: window.__game.game.motes.length }));
    await point(0.5, 0.15); await nap(400); await tv.evaluate(() => { window.__game.fresh(); window.__game.game.energy = 6; window.__game.game.motes = []; });
    await twist(40); await nap(450); const slow = await pace(); await nap(950); const done = await pace();
    assert.ok(slow.rite && slow.pace < 0.35 && !slow.charged, JSON.stringify(slow)); assert.ok(!done.rite && done.pace === 1 && done.charged, JSON.stringify(done));
    await fire(); await nap(100); const free = await pace(); assert.equal(free.energy, 6); assert.ok(!free.charged); await fire(); await nap(100); assert.equal((await pace()).energy, 4);
    await tv.evaluate(() => window.__game.fresh()); await twist(-40); await nap(420); const before = await pace(); await fire(); await nap(100); const cut = await pace(); assert.ok(before.rite && !cut.rite && cut.shots === before.shots + 1 && cut.pace === 1);
    await twist(0); console.log('seals slow the world, reward waiting and never block a shot: ok'); }
  const state = () => tv.evaluate(() => { const g = window.__game.game; return { index: g.index, wave: g.wave, life: g.life, energy: g.energy, floating: g.motes.length, score: g.stats.score, time: g.time, left: g.enemies[0]?.attackAt - g.time }; });
  await ph.tap('#recal'); await until((s) => s.mode === 'corner0', 'recalibrate'); const paused = await state();
  await point(0.1, 0.12); await nap(2500); await shot('s-recal'); await fire(); await until((s) => s.mode === 'corner1', 'corner1 again');
  await point(0.9, 0.88); await nap(600); await fire(); await until((s) => s.mode === 'play', 'back to the game');
  await nap(700); assert.deepEqual(await state(), paused); await shot('s-back');
  await nap(1100); const moving = await state(); assert.ok(moving.time > paused.time && moving.index === paused.index && moving.wave === paused.wave);
  console.log(`recalibrate mid game, back to the same instant: ok (attack was ${Math.round(paused.left)} ms away)`);

  let hits = 0, tries = 0;
  const fight = async (done, what, ms, snap) => {
    const end = Date.now() + ms; let taken = false;
    for (;;) {
      const s = await st();
      if (done(s)) return s;
      if (Date.now() > end) throw new Error(`timeout ${what} ${JSON.stringify(s)}`);
      if (s.energy === 0) { await collect(); continue; }
      const e = s.enemies.filter((x) => x.open && ['aim', 'run', 'open', 'fly'].includes(x.phase)).sort((a, b) => (a.attackAt ?? 1e12) - (b.attackAt ?? 1e12))[0];
      if (!e) { await nap(30); continue; }
      if (snap && !taken && s.enemies.filter((x) => x.open).length > (e.type === 'boss' ? 0 : 1)) { taken = true; await shot(snap); }
      await point(e.x, e.y); await nap(e.type === 'boss' ? 120 : 260);
      const near = (await st()).enemies.filter((x) => x.type === e.type).sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0];
      if (near) { await point(near.x, near.y); await nap(60); }
      const before = (await st()).stats.hits; await fire(); await nap(50); tries++; hits += (await st()).stats.hits - before;
    }
  };
  await fight((s) => s.index === 1, 'stop 1', 45000, 's1'); console.log(`stop 1 cleared with the phone: ${hits}/${tries} hits, life ${(await st()).life}`);
  assert.ok(hits / tries > 0.7);
  for (const [i, w] of [[1, 3], [2, 3]]) { await tv.evaluate(([i, w]) => { const g = window.__game.game; g.go(i); g.phase = 'fight'; g.launch(w); }, [i, w]); await nap(1900); await shot(`s${i + 1}`); }
  await tv.evaluate(() => { const g = window.__game.game; g.life = 1; g.lastHurt = -1e9; });
  await until((s) => s.mode === 'over', 'losing', 12000); await nap(1400); await shot('s-dead');
  await point(0.35, 0.56); await nap(400); await fire(); const again = await until((s) => s.mode === 'play', 'continue');
  assert.deepEqual([again.index, again.wave, again.life], [2, 3, 5]); console.log('lose and continue from the same place: ok');
  await tv.evaluate(() => { const g = window.__game.game; g.go(3); g.phase = 'fight'; g.launch(0); g.boss.hp = 7; g.energy = 8; g.motes = []; });
  await fight((s) => s.mode === 'over', 'boss', 45000, 's4'); await nap(1400); await shot('s-clear'); console.log('boss beaten: ok');
  await point(0.5, 0.56); await nap(400); await fire(); await until((s) => s.mode === 'play' && s.index === 0 && s.phase === 'move', 'restart'); console.log('play again: ok');
  const { left, right } = await tv.evaluate(() => window.reach), seen = JSON.stringify({ left, right }); assert.ok(left[0] > -0.32 && left[1] < 0.15 && right[0] > -0.03 && right[1] < 0.32, `a hand left its place: ${seen}`); console.log(`hands stayed in reach ${seen}: ok`);
  assert.deepEqual(errors, []); console.log('STAGE OK');
} catch (e) { console.error(e, errors); process.exitCode = 1; } finally { await browser?.close(); srv.kill(); }
