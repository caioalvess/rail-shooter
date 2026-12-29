import { Tracker, Trail, EdgeSlip, CORNERS, calibrate, level, sensitivity, project, wrap } from './aim.js';
import { Stage, RULES, POWERS } from './stage.js';
import * as draw from './fx.js';
import { RITE, SEALS } from './hands.js';
import { Practice } from './practice.js';
import { View } from './view.js';
import stage1 from './stage1.js';
const $ = (id) => document.getElementById(id);
const cv = $('c'), g = cv.getContext('2d');
const query = new URLSearchParams(location.search);
const TV = query.has('tv');
const DISPLAY = TV ? 'tv' : `${screen.width}x${screen.height}`;
const store = { get: (k) => localStorage[`${DISPLAY}:${k}`], set: (k, v) => { localStorage[`${DISPLAY}:${k}`] = v; } };
const ROUND = Number(query.get('test')) || 45000;
const view = new View($('w'));
let practice = query.has('practice'), game = null;
let W, H, dpr;
const fit = () => { dpr = Math.min(devicePixelRatio, 2); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; view.resize(W, H, dpr); if (game?.aspect) game.aspect = W / H; };
addEventListener('resize', fit); fit();

const tracker = new Tracker(), trail = new Trail(), slip = new EdgeSlip();
let displayDelay = Number(store.get('displayDelay') ?? 10);
let span = null;
try { span = TV ? null : JSON.parse(store.get('span') ?? 'null'); } catch {}
let sens = Number(store.get('sens')) || (TV ? 1 : 1.15), sensShown = 0;
const fromSpan = () => sensitivity(level({ yaw: 0, pitch: 0, ...span }, innerWidth / innerHeight), sens);
let mode = 'join', cal = span && fromSpan(), aligned = false, firstCorner = null, mouse = false, connected = false, centering = false, notice = '', debug = false;
let cursor = { x: 0.5, y: 0.5 }, clock = 0, prev = performance.now(), fx = [], buttons = [], lockUntil = 0, pace = 1, holdUntil = 0, dry = false, roll = 0, rollBase = null, castAt = -1e9, gainAt = -1e9, power = 'ray', powerAt = -1e9, rite = false, riteAt = {}, lastRite = -1e9, charged = false, landed = 0, castPower = 'ray', showHands = true, hurtAt = -1e9, emptyAt = -1e9, session = null;
const seen = new Set();

let rec = [];
const note = (...x) => rec.push([Math.round(performance.now() * 10) / 10, ...x]);
let tel = { n: 0, sensor: 0, net: 0, frame: 0 }, lastArrival = 0;
let ws, pc, peerNo = 0, rtt = null, samples = [], retry, tries = 0;
const isDirect = () => pc?.connectionState === 'connected';
const wsSend = (m) => ws?.readyState === 1 && ws.send(JSON.stringify(m));
const tell = (text) => wsSend({ k: 'msg', text });
const quick = (m) => { if (isDirect() && pc.ctl.readyState === 'open') pc.ctl.send(JSON.stringify(m)); else wsSend(m); };

function openPeer() {
  clearTimeout(retry);
  pc?.close();
  const me = pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
  const n = me.n = ++peerNo;
  me.queue = [];
  me.aim = me.createDataChannel('aim', { ordered: false, maxRetransmits: 0 });
  const ctl = me.ctl = me.createDataChannel('ctl');
  for (const ch of [me.aim, ctl]) ch.onmessage = (e) => onMessage(JSON.parse(e.data));
  me.onicecandidate = (e) => e.candidate && wsSend({ k: 'ice', c: e.candidate, n });
  me.oniceconnectionstatechange = () => note('ice', 'pc', me.iceConnectionState);
  retry = setTimeout(() => { if (me === pc && connected && me.connectionState !== 'connected') openPeer(); }, ++tries < 6 ? 2500 : 15000);
  me.onconnectionstatechange = () => { note('pc', me.connectionState); if (me.connectionState === 'connected') { clearTimeout(retry); tries = 0; route(me); } if (me === pc && me.connectionState === 'failed') { clearTimeout(retry); retry = setTimeout(() => connected && openPeer(), 500); } };
  me.createOffer().then((o) => me.setLocalDescription(o)).then(() => wsSend({ k: 'offer', d: me.localDescription, n })).catch(console.error);
}

async function route(peer) {
  const s = await peer.getStats();
  for (const p of s.values()) if (p.type === 'candidate-pair' && p.nominated) note('route', s.get(p.localCandidateId)?.candidateType, s.get(p.remoteCandidateId)?.candidateType, p.currentRoundTripTime);
}

