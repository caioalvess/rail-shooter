const RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const wrap = (d) => ((d + 540) % 360 + 360) % 360 - 180;

export function pointing(alpha, beta) {
  const a = alpha * RAD, b = beta * RAD;
  const x = -Math.sin(a) * Math.cos(b), y = Math.cos(a) * Math.cos(b), z = Math.sin(b);
  return { yaw: Math.atan2(x, y) / RAD, pitch: Math.asin(clamp(z, -1, 1)) / RAD };
}

export function rolling(beta, gamma) { return wrap(Math.cos(beta * RAD) < 0 ? gamma + 180 : gamma); }

export const CORNERS = [{ x: 0.1, y: 0.12 }, { x: 0.9, y: 0.88 }];

export function calibrate(tl, br) {
  const dy = wrap(br.yaw - tl.yaw), dp = tl.pitch - br.pitch;
  if (dy < 3 || dy > 130 || dp < 1.5 || dp > 110) return null;
  return { yaw: tl.yaw + dy / 2, pitch: br.pitch + dp / 2, halfYaw: dy / 2, halfPitch: dp / 2 };
}

const MIN_HALF_YAW = 12, MAX_HALF_YAW = 32;
export function level(cal, aspect) {
  const kx = 0.5 - CORNERS[0].x, ky = (0.5 - CORNERS[0].y) / aspect, tan = (d) => Math.tan(d * RAD);
  const s = clamp(Math.max(tan(cal.halfYaw) / kx, tan(cal.halfPitch) / ky / Math.cos(cal.halfYaw * RAD)), tan(MIN_HALF_YAW) / kx, tan(MAX_HALF_YAW) / kx);
  return { ...cal, halfYaw: Math.atan(s * kx) / RAD, halfPitch: Math.atan(s * ky * Math.cos(Math.atan(s * kx))) / RAD };
}

export function sensitivity(cal, k) {
  const halfYaw = Math.atan(Math.tan(cal.halfYaw * RAD) / k) / RAD;
  const depth = Math.cos(halfYaw * RAD) / Math.cos(cal.halfYaw * RAD);
  return { ...cal, halfYaw, halfPitch: Math.atan(Math.tan(cal.halfPitch * RAD) * depth / k) / RAD };
}

export function project(cal, yaw, pitch) {
  const t = (d, half) => Math.tan(clamp(d, -80, 80) * RAD) / Math.tan(half * RAD);
  const dy = clamp(wrap(yaw - cal.yaw), -80, 80);
  const depth = Math.cos(cal.halfYaw * RAD) / Math.cos(dy * RAD);
  return {
    x: 0.5 + (0.5 - CORNERS[0].x) * t(dy, cal.halfYaw),
    y: 0.5 - (0.5 - CORNERS[0].y) * t(pitch - cal.pitch, cal.halfPitch) * depth,
  };
}

export const TUNING = { minCutoff: 2, beta: 0.5, window: 36, lead: -4, coast: 120, blend: 90 };

export class Tracker {
  constructor(tuning = TUNING) { this.k = tuning; this.reset(); }
  reset() { this.last = null; this.raw = []; this.offset = Infinity; this.offsets = []; this.lastArrival = 0; this.fix = null; }

  push(t, yaw, pitch, arrival) {
    const l = this.last;
    if (l && t <= l.t) return;
    const before = l && arrival - this.lastArrival > 40 ? this.at(arrival) : null;
    this.offsets.push({ arrival, d: arrival - t });
    while (this.offsets[0].arrival < arrival - 4000) this.offsets.shift();
    this.offset = this.offsets.reduce((m, o) => Math.min(m, o.d), Infinity);
    const ry = l ? l.ry + wrap(yaw - l.ry) : yaw;
    if (!l || t - l.t > 400) {
      this.raw = [{ t, yaw: ry, pitch }];
      this.last = { t, ry, yaw: ry, pitch, vy: 0, vp: 0 };
    } else {
      this.raw.push({ t, yaw: ry, pitch });
      while (this.raw[0].t < t - 1000) this.raw.shift();
      const { vy, vp } = this.slope(t);
      const s = 1 - Math.exp(-2 * Math.PI * (this.k.minCutoff + this.k.beta * Math.hypot(vy, vp)) * (t - l.t) / 1000);
      this.last = { t, ry, vy, vp, yaw: l.yaw + s * (ry - l.yaw), pitch: l.pitch + s * (pitch - l.pitch) };
    }
    if (before) this.pending = { before, arrival };
    else if (this.pending && arrival - this.pending.arrival > 4) this.pending = null;
    if (this.pending) {
      this.fix = null;
      const a = this.at(arrival), b = this.pending.before;
      if (Math.hypot(b.yaw - a.yaw, b.pitch - a.pitch) < 25) this.fix = { yaw: b.yaw - a.yaw, pitch: b.pitch - a.pitch, t: arrival };
    }
    this.lastArrival = arrival;
  }

