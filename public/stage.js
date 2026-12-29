const RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * (3 - 2 * k);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const RULES = { life: 5, energy: 8, scatter: 600, floatHit: 4000, floatMiss: 7000, pull: 0.085, fov: 50, eye: 1.6, margin: 0.012, late: 80, shield: 1200, gap: 800 };
export const POWERS = {
  ray: { cost: 1 },
  fire: { cost: 2, speed: 26, radius: 2, damage: 2 },
  ice: { cost: 2, reach: 0.19, freeze: 2800, hold: 1300 },
};
const HP = { gun: 1, heavy: 4, runner: 2, shot: 1, boss: 18 };
const POINTS = { gun: 100, heavy: 250, runner: 150, shot: 50, boss: 3000 };
const RUN_SPEED = 5.2;
const TAN = Math.tan(RULES.fov / 2 * RAD);

export function place(stop, [x, ahead, y = 0]) {
  const s = Math.sin(stop.yaw * RAD), c = Math.cos(stop.yaw * RAD);
  return [stop.p[0] + x * c + ahead * s, y, stop.p[1] + x * s - ahead * c];
}

function boxAt(stop, x, ahead, y, w, h, d) {
  const a = place(stop, [x - w / 2, ahead - d / 2]), b = place(stop, [x + w / 2, ahead + d / 2]);
  return [Math.min(a[0], b[0]), y, Math.min(a[2], b[2]), Math.max(a[0], b[0]), y + h, Math.max(a[2], b[2])];
}

function facadeBoxes(stop, f) {
  const half = f.width / 2, cuts = (i, lo, hi) => [...new Set([lo, hi, ...f.holes.flatMap((h) => [h[i], h[i + 1]])])].sort((a, b) => a - b);
  const xs = cuts(0, -half, half), ys = cuts(2, 0, f.height), out = [];
  for (let i = 1; i < xs.length; i++) for (let j = 1; j < ys.length; j++) {
    const x = (xs[i - 1] + xs[i]) / 2, y = (ys[j - 1] + ys[j]) / 2;
    if (f.holes.some((h) => x > h[0] && x < h[1] && y > h[2] && y < h[3])) continue;
    out.push(boxAt(stop, x, f.at, ys[j - 1], xs[i] - xs[i - 1], ys[j] - ys[j - 1], f.depth));
  }
  out.push(boxAt(stop, 0, f.at + 2.2, f.floor - 0.2, f.width, 0.2, 3.9));
  return out;
}

export const buildBoxes = (script) => [
  ...script.walls,
  ...script.stops.flatMap((s) => [...s.boxes.map((b) => boxAt(s, b.at[0], b.at[1], 0, ...b.size)), ...(s.facade ? facadeBoxes(s, s.facade) : [])]),
];

function buildLeg(from, stop) {
  const pts = [from, ...stop.via, stop].map((w) => [w.p[0], w.p[1], w.yaw, w.pitch]);
  const at = (u) => {
    const i = Math.min(Math.floor(u), pts.length - 2), k = u - i;
    const [a, b, c, d] = [pts[i - 1] ?? pts[i], pts[i], pts[i + 1], pts[i + 2] ?? pts[i + 1]];
    return b.map((_, n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * k + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k * k + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k ** 3));
  };
  const table = [{ u: 0, d: 0 }];
  let last = at(0);
  for (let i = 1; i <= 240; i++) {
    const u = (pts.length - 1) * i / 240, p = at(u);
    table.push({ u, d: table[i - 1].d + Math.hypot(p[0] - last[0], p[1] - last[1]) });
    last = p;
  }
  const length = table[240].d;
  return (k) => {
    const d = ease(clamp(k, 0, 1)) * length;
    const i = Math.max(1, table.findIndex((t) => t.d >= d)), a = table[i - 1], b = table[i];
    const [x, z, yaw, pitch] = at(mix(a.u, b.u, clamp((d - a.d) / (b.d - a.d || 1), 0, 1)));
    return { x, z, yaw, pitch, y: RULES.eye + 0.035 * Math.sin(d * 3.4) * Math.sin(Math.PI * clamp(k, 0, 1)) };
  };
}

