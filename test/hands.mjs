import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(new URL('../../bancada-visual/package.json', import.meta.url))('playwright');
const PORT = process.argv.includes('--casts') ? '8093' : process.argv.includes('--seals') ? '8092' : '8095', srv = spawn(process.execPath, ['server.mjs', '--local'], { env: { ...process.env, PORT } });
let browser;
try {
  await new Promise((r) => srv.stdout.on('data', (d) => /\/play\//.test(String(d)) && r()));
  browser = await chromium.launch({ channel: 'chrome' });
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  p.on('response', (r) => r.status() === 404 && console.log('404', r.url())); p.on('pageerror', (e) => { console.log('ERR', e.message); process.exitCode = 1; }); p.on('console', (m) => m.type() === 'error' && console.log('LOG', m.text()));
  await p.goto(`http://localhost:${PORT}/?tv&test`); await p.waitForSelector('#qr svg', { timeout: 8000 }); await p.evaluate(() => window.__game.view.hands.ready);
  await p.keyboard.press('m'); await p.evaluate(() => { const g = window.__game.game; g.lastHurt = 1e12; g.go(1); g.phase = 'fight'; g.launch(3); });
  await p.waitForTimeout(1500);
  await p.evaluate(() => { const g = window.__game.game, u = g.update.bind(g); g.update = (dt, aim) => { g.energy = Math.max(g.energy, window.floor ?? 8); u(dt, aim); }; });
  const ice = await p.evaluate(() => { const e = window.__game.s.enemies.find((x) => x.type === 'runner'); return e && [e.x * 1280, e.y * 720]; });
  const casts = [['fire', -45, [90, 200, 330, 470]], ['ice', 45, [90, 180, 280, 420]], ['ray', 0, [40, 90, 150]]].flatMap(([k, roll, times]) => times.map((fire, i) => ({ name: `${k}-cast-${i + 1}`, roll, wait: 1700, fire, x: 800, y: 300 })));
  const list = process.argv.includes('--casts') ? casts : process.argv.includes('--seals')
    ? [['fire', -45, [205, 325, 455, 580, 705, 900]], ['ice', 45, [215, 360, 520, 675, 900]], ['ray', 0, [200, 480, 850]]].flatMap(([k, roll, times]) => times.map((wait, i) => ({ name: `${k}-${i + 1}`, from: k === 'ray' ? 45 : 0, roll, wait })))
    : [['ray', 0, 600], ['ray-cast', 0, 500, 25], ['seal', -45, 170], ['fire', -45, 1500], ['fire-cast', -45, 600, 60], ['fire-blast', -45, 900, 480], ['ice', 45, 1500], ['ice-cast', 45, 600, 60, ...(ice ?? [640, 330])], ['ice-hold', 45, 500, 500, ...(ice ?? [640, 330])]].map(([name, roll, wait, fire, x, y]) => ({ name, roll, wait, fire, x, y }));
  for (const { name, from, roll, wait, fire, x = 560, y = 250 } of list) {
    if (from != null) { await p.evaluate((r) => { window.__game.fresh(); window.__game.roll = r; }, from); await p.waitForTimeout(1200); await p.evaluate(() => window.__game.fresh()); }
    await p.mouse.move(x, y); await p.evaluate((r) => { window.__game.roll = r; }, roll); await p.waitForTimeout(wait - (from != null ? 60 : 0));
    if (fire) { await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(fire); }
    await p.screenshot({ path: `test/shots/h-${name}.png` });
  }
} catch (e) { console.error(e); process.exitCode = 1; } finally { await browser?.close(); srv.kill(); }