  slope(t) {
    let r = this.raw.filter((p) => p.t >= t - this.k.window);
    if (r.length < 3) r = this.raw.slice(-3);
    const n = r.length, mt = r.reduce((s, p) => s + p.t, 0) / n;
    let d = 0, y = 0, q = 0;
    for (const p of r) { d += (p.t - mt) ** 2; y += (p.t - mt) * p.yaw; q += (p.t - mt) * p.pitch; }
    return d < 30 ? { vy: this.last.vy, vp: this.last.vp } : { vy: 1000 * y / d, vp: 1000 * q / d };
  }

  toScreenClock(t) { return t + this.offset; }

  at(now) {
    const l = this.last;
    if (!l) return null;
    const speed = Math.hypot(l.vy, l.vp), g = clamp((speed - 4) / 20, 0, 1), c = this.k.coast;
    const age = Math.max(0, now - this.toScreenClock(l.t));
    const ahead = g * (c * (1 - Math.exp(-age / c)) + this.k.lead) / 1000;
    const f = this.fix ? Math.exp(-Math.max(0, now - this.fix.t) / this.k.blend) : 0;
    return { yaw: l.yaw + l.vy * ahead + f * (this.fix?.yaw ?? 0), pitch: l.pitch + l.vp * ahead + f * (this.fix?.pitch ?? 0) };
  }

  steady(t) {
    let s = this.raw.filter((r) => r.t >= t - 180 && r.t <= t - 40);
    if (!s.length) s = this.raw.slice(-1);
    if (!s.length) return null;
    return { yaw: s.reduce((n, r) => n + r.yaw, 0) / s.length, pitch: s.reduce((n, r) => n + r.pitch, 0) / s.length };
  }
}

export class Trail {
  constructor() { this.p = []; }
  add(t, x, y) { this.p.push({ t, x, y }); while (this.p[0].t < t - 1000) this.p.shift(); }
  at(t) {
    const p = this.p;
    if (!p.length) return null;
    if (t <= p[0].t) return p[0];
    for (let i = p.length - 1; i > 0; i--) if (p[i - 1].t <= t) {
      const a = p[i - 1], b = p[i], f = clamp((t - a.t) / (b.t - a.t || 1), 0, 1);
      return { t, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    return p[p.length - 1];
  }
}

const HOLD = 150, FOLLOW = 60, REST = 25, DROP = 15, GIVE = 10;
export class EdgeSlip {
  constructor() { this.reset(); }
  reset() { this.home = null; this.clear(); }
  clear() { this.ax = { yaw: null, pitch: null }; }
  get down() { return Boolean(this.ax.pitch?.down); }
  update(cal, yaw, pitch, dt) {
    this.home ??= cal.pitch;
    const dy = clamp(wrap(yaw - cal.yaw), -80, 80);
    const depth = Math.cos(cal.halfYaw * RAD) / Math.cos(dy * RAD);
    const edge = (half, inset, k) => Math.atan(Math.tan(half * RAD) * 0.5 / inset / k) / RAD;
    const bottom = edge(cal.halfPitch, 0.5 - CORNERS[0].y, depth);
    this.axis(cal, 'pitch', pitch, bottom, dt);
    if (pitch < cal.pitch - bottom) { if (this.ax.yaw) { cal.yaw = this.ax.yaw.base; this.ax.yaw = null; } return; }
    this.axis(cal, 'yaw', yaw, edge(cal.halfYaw, 0.5 - CORNERS[0].x, 1), dt);
  }
  axis(cal, name, value, edge, dt) {
    const d = wrap(value - cal[name]), over = Math.abs(d) - edge, low = name === 'pitch' && d < 0;
    let s = this.ax[name];
    if (!s) { if (over <= 0.3) return; s = this.ax[name] = { base: cal[name], time: 0, resting: false }; }
    if (Math.abs(wrap(value - s.base)) - edge > (low ? DROP : REST)) { s.resting = true; s.down = low; cal[name] = s.base; }
    if (over < -2) { this.ax[name] = null; return; }
    if (s.resting || over <= 0) return;
    s.time += dt;
    if (s.time <= HOLD) return;
    const step = over * (1 - Math.exp(-dt / FOLLOW));
    cal[name] += Math.sign(d) * step;
    if (name === 'pitch') cal.pitch = clamp(cal.pitch, this.home - GIVE, this.home + GIVE);
  }
}
