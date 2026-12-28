import fs from 'node:fs';
const f = process.argv[2] ?? 'logs/' + fs.readdirSync('logs').filter((x) => x.endsWith('.rec')).sort().pop();
const ev = fs.readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse).flatMap((x) => x.r), t0 = ev[0][0];
const a = ev.filter((e) => e[1] === 'a'), s = (t) => ((t - t0) / 1000).toFixed(1).padStart(6);
const pct = (v, p) => { const o = [...v].sort((x, y) => x - y); return o.length ? o[Math.min(o.length - 1, Math.floor(p * o.length))].toFixed(1) : '-'; };
console.log(f, `${((ev.at(-1)[0] - t0) / 1000).toFixed(0)} s, ${a.length} packets`);
for (const e of ev) if (['ice', 'pc', 'route', 'cand'].includes(e[1])) console.log(s(e[0]), e.slice(1).join(' '));
const taps = ev.filter((e) => e[1] === 'act').map((e) => e[2 + 1]), seen = new Set(), n = { sensor: 0, page: 0, lost: 0, network: 0 }; let lost = 0, total = 0;
const off = Math.min(...a.map((e) => e[0] - e[6][0]));
for (let i = 1; i < a.length; i++) {
  const p = a[i - 1], c = a[i], dq = c[2] - p[2], net = c[0] - p[0], phone = c[6][0] - p[6][0], stamp = c[3] - p[3];
  if (dq < 0) continue;
  total += dq; lost += Math.max(0, dq - 1);
  if (net < 45) continue;
  const why = dq > 2 ? 'lost' : phone > 45 ? (stamp > 45 ? 'sensor' : 'page') : 'network'; n[why]++;
  if (net > 60) console.log(s(c[0]), why.padEnd(8), `pc gap ${net.toFixed(0)} ms, phone gap ${phone.toFixed(0)}, sensor gap ${stamp}, missing ${dq - 1}, direct ${c[5]}, tap within 150 ms: ${taps.some((t) => c[6][0] - t > -20 && c[6][0] - t < 150 + phone) ? 'yes' : 'no'}`);
}
console.log('gaps > 45 ms by cause', n, `packets missing ${(100 * lost / total || 0).toFixed(2)}%`);
const late = a.map((e) => e[0] - e[6][0] - off); console.log(`extra network delay p50 ${pct(late, .5)} p95 ${pct(late, .95)} p99 ${pct(late, .99)} ms`);
const fr = ev.filter((e) => e[1] === 'f'); console.log(`frame gap p50 ${pct(fr.slice(1).map((e, i) => e[0] - fr[i][0]), .5)} p99 ${pct(fr.slice(1).map((e, i) => e[0] - fr[i][0]), .99)} ms`);
const sh = ev.filter((e) => e[1] === 'shot'); let hit = 0; const miss = [];
for (const e of sh) { const d = e[4].map(([x, y, r, m]) => ({ dx: (e[2] - x) * 16 / 9 / r, dy: (e[3] - y) / r, m })).sort((p, q) => Math.hypot(p.dx, p.dy) - Math.hypot(q.dx, q.dy))[0]; if (!d) continue; if (Math.hypot(d.dx, d.dy) <= 1.06) hit++; else miss.push(`${d.m ? 'moving' : 'still'} ${d.dx.toFixed(1)},${d.dy.toFixed(1)}`); }
console.log(`shots ${sh.length}, hits ${hit}; misses in target radii (right, down):`, miss.join(' | '));