export function hitBox(o, d, b, m = 0) {
  let near = 0, far = Infinity;
  for (let i = 0; i < 3; i++) {
    const lo = (b[i] - m - o[i]) / d[i], hi = (b[i + 3] + m - o[i]) / d[i];
    if (Number.isNaN(lo) || Number.isNaN(hi)) return null;
    near = Math.max(near, Math.min(lo, hi)); far = Math.min(far, Math.max(lo, hi));
  }
  return near <= far ? near : null;
}

export class Stage {
  constructor(script, aspect, random = Math.random) {
    this.script = script; this.aspect = aspect; this.random = random;
    this.boxes = buildBoxes(script);
    this.legs = script.stops.map((s, i) => buildLeg(i ? script.stops[i - 1] : script.start, s));
    this.time = 0; this.life = RULES.life; this.energy = RULES.energy; this.motes = []; this.blasts = []; this.enemies = []; this.events = []; this.lastHurt = -Infinity;
    this.stats = { score: 0, shots: 0, hits: 0, heads: 0, streak: 0, best: 0, continues: 0, kills: 0 };
    this.go(0);
  }

  get stop() { return this.script.stops[this.index]; }
  get boss() { return this.enemies.find((e) => e.type === 'boss'); }
  emit(k, o = {}) { this.events.push({ k, t: this.time, ...o }); }
  drain() { return this.events.splice(0); }

  go(i) { this.index = i; this.phase = 'move'; this.since = this.time; this.enemies = []; for (const m of this.motes) this.recall(m, 700); this.emit('go'); }

  launch(i) {
    this.wave = i;
    this.enemies = this.stop.waves[i].map((d) => ({
      type: d.type, hp: HP[d.type], rise: d.rise, at: place(this.stop, d.at), from: place(this.stop, d.from),
      phase: 'wait', t0: this.time, until: this.time + d.delay, attackAt: null, hitAt: -Infinity, frozen: 0,
    }));
  }

  resume() {
    this.life = RULES.life; this.energy = RULES.energy; this.motes = []; this.blasts = []; this.lastHurt = this.time;
    const hp = this.boss?.hp;
    this.stats = { ...this.stats, score: 0, streak: 0, continues: this.stats.continues + 1 };
    this.phase = 'fight'; this.launch(this.wave);
    if (hp) this.boss.hp = hp;
  }

  camera(t = this.time) { return this.legs[this.index](this.phase === 'move' ? (t - this.since) / this.stop.travel : 1); }

  basis(t) {
    const c = this.camera(t), sy = Math.sin(c.yaw * RAD), cy = Math.cos(c.yaw * RAD), sp = Math.sin(c.pitch * RAD), cp = Math.cos(c.pitch * RAD);
    return { o: [c.x, c.y, c.z], f: [sy * cp, sp, -cy * cp], r: [cy, 0, sy], u: [-sy * sp, cp, cy * sp] };
  }

  ray(x, y, t) {
    const b = this.basis(t), nx = (2 * x - 1) * TAN * this.aspect, ny = (1 - 2 * y) * TAN;
    return { o: b.o, d: b.f.map((v, i) => v + nx * b.r[i] + ny * b.u[i]) };
  }

  toScreen(p, t = this.time) {
    const b = this.basis(t), v = p.map((n, i) => n - b.o[i]), depth = dot(v, b.f);
    return { x: 0.5 + dot(v, b.r) / (2 * depth * TAN * this.aspect), y: 0.5 - dot(v, b.u) / (2 * depth * TAN), depth, scale: 1 / (2 * depth * TAN) };
  }

