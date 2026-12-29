const TAU = Math.PI * 2;
const noise = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const shape = (g, pts, fill, line, width) => {
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
  if (line) { g.lineJoin = 'round'; g.lineWidth = width; g.strokeStyle = line; g.stroke(); }
  g.fillStyle = fill; g.fill();
};
const INK = '#14121c';
export const TONES = { ray: ['#1f5fe0', '#59b8ff', '#f2fbff'], fire: ['#d6301a', '#ff8a1f', '#fff0a0'], ice: ['#2a9fc4', '#8df1ee', '#ffffff'] };

function bolt(g, x0, y0, x1, y1, amp, seed, cuts = 9) {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, pts = [];
  for (let i = 0; i <= cuts; i++) {
    const k = i / cuts, off = i && i < cuts ? (noise(seed + i * 3.1) - 0.5) * 2 * amp : 0;
    pts.push([x0 + dx * k - dy / len * off, y0 + dy * k + dx / len * off]);
  }
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  return pts;
}

export function lightning(g, from, to, k, H, seed) {
  const s = seed + Math.floor(k * 5) * 17, fade = 1 - k * k;
  g.save(); g.lineCap = 'round'; g.lineJoin = 'miter';
  for (const [w, c, a] of [[0.03, TONES.ray[0], 0.55], [0.014, TONES.ray[1], 1], [0.006, TONES.ray[2], 1]]) {
    g.globalAlpha = a * fade; g.lineWidth = w * H * fade; g.strokeStyle = c;
    const pts = bolt(g, from.x, from.y, to.x, to.y, H * 0.022, s);
    g.lineWidth *= 0.55;
    for (const i of [3, 5, 7]) { const [x, y] = pts[i], a2 = noise(s + i) * TAU, r = H * (0.05 + 0.05 * noise(s + i * 2)); bolt(g, x, y, x + Math.cos(a2) * r, y + Math.sin(a2) * r, H * 0.012, s + i * 9, 4); }
  }
  g.restore();
  star(g, to.x, to.y, H * 0.055 * (1 - k * 0.5), 9, s, TONES.ray, fade);
}

export function star(g, x, y, r, points, seed, tones, alpha = 1) {
  g.save(); g.globalAlpha = alpha;
  tones.forEach((c, n) => {
    const size = r * [1, 0.68, 0.38][n], pts = [];
    for (let i = 0; i < points * 2; i++) { const a = i / points / 2 * TAU + noise(seed) * 3, d = size * (i % 2 ? 0.45 : 0.75 + 0.5 * noise(seed + i)); pts.push([x + Math.cos(a) * d, y + Math.sin(a) * d]); }
    shape(g, pts, c, n ? null : INK, r * 0.06);
  });
  g.restore();
}

export function flame(g, x, y, r, t, seed, dir = [0, -1]) {
  const [dx, dy] = dir;
  TONES.fire.forEach((c, n) => {
    const s = r * [1, 0.7, 0.4][n], pts = [];
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * TAU, up = Math.max(0, Math.cos(a) * dx + Math.sin(a) * dy);
      const lick = up ** 1.6 * (1.15 + 0.75 * Math.sin(t * 17 + i * 2.3 + seed)) + 0.07 * Math.sin(t * 23 + i * 1.9 + n);
      pts.push([x + (Math.cos(a) + dx * lick) * s, y + (Math.sin(a) + dy * lick) * s]);
    }
    shape(g, pts, c, n ? null : INK, r * 0.12);
  });
}