async function onMessage(m) {
  const now = performance.now();
  if (m.k === 'a') {
    note('a', m.q, m.e, m.x, isDirect() ? 1 : 0, m.s[m.s.length - 1]);
    for (const [t, y, p, r] of m.s) {
      if (tracker.last && t <= tracker.last.t) continue;
      if (tracker.last) tel.sensor = Math.max(tel.sensor, t - tracker.last.t);
      tracker.push(t, y, p, now); roll = r ?? 0; rollBase ??= roll;
      tel.n++;
    }
    if (lastArrival) tel.net = Math.max(tel.net, now - lastArrival);
    lastArrival = now; samples.push(now);
    return;
  }
  if (m.k === 'note') { note('ice', m.who, m.ice); return; }
  if (m.k === 'pong') { const r = now - m.t; note('rtt', Math.round(r * 10) / 10); rtt = rtt == null ? r : rtt + 0.2 * (r - rtt); return; }
  if (m.id) { if (seen.has(m.id)) return; seen.add(m.id); return onAction(m, now); }
  if (m.k === 'link') { clearInterval(waiting); $('qr').innerHTML = m.qr; $('jt').textContent = 'Aponte a câmera do celular para o código'; wsSend({ k: 'qrShown' }); }
  if (m.k === 'tunnelError') { clearInterval(waiting); $('qr').textContent = 'Sem link'; $('jt').textContent = 'O link do celular caiu. Feche e abra o jogo de novo.'; }
  if (m.k === 'left') { connected = false; }
  if (m.k === 'hello') {
    connected = true; mouse = false; centering = false; rtt = null;
    if (m.session !== session) { tracker.reset(); aligned = false; }
    lastArrival = 0;
    session = m.session;
    if (!cal) setMode('corner0'); else if (!aligned || mode === 'play') setMode('center'); else setMode(mode);
    tries = 0;
    openPeer();
  }
  if (m.k === 'answer' && pc?.n === m.n) {
    await pc.setRemoteDescription(m.d);
    for (const c of pc.queue.splice(0)) pc.addIceCandidate(c).catch(() => {});
  }
  if (m.k === 'ice') note('cand', m.c.candidate?.split(' ').filter((_, i) => i === 2 || i === 7).join(' '));
  if (m.k === 'ice' && pc?.n === m.n) { if (pc.remoteDescription) pc.addIceCandidate(m.c).catch(() => {}); else pc.queue.push(m.c); }
}

const opened = Date.now();
const waiting = setInterval(() => { const s = Math.round((Date.now() - opened) / 1000); $('qr').textContent = s < 45 ? `Criando o código… ${s}s` : 'Demorando mais que o normal. Confira a internet do PC.'; }, 1000);

function connect() {
  ws = new WebSocket(`ws://${location.host}/?role=screen`);
  ws.onmessage = (e) => onMessage(JSON.parse(e.data)).catch(console.error);
  ws.onclose = (e) => { if (e.code !== 4001) setTimeout(connect, 700); };
}
connect();
setInterval(() => { const s = JSON.stringify({ k: 'ping', t: performance.now() }); if (isDirect() && pc.aim.readyState === 'open') pc.aim.send(s); else if (connected) ws.send(s); }, 500);

const PHONE_TEXT = { corner0: 'Aponte a ponta do celular para o alvo e toque', corner1: 'Agora o outro alvo', center: 'Aponte a ponta do celular para o alvo e toque', over: 'Atire na opção da tela', play: 'Toque em qualquer lugar para atirar' };
function setMode(m) { mode = m; $('join').hidden = m !== 'join'; if (PHONE_TEXT[m]) tell(PHONE_TEXT[m]); }

function newGame() {
  game = practice ? new Practice(ROUND) : new Stage(stage1, W / H);
  if (!practice) { view.load(game); const c = new OffscreenCanvas(64, 64).getContext('2d'); for (const p of Object.keys(POWERS)) { draw.title(c, p, W, H, 0.5); draw.signs(c, p, SEALS[p], 9, W, H, 0, 1); } }
  fx = []; hurtAt = emptyAt = -1e9;
  quick({ k: 'ammo', n: 1 });
  setMode('play');
}

const finished = () => game.done || ['dead', 'clear'].includes(game.phase);
function proceed() {
  if (!game) return newGame();
  if (finished()) return setMode('over');
  holdUntil = performance.now() + 1500;
  setMode('play');
}

function finish() {
  lockUntil = clock + 1200;
  buttons = game.phase === 'dead'
    ? [{ x: 0.35, label: 'Continuar', run: () => { game.resume(); quick({ k: 'ammo', n: 1 }); setMode('play'); } }, { x: 0.65, label: 'Do começo', run: newGame }]
    : [{ x: 0.5, label: 'Jogar de novo', run: newGame }];
  setMode('over');
}
const buttonAt = (a) => buttons.find((b) => Math.hypot((a.x - b.x) * W, (a.y - 0.56) * H) < 0.1 * H);
function press(a) { const b = clock > lockUntil && buttonAt(a); if (b) { sounds.hit(); b.run(); } }

