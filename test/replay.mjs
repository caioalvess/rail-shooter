import fs from 'node:fs';
import { Tracker, TUNING } from '../public/aim.js';
const ev = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').map(JSON.parse).flatMap((x) => x.r);
const a = ev.filter((e) => e[1] === 'a'), w = (d) => ((d + 540) % 360 + 360) % 360 - 180;
let y = a[0][6][1]; const truth = a.map((e) => ({ t: e[6][0], y: (y += w(e[6][1] - y)), p: e[6][2] }));
const off = Math.min(...a.map((e) => e[0] - e[6][0]));
const bad = a.flatMap((e, i) => (i && e[0] - a[i - 1][0] > 60 ? [e[0]] : []));
function run(k) {
  const tr = new Tracker(k); let i = 0, j = 0, prev = null; const all = [], step = [], stall = [];
  for (let now = a[0][0] + 500; now < a.at(-1)[0]; now += 1000 / 120) {
    while (i < a.length && a[i][0] <= now) { const e = a[i++]; tr.push(e[6][0], e[6][1], e[6][2], e[0]); }
    const t = now - off; while (j < truth.length - 2 && truth[j + 1].t < t) j++;
    const p = truth[j], q = truth[j + 1], f = Math.min(1, Math.max(0, (t - p.t) / (q.t - p.t))), o = tr.at(now); if (!o) continue;
    const e = { y: w(o.yaw - p.y - (q.y - p.y) * f), p: o.pitch - p.p - (q.p - p.p) * f }, d = Math.hypot(e.y, e.p), near = bad.some((b) => Math.abs(b - now) < 200);
    (near ? stall : all).push(d); if (prev && near) step.push(Math.hypot(w(e.y - prev.y), e.p - prev.p)); prev = e;
  }
  const pc = (v, x) => +[...v].sort((m, n) => m - n)[Math.floor(x * (v.length - 1))].toFixed(2);
  return { normalP50: pc(all, .5), normalP95: pc(all, .95), stallP50: pc(stall, .5), stallP95: pc(stall, .95), stepP99: pc(step, .99), stepMax: pc(step, 1) };
}
const rows = []; for (const coast of [70, 120, 200]) for (const blend of [35, 60, 90, 130]) rows.push({ coast, blend, ...run({ ...TUNING, coast, blend }) });
console.table(rows);
