import fs from 'node:fs';
const f = process.argv[2] ?? 'logs/' + fs.readdirSync('logs').filter((x) => x.endsWith('.rec')).sort().pop();
const L = fs.readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse), ev = L.flatMap((x) => x.r.map((e) => Object.assign(e, { cal: x.cal })));
const a = ev.filter((e) => e[1] === 'a'), fr = ev.filter((e) => e[1] === 'f'), t0 = ev[0][0], pc = (v, p) => { const o = [...v].sort((x, y) => x - y); return o.length ? +o[Math.floor(p * (o.length - 1))].toFixed(1) : null; };
const w = (d) => ((d + 540) % 360 + 360) % 360 - 180, off = Math.min(...a.map((e) => e[0] - e[6][0]));
console.log(f, ((ev.at(-1)[0] - t0) / 1000).toFixed(0) + ' s');
const gaps = a.slice(1).map((e, i) => [e[0], e[0] - a[i][0]]).filter((g) => g[1] < 1500), bursts = [];
for (const [t, g] of gaps) if (g > 60) { const b = bursts.at(-1); if (b && t - b.end < 1500) { b.end = t; b.n++; b.max = Math.max(b.max, g); } else bursts.push({ start: t - g, end: t, n: 1, max: g }); }
console.log('stall bursts:', bursts.map((b) => `${((b.start - t0) / 1000).toFixed(1)}s x${b.n} for ${((b.end - b.start) / 1000).toFixed(1)}s max ${b.max.toFixed(0)}`).join(' | ') || 'none');
console.log('network delay above best case, ms: p50', pc(a.map((e) => e[0] - e[6][0] - off), .5), 'p90', pc(a.map((e) => e[0] - e[6][0] - off), .9), '| rtt p50', pc(ev.filter((e) => e[1] === 'rtt').map((e) => e[2]), .5));
const hand = []; let i = 0; const y = [a[0][6][1]]; for (let k = 1; k < a.length; k++) y[k] = y[k - 1] + w(a[k][6][1] - a[k - 1][6][1]);
const ang = (t) => { while (i < a.length - 2 && a[i + 1][6][0] < t) i++; while (i > 0 && a[i][6][0] > t) i--; const p = a[i][6][0], q = a[i + 1][6][0]; return q - p > 100 ? NaN : y[i] + (y[i + 1] - y[i]) * (t - p) / (q - p); };
let j = 0; const inBurst = (t) => bursts.some((b) => t > b.start - 200 && t < b.end + 300), S = [];
for (let t = fr[0][0] + 100; t < fr.at(-1)[0] - 100; t += 12) { while (fr[j + 1][0] < t) j++; let k = j; while (k > 0 && fr[k][0] > t - 24) k--; const h = fr[j][5 - 3] , g = fr[k][2]; if (fr[j][0] - fr[k][0] > 40 || !fr[j].cal || inBurst(t) || Math.abs(h - .5) > .55) continue; S.push([fr[j][0], fr[k][0], h - g]); }
let best = [0, -1]; const curve = [];
for (let d = -10; d <= 80; d += 2) { let xy = 0, xx = 0, yy = 0; for (const [t1, t2, dx] of S) { const v = ang(t1 - off - d) - ang(t2 - off - d); if (!Number.isFinite(v)) continue; xy += v * dx; xx += v * v; yy += dx * dx; } const c = xy / Math.sqrt(xx * yy); curve.push([d, c]); if (c > best[1]) best = [d, c]; }
console.log(`hand reading to drawn crosshair: ${best[0]} ms (match ${best[1].toFixed(3)}), stalls excluded`);
