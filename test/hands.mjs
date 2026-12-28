import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(new URL('../../bancada-visual/package.json', import.meta.url))('playwright');
const PORT = '8095', srv = spawn(process.execPath, ['server.mjs', '--local'], { env: { ...process.env, PORT } });
let browser;
try {
  await new Promise((r) => srv.stdout.on('data', (d) => /play\?k=/.test(String(d)) && r()));
  browser = await chromium.launch({ channel: 'chrome' });
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  p.on('response', (r) => r.status() === 404 && console.log('404', r.url())); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('LOG', m.text()));
  await p.goto(`http://localhost:${PORT}/?tv&test`); await p.waitForSelector('#qr svg', { timeout: 8000 }); await p.evaluate(() => window.__game.view.hands.ready);
  await p.keyboard.press('m'); await p.evaluate(() => { const g = window.__game.game; g.lastHurt = 1e12; g.go(1); g.phase = 'fight'; g.launch(3); });
  await p.waitForTimeout(1500);
  for (const [name, x, y, roll, fire] of [['idle', 640, 330, 0], ['left', 260, 200, 0], ['right', 1080, 480, 0], ['twist-in', 640, 330, -50], ['twist-out', 640, 330, 45], ['cast', 560, 300, 0, 1]]) {
    await p.evaluate((r) => { window.__game.roll = r; }, roll); await p.mouse.move(x, y); await p.waitForTimeout(500);
    if (fire) { await p.mouse.down(); await p.waitForTimeout(15); }
    await p.screenshot({ path: `test/shots/h-${name}.png` });
  }
} catch (e) { console.error(e); process.exitCode = 1; } finally { await browser?.close(); srv.kill(); }
