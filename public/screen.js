import { Tracker, Trail, EdgeSlip, CORNERS, calibrate, level, sensitivity, project } from './aim.js';
const $ = (id) => document.getElementById(id);
const cv = $('c'), g = cv.getContext('2d', { alpha: false });
const TV = new URLSearchParams(location.search).has('tv');
const DISPLAY = TV ? 'tv' : `${screen.width}x${screen.height}`;
const store = { get: (k) => localStorage[`${DISPLAY}:${k}`], set: (k, v) => { localStorage[`${DISPLAY}:${k}`] = v; } };
const ROUND = Number(new URLSearchParams(location.search).get('test')) || 45000;
let W, H, dpr;
const fit = () => { dpr = Math.min(devicePixelRatio, 2); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; };
addEventListener('resize', fit); fit();

const tracker = new Tracker(), trail = new Trail(), slip = new EdgeSlip();
let displayDelay = Number(store.get('displayDelay') ?? 10);
let span = null;
try { span = TV ? null : JSON.parse(store.get('span') ?? 'null'); } catch {}
let sens = Number(store.get('sens')) || (TV ? 1 : 1.15), sensShown = 0;
const fromSpan = () => sensitivity(level({ yaw: 0, pitch: 0, ...span }, innerWidth / innerHeight), sens);
let mode = 'join', cal = span && fromSpan(), aligned = false, firstCorner = null, mouse = false, connected = false, centering = false, notice = '', debug = false;
let cursor = { x: 0.5, y: 0.5 }, clock = 0, prev = performance.now(), targets = [], fx = [], nextSpawn = 0, stats, session = null;
const seen = new Set();

let rec = [];
const note = (...x) => rec.push([Math.round(performance.now() * 10) / 10, ...x]);
let tel = { n: 0, sensor: 0, net: 0, frame: 0 }, lastArrival = 0;
let ws, pc, peerNo = 0, rtt = null, samples = [], retry, tries = 0;
const isDirect = () => pc?.connectionState === 'connected';
const wsSend = (m) => ws?.readyState === 1 && ws.send(JSON.stringify(m));
const tell = (text) => wsSend({ k: 'msg', text });