export function fireball(g, from, to, k, H, t, scale) {
  const at = (q) => { const e = Math.max(0, q); return [from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e - Math.sin(Math.PI * e) * H * 0.05]; };
  const size = (q) => H * (0.12 + 0.08 * Math.sin(Math.PI * Math.min(1, q * 1.6))) * (1 - q) + H * Math.min(0.34, 1.35 * scale) * q, back = Math.atan2(from.y - to.y, from.x - to.x);
  for (let i = 11; i > 0; i--) { const q = k - i * 0.05; if (q > 0) { const [x, y] = at(q); g.fillStyle = TONES.fire[i > 6 ? 0 : i > 2 ? 1 : 2]; g.beginPath(); g.arc(x + (noise(i + t) - 0.5) * H * 0.02, y, size(q) * (0.86 - i * 0.055) * (0.85 + 0.3 * noise(i * 3 + Math.floor(t * 30))), 0, TAU); g.fill(); } }
  const [x, y] = at(k); flame(g, x, y, size(k), t, 3, [Math.cos(back), Math.sin(back)]);
}

export function explosion(g, x, y, r, k, seed) {
  const grow = 1 - (1 - k) ** 3;
  for (let i = 0; i < 9; i++) {
    const a = noise(seed + i) * TAU, d = r * grow * (0.55 + 0.5 * noise(seed + i * 5)), s = r * 0.3 * (1 - k) * (0.6 + noise(seed + i * 7));
    g.fillStyle = INK; g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d - r * 0.35 * k, s * 1.12, 0, TAU); g.fill();
    g.fillStyle = k > 0.45 ? '#6b5560' : TONES.fire[i % 2]; g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d - r * 0.35 * k, s, 0, TAU); g.fill();
  }
  if (k < 0.6) star(g, x, y, r * (0.5 + 0.7 * grow) * (1 - k * 0.8), 11, seed, TONES.fire, 1);
  g.save(); g.globalAlpha = 1 - k; g.lineWidth = r * 0.09 * (1 - k); g.strokeStyle = TONES.fire[2]; g.beginPath(); g.arc(x, y, r * (0.5 + grow), 0, TAU); g.stroke(); g.restore();
}

function shard(g, x, y, len, wide, a, alpha = 1) {
  const c = Math.cos(a), s = Math.sin(a), p = (u, v) => [x + c * u * len - s * v * wide, y + s * u * len + c * v * wide];
  g.save(); g.globalAlpha = alpha;
  shape(g, [p(0.5, 0), p(0.1, 0.5), p(-0.5, 0), p(0.1, -0.5)], TONES.ice[1], INK, wide * 0.16); shape(g, [p(0.5, 0), p(0.1, 0.5), p(-0.5, 0)], TONES.ice[2]);
  g.restore();
}

export function iceFan(g, from, to, k, H, seed) {
  const a = Math.atan2(to.y - from.y, to.x - from.x), far = Math.hypot(to.x - from.x, to.y - from.y), e = 1 - (1 - k) ** 2;
  for (let i = 0; i < 16; i++) {
    const off = (noise(seed + i) - 0.5) * 0.85, d = far * e * (0.55 + 0.6 * noise(seed + i * 3));
    shard(g, from.x + Math.cos(a + off) * d, from.y + Math.sin(a + off) * d, H * (0.04 + 0.05 * noise(seed + i * 7)), H * 0.018, a + off, 1 - k ** 3);
  }
  g.save(); g.globalAlpha = (1 - k) * 0.8; g.strokeStyle = TONES.ice[2]; g.lineWidth = H * 0.008; g.beginPath(); g.ellipse(to.x, to.y, H * 0.19 * e, H * 0.19 * e, 0, 0, TAU); g.stroke(); g.restore();
}

export function crystals(g, x, y, r, left, seed) {
  const shake = left < 500 ? Math.sin(left / 14) * r * 0.05 : 0;
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + noise(seed + i), d = r * 0.62; shard(g, x + shake + Math.cos(a) * d, y + Math.sin(a) * d * 1.25, r * (0.75 + 0.4 * noise(seed + i * 3)), r * 0.3, a, 0.92); }
}

export function shatter(g, x, y, r, k, seed) {
  for (let i = 0; i < 12; i++) { const a = noise(seed + i) * TAU, d = r * (0.3 + 2 * k * (0.5 + noise(seed + i * 5))); shard(g, x + Math.cos(a) * d, y + Math.sin(a) * d + r * 1.4 * k * k, r * 0.45, r * 0.18, a + k * 7 * (noise(i) - 0.5), 1 - k); }
}

