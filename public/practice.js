export class Practice {
  constructor(length) {
    this.length = length; this.time = 0; this.left = length; this.targets = []; this.next = 500; this.events = [];
    this.stats = { score: 0, shots: 0, hits: 0, streak: 0 };
  }
  get done() { return this.left <= 0; }
  drain() { return this.events.splice(0); }
  where(t, time, W, H) { return { x: (t.x + t.amp * Math.sin((time - t.born) * t.w)) * W, y: t.y * H }; }

  spawn(W, H) {
    const p = 1 - this.left / this.length, r = p < 0.3 ? 0.065 : 0.065 - 0.027 * Math.random();
    const moving = p > 0.3 && Math.random() < 0.6;
    for (let i = 0; i < 30; i++) {
      const t = { x: 0.14 + Math.random() * 0.72, y: 0.24 + Math.random() * 0.6, r, born: this.time, life: 3200, amp: moving ? 0.05 + Math.random() * 0.07 : 0, w: 0.0015 + Math.random() * 0.0015 };
      if (this.targets.every((o) => Math.hypot((o.x - t.x) * W, (o.y - t.y) * H) > H * 0.26)) return this.targets.push(t);
    }
  }

  update(dt, W, H) {
    this.time += dt; this.left -= dt;
    this.targets = this.targets.filter((t) => { const ok = this.time - t.born < t.life; if (!ok) this.stats.streak = 0; return ok; });
    if (this.time > this.next && this.targets.length < 3) { this.spawn(W, H); this.next = this.time + 650; }
    if (this.done) this.targets = [];
  }

  shoot(a, time, W, H) {
    const x = a.x * W, y = a.y * H, s = this.stats;
    s.shots++;
    let best = null, bd = Infinity;
    for (const t of this.targets) { const q = this.where(t, time, W, H), d = Math.hypot(q.x - x, q.y - y) / (t.r * H); if (d <= 1.06 && d < bd) { best = t; bd = d; } }
    if (!best) { s.streak = 0; return { result: 'miss' }; }
    s.hits++; s.streak++;
    const points = (bd < 0.35 ? 100 : bd < 0.7 ? 60 : 30) + Math.min(s.streak, 10) * 5;
    s.score += points;
    this.targets.splice(this.targets.indexOf(best), 1);
    this.next = Math.min(this.next, this.time + 180);
    return { result: 'kill', points, r: best.r };
  }
}
