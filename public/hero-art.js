import * as THREE from 'three';

const sheet = (w, h, draw, wrap = false) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.lineCap = g.lineJoin = 'round'; draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
};
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

export const back = () => sheet(1024, 1024, (g) => {
  g.strokeStyle = g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; const r = rng(3);
  for (let ring = 0; ring < 7; ring++) { g.lineWidth = 3 + r() * 16; g.beginPath(); const a = r() * 6; g.arc(512, 430, 318 + ring * 7 + r() * 8, a, a + 3.4 + r() * 2); g.stroke(); }
  for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, d = 372, l = 40 + r() * 70, x = 512 + Math.cos(a) * d, y = 430 + Math.sin(a) * d; g.beginPath(); g.moveTo(x - Math.sin(a) * 24, y + Math.cos(a) * 24); g.quadraticCurveTo(x + Math.cos(a + 0.35) * l * 0.7, y + Math.sin(a + 0.35) * l * 0.7, x + Math.cos(a + 0.28) * l, y + Math.sin(a + 0.28) * l); g.quadraticCurveTo(x + Math.cos(a) * l * 0.2, y + Math.sin(a) * l * 0.2, x + Math.sin(a) * 24, y - Math.cos(a) * 24); g.fill(); }
  g.font = '900 440px "Yu Mincho", "Yu Gothic", serif'; g.fillText('鬼', 512, 446); g.font = '900 84px "Yu Mincho", serif'; g.fillText('雷 炎 氷', 512, 930); g.globalCompositeOperation = 'destination-out'; g.lineWidth = 2; for (let i = 0; i < 110; i++) { g.beginPath(); const x = r() * 1024, y = r() * 1024; g.moveTo(x, y); g.lineTo(x + 60 + r() * 140, y - 10 + r() * 20); g.stroke(); }
});

export function face() {
  const make = () => { const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.setTransform(5120, 0, 0, -5120, 512, 1024 * 9.2); return [c, g]; };
  const [paint, g] = make(), [mask, h] = make(), P = (s) => (x, y) => [s * x, y], Q = (s) => (a, b, x, y) => [s * a, b, s * x, y];
  const blob = (c, pts, f) => { c.beginPath(); pts.forEach((p, i) => (i ? (p.length > 2 ? c.quadraticCurveTo(...p) : c.lineTo(...p)) : c.moveTo(...p))); c.closePath(); c.fillStyle = f; c.fill(); };
  h.fillStyle = '#000'; h.fillRect(-1, 0, 2, 3); g.clearRect(-1, 0, 2, 3);
  for (const s of [1, -1]) {
    const p = P(s), q = Q(s);
    blob(g, [p(0.0100, 1.7290), q(0.030, 1.7380, 0.0560, 1.7400), p(0.0535, 1.7240), q(0.036, 1.7265, 0.0150, 1.7160)], 'rgba(84,42,30,0.55)');
    blob(h, [p(0.0160, 1.7132), q(0.0290, 1.7214, 0.0475, 1.7243), q(0.0508, 1.7222, 0.0490, 1.7192), q(0.0350, 1.7106, 0.0160, 1.7132)], '#0f0');
    blob(g, [p(0.0135, 1.7118), q(0.0280, 1.7242, 0.0480, 1.7270), p(0.0545, 1.7272), q(0.0500, 1.7240, 0.0475, 1.7236), q(0.0300, 1.7206, 0.0160, 1.7134)], '#120b0a');
    blob(g, [p(0.0190, 1.7120), q(0.0350, 1.7082, 0.0498, 1.7190), q(0.0360, 1.7098, 0.0190, 1.7120)], 'rgba(48,22,18,0.75)');
    blob(g, [p(0.0200, 1.7075), q(0.0340, 1.7045, 0.0470, 1.7125), q(0.0340, 1.7058, 0.0200, 1.7075)], 'rgba(96,48,38,0.55)');
    blob(g, [p(0.0085, 1.7245), p(0.0105, 1.7330), q(0.0330, 1.7440, 0.0615, 1.7485), q(0.0450, 1.7405, 0.0330, 1.7360), q(0.0200, 1.7300, 0.0085, 1.7245)], '#0f0a0a');
    blob(g, [p(0.0040, 1.7255), q(0.0062, 1.7320, 0.0050, 1.7385), q(0.0050, 1.7320, 0.0040, 1.7255)], 'rgba(84,42,32,0.8)');
  }
  return [paint, mask].map((c, i) => { const t = new THREE.CanvasTexture(c); t.colorSpace = i ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
}