export function speedLines(g, W, H, x, y, k, tone) {
  g.save(); g.globalAlpha = 0.5 * (1 - k); g.fillStyle = tone;
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * TAU + noise(i) * 0.2, r0 = H * (0.62 + 0.25 * noise(i * 3) + 0.2 * k), r1 = W, w = 0.012 + 0.014 * noise(i * 7);
    g.beginPath(); g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); g.lineTo(x + Math.cos(a - w) * r1, y + Math.sin(a - w) * r1); g.lineTo(x + Math.cos(a + w) * r1, y + Math.sin(a + w) * r1); g.fill();
  }
  g.restore();
}

export function handAura(g, power, palm, tips, H, t, energy, seal) {
  if (energy <= 0.02) return;
  if (power === 'ray') {
    g.save(); g.lineCap = 'round';
    const tick = Math.floor(t * 26), power = 0.35 + 0.65 * energy;
    for (let i = 0; i < 9; i++) {
      const s = tick * 13 + i * 7; if (noise(s) > power) continue;
      const a = noise(s + 1) * TAU, r = H * (0.07 + 0.13 * noise(s + 2)) * power, end = i < 5 && tips[i] ? tips[i] : { x: palm.x + Math.cos(a) * r, y: palm.y + Math.sin(a) * r * 0.8 };
      for (const [w, c] of [[0.011, TONES.ray[0]], [0.0065, TONES.ray[1]], [0.003, TONES.ray[2]]]) { g.lineWidth = w * H; g.strokeStyle = c; bolt(g, palm.x, palm.y, end.x, end.y, H * 0.014, s, 6); }
    }
    g.restore(); star(g, palm.x, palm.y, H * 0.05 * power * (0.85 + 0.3 * noise(tick)), 11, tick, TONES.ray, 0.95);
  } else if (power === 'fire') flame(g, palm.x, palm.y - H * 0.02, H * (0.018 + 0.026 * energy) * (1 + seal * 0.5), t, 1);
  else for (let i = 0; i < 5; i++) { const a = t * 2.2 + i / 5 * TAU, far = H * 0.062; shard(g, palm.x + Math.cos(a) * far, palm.y + Math.sin(a) * far * 0.42 - H * 0.02, H * 0.034 * (0.6 + energy * 0.5), H * 0.014, -Math.PI / 2 + Math.cos(a) * 0.4); }
}

export function title(g, power, W, H, k) {
  const [sign, name] = { ray: ['雷', 'Raio'], fire: ['炎', 'Fogo'], ice: ['氷', 'Gelo'] }[power], pop = k < 0.12 ? 1.5 - k / 0.12 * 0.5 : 1;
  g.save(); g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1; g.textAlign = 'center'; g.lineJoin = 'round';
  for (const [s, size, y] of [[sign, 0.13 * pop, 0.85], [name, 0.036, 0.91]]) {
    g.font = `800 ${size * H}px "Yu Gothic", "Yu Mincho", system-ui`; g.lineWidth = size * H * 0.14 + 3; g.strokeStyle = INK; g.strokeText(s, W / 2, y * H); g.fillStyle = TONES[power][s === sign ? 1 : 2]; g.fillText(s, W / 2, y * H);
  }
  g.restore();
}