function recenter(t) {
  const s = tracker.steady(t);
  if (s && cal) { rollBase = roll; cal.yaw = s.yaw; cal.pitch = s.pitch; aligned = true; slip.reset(); }
  return Boolean(s && cal);
}

function onAction(m, now) {
  note('act', m.k, m.t, mode);
  if (m.k === 'sensUp' || m.k === 'sensDown') {
    sens = Math.min(2, Math.max(0.5, Math.round((sens + (m.k === 'sensUp' ? 0.1 : -0.1)) * 100) / 100));
    store.set('sens', sens); sensShown = now;
    if (cal && span) { const s = fromSpan(); cal.halfYaw = s.halfYaw; cal.halfPitch = s.halfPitch; slip.clear(); }
    return;
  }
  if (m.k === 'recal') { cal = null; aligned = false; centering = false; notice = ''; setMode('corner0'); return; }
  if (m.k === 'resume') { if (mode === 'play' || mode === 'over') { aligned = false; setMode('center'); } return; }
  if (m.k === 'centerDown') { centering = mode === 'play' || mode === 'over'; return; }
  if (m.k === 'centerUp') { if (centering) recenter(m.t); centering = false; return; }
  if (m.k !== 'fire') return;
  if (mode === 'corner0' || mode === 'corner1') {
    const s = tracker.steady(m.t);
    if (!s) return;
    sounds.hit();
    if (mode === 'corner0') { firstCorner = s; notice = ''; return setMode('corner1'); }
    cal = calibrate(firstCorner, s);
    if (!cal) { notice = 'Não peguei os dois cantos. Vamos de novo.'; return setMode('corner0'); }
    note('rawcal', cal.halfYaw, cal.halfPitch);
    span = { halfYaw: cal.halfYaw, halfPitch: cal.halfPitch };
    store.set('span', JSON.stringify(span));
    cal = { ...fromSpan(), yaw: cal.yaw, pitch: cal.pitch };
    aligned = true; slip.reset(); rollBase = roll;
    return proceed();
  }
  if (mode === 'center') { if (recenter(m.t)) { sounds.hit(); proceed(); } return; }
  if (mode === 'over') {
    if (!centering) press(trail.at(Math.min(now, tracker.toScreenClock(m.t)) - displayDelay));
    return;
  }
  if (slip.down || now < holdUntil) return;
  if (mode === 'play' && !centering) shoot(Math.min(now, tracker.toScreenClock(m.t)) - displayDelay, now);
}

const TWIST = 28, UNTWIST = 18;
function choosePower(now) {
  if (!mouse && (slip.down || !aligned || Math.abs(cursor.y - 0.5) > 0.8)) return;
  const d = mouse ? roll : wrap(roll - (rollBase ?? 0));
  const next = d < -TWIST ? 'fire' : d > TWIST ? 'ice' : Math.abs(d) < UNTWIST ? 'ray' : power;
  if (next === power) return;
  power = next; powerAt = now; charged = false; landed = 0;
  rite = now - lastRite > 2500 && now - (riteAt[next] ?? -1e9) > 6000;
  if (rite) lastRite = riteAt[next] = now;
  note('power', power, Math.round(d));
  sounds.seal();
}

const SLOW = 0.3;
function flow(now) {
  if (!rite) return 1;
  const age = now - powerAt, k = Math.min(1, age / 90) * (1 - Math.min(1, Math.max(0, (age - RITE.hold) / (RITE.end - RITE.hold)))), beats = RITE.beats[power];
  while (landed < beats.length - 1 && age > beats[landed + 1]) { landed++; sounds.seal(landed); }
  if (age > RITE.hold && !charged) { charged = true; sounds.release(power); }
  if (age > RITE.end) rite = false;
  return 1 - (1 - SLOW) * k;
}

function shoot(seenAt, now) {
  const a = trail.at(seenAt);
  if (!a) return;
  const time = game.time - (now - seenAt) * pace, x = +a.x.toFixed(4), y = +a.y.toFixed(4);
  if (practice) {
    note('shot', x, y, game.targets.map((t) => { const q = game.where(t, time, 1, 1); return [+q.x.toFixed(4), +q.y.toFixed(4), +t.r.toFixed(3), t.amp ? 1 : 0]; }));
    const h = game.shoot(a, time, W, H);
    fx.push({ x: a.x, y: a.y, t: now, text: h.points && `+${h.points}`, r: h.r });
    sounds[h.points ? 'hit' : 'miss']();
    return;
  }
  note('shot', x, y, game.enemies.filter((e) => e.phase !== 'wait').map((e) => { const q = game.toScreen(game.aimPoint(e, time), time); return [+q.x.toFixed(4), +q.y.toFixed(4), +(game.parts(e, time)[0].r * q.scale || 0).toFixed(3), e.phase === 'aim' ? 0 : 1, e.type, e.phase]; }));
  const h = game.shoot(a.x, a.y, time, power, charged);
  note('result', h.result, h.part, game.energy, game.life, power);
  if (h.result === 'empty') { emptyAt = now; return; }
  if (h.result === 'none') return;
  castAt = now; castPower = power; charged = false;
  if (rite) { rite = false; powerAt = -1e9; }
  fx.push({ cast: power, seed: now % 1000, p: h.p, t: now, text: h.points && (h.part === 'head' ? `Cabeça +${h.points}` : `+${h.points}`), dull: h.result === 'clink' });
}