  position(e, t = this.time) {
    const k = clamp((t - e.t0) / (e.until - e.t0 || 1), 0, 1);
    if (e.type === 'boss') { const s = place(this.stop, [2.2 * Math.sin((t - e.born) / 1300), 14]); return e.born ? s : e.at; }
    if (e.type === 'shot') return [mix(e.from[0], e.at[0], k), mix(e.from[1], e.at[1], k) + Math.sin(Math.PI * k) * 1.1, mix(e.from[2], e.at[2], k)];
    const f = e.phase === 'wait' || e.phase === 'hide' ? 0 : e.phase === 'in' ? ease(k) : e.phase === 'run' ? k : e.phase === 'back' ? 1 - ease(k) : 1;
    return e.from.map((v, i) => mix(v, e.at[i], f));
  }

  parts(e, t = this.time) {
    const p = this.position(e, t);
    if (e.type === 'shot') return [{ part: 'shot', c: p, r: 0.3 }];
    if (e.type === 'boss') {
      const out = [{ part: 'armor', box: [p[0] - 1.5, 0, p[2] - 1, p[0] + 1.5, 4, p[2] + 1] }];
      if (e.phase === 'open') out.unshift({ part: 'core', c: this.core(p), r: 0.62 });
      return out;
    }
    const k = e.type === 'heavy' ? 1.2 : 1, crouch = this.crouch(e, t), h = 1.4 * k - crouch;
    return [
      { part: 'head', c: [p[0], p[1] + h + 0.24 * k, p[2]], r: 0.24 * k },
      { part: 'body', box: [p[0] - 0.33 * k, p[1], p[2] - 0.33 * k, p[0] + 0.33 * k, p[1] + h, p[2] + 0.33 * k] },
    ];
  }

  crouch(e, t = this.time) {
    if (!e.rise) return 0;
    const k = clamp((t - e.t0) / (e.until - e.t0 || 1), 0, 1);
    return 0.75 * (e.phase === 'in' ? 1 - k : e.phase === 'back' ? k : e.phase === 'wait' || e.phase === 'hide' ? 1 : 0);
  }

  core(p) { const n = place(this.stop, [0, -1.05]), s = place(this.stop, [0, 0]); return [p[0] + n[0] - s[0], 2.5, p[2] + n[2] - s[2]]; }

  aimPoint(e, t = this.time) { const q = this.parts(e, t)[0]; return q.c ?? [(q.box[0] + q.box[3]) / 2, (q.box[1] + q.box[4]) / 2, (q.box[2] + q.box[5]) / 2]; }

  wall(ray) {
    let best = Infinity;
    for (const b of this.boxes) { const t = hitBox(ray.o, ray.d, b); if (t != null && t > 0) best = Math.min(best, t); }
    return best;
  }

  schedule(at) {
    const taken = this.enemies.map((e) => e.attackAt).filter((t) => t > this.time);
    while (taken.some((t) => Math.abs(t - at) < RULES.gap)) at += 100;
    return at;
  }

  set(e, phase, ms) { e.phase = phase; e.t0 = e.until; e.until = e.t0 + ms; }

  hurt(e) {
    this.emit('attack', { p: this.aimPoint(e) });
    if (this.time - this.lastHurt < RULES.shield) return;
    this.lastHurt = this.time; this.life--; this.stats.streak = 0;
    this.emit('hurt');
    if (this.life <= 0) { this.phase = 'dead'; this.emit('dead'); }
  }

  advance(e) {
    if (e.type === 'boss') return this.advanceBoss(e);
    if (e.type === 'shot') { e.gone = true; return this.hurt(e); }
    if (e.phase === 'wait' && e.type === 'runner') {
      const ms = Math.hypot(e.at[0] - e.from[0], e.at[2] - e.from[2]) / RUN_SPEED * 1000;
      e.warnAt = e.until; e.attackAt = this.schedule(e.until + ms + 500);
      return this.set(e, 'run', ms);
    }
    if (e.phase === 'wait' || e.phase === 'hide') return this.set(e, 'in', 400);
    if (e.phase === 'in' || e.phase === 'run') {
      if (e.phase === 'in') { e.warnAt = e.until; e.attackAt = this.schedule(e.until + this.stop.aim); }
      return this.set(e, 'aim', Math.max(100, e.attackAt + RULES.late - e.until));
    }
    if (e.phase === 'aim') {
      this.hurt(e);
      if (e.type !== 'runner') { e.attackAt = null; return this.set(e, 'fire', 300); }
      e.warnAt = e.until; e.attackAt = this.schedule(e.until + 1700);
      return this.set(e, 'aim', e.attackAt + RULES.late - e.until);
    }
    if (e.phase === 'fire') return this.set(e, 'back', 450);
    this.set(e, 'hide', 700 + 700 * this.random());
  }

