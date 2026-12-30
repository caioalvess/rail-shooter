import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(new URL('../../bancada-visual/package.json', import.meta.url))('playwright');
const PORT = '8096', srv = spawn(process.execPath, ['server.mjs', '--local'], { env: { ...process.env, PORT } });
let browser;
try {
  await new Promise((r) => srv.stdout.on('data', (d) => /\/play\//.test(String(d)) && r()));
  browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--start-fullscreen'] });
  const p = await (await browser.newContext({ viewport: null })).newPage();
  await p.goto(`http://localhost:${PORT}/?tv&test`); await p.waitForSelector('#qr svg', { timeout: 8000 }); await p.keyboard.press('m'); if (!process.argv.includes('--cold')) await p.mouse.click(300, 300);
  const out = await p.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), res = { size: `${innerWidth * devicePixelRatio}x${innerHeight * devicePixelRatio}` };
    const gl = document.getElementById('w').getContext('webgl2'), x = gl.getExtension('WEBGL_debug_renderer_info'); res.gpu = x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL);
    const measure = async (name, ms) => { const d = [], slow = []; let last = performance.now(), on = true; const t0 = last; const f = (t) => { const n = performance.now(); d.push(n - last); if (n - last > 14) slow.push([Math.round(n - t0), +(n - last).toFixed(1), window.__game.power, window.__game.rite]); last = n; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); await wait(ms); on = false; d.splice(0, 5); d.sort((a, b) => a - b); const q = (k) => +d[Math.floor(k * (d.length - 1))].toFixed(1); res[name] = { fps: Math.round(1000 / (d.reduce((s, v) => s + v, 0) / d.length)), p50: q(0.5), p99: q(0.99), max: q(1), slow }; };
    await wait(800); await measure('walking', 3000);
    const g = window.__game.game; g.lastHurt = 1e12;
    g.go(2); g.phase = 'fight'; g.launch(3); g.update = ((u) => (dt, aim) => { g.energy = 8; u(dt, aim); })(g.update.bind(g)); let n = 0;
    const cast = setInterval(() => { window.__game.roll = [0, -45, 45][Math.floor(n++ / 4) % 3]; document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: innerWidth * (0.3 + 0.4 * Math.random()), clientY: innerHeight * 0.45 })); }, 220);
    await wait(800); await measure('spells', 6000); clearInterval(cast);
    return res;
  });
  console.log(JSON.stringify(out, null, 1));
} catch (e) { console.error(e); process.exitCode = 1; } finally { await browser?.close(); srv.kill(); }
