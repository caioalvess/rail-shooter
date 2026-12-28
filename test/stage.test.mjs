import test from 'node:test';
import assert from 'node:assert/strict';
import { Stage, RULES, place } from '../public/stage.js';
import script from '../public/stage1.js';

const A = 16 / 9, seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const jump = (g, i, w = 0) => { g.go(i); g.phase = 'fight'; g.launch(w); };
const hidden = (g, e) => g.parts(e).every((q) => {
  const c = q.c ?? [(q.box[0] + q.box[3]) / 2, (q.box[1] + q.box[4]) / 2, (q.box[2] + q.box[5]) / 2], s = g.toScreen(c);
  return s.x < -0.02 || s.x > 1.02 || g.wall(g.ray(s.x, s.y)) < s.depth;
});
const visible = (g, e) => { const s = g.toScreen(g.aimPoint(e)); return s.x > 0.05 && s.x < 0.95 && s.y > 0.08 && s.y < 0.95 && g.trace(s.x, s.y, g.time).e === e; };

function play({ reaction, accuracy, seed = 7, limit = 400000 }) {
  const rnd = seeded(seed), g = new Stage(script, A, rnd);
  let ready = 0, target = null;
  while (g.time < limit && g.phase !== 'clear') {
    g.update(1000 / 120);
    if (g.phase === 'dead') { if (reaction == null) break; g.resume(); }
    if (reaction == null) continue;
    if (g.ammo === 0) { g.reload(); ready = g.time + 900; }
    const seen = g.enemies.filter((e) => (e.type !== 'boss' || e.phase === 'open') && !['wait', 'hide', 'back'].includes(e.phase) && visible(g, e)).sort((a, b) => (a.attackAt ?? 1e9) - (b.attackAt ?? 1e9))[0];
    if (seen !== target) { target = seen; ready = Math.max(ready, g.time + reaction); }
    if (target && g.time > ready) {
      const s = g.toScreen(g.aimPoint(target)), off = rnd() < accuracy ? 0 : 0.12;
      g.shoot(s.x + off, s.y, g.time); ready = g.time + 380;
    }
  }
  return g;
}

test('ray and screen agree while the camera turns', () => {
  const g = new Stage(script, A);
  g.go(1);
  for (const t of [0, 2000, 4000, 7999]) for (const [x, y] of [[0.5, 0.5], [0.1, 0.2], [0.9, 0.8]]) {
    const r = g.ray(x, y, g.since + t), s = g.toScreen(r.o.map((v, i) => v + r.d[i] * 9), g.since + t);
    assert.ok(Math.hypot(s.x - x, s.y - y) < 1e-9 && Math.abs(s.depth - 9) < 1e-9);
  }
});

test('the camera never jumps and never crosses a wall', () => {
  const g = new Stage(script, A);
  let last = g.camera(0);
  script.stops.forEach((stop, i) => {
    g.go(i);
    for (let t = 0; t <= stop.travel; t += 8) {
      const c = g.camera(g.since + t);
      assert.ok(Math.hypot(c.x - last.x, c.z - last.z) < 0.08, `stop ${i} at ${t} ms jumps`);
      assert.ok(Math.abs(c.yaw - last.yaw) < 0.45, `stop ${i} at ${t} ms spins`);
      for (const b of g.boxes) assert.ok(!(c.x > b[0] - 0.3 && c.x < b[3] + 0.3 && c.z > b[2] - 0.3 && c.z < b[5] + 0.3 && b[1] < 2 && b[4] > 1.2), `stop ${i} at ${t} ms is inside ${b}`);
      last = c;
    }
  });
});

test('every enemy starts out of sight and can be shot once out', () => {
  for (const aspect of [16 / 9, 16 / 10]) script.stops.forEach((stop, i) => stop.waves.forEach((wave, w) => wave.forEach((d, n) => {
    if (d.type === 'boss') return;
    const g = new Stage(script, aspect), name = `stop ${i} wave ${w} enemy ${n}`;
    jump(g, i, w);
    const e = g.enemies[n];
    if (d.type !== 'runner') assert.ok(hidden(g, e), `${name} shows while hiding`);
    e.phase = 'aim'; e.t0 = g.time; e.until = g.time + 1000;
    assert.ok(visible(g, e), `${name} cannot be shot`);
  })));
});

test('magazine runs dry, reload fills it', () => {
  const g = new Stage(script, A);
  for (let i = 0; i < RULES.magazine; i++) assert.equal(g.shoot(0.5, 0.2).result, 'miss');
  assert.equal(g.shoot(0.5, 0.2).result, 'empty');
  assert.equal(g.reload(), true); assert.equal(g.ammo, RULES.magazine); assert.equal(g.reload(), false);
});

test('a shot is judged by the moment the player saw', () => {
  const g = new Stage(script, A);
  jump(g, 2, 0);
  for (let t = 0; t < 2000; t += 10) g.update(10);
  const e = g.enemies[0], s = g.toScreen(g.aimPoint(e, g.time - 60), g.time - 60);
  assert.equal(g.shoot(s.x, s.y, g.time - 60).part, 'head');
});

test('two attacks never land together', () => {
  const g = new Stage(script, A, seeded(3));
  jump(g, 1, 3);
  for (let t = 0; t < 5000; t += 8) {
    g.update(8);
    const at = g.enemies.map((e) => e.attackAt).filter((x) => x > g.time).sort((a, b) => a - b);
    for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= RULES.gap - 1);
  }
});

test('the boss only bleeds through the open core', () => {
  const g = new Stage(script, A);
  jump(g, 3);
  g.update(10);
  const hp = g.boss.hp, s = g.toScreen([g.position(g.boss)[0], 2.5, g.position(g.boss)[2]]);
  assert.equal(g.shoot(s.x, s.y).result, 'clink'); assert.equal(g.boss.hp, hp);
});

test('standing still loses, continuing keeps the place', () => {
  const g = play({ reaction: null });
  assert.equal(g.phase, 'dead');
  const at = [g.index, g.wave]; g.resume();
  assert.deepEqual([g.index, g.wave, g.life, g.phase], [...at, RULES.life, 'fight']);
});

test('length and difficulty for three kinds of player', () => {
  const run = (o) => [1, 2, 3, 4, 5].map((seed) => play({ ...o, seed: seed * 991 }));
  const mean = (l, f) => l.reduce((s, g) => s + f(g), 0) / l.length;
  const out = {};
  for (const [name, o] of Object.entries({ good: { reaction: 650, accuracy: 0.9 }, usual: { reaction: 950, accuracy: 0.8 }, slow: { reaction: 1500, accuracy: 0.6 } })) {
    const l = run(o);
    assert.ok(l.every((g) => g.phase === 'clear'), `${name} finishes`);
    out[name] = { seconds: mean(l, (g) => g.time / 1000), continues: mean(l, (g) => g.stats.continues), life: mean(l, (g) => g.life) };
    console.log(name, JSON.stringify(out[name]));
  }
  assert.ok(out.usual.seconds > 85 && out.usual.seconds < 160);
  assert.ok(out.good.continues < 1); assert.ok(out.slow.continues >= 1);
});
