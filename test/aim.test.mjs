import test from 'node:test';
import assert from 'node:assert/strict';
import { pointing, calibrate, project, Tracker, Trail, EdgeSlip, CORNERS, level, sensitivity, rolling } from '../public/aim.js';
const D = 180 / Math.PI;
const aimAt = (u, v, d, yaw0 = 0) => { const x = u - 0.5, y = (0.5 - v) * 9 / 16; return { yaw: yaw0 + Math.atan2(x, d) * D, pitch: Math.atan2(y, Math.hypot(x, d)) * D }; };

test('pointing: turning right and up are positive', () => {
  assert.ok(Math.abs(pointing(350, 0).yaw - 10) < 1e-9);
  assert.ok(Math.abs(pointing(0, 20).pitch - 20) < 1e-9);
});
test('two-corner calibration covers the screen, also across the 180 degree seam', () => {
  for (const d of [0.8, 1.5, 3]) for (const yaw0 of [0, 179, -179]) {
    const n = (p) => ({ ...p, yaw: ((p.yaw + 540) % 360) - 180 });
    const cal = calibrate(...CORNERS.map((c) => n(aimAt(c.x, c.y, d, yaw0))));
    let worst = 0;
    for (let u = 0; u <= 1; u += 0.1) for (let v = 0; v <= 1; v += 0.1) { const a = n(aimAt(u, v, d, yaw0)), p = project(cal, a.yaw, a.pitch); worst = Math.max(worst, Math.hypot(p.x - u, (p.y - v) * 9 / 16)); }
    console.log(`  d=${d} worst error ${(worst * 100).toFixed(2)}% of width`);
    assert.ok(worst < 0.04);
  }
});
test('bad calibration is refused', () => {
  assert.equal(calibrate({ yaw: 10, pitch: 10 }, { yaw: -10, pitch: -10 }), null);
  assert.equal(calibrate({ yaw: 0, pitch: 0 }, { yaw: 0.5, pitch: 0 }), null);
});
function run(fn, noise, net = 5) {
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 * 2 - 1; };
  const tr = new Tracker(), out = []; let q = [], next = 0;
  for (let t = 0; t < 4000; t += 1000 / 120) {
    while (next <= t) { q.push({ t: next, a: fn(next) + rnd() * noise, at: next + net + Math.abs(rnd()) * 4 }); next += 1000 / 60; }
    while (q.length && q[0].at <= t) { const m = q.shift(); tr.push(m.t, m.a, 0, m.at); }
    if (t > 600) out.push({ t, y: tr.at(t).yaw });
  }
  return out;
}
test('steady hand: jitter shrinks', () => {
  const o = run(() => 0, 0.12), rms = Math.sqrt(o.reduce((n, p) => n + p.y ** 2, 0) / o.length);
  console.log(`  noise 0.069 deg rms -> ${rms.toFixed(3)}`);
  assert.ok(rms < 0.045);
});
test('swinging aim: lag under one frame', () => {
  for (const [amp, hz] of [[10, 0.5], [15, 1], [10, 2]]) {
    const fn = (t) => amp * Math.sin(2 * Math.PI * hz * t / 1000), o = run(fn, 0.03);
    let best = 0, be = Infinity;
    for (let lag = -40; lag < 90; lag++) { const e = o.reduce((n, p) => n + (p.y - fn(p.t - lag)) ** 2, 0); if (e < be) { be = e; best = lag; } }
    console.log(`  ${amp} deg ${hz} Hz: lag ${best} ms, shape error ${Math.sqrt(be / o.length).toFixed(2)} deg`);
    assert.ok(Math.abs(best) <= 16);
  }
});
test('flick and stop: overshoot stays small', () => {
  const fn = (t) => { const k = Math.min(1, Math.max(0, (t - 1000) / 180)); return 20 * k * k * (3 - 2 * k); };
  const over = Math.max(...run(fn, 0).map((p) => p.y)) - 20;
  console.log(`  overshoot ${over.toFixed(2)} deg of a 20 deg flick`);
  assert.ok(over < 1.5);
});
test('tap jolt does not reach calibration', () => {
  const tr = new Tracker();
  for (let t = 0; t <= 1000; t += 16) tr.push(t, t > 965 ? 3 : 0, 0, t + 5);
  assert.ok(Math.abs(tr.steady(1000).yaw) < 0.01);
});
test('trail returns what was on screen', () => {
  const tr = new Trail(); tr.add(0, 0, 0); tr.add(10, 1, 2);
  assert.deepEqual(tr.at(5), { t: 5, x: 0.5, y: 1 });
});