function openPeer() {
  clearTimeout(retry);
  pc?.close();
  const me = pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
  const n = me.n = ++peerNo;
  me.queue = [];
  me.aim = me.createDataChannel('aim', { ordered: false, maxRetransmits: 0 });
  const ctl = me.createDataChannel('ctl');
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
    for (const [t, y, p] of m.s) {
      if (tracker.last && t <= tracker.last.t) continue;
      if (tracker.last) tel.sensor = Math.max(tel.sensor, t - tracker.last.t);
      tracker.push(t, y, p, now);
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

const PHONE_TEXT = { corner0: 'Aponte a ponta do celular para o alvo e toque', corner1: 'Agora o outro alvo', center: 'Aponte a ponta do celular para o alvo e toque', over: 'Acerte o alvo para jogar de novo', play: 'Toque em qualquer lugar para atirar' };
function setMode(m) { mode = m; $('join').hidden = m !== 'join'; if (PHONE_TEXT[m]) tell(PHONE_TEXT[m]); }

function newRound() {
  stats = { score: 0, shots: 0, hits: 0, streak: 0, reaction: 0, left: ROUND };
  targets = []; fx = []; nextSpawn = clock + 500;
  setMode('play');
}

function recenter(t) {
  const s = tracker.steady(t);
  if (s && cal) { cal.yaw = s.yaw; cal.pitch = s.pitch; aligned = true; slip.reset(); }
  return Boolean(s && cal);
}

function onAction(m, now) {
  note('act', m.k, m.t, mode);
  if (m.k === 'sensUp' || m.k === 'sensDown') {
    sens = Math.min(2, Math.max(0.5, Math.round((sens + (m.k === 'sensUp' ? 0.1 : -0.1)) * 100) / 100));
    store.set('sens', sens); sensShown = now;
    if (cal && span) { const s = fromSpan(); cal.halfYaw = s.halfYaw; cal.halfPitch = s.halfPitch; slip.reset(); }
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
    sound(true);
    if (mode === 'corner0') { firstCorner = s; notice = ''; return setMode('corner1'); }
    cal = calibrate(firstCorner, s);
    if (!cal) { notice = 'Não peguei os dois cantos. Vamos de novo.'; return setMode('corner0'); }
    note('rawcal', cal.halfYaw, cal.halfPitch);
    span = { halfYaw: cal.halfYaw, halfPitch: cal.halfPitch };
    store.set('span', JSON.stringify(span));
    cal = { ...fromSpan(), yaw: cal.yaw, pitch: cal.pitch };
    aligned = true; slip.reset();
    return newRound();
  }
  if (mode === 'center') { if (recenter(m.t)) { sound(true); if (stats && stats.left > 0) setMode('play'); else newRound(); } return; }
  if (mode === 'over') {
    const a = trail.at(Math.min(now, tracker.toScreenClock(m.t)) - displayDelay);
    if (!centering && clock > stats.lock && Math.hypot((a.x - 0.5) * W, (a.y - 0.5) * H) < 0.09 * H) { sound(true); newRound(); }
    return;
  }
  if (mode === 'play' && !centering) shoot(Math.min(now, tracker.toScreenClock(m.t)) - displayDelay, now);
}

function spawn() {
  const p = 1 - stats.left / ROUND, r = p < 0.3 ? 0.065 : 0.065 - 0.027 * Math.random();
  const moving = p > 0.3 && Math.random() < 0.6;
  for (let i = 0; i < 30; i++) {
    const t = { x: 0.14 + Math.random() * 0.72, y: 0.24 + Math.random() * 0.6, r, born: clock, life: 3200, amp: moving ? 0.05 + Math.random() * 0.07 : 0, w: 0.0015 + Math.random() * 0.0015 };
    if (targets.every((o) => Math.hypot((o.x - t.x) * W, (o.y - t.y) * H) > H * 0.26)) return targets.push(t);
  }
}
const where = (t, time) => ({ x: (t.x + t.amp * Math.sin((time - t.born) * t.w)) * W, y: t.y * H });

function shoot(seenAt, now) {
  const a = trail.at(seenAt);
  if (!a) return;
  const x = a.x * W, y = a.y * H, time = clock - (now - seenAt);
  stats.shots++;
  note('shot', +a.x.toFixed(4), +a.y.toFixed(4), targets.map((t) => { const q = where(t, time); return [+(q.x / W).toFixed(4), +(q.y / H).toFixed(4), +t.r.toFixed(3), t.amp ? 1 : 0]; }));
  let best = null, bd = Infinity;
  for (const t of targets) { const q = where(t, time), d = Math.hypot(q.x - x, q.y - y) / (t.r * H); if (d <= 1.06 && d < bd) { best = t; bd = d; } }
  if (best) {
    stats.hits++; stats.streak++; stats.reaction += time - best.born;
    const pts = (bd < 0.35 ? 100 : bd < 0.7 ? 60 : 30) + Math.min(stats.streak, 10) * 5;
    stats.score += pts;
    targets.splice(targets.indexOf(best), 1);
    nextSpawn = Math.min(nextSpawn, clock + 180);
    fx.push({ x, y, t: now, text: `+${pts}`, r: best.r * H });
  } else { stats.streak = 0; fx.push({ x, y, t: now }); }
  sound(Boolean(best));
}

let audio;
function sound(hit) {
  audio ??= new AudioContext({ latencyHint: 'interactive' });
  if (audio.state !== 'running') audio.resume();
  const t = audio.currentTime, o = audio.createOscillator(), v = audio.createGain();
  o.type = hit ? 'triangle' : 'square';
  o.frequency.setValueAtTime(hit ? 880 : 170, t); o.frequency.exponentialRampToValueAtTime(hit ? 1500 : 60, t + 0.1);
  v.gain.setValueAtTime(0.25, t); v.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
  o.connect(v).connect(audio.destination); o.start(t); o.stop(t + 0.15);
}

function disc(x, y, r, fill) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); }
function bull(x, y, r) { disc(x, y, r, '#e8402a'); disc(x, y, r * 0.7, '#fff'); disc(x, y, r * 0.35, '#e8402a'); }
function text(s, x, y, size, align = 'center') { g.font = `600 ${size * H}px system-ui`; g.textAlign = align; g.fillStyle = '#fff'; g.fillText(s, x, y); }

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
  const running = mode === 'play' && !centering && (mouse || connected);
  if (running) { clock += dt; stats.left -= dt; } else if (mode === 'over') clock += dt;

  if (!mouse && cal) { const a = tracker.at(now); if (a) { if (aligned && !centering && connected) slip.update(cal, a.yaw, a.pitch, dt); cursor = project(cal, a.yaw, a.pitch); } }
  trail.add(now, cursor.x, cursor.y);
  if (connected && mode !== 'join') note('f', +cursor.x.toFixed(4), +cursor.y.toFixed(4));

  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#15181d'; g.fillRect(0, 0, W, H);

  if (mode === 'corner0' || mode === 'corner1') {
    const c = CORNERS[mode === 'corner0' ? 0 : 1];
    bull(c.x * W, c.y * H, 0.07 * H);
    text(mode === 'corner0' ? 'Aponte o celular para o alvo e toque' : 'Agora neste', W / 2, H * 0.48, 0.06);
    text(notice || (mode === 'corner0' ? 'Tiro 1 de 2: o jogo aprende o tamanho da tela. A mira aparece depois.' : 'Tiro 2 de 2: depois deste a mira aparece'), W / 2, H * 0.56, 0.032);
  }
  if (mode === 'play') {
    if (running) {
      targets = targets.filter((t) => { const ok = clock - t.born < t.life; if (!ok) stats.streak = 0; return ok; });
      if (clock > nextSpawn && targets.length < 3) { spawn(); nextSpawn = clock + 650; }
      if (stats.left <= 0) { stats.lock = clock + 1200; targets = []; setMode('over'); }
    }
    for (const t of targets) { const p = where(t, clock); bull(p.x, p.y, t.r * H * Math.min(1, 0.5 + (clock - t.born) / 160)); }
    text(String(stats.score), W * 0.03, H * 0.08, 0.055, 'left');
    text(String(Math.max(0, Math.ceil(stats.left / 1000))), W * 0.97, H * 0.08, 0.055, 'right');
  }
  if (mode === 'center') { bull(W / 2, H / 2, 0.07 * H); text('Aponte o celular para o alvo e toque', W / 2, H * 0.68, 0.05); text('A mira aparece depois deste tiro. Mudou de lugar ou de tela? Toque em Recalibrar no celular.', W / 2, H * 0.75, 0.028); }
  if (centering) { bull(W / 2, H / 2, 0.05 * H); text('Aponte para o centro e solte', W / 2, H * 0.68, 0.05); }
  if (mode === 'over' && !centering) {
    text(`${stats.score} pontos`, W / 2, H * 0.24, 0.1);
    text(`${stats.shots ? Math.round(100 * stats.hits / stats.shots) : 0}% de precisão, ${stats.hits} acertos em ${stats.shots} tiros`, W / 2, H * 0.34, 0.04);
    bull(W / 2, H * 0.5, 0.07 * H);
    text('Atire no alvo para jogar de novo', W / 2, H * 0.68, 0.045);
  }

  fx = fx.filter((f) => now - f.t < 500);
  for (const f of fx) {
    const k = (now - f.t) / 500;
    g.globalAlpha = 1 - k; g.lineWidth = 4; g.strokeStyle = f.text ? '#ffd23f' : '#aab2bd';
    g.beginPath(); g.arc(f.x, f.y, (f.r ?? H * 0.015) * (1 + k), 0, 7); g.stroke();
    if (f.text) text(f.text, f.x, f.y - H * (0.06 + 0.04 * k), 0.04);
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
  if (mode === 'over') { if (clock > stats.lock) newRound(); return; }
  const now = performance.now();
  cursor = { x: e.clientX / W, y: e.clientY / H };
  trail.add(now, cursor.x, cursor.y);
  shoot(now, now);
});
addEventListener('keydown', (e) => {
  if (e.key === 'm' && mode === 'join') { mouse = true; newRound(); }
  if (e.key === 'd') debug = !debug;
  if (e.key === 'c' && connected) onAction({ k: 'recal' });
  if (e.key === 'f') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  if (['+', '=', '-'].includes(e.key)) { displayDelay = Math.min(250, Math.max(0, displayDelay + (e.key === '-' ? -5 : 5))); store.set('displayDelay', displayDelay); }
});

if (new URLSearchParams(location.search).has('test')) window.__game = { get s() { return { mode, cal, aligned, sens, cursor, stats, direct: isDirect(), rtt, hz: samples.length, W, H, targets: targets.map((t) => ({ ...where(t, clock), r: t.r * H, amp: t.amp })) }; } };
