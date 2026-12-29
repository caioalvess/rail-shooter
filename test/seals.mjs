import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(new URL('../../bancada-visual/package.json', import.meta.url))('playwright');
const PORT = '8094', srv = spawn(process.execPath, ['server.mjs', '--local'], { env: { ...process.env, PORT } });
let browser;
try {
  await new Promise((r) => srv.stdout.on('data', (d) => /play\?k=/.test(String(d)) && r()));
  browser = await chromium.launch({ channel: 'chrome' });
  const p = await browser.newPage({ viewport: { width: 1900, height: 1000 } });
  p.on('pageerror', (e) => { console.log('ERR', e.message); process.exitCode = 1; }); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log('LOG', m.text().slice(0, 900)));
  await p.goto(`http://localhost:${PORT}/?tv&test`); await p.waitForSelector('#qr svg');
  const only = process.argv.slice(2), names = await p.evaluate(async (only) => {
    const THREE = await import('three'), { Hands, SIGNS, POSES, goal } = await import('/hands.js');
    document.body.innerHTML = '<div id="grid" style="position:fixed;inset:0;background:#777;overflow:auto;display:grid;grid-template-columns:repeat(var(--n),1fr);gap:4px;color:#fff;font:14px sans-serif;z-index:9"></div>';
    const grid = document.getElementById('grid'), hands = new Hands(); await hands.ready;
    const gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); gl.shadowMap.enabled = true; gl.setSize(only.length ? 940 : 470, only.length ? 620 : 310); gl.setClearColor(0x3b4152);
    const front = new THREE.PerspectiveCamera(32, 470 / 310, 0.01, 5); front.position.set(0, -0.09, -1.2); front.lookAt(0, -0.11, -0.42); hands.camera.aspect = 470 / 310; hands.camera.updateProjectionMatrix();
    const all = { ...SIGNS, ...Object.fromEntries(Object.entries(POSES).flatMap(([k, v]) => [[k, v], [`${k}-cast`, { right: v.cast, left: v.guard ?? v.left }]])) }, list = only.length ? only : Object.keys(all);
    grid.style.setProperty('--n', only.length ? 2 : 4);
    for (const name of list) {
      hands.right.apply(goal(all[name].right, 'right'), 0); hands.left.apply(goal(all[name].left, 'left'), 0);
      for (const o of [hands.shade, hands.wheel, hands.mark, hands.right.halo, hands.right.core, hands.left.halo, hands.left.core]) o.visible = false;
      for (const cam of [front, hands.camera]) { gl.render(hands.scene, cam); const i = new Image(); i.src = gl.domElement.toDataURL(); i.style.width = '100%'; const d = document.createElement('div'); d.textContent = name + (cam === front ? ' (front)' : ' (player)'); d.append(i); grid.append(d); }
    }
    return list;
  }, only);
  await p.waitForTimeout(400);
  const h = await p.evaluate(() => document.getElementById('grid').scrollHeight); await p.setViewportSize({ width: 1900, height: h }); await p.screenshot({ path: 'test/shots/seals.png' }); console.log(names.length, 'poses');
} catch (e) { console.error(e); process.exitCode = 1; } finally { await browser?.close(); srv.kill(); }