export function stalls(T) {
  const fn = (t) => 15 * Math.sin(2 * Math.PI * 0.6 * t / 1000), tr = new T(), q = []; let next = 0, prev = null, jump = 0, err = 0, n = 0;
  for (let t = 0; t < 6000; t += 1000 / 60) {
    while (next <= t) { const at = next + 5, ph = at % 700; q.push({ t: next, a: fn(next), at: ph < 120 ? at - ph + 120 : at }); next += 1000 / 60; }
    while (q.length && q[0].at <= t) { const m = q.shift(); tr.push(m.t, m.a, 0, t); }
    if (t < 1000) { prev = null; continue; }
    const y = tr.at(t).yaw; if (prev != null) jump = Math.max(jump, Math.abs(y - prev - (fn(t) - fn(t - 1000 / 60)))); prev = y; err += (y - fn(t)) ** 2; n++;
  }
  return { jump, rms: Math.sqrt(err / n) };
}
test('Wi-Fi stall: the aim glides instead of freezing and jumping', async () => {
  const s = stalls(Tracker); console.log(`  worst unwanted step ${s.jump.toFixed(2)} deg, rms ${s.rms.toFixed(2)}`);
  if (process.env.OLD) { const o = stalls((await import(process.env.OLD)).Tracker); console.log(`  before: step ${o.jump.toFixed(2)} deg, rms ${o.rms.toFixed(2)}`); }
  assert.ok(s.jump < 0.7);
});
export function uneven(T) {
  const tr = new T(); let worst = 0;
  for (let i = 0; i < 120; i++) { const t = i * 16.7, stamp = i % 6 === 5 ? t + 15 : t; tr.push(stamp, 60 * t / 1000, 0, stamp + 5); if (i > 30) worst = Math.max(worst, Math.abs(tr.last.vy - 60)); }
  return worst;
}
test('uneven sensor timestamps do not fake speed', async () => {
  console.log(`  speed error ${uneven(Tracker).toFixed(0)} of 60 deg/s`);
  if (process.env.OLD) console.log(`  before: ${uneven((await import(process.env.OLD)).Tracker).toFixed(0)} deg/s`);
  assert.ok(uneven(Tracker) < 45);
});
const CAL = () => ({ yaw: 0, pitch: 0, halfYaw: 15, halfPitch: 8 });
const hold = (e, c, from, to, ms) => { for (let t = 0; t <= ms; t += 16) e.update(c, 0, from + (to - from) * t / ms, 16); };
test('pushing past the bottom edge compensates as soon as the phone comes back', () => {
  const e = new EdgeSlip(), c = CAL(); hold(e, c, 0, -19, 700); hold(e, c, -19, -19, 400);
  const y = project(c, 0, -19).y; assert.ok(Math.abs(y - 1) < 0.02, `y ${y}`); assert.ok(project(c, 0, -17).y < 0.92);
});
test('a quick flick past the edge changes nothing', () => {
  const e = new EdgeSlip(), c = CAL(); hold(e, c, 0, -14, 60); hold(e, c, -14, 0, 60); assert.equal(c.pitch, 0);
});
test('lowering the phone to rest changes nothing', () => {
  for (const ms of [400, 1500]) { const e = new EdgeSlip(), c = CAL(); hold(e, c, 0, -60, ms); hold(e, c, -60, -60, 2000); hold(e, c, -60, 0, ms); assert.ok(Math.abs(c.pitch) < 0.01, `${ms}: ${c.pitch}`); }
});

test('lopsided calibration is squared up, a correct one is left alone', () => {
  const A = 16 / 9, l = level({ yaw: 0, pitch: 0, halfYaw: 7.11, halfPitch: 7.34 }, A);
  console.log(`  7.1 x 7.3 -> ${l.halfYaw.toFixed(1)} x ${l.halfPitch.toFixed(1)}`);
  const px = (project(l, 1, 0).x - 0.5) * A, py = 0.5 - project(l, 0, 1).y;
  assert.ok(Math.abs(px / py - 1) < 0.04, `${px} ${py}`); assert.ok(l.halfYaw > 12);
  const c = calibrate(...CORNERS.map((p) => aimAt(p.x, p.y, 1.5))), g = level(c, A);
  assert.ok(Math.abs(g.halfYaw - c.halfYaw) < 0.01 && Math.abs(g.halfPitch - c.halfPitch) < 0.01);
  assert.ok(Math.abs(level({ yaw: 0, pitch: 0, halfYaw: 4, halfPitch: 2 }, A).halfYaw - 12) < 0.01);
});

test('sensitivity scales both axes alike', () => {
  const c = CAL(), s = sensitivity(c, 1.5), a = project(c, 4, 0).x - 0.5, b = project(s, 4, 0).x - 0.5;
  assert.ok(Math.abs(b / a - 1.5) < 1e-9);
  assert.ok(Math.abs((project(s, 0, 2).y - 0.5) / (project(c, 0, 2).y - 0.5) - 1.5) < 0.001);
});

test('lowering the phone leaves the aim where it was, at any speed', () => {
  for (const speed of [4, 12, 40, 250]) for (const depth of [18, 45, 60]) {
    const cal = { yaw: 10, pitch: 5, halfYaw: 20, halfPitch: 11 }, slip = new EdgeSlip();
    const step = (yaw, pitch) => slip.update(cal, yaw, pitch, 8);
    for (let p = 5; p > 5 - depth; p -= speed * 0.008) step(10 + (5 - p) * 0.8, p);
    for (let i = 0; i < 200; i++) step(10 + depth * 0.8, 5 - depth);
    for (let p = 5 - depth; p < 5; p += speed * 0.008) step(10 + (5 - p) * 0.8, p);
    assert.ok(Math.abs(cal.pitch - 5) < (depth > 40 ? 0.01 : 10.01) && Math.abs(cal.yaw - 10) < 0.01, `speed ${speed} depth ${depth}: ${cal.yaw} ${cal.pitch}`);
  }
});

test('a hundred slow pushes never carry the reference away', () => {
  const cal = { yaw: 0, pitch: 0, halfYaw: 20, halfPitch: 11 }, slip = new EdgeSlip();
  for (let n = 0; n < 100; n++) { for (let i = 0; i < 80; i++) slip.update(cal, 0, cal.pitch - 25, 8); for (let i = 0; i < 20; i++) slip.update(cal, 0, cal.pitch, 8); assert.ok(Math.abs(cal.pitch) <= 10.01); }
});

test('wrist twist is read without a jump when the sensor flips', () => {
  assert.equal(rolling(10, 35), 35); assert.equal(rolling(10, -60), -60);
  assert.ok(Math.abs(rolling(10, 89) - rolling(170, -89)) < 3);
});