let audio, hiss;
function sound(type, from, to, ms, volume, wait = 0) {
  audio ??= new AudioContext({ latencyHint: 'interactive' });
  if (audio.state !== 'running') audio.resume();
  const t = audio.currentTime + wait / 1000, end = t + ms / 1000, v = audio.createGain();
  v.gain.setValueAtTime(volume, t); v.gain.exponentialRampToValueAtTime(0.001, end);
  let o;
  if (type === 'noise') {
    if (!hiss) { hiss = audio.createBuffer(1, audio.sampleRate / 2, audio.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    o = audio.createBufferSource(); o.buffer = hiss;
    const f = audio.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, end);
    o.connect(f).connect(v);
  } else {
    o = audio.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, end);
    o.connect(v);
  }
  v.connect(audio.destination); o.start(t); o.stop(end);
}
const sounds = {
  ray: () => { sounds.birds(9, 0.1); sound('noise', 9000, 700, 170, 0.35); sound('sawtooth', 1800, 90, 130, 0.16); },
  fire: () => { sound('noise', 300, 3200, 480, 0.6); sound('noise', 900, 200, 620, 0.35, 120); sound('sine', 130, 48, 420, 0.4); },
  ice: () => { sound('sawtooth', 210, 70, 420, 0.12); sound('noise', 1400, 300, 420, 0.3); sound('noise', 9000, 5000, 240, 0.16); [1900, 2500, 3200].forEach((f, i) => sound('triangle', f, f * 0.8, 170, 0.09, i * 40)); },
  blast: () => { sound('noise', 1800, 60, 520, 0.7); sound('sine', 120, 32, 420, 0.5); },
  freeze: () => sound('triangle', 2600, 3600, 140, 0.1),
  shatter: () => { sound('noise', 12000, 3000, 220, 0.35); sound('triangle', 3400, 1500, 160, 0.14); },
  seal: (n = 0) => { sound('noise', 3000, 1200, 60, 0.35); sound('sine', 330 * 1.12 ** n, 620 * 1.12 ** n, 150, 0.14, 25); },
  birds: (n, volume) => { for (let i = 0; i < n; i++) { const f = 3200 + 2200 * Math.random(); sound('sine', f, f * (1.25 + 0.3 * Math.random()), 34, volume, i * 27 + 12 * Math.random()); } },
  release: (kind) => { if (kind === 'ray') sounds.birds(16, 0.07); sound('noise', 400, 4000, 260, 0.3); sound('sine', 180, 720, 320, 0.24); },
  hit: () => sound('triangle', 880, 1500, 110, 0.25),
  miss: () => sound('square', 170, 60, 140, 0.2),
  kill: () => { sound('triangle', 700, 1500, 110, 0.25); sound('sawtooth', 300, 60, 260, 0.12); },
  clink: () => sound('square', 2400, 1900, 60, 0.12),
  empty: () => sound('square', 900, 500, 40, 0.15),
  gain: () => sound('sine', 420 + 60 * game.energy, 640 + 90 * game.energy, 120, 0.14),
  attack: () => sound('noise', 2500, 120, 260, 0.35),
  hurt: () => sound('sawtooth', 220, 45, 380, 0.4),
  launch: () => sound('sine', 160, 420, 300, 0.25),
  open: () => sound('sawtooth', 90, 180, 350, 0.15),
  dead: () => sound('sawtooth', 200, 30, 1200, 0.35),
  clear: () => [523, 659, 784, 1046].forEach((f, i) => sound('triangle', f, f, 260, 0.25, i * 130)),
};

function disc(x, y, r, fill) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); }
function bull(x, y, r) { disc(x, y, r, '#e8402a'); disc(x, y, r * 0.7, '#fff'); disc(x, y, r * 0.35, '#e8402a'); }
function text(s, x, y, size, align = 'center', color = '#fff') { g.font = `600 ${size * H}px system-ui`; g.textAlign = align; if (!practice) { g.lineWidth = size * H * 0.16; g.lineJoin = 'round'; g.strokeStyle = '#15181d'; g.strokeText(s, x, y); } g.fillStyle = color; g.fillText(s, x, y); }