  advanceBoss(e) {
    e.born ??= this.time;
    if (e.phase === 'wait' || e.phase === 'open') { e.volley = e.hp > 9 ? 2 : 3; return this.set(e, 'closed', 1300); }
    if (e.phase === 'closed' || e.phase === 'volley') {
      if (e.volley > 0) {
        const side = [-1.1, 1.1, 0][e.volley % 3], c = this.core(this.position(e));
        this.enemies.push({ type: 'shot', hp: 1, from: c, at: place(this.stop, [side, 1.2, 1.5]), phase: 'fly', t0: this.time, warnAt: this.time, until: this.time + 2500, attackAt: this.time + 2500, hitAt: -Infinity, frozen: 0 });
        this.emit('launch', { p: c });
        e.volley--;
        return this.set(e, 'volley', e.volley ? 850 : 1900);
      }
      e.taken = 0; e.held = false;
      this.emit('open');
      return this.set(e, 'open', 2800);
    }
  }

  scatter(h, amount) {
    if (amount <= 0) return;
    const s = this.toScreen(h.p), a = this.random() * Math.PI * 2, far = 0.1 + 0.07 * this.random();
    const x = clamp(s.x + Math.cos(a) * far / this.aspect, 0.08, 0.92), y = clamp(s.y + Math.sin(a) * far, 0.12, 0.72);
    const ray = this.ray(x, y, this.time), depth = Math.min(s.depth, 14);
    this.motes.push({ amount, from: h.p, at: ray.o.map((v, i) => v + ray.d[i] * depth), born: this.time, home: this.time + (h.e && h.part !== 'armor' ? RULES.floatHit : RULES.floatMiss), seed: a, fly: null });
  }

  recall(m, ms) { if (!m.fly) m.fly = { t0: this.time, ms }; }

  mote(m, t = this.time) {
    const k = 1 - (1 - clamp((t - m.born) / RULES.scatter, 0, 1)) ** 3;
    return { p: m.from.map((v, i) => mix(v, m.at[i], k)), gathered: k, ready: t - m.born >= RULES.scatter, home: m.fly ? clamp((t - m.fly.t0) / m.fly.ms, 0, 1) : 0 };
  }

  gather(aim) {
    for (const m of this.motes) {
      if (m.fly || this.time - m.born < RULES.scatter) continue;
      const q = this.toScreen(m.at);
      if (aim && Math.hypot((q.x - aim.x) * this.aspect, q.y - aim.y) < RULES.pull) this.recall(m, 260);
      else if (this.time >= m.home) this.recall(m, 700);
    }
    this.motes = this.motes.filter((m) => {
      if (!m.fly || this.time - m.fly.t0 < m.fly.ms) return true;
      this.energy = Math.min(RULES.energy, this.energy + m.amount); this.emit('gain');
      return false;
    });
  }