const ANIMALS = { ox: ['丑', 'Boi'], tiger: ['寅', 'Tigre'], hare: ['卯', 'Coelho'], snake: ['巳', 'Cobra'], horse: ['午', 'Cavalo'], ram: ['未', 'Carneiro'], monkey: ['申', 'Macaco'], bird: ['酉', 'Pássaro'], dog: ['戌', 'Cão'], boar: ['亥', 'Javali'] };
export function signs(g, power, list, current, W, H, age, alpha) {
  const step = H * 0.12, x0 = W / 2 - step * (list.length - 1) / 2;
  g.save(); g.textAlign = 'center'; g.lineJoin = 'round'; g.strokeStyle = INK;
  list.forEach((name, i) => {
    const on = i <= current, now = i === current, size = H * 0.062 * (now ? 1.15 + 0.5 * Math.max(0, 1 - age / 90) : 1);
    g.globalAlpha = alpha * (on ? 1 : 0.35); g.font = `800 ${size}px "Yu Gothic", "Yu Mincho", system-ui`; g.lineWidth = size * 0.2; g.strokeText(ANIMALS[name][0], x0 + i * step, H * 0.925); g.fillStyle = on ? TONES[power][now ? 2 : 1] : '#aab'; g.fillText(ANIMALS[name][0], x0 + i * step, H * 0.925);
    if (on) { g.font = `700 ${H * 0.024}px system-ui`; g.lineWidth = H * 0.006; g.strokeText(ANIMALS[name][1], x0 + i * step, H * 0.965); g.fillStyle = '#fff'; g.fillText(ANIMALS[name][1], x0 + i * step, H * 0.965); }
  });
  g.restore();
}

export function dragon(g, from, to, k, H) {
  const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, lead = Math.min(1.1, k / 0.42), n = 46;
  const at = (q) => { const c = Math.max(0, q), sway = Math.sin(c * 9 - k * 7) * H * 0.1 * Math.sin(Math.PI * Math.min(1, c)); return [from.x + dx * c + nx * sway, from.y + dy * c + ny * sway]; };
  const wide = (i) => H * 0.046 * (1 - i / n) ** 0.7 * (0.75 + 0.25 * Math.sin(i * 1.1)), tail = Math.max(0, k - 0.55) / 0.45, body = [];
  for (let i = n; i >= 0; i--) { const q = lead - i * 0.021; if (q > 0 && q > tail * 1.1) body.push([...at(q), wide(i), i, q]); }
  g.save(); g.globalAlpha = Math.min(1, (1 - k) * 4);
  for (const [grow, fill] of [[1.32, TONES.ice[1]], [1, '#12152b']]) for (const [x, y, r] of body) { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r * grow, 0, TAU); g.fill(); }
  for (const [x, y, r, i, q] of body) if (i % 5 === 2) { const [bx, by] = at(q + 0.01), a = Math.atan2(by - y, bx - x); shard(g, x - Math.sin(a) * r * -1.1, y - Math.cos(a) * r * 1.1, r * 1.9, r * 0.8, a - 2.2 * (dx < 0 ? -1 : 1), 0.95); }
  const [hx, hy] = at(lead), [px, py] = at(lead - 0.03), a = Math.atan2(hy - py, hx - px), s = H * 0.09, flip = dx < 0 ? -1 : 1, p = (pts) => pts.map(([u, v]) => [hx + (Math.cos(a) * u - Math.sin(a) * v * flip) * s, hy + (Math.sin(a) * u + Math.cos(a) * v * flip) * s]);
  shape(g, p([[-0.3, 0.15], [0.4, 0.28], [1.15, 0.72], [0.45, 0.72], [-0.3, 0.5]]), '#1b2040', TONES.ice[1], s * 0.12);
  shape(g, p([[1.5, 0], [1.2, -0.34], [0.55, -0.42], [0.1, -0.68], [-1.35, -1.15], [-0.55, -0.45], [-1.2, -0.25], [-0.6, 0.05], [-0.8, 0.4], [-0.2, 0.3], [0.6, 0.12], [1.25, 0.24]]), '#1b2040', TONES.ice[1], s * 0.12);
  shape(g, p([[0.22, -0.26], [0.62, -0.2], [0.34, -0.08]]), TONES.ice[2]);
  for (const u of [0.75, 1.05]) shape(g, p([[u, 0.14], [u + 0.14, 0.16], [u + 0.05, 0.42]]), '#fff');
  g.restore();
}