function warnings() {
  for (const e of game.enemies) {
    if (!e.attackAt || e.attackAt < game.time || e.frozen > 0 || !['in', 'aim', 'run', 'fly'].includes(e.phase)) continue;
    const k = Math.min(1, (e.attackAt - game.time) / (e.attackAt - e.warnAt)), q = game.toScreen(game.aimPoint(e));
    if (q.depth < 0.5) continue;
    g.lineWidth = H * 0.007; g.strokeStyle = k > 0.5 ? '#fff' : k > 0.25 ? '#ffd23f' : '#ff4030';
    g.beginPath(); g.arc(q.x * W, q.y * H, H * (0.035 + 0.075 * k), 0, 7); g.stroke();
  }
}

const spark = document.createElement('canvas');
spark.width = spark.height = 64;
{ const c = spark.getContext('2d'), r = c.createRadialGradient(32, 32, 0, 32, 32, 32); for (const [k, v] of [[0, '#fff'], [0.22, '#d8f0ff'], [0.42, '#3aa2ffcc'], [1, '#1a6fe000']]) r.addColorStop(k, v); c.fillStyle = r; c.fillRect(0, 0, 64, 64); }

const inside = (v) => Math.min(1, Math.max(0, v));
function spot(p) { const q = game.toScreen(p); return q.depth < 0.5 ? { x: 0.5, y: 0.95 } : { x: inside(q.x), y: inside(q.y) }; }
function incoming() { const m = game.motes?.find((x) => x.fly); return m && spot(m.at); }

function aura(now) {
  if (!showHands || !view.hands.left) return;
  const px = (p) => ({ x: p.x * W, y: p.y * H }), since = now - powerAt;
  if (view.hands.seal < 0.5) draw.handAura(g, power, px(view.hands.spark()), view.hands.tips().map(px), H, now / 1000, view.hands.energy, Math.max(0, 1 - since / 400));
  if (rite && since > RITE.hold && since < RITE.hold + 160) draw.star(g, W / 2, H * 0.56, H * 0.3 * (since - RITE.hold + 60) / 220, 14, 3, draw.TONES[power], 1 - (since - RITE.hold) / 160);
  if (rite) draw.signs(g, power, SEALS[power], landed, W, H, since - RITE.beats[power][landed], Math.min(1, Math.max(0, (RITE.end - since) / 200)));
  if (!rite && since < RITE.quick) { const c = Math.sin(Math.PI * since / RITE.quick); draw.star(g, W / 2, H * 0.84, H * 0.11 * c, 10, Math.floor(since / 45), draw.TONES[power], 0.9); }
}

function spells(now) {
  const from = view.hands.muzzle(), a = { x: from.x * W, y: from.y * H }, mouth = { x: W / 2, y: H * 0.98 };
  for (const e of game.enemies) if (e.frozen > 0) { const q = game.toScreen(game.center(e)); if (q.depth > 0.5) draw.crystals(g, q.x * W, q.y * H, Math.min(0.85 * q.scale, 0.13) * H, e.frozen, e.at[0]); }
  for (const b of game.blasts) { const q = game.toScreen(game.blastPoint(b)); if (q.depth > 0.3) draw.fireball(g, mouth, { x: q.x * W, y: q.y * H }, Math.min(1, (game.time - b.born) / (b.at - b.born)), H, now / 1000, q.scale); }
  for (const f of fx) {
    const q = f.p && game.toScreen(f.p), age = now - f.t;
    if (!q || q.depth < 0.3) continue;
    const to = { x: q.x * W, y: q.y * H };
    if (f.cast && age < 130) draw.speedLines(g, W, H, to.x, to.y, age / 130, draw.TONES[f.cast][2]);
    if (f.cast === 'ray' && age < 170) draw.lightning(g, a, to, age / 170, H, f.seed);
    if (f.cast === 'ice' && age < 320) draw.iceFan(g, a, to, age / 320, H, f.seed);
    if (f.cast === 'ice' && age < 560) draw.dragon(g, a, to, age / 560, H);
    if (f.blast) draw.explosion(g, to.x, to.y, POWERS.fire.radius * q.scale * H, age / 500, f.seed);
    if (f.shatter && age < 420) draw.shatter(g, to.x, to.y, Math.min(0.8 * q.scale, 0.16) * H, age / 420, f.seed);
  }
}

function motes() {
  const hand = view.hands.store();
  for (const m of game.motes) {
    const s = game.mote(m), q = m.fly ? spot(s.p) : game.toScreen(s.p), k = s.home * s.home, side = Math.sin(Math.PI * s.home) * 0.06;
    if (q.depth < 0.3 && !m.fly) continue;
    const x = (q.x + (hand.x - q.x) * k) * W, y = (q.y + (hand.y - q.y) * k - side) * H, age = (game.time - m.born) / 1000;
    const loose = m.fly ? 0.02 * (1 - k) : 0.022 + 0.05 * Math.sin(Math.PI * s.gathered), n = 5 + 2 * m.amount;
    for (let i = 0; i < n; i++) {
      const a = m.seed + i * 2.4 + age * (1.6 + 0.3 * i), d = loose * H * (0.45 + 0.55 * Math.sin(i * 1.7 + age * 2.1) ** 2), r = H * 0.011;
      g.globalAlpha = 0.85; g.drawImage(spark, x + Math.cos(a) * d - r, y + Math.sin(a) * d - r, r * 2, r * 2);
    }
    const r = H * (0.018 + 0.006 * m.amount) * s.gathered * (1 + 0.1 * Math.sin(age * 9));
    g.globalAlpha = 1; g.drawImage(spark, x - r, y - r, r * 2, r * 2);
  }
}