  update(dt, aim) {
    if (this.phase === 'dead' || this.phase === 'clear') { this.time += dt; return; }
    this.time += dt;
    this.gather(aim);
    for (const e of this.enemies) if (e.frozen > 0) { const d = Math.min(dt, e.frozen); e.frozen -= d; e.t0 += d; e.until += d; if (e.attackAt) { e.attackAt += d; e.warnAt += d; } }
    for (const b of this.blasts.filter((x) => this.time >= x.at)) this.explode(b);
    this.blasts = this.blasts.filter((x) => this.time < x.at);
    if (this.phase === 'move') {
      if (this.time - this.since < this.stop.travel) return;
      this.phase = 'fight'; this.launch(0);
    }
    for (const e of [...this.enemies]) while (!e.gone && this.time >= e.until && this.phase === 'fight') this.advance(e);
    this.enemies = this.enemies.filter((e) => !e.gone);
    if (this.phase !== 'fight' || this.enemies.length) return;
    if (this.quietUntil == null) this.quietUntil = this.time + 450;
    if (this.time < this.quietUntil) return;
    this.quietUntil = null;
    if (this.wave + 1 < this.stop.waves.length) this.launch(this.wave + 1);
    else if (this.index + 1 < this.script.stops.length) this.go(this.index + 1);
    else { this.phase = 'clear'; this.emit('clear'); }
  }

  trace(x, y, t) {
    const ray = this.ray(x, y, t), wall = this.wall(ray);
    let best = null;
    for (const e of this.enemies) {
      if (e.phase === 'wait') continue;
      for (const q of this.parts(e, t)) {
        let depth, off;
        if (q.c) {
          const v = q.c.map((n, i) => n - ray.o[i]);
          depth = dot(v, ray.d) / dot(ray.d, ray.d);
          if (depth <= 0) continue;
          off = Math.hypot(...v.map((n, i) => n - ray.d[i] * depth)) / (q.r + RULES.margin * 2 * TAN * depth);
          if (off > 1) continue;
        } else {
          const near = hitBox(ray.o, ray.d, q.box);
          depth = near ?? hitBox(ray.o, ray.d, q.box, RULES.margin * 2 * TAN * this.toScreen(this.position(e, t), t).depth);
          if (depth == null) continue;
          off = near == null ? 1.5 : 1.1;
        }
        if (depth - (q.r ?? 0) > wall) continue;
        const rank = depth + off * 0.1 - (q.part === 'core' ? 2 : 0);
        if (!best || rank < best.rank) best = { e, part: q.part, depth, rank };
      }
    }
    const depth = best?.depth ?? Math.min(wall, 60);
    return { ...best, depth, p: ray.o.map((v, i) => v + ray.d[i] * depth) };
  }

  center(e, t = this.time) {
    if (e.type === 'boss') return this.core(this.position(e, t));
    const p = this.position(e, t);
    return e.type === 'shot' ? p : [p[0], p[1] + 0.95 - this.crouch(e, t) / 2, p[2]];
  }

  strike(e, damage, part, p) {
    const s = this.stats, shatter = e.frozen > 0;
    e.hitAt = this.time; e.frozen = 0;
    if (part === 'head') s.heads++;
    e.hp -= shatter ? damage * 2 : damage;
    const dead = e.hp <= 0, bonus = 10 * Math.min(s.streak, 10);
    const points = bonus + (part === 'head' ? 100 : 0) + (part === 'core' ? 50 : 0) + (shatter ? 50 : 0) + (dead ? POINTS[e.type] : 0);
    if (shatter) this.emit('shatter', { p });
    if (dead) {
      e.gone = true; s.kills++;
      this.emit('kill', { p, type: e.type, corpse: { ...e, pos: this.position(e), low: this.crouch(e) } });
      if (e.type === 'boss') { for (const o of this.enemies) o.gone = true; this.lastHurt = this.time; }
      this.enemies = this.enemies.filter((o) => !o.gone);
    } else {
      this.emit('hit', { p });
      if (e.type === 'boss' && (e.taken += damage) >= 6) e.until = Math.min(e.until, this.time);
    }
    s.score += points;
    return { dead, points };
  }

  score(struck) {
    const s = this.stats;
    if (struck) { s.hits++; s.streak++; s.best = Math.max(s.best, s.streak); } else s.streak = 0;
  }

