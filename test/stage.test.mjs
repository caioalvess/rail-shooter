import test from 'node:test';
import assert from 'node:assert/strict';
import { Stage, RULES, POWERS, place } from '../public/stage.js';
import script from '../public/stage1.js';

const A = 16 / 9, seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const jump = (g, i, w = 0) => { g.go(i); g.phase = 'fight'; g.launch(w); };
const hidden = (g, e) => g.parts(e).every((q) => {
  const c = q.c ?? [(q.box[0] + q.box[3]) / 2, (q.box[1] + q.box[4]) / 2, (q.box[2] + q.box[5]) / 2], s = g.toScreen(c);
  return s.x < -0.02 || s.x > 1.02 || g.wall(g.ray(s.x, s.y)) < s.depth;
});
const visible = (g, e) => { const s = g.toScreen(g.aimPoint(e)); return s.x > 0.05 && s.x < 0.95 && s.y > 0.08 && s.y < 0.95 && g.trace(s.x, s.y, g.time).e === e; };

function play({ reaction, accuracy, pace = 380, sweeps = true, seed = 7, limit = 400000 }) {
  const rnd = seeded(seed), g = new Stage(script, A, rnd);
  let ready = 0, target = null, aim = { x: 0.5, y: 0.5 }, dry = 0;
  while (g.time < limit && g.phase !== 'clear') {
    g.update(1000 / 120, aim);
    if (!g.energy) dry += 1000 / 120;
    if (g.phase === 'dead') { if (reaction == null) break; g.resume(); }
    if (reaction == null) continue;
    if (g.energy === 0) {
      target = null;
      const m = sweeps && g.time > ready && g.motes.find((o) => !o.fly && g.mote(o).ready);
      if (m) { aim = g.toScreen(m.at); ready = g.time + 320; }
      continue;
    }
    const seen = g.enemies.filter((e) => (e.type !== 'boss' || e.phase === 'open') && !['wait', 'hide', 'back'].includes(e.phase) && visible(g, e)).sort((a, b) => (a.attackAt ?? 1e9) - (b.attackAt ?? 1e9))[0];
    if (seen !== target) { target = seen; ready = Math.max(ready, g.time + reaction); }
    if (target && g.time > ready) {
      const s = g.toScreen(g.aimPoint(target)), off = rnd() < accuracy ? 0 : 0.12;
      aim = { x: s.x + off, y: s.y }; g.shoot(aim.x, aim.y, g.time); ready = g.time + pace;
    }
  }
  g.dry = dry / g.time;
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

test('energy is never lost: it scatters, waits and comes home', () => {
  const g = new Stage(script, A, seeded(5)), far = { x: 0.5, y: -3 }, run = (ms, aim) => { for (let t = 0; t < ms; t += 8) g.update(8, aim); };
  for (let i = 0; i < RULES.energy; i++) assert.equal(g.shoot(0.5, 0.3).result, 'miss');
  assert.equal(g.shoot(0.5, 0.3).result, 'empty'); assert.equal(g.motes.length, RULES.energy);
  run(RULES.scatter - 50, { x: 0.5, y: 0.3 }); assert.equal(g.energy, 0);
  run(1500, far); assert.equal(g.energy, 0);
  const s = g.toScreen(g.motes[0].at); g.update(8, { x: s.x, y: s.y }); run(300, far); assert.ok(g.energy >= 1);
  run(RULES.floatMiss + 900, far); assert.equal(g.energy, RULES.energy); assert.equal(g.motes.length, 0);
});

test('every light can be reached with the aim', () => {
  const g = new Stage(script, A, seeded(11));
  jump(g, 1, 3);
  for (const x of [0.01, 0.5, 0.99]) for (const y of [0.01, 0.5, 0.99]) { g.energy = 8; g.shoot(x, y); const s = g.toScreen(g.motes.at(-1).at); assert.ok(s.x > 0.07 && s.x < 0.93 && s.y > 0.11 && s.y < 0.73, `${x} ${y}`); }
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

const facing = (g, n) => { const e = g.enemies[n]; e.phase = 'aim'; e.t0 = g.time; e.until = g.time + 5000; e.warnAt = g.time; e.attackAt = g.time + 5000; return e; };
const run = (g, ms) => { for (let t = 0; t < ms; t += 8) g.update(8, null); };

test('fire takes a moment, then burns everyone near the impact, even behind cover', () => {
  const g = new Stage(script, A); jump(g, 1, 0);
  const [a, b] = g.enemies; facing(g, 0); facing(g, 1); b.at = place(g.stop, [-2.4, 15.4, 3.2]); b.phase = 'hide'; b.from = b.at;
  const s = g.toScreen(g.aimPoint(a)); assert.equal(g.shoot(s.x, s.y, g.time, 'fire').result, 'thrown');
  assert.equal(g.energy, RULES.energy - POWERS.fire.cost); assert.equal(g.stats.kills, 0);
  run(g, 900); assert.equal(g.stats.kills, 2); assert.equal(g.motes.reduce((n, m) => n + m.amount, 0), POWERS.fire.cost + 2);
});

test('ice stops the attack clock and the next hit counts double', () => {
  const g = new Stage(script, A); jump(g, 1, 2);
  const e = facing(g, 0), left = e.attackAt - g.time, s = g.toScreen(g.aimPoint(e));
  assert.equal(e.type, 'heavy'); assert.equal(g.shoot(s.x, s.y, g.time, 'ice').result, 'hit');
  run(g, 2000); assert.ok(Math.abs(e.attackAt - g.time - left) < 1e-6);
  const hp = e.hp; g.shoot(s.x, s.y, g.time); assert.equal(e.hp, hp - 4); assert.equal(e.frozen, 0);
});

test('every power gives its energy back wherever it lands', () => {
  for (const power of Object.keys(POWERS)) for (const [x, y] of [[0.5, 0.1], [0.05, 0.5], [0.5, 0.5], [0.95, 0.95]]) {
    const g = new Stage(script, A); g.shoot(x, y, g.time, power); run(g, 1000);
    assert.equal(g.energy + g.motes.reduce((n, m) => n + m.amount, 0), RULES.energy, `${power} ${x} ${y}`);
  }
});

test('strong powers need two energies', () => {
  const g = new Stage(script, A); g.energy = 1;
  assert.equal(g.shoot(0.5, 0.3, g.time, 'fire').result, 'empty'); assert.equal(g.shoot(0.5, 0.3, g.time, 'ice').result, 'empty'); assert.equal(g.shoot(0.5, 0.3).result, 'miss');
});

test('standing still loses, continuing keeps the place', () => {
  const g = play({ reaction: null });
  assert.equal(g.phase, 'dead');
  const at = [g.index, g.wave]; g.resume();
  assert.deepEqual([g.index, g.wave, g.life, g.phase], [...at, RULES.life, 'fight']);
});

test('length, difficulty and energy for five kinds of player', () => {
  const mean = (l, f) => +(l.reduce((s, g) => s + f(g), 0) / l.length).toFixed(2), out = {};
  const kinds = { good: { reaction: 650, accuracy: 0.9 }, usual: { reaction: 950, accuracy: 0.7 }, slow: { reaction: 1500, accuracy: 0.6 }, spray: { reaction: 500, accuracy: 0.35, pace: 170 }, lazy: { reaction: 500, accuracy: 0.35, pace: 170, sweeps: false } };
  for (const [name, o] of Object.entries(kinds)) {
    const l = [1, 2, 3, 4, 5].map((seed) => play({ ...o, seed: seed * 991 }));
    assert.ok(l.every((g) => g.phase === 'clear'), `${name} finishes`);
    out[name] = { seconds: mean(l, (g) => g.time / 1000), continues: mean(l, (g) => g.stats.continues), dry: mean(l, (g) => g.dry * 100) };
    console.log(name, JSON.stringify(out[name]));
  }
  assert.ok(out.usual.seconds > 85 && out.usual.seconds < 160);
  assert.ok(out.good.dry < 2 && out.usual.dry < 5, 'aiming well never runs dry');
  assert.ok(out.spray.dry > 5, 'spraying does');
  assert.ok(out.lazy.seconds > out.spray.seconds, 'collecting pays off');
});