function hud(now) {
  const m = 0.035 * W, u = H * 0.032;
  for (let i = 0; i < RULES.life; i++) { g.fillStyle = '#15181d'; g.fillRect(m + i * u * 1.35 - 3, H * 0.05 - 3, u + 6, u + 6); g.fillStyle = i < game.life ? '#ff4030' : '#565c65'; g.fillRect(m + i * u * 1.35, H * 0.05, u, u); }
  for (let i = 0; i < RULES.energy; i++) { g.fillStyle = '#15181d'; g.fillRect(m + i * u * 0.75 - 3, H * 0.89 - 3, u * 0.45 + 6, u * 1.6 + 6); g.fillStyle = i < game.energy ? draw.TONES[power][1] : '#565c65'; g.fillRect(m + i * u * 0.75, H * 0.89, u * 0.45, u * 1.6); }
  text(String(game.stats.score), W - m, H * 0.085, 0.055, 'right');
  if (game.stats.streak > 2) text(`${game.stats.streak} seguidos`, W - m, H * 0.13, 0.032, 'right', '#ffd23f');
  const boss = game.phase === 'fight' && game.boss;
  if (boss) { const w = W * 0.36; g.fillStyle = '#15181d'; g.fillRect(W / 2 - w / 2 - 4, H * 0.05 - 4, w + 8, u * 0.8 + 8); g.fillStyle = '#ff4030'; g.fillRect(W / 2 - w / 2, H * 0.05, w * boss.hp / 18, u * 0.8); if (boss.phase === 'open') text('Atire no núcleo', W / 2, H * 0.15, 0.04); }
  if (now - emptyAt < 700 && game.energy) text(`${power === 'fire' ? 'Fogo' : 'Gelo'} gasta 2 energias`, W / 2, H * 0.25, 0.05);
  else if (!game.energy) { text('Sem energia', W / 2, H * 0.25, now - emptyAt < 150 ? 0.075 : 0.06, 'center', '#8fd0ff'); text('Passe a mira nas luzes azuis para puxar de volta', W / 2, H * 0.31, 0.04); }
  else if (game.index === 0 && game.phase === 'move' && game.time > 3300) { text('Gire o celular para trocar de poder', W / 2, H * 0.25, 0.04); text('Esquerda: fogo. Reto: raio. Direita: gelo.', W / 2, H * 0.31, 0.04); }
  else if (game.index === 0 && game.phase === 'move') { text('Cada tiro solta energia, e ela volta sozinha', W / 2, H * 0.25, 0.04); text('Passe a mira nas luzes azuis para puxar antes', W / 2, H * 0.31, 0.04); }
}

function react(now) {
  for (const e of game.drain()) {
    if (e.k === 'gain') gainAt = now;
    if (e.k === 'cast') { sounds[e.power](); continue; }
    if (['blast', 'shatter'].includes(e.k)) fx.push({ p: e.p, t: now, [e.k]: true, seed: now % 1000 });
    if (e.k === 'points') fx.push({ p: e.p, t: now, text: `+${e.points}` });
    if (!['miss', 'hit', 'gain'].includes(e.k)) note('ev', e.k, e.type, game.index, game.wave);
    if (e.k === 'hurt') hurtAt = now;
    if (e.k === 'kill') view.kill(e.corpse, e.t);
    if (e.k === 'attack') fx.push({ p: e.p, t: now, bolt: true });
    if (e.k !== 'miss') sounds[e.k]?.();
  }
}

let tick = performance.now();
setInterval(() => {
  if (rec.length) { wsSend({ k: 'rec', wall: Math.round(performance.timeOrigin), display: DISPLAY, delay: displayDelay, sens, h: H, w: W, cal, r: rec }); rec = []; }
  if (connected) wsSend({ k: 'tel', mode, direct: isDirect(), oneWay: rtt && +(rtt / 2).toFixed(1), n: tel.n, sensorGap: Math.round(tel.sensor), netGap: Math.round(tel.net), frameGap: Math.round(tel.frame) });
  tel = { n: 0, sensor: 0, net: 0, frame: 0 };
}, 1000);