  shoot(x, y, t = this.time, power = 'ray', free = false) {
    if (this.phase === 'dead' || this.phase === 'clear') return { result: 'none' };
    const cost = free ? 0 : POWERS[power].cost;
    if (this.energy < cost) { this.emit('empty'); return { result: 'empty' }; }
    this.energy -= cost;
    const counts = this.phase === 'fight' && this.enemies.length > 0;
    if (counts) this.stats.shots++;
    const h = this.trace(x, y, t);
    this.emit('cast', { power, p: h.p });
    if (power === 'fire') return this.throwFire(h, counts, cost);
    if (power === 'ice') return this.castIce(x, y, t, h, counts, cost);
    if (!h.e) { if (counts) this.score(false); this.scatter(h, cost); this.emit('miss', { p: h.p }); return { result: 'miss', p: h.p }; }
    if (h.part === 'armor') { this.stats.hits++; this.scatter(h, cost); this.emit('clink', { p: h.p }); return { result: 'clink', p: h.p }; }
    this.score(true);
    const { dead, points } = this.strike(h.e, h.part === 'head' ? 2 : 1, h.part, h.p);
    this.scatter(h, cost + (dead ? 1 : 0));
    return { result: dead ? 'kill' : 'hit', part: h.part, points, p: h.p };
  }

  throwFire(h, counts, cost) {
    const flight = clamp(h.depth / POWERS.fire.speed * 1000, 120, 900);
    this.blasts.push({ p: h.p, e: h.e, part: h.part, cost, off: h.e && this.center(h.e).map((v, i) => h.p[i] - v), counts, born: this.time, at: this.time + flight });
    return { result: 'thrown', p: h.p };
  }

  blastPoint(b) { return b.e && this.enemies.includes(b.e) ? (b.p = this.center(b.e).map((v, i) => v + b.off[i])) : b.p; }

  explode(b) {
    const p = this.blastPoint(b), { radius, damage } = POWERS.fire;
    this.emit('blast', { p });
    const near = this.enemies.filter((e) => e.phase !== 'wait' && !e.gone && Math.hypot(...this.center(e).map((v, i) => v - p[i])) < radius + (e === b.e ? 9 : 0));
    const open = near.filter((e) => e.type !== 'boss' || (e.phase === 'open' && (e !== b.e || b.part === 'core')));
    if (near.length > open.length) this.emit('clink', { p });
    if (b.counts || open.length) this.score(open.length > 0);
    let kills = 0;
    for (const e of open) if (!e.gone) { const at = this.center(e), r = this.strike(e, damage, e.type === 'boss' ? 'core' : 'body', at); kills += r.dead; this.emit('points', { p: at, points: r.points }); }
    this.scatter({ p, e: open[0] }, b.cost + kills);
  }

  castIce(x, y, t, h, counts, cost) {
    const { reach, freeze, hold } = POWERS.ice, caught = [];
    for (const e of [...this.enemies]) {
      if (e.phase === 'wait' || e.phase === 'hide' || e.gone) continue;
      const q = this.toScreen(this.aimPoint(e, t), t);
      if (e !== h.e && (q.depth < 0.5 || Math.hypot((q.x - x) * this.aspect, q.y - y) > reach || this.wall(this.ray(q.x, q.y, t)) < q.depth - 0.5)) continue;
      if (e.type === 'boss') { if (e.phase === 'open' && !e.held) { e.held = true; e.until += hold; caught.push(e); } continue; }
      caught.push(e);
      if (e.type === 'shot') this.strike(e, 1, 'shot', this.position(e)); else e.frozen = freeze;
      this.emit('freeze', { p: this.center(e) });
    }
    if (counts) this.score(caught.length > 0);
    if (h.part === 'armor' && !caught.length) this.emit('clink', { p: h.p });
    const points = caught.length * 20;
    this.stats.score += points;
    this.scatter({ p: caught.length ? this.center(caught[0]) : h.p, e: caught[0] }, cost);
    return { result: caught.length ? 'hit' : 'miss', points, p: h.p };
  }
}