function frame() {
  requestAnimationFrame(frame);
  const now = performance.now(), dt = Math.min(now - prev, 100);
  prev = now;
  tel.frame = Math.max(tel.frame, now - tick); tick = now;
  const running = mode === 'play' && !centering && now >= holdUntil && (mouse || connected);
  if (running) {
    clock += dt; if (practice) game.update(dt, W, H); else { pace = flow(now); game.update(dt * pace, cursor); }
    if (!practice) react(now);
    if (game.done || game.phase === 'dead' || (game.phase === 'clear' && (game.endedAt ??= clock) < clock - 1600)) finish();
  } else if (mode === 'over') { clock += dt; if (!practice) game.update(dt); }

  if (!mouse && cal) { const a = tracker.at(now); if (a) { if (aligned && !centering && connected) slip.update(cal, a.yaw, a.pitch, dt); cursor = project(cal, a.yaw, a.pitch); } }
  if (mode === 'play' && !practice) choosePower(now);
  trail.add(now, cursor.x, cursor.y);
  if (connected && mode !== 'join') note('f', +cursor.x.toFixed(4), +cursor.y.toFixed(4));

  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  fx = fx.filter((f) => now - f.t < 500);
  const world = !practice && game && ['play', 'over', 'center'].includes(mode);
  if (world) { view.render(game, showHands && mode === 'play' && { x: cursor.x, y: cursor.y, twist: mouse ? roll : wrap(roll - (rollBase ?? 0)), down: slip.down, cast: castAt, castPower, power, since: now - powerAt, long: rite, charged, incoming: incoming(), gain: gainAt, now, dt }); g.clearRect(0, 0, W, H); } else { g.fillStyle = '#15181d'; g.fillRect(0, 0, W, H); }
  if (world && (mode !== 'play' || centering)) { g.fillStyle = '#15181dbb'; g.fillRect(0, 0, W, H); }

  if (mode === 'corner0' || mode === 'corner1') {
    if (game && !finished()) text('Jogo pausado. Ele volta de onde parou.', W / 2, H * 0.64, 0.032);
    const c = CORNERS[mode === 'corner0' ? 0 : 1];
    bull(c.x * W, c.y * H, 0.07 * H);
    text(mode === 'corner0' ? 'Aponte o celular para o alvo e toque' : 'Agora neste', W / 2, H * 0.48, 0.06);
    text(notice || (mode === 'corner0' ? 'Tiro 1 de 2: o jogo aprende o tamanho da tela. A mira aparece depois.' : 'Tiro 2 de 2: depois deste a mira aparece'), W / 2, H * 0.56, 0.032);
  }
  if (mode === 'play' && practice) {
    for (const t of game.targets) { const p = game.where(t, game.time, W, H); bull(p.x, p.y, t.r * H * Math.min(1, 0.5 + (game.time - t.born) / 160)); }
    text(String(game.stats.score), W * 0.03, H * 0.08, 0.055, 'left');
    text(String(Math.max(0, Math.ceil(game.left / 1000))), W * 0.97, H * 0.08, 0.055, 'right');
  }
  if (mode === 'play' && !practice) {
    if (now - hurtAt < 350) { g.fillStyle = `rgba(255,40,30,${0.45 * (1 - (now - hurtAt) / 350)})`; g.fillRect(0, 0, W, H); }
    if (dry !== !game.energy) { dry = !game.energy; quick({ k: 'ammo', n: game.energy }); }
    spells(now); g.globalAlpha = rite ? 0.45 : 1; warnings(); g.globalAlpha = 1; motes(); aura(now); hud(now);
    const shown = (now - powerAt - (now - lastRite < 1700 ? 1e9 : RITE.quick * 0.8)) / 700;
    if (shown > 0 && shown < 1) draw.title(g, power, W, H, shown);
  }
  if (mode === 'play' && now < holdUntil) text('Continuando', W / 2, H * 0.4, 0.07);
  if (mode === 'center') { bull(W / 2, H / 2, 0.07 * H); text('Aponte o celular para o alvo e toque', W / 2, H * 0.68, 0.05); text('A mira aparece depois deste tiro. Mudou de lugar ou de tela? Toque em Recalibrar no celular.', W / 2, H * 0.75, 0.028); }
  if (centering) { bull(W / 2, H / 2, 0.05 * H); text('Aponte para o centro e solte', W / 2, H * 0.68, 0.05); }
  if (mode === 'over' && !centering) {
    const s = game.stats;
    if (!practice) text(game.phase === 'dead' ? 'Você caiu' : 'Fase completa', W / 2, H * 0.16, 0.07);
    text(`${s.score} pontos`, W / 2, H * 0.28, 0.09);
    text(`${s.shots ? Math.round(100 * s.hits / s.shots) : 0}% de precisão${practice ? '' : `, ${s.heads} na cabeça, maior sequência ${s.best}`}`, W / 2, H * 0.36, 0.04);
    for (const b of buttons) { bull(b.x * W, H * 0.56, 0.07 * H); text(b.label, b.x * W, H * 0.72, 0.045); }
  }

  for (const f of fx) {
    if (mode !== 'play') break;
    const k = (now - f.t) / 500, q = f.p ? game.toScreen(f.p) : f, x = q.x * W, y = q.y * H;
    if (f.p && q.depth < 0.3) continue;
    g.globalAlpha = 1 - k; g.lineWidth = 4; g.strokeStyle = f.text ? '#ffd23f' : f.dull ? '#7fb8ff' : '#e6eaf0';
    if (f.bolt) { g.strokeStyle = '#ff4030'; g.lineWidth = H * 0.012 * (1 - k); g.beginPath(); g.moveTo(x, y); g.lineTo(W / 2, H); g.stroke(); g.globalAlpha = 1; continue; }
    if (f.blast || f.shatter) { g.globalAlpha = 1; continue; }
    g.beginPath(); g.arc(x, y, (f.r ?? 0.015) * H * (1 + k), 0, 7); g.stroke();
    if (f.text) text(f.text, x, y - H * (0.06 + 0.04 * k), 0.04);
    g.globalAlpha = 1;
  }
  if ((mode === 'play' || mode === 'over') && !centering) {
    const x = Math.min(1, Math.max(0, cursor.x)) * W, y = Math.min(1, Math.max(0, cursor.y)) * H, r = H * 0.026;
    for (const [w, col] of [[7, '#000'], [3, '#3dff8f']]) {
      g.lineWidth = w; g.strokeStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x + a * r * 0.6, y + b * r * 0.6); g.lineTo(x + a * r * 1.5, y + b * r * 1.5); }
      g.stroke();
    }
    disc(x, y, 3, '#3dff8f');
  }
  if (!mouse && !connected && mode !== 'join') text('Celular desconectado. Reabra a página nele.', W / 2, H * 0.94, 0.04);
  if (sensShown && now - sensShown < 1500) text(`Sensibilidade ${Math.round(sens * 100)}%`, W / 2, H * 0.15, 0.045);
  if (debug) {
    samples = samples.filter((s) => now - s < 1000);
    text(`${isDirect() ? 'Wi-Fi direto' : 'pela internet'}  ·  rede ${rtt == null ? '?' : (rtt / 2).toFixed(1)} ms  ·  ${samples.length} leituras/s  ·  compensação ${displayDelay} ms ( - / + )`, W / 2, H * 0.985, 0.022);
  }
}
requestAnimationFrame(frame);

addEventListener('pointermove', (e) => { if (mouse) cursor = { x: e.clientX / W, y: e.clientY / H }; });
addEventListener('pointerdown', (e) => {
  if (!mouse) return;
  if (mode === 'over') return press({ x: e.clientX / W, y: e.clientY / H });
  const now = performance.now();
  cursor = { x: e.clientX / W, y: e.clientY / H };
  trail.add(now, cursor.x, cursor.y);
  shoot(now, now);
});
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => {
  if (e.key === 'm' && mode === 'join') { mouse = true; newGame(); }
  if (mouse && '123'.includes(e.key)) roll = [0, -45, 45][e.key - 1];
  if (e.key === 'h') showHands = !showHands;
  if (e.key === 't') { practice = !practice; game = null; if (mode === 'play' || mode === 'over') newGame(); }
  if (e.key === 'd') debug = !debug;
  if (e.key === 'c' && connected) onAction({ k: 'recal' });
  if (e.key === 'f') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  if (['+', '=', '-'].includes(e.key)) { displayDelay = Math.min(250, Math.max(0, displayDelay + (e.key === '-' ? -5 : 5))); store.set('displayDelay', displayDelay); }
});

if (query.has('test')) window.__game = {
  get game() { return game; },
  fresh() { riteAt = {}; lastRite = -1e9; },
  view, get pace() { return pace; }, get rite() { return rite; }, get charged() { return charged; }, get power() { return power; }, set roll(v) { roll = v; },
  get s() {
    const base = { mode, cal, aligned, sens, cursor, direct: isDirect(), rtt, hz: samples.length, W, H, stats: game?.stats };
    if (practice) return { ...base, targets: game ? game.targets.map((t) => ({ ...game.where(t, game.time, W, H), r: t.r * H, amp: t.amp })) : [] };
    return { ...base, power, phase: game?.phase, index: game?.index, wave: game?.wave, life: game?.life, energy: game?.energy, motes: game?.motes?.map((m) => ({ ...game.toScreen(m.at), ready: game.mote(m).ready, flying: Boolean(m.fly) })), time: game?.time,
      enemies: game ? game.enemies.map((e) => { const q = game.toScreen(game.aimPoint(e)); return { type: e.type, phase: e.phase, attackAt: e.attackAt, x: q.x, y: q.y, open: game.trace(q.x, q.y, game.time).e === e }; }) : [] };
  },
};
