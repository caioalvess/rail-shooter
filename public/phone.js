import { pointing, rolling } from './aim.js';
const $ = (id) => document.getElementById(id);
const key = new URLSearchParams(location.search).get('k');
let ws, pc, aimCh, ctlCh, seq = 0, started = false, gotMotion = false, audio, lock, replaced = false, dry = false;
const session = Math.random().toString(36).slice(2);

const direct = (ch) => pc?.connectionState === 'connected' && ch?.readyState === 'open';
const viaWs = (s) => ws?.readyState === 1 && ws.send(s);

function sendEvent(k) {
  const s = JSON.stringify({ k, t: performance.now(), id: `${session}-${++seq}` });
  if (direct(ctlCh)) ctlCh.send(s);
  viaWs(s);
}

let recent = [], packet = 0, dropped = 0;
function onOrientation(e) {
  if (e.alpha == null || e.beta == null) return;
  gotMotion = true;
  const p = pointing(e.alpha, e.beta);
  recent = [...recent.slice(-2), [performance.now(), +p.yaw.toFixed(4), +p.pitch.toFixed(4), +rolling(e.beta, e.gamma ?? 0).toFixed(1)]];
  const s = JSON.stringify({ k: 'a', s: recent, q: ++packet, e: Math.round(e.timeStamp), x: dropped });
  const d = direct(aimCh);
  if ((d ? aimCh : ws)?.bufferedAmount < 2000) { if (d) aimCh.send(s); else viaWs(s); } else dropped++;
}

function onMessage(m) {
  if (m.k === 'ping') { const s = JSON.stringify({ k: 'pong', t: m.t }); if (direct(aimCh)) aimCh.send(s); else viaWs(s); }
  if (m.k === 'msg') $('msg').textContent = m.text;
  if (m.k === 'ammo') { dry = m.n === 0; if (m.reload) { click(700, 0); click(1100, 0.12); } }
}

async function onSignal(m) {
  if (m.k === 'offer') {
    pc?.close();
    const me = pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
    me.queue = [];
    me.onicecandidate = (e) => e.candidate && viaWs(JSON.stringify({ k: 'ice', c: e.candidate, n: m.n }));
    me.oniceconnectionstatechange = () => viaWs(JSON.stringify({ k: 'note', who: 'phone', ice: me.iceConnectionState }));
    me.ondatachannel = (e) => {
      if (e.channel.label === 'aim') aimCh = e.channel; else ctlCh = e.channel;
      e.channel.onmessage = (x) => onMessage(JSON.parse(x.data));
    };
    me.n = m.n;
    await me.setRemoteDescription(m.d);
    for (const c of me.queue.splice(0)) me.addIceCandidate(c).catch(() => {});
    await me.setLocalDescription(await me.createAnswer());
    viaWs(JSON.stringify({ k: 'answer', d: me.localDescription, n: m.n }));
  } else if (m.k === 'ice' && pc?.n === m.n) {
    if (pc.remoteDescription) pc.addIceCandidate(m.c).catch(() => {}); else pc.queue.push(m.c);
  }
}

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/?role=phone&k=${key}`);
  ws.onopen = () => viaWs(JSON.stringify({ k: 'hello', session }));
  ws.onmessage = (e) => { const m = JSON.parse(e.data); onMessage(m); onSignal(m).catch(console.error); };
  ws.onclose = (e) => {
    if (e.code === 4001) { replaced = true; $('msg').textContent = 'Outro celular assumiu a mira'; return; }
    if (e.code === 4003) { $('msg').textContent = 'QR antigo. Leia o código da tela de novo.'; return; }
    $('msg').textContent = 'Reconectando…';
    setTimeout(connect, 700);
  };
}
setInterval(() => viaWs('{"k":"keep"}'), 20000);

const keepAwake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} };
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !started || replaced) return;
  keepAwake();
  audio?.resume();
  sendEvent('resume');
});

$('start').addEventListener('click', () => {
  const ask = window.DeviceOrientationEvent?.requestPermission?.() ?? Promise.resolve('granted');
  audio = new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  ask.then((r) => {
    if (r !== 'granted') throw new Error('denied');
    started = true;
    $('start').hidden = true;
    addEventListener('deviceorientation', onOrientation);
    keepAwake();
    connect();
    setTimeout(() => { if (!gotMotion) $('msg').textContent = 'Este celular não está enviando movimento. Abra o link no Safari.'; }, 2500);
  }).catch(() => { $('start').textContent = 'Sem permissão de movimento. Feche o Safari, leia o QR de novo e toque em Permitir.'; });
});

function bang() {
  if (!audio) return;
  const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
  o.type = 'square'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.09);
  g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.1);
}

function click(pitch, wait) {
  if (!audio) return;
  const t = audio.currentTime + wait, o = audio.createOscillator(), g = audio.createGain();
  o.type = 'square'; o.frequency.setValueAtTime(pitch, t);
  g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.04);
}

const press = (el, down, up) => {
  el.addEventListener('touchstart', (e) => { e.preventDefault(); down(); }, { passive: false });
  el.addEventListener('touchend', (e) => { e.preventDefault(); up?.(); }, { passive: false });
  el.addEventListener('touchcancel', () => up?.());
};
press($('fire'), () => { sendEvent('fire'); if (dry) click(500, 0); else bang(); $('fire').classList.add('hot'); setTimeout(() => $('fire').classList.remove('hot'), 70); });
press($('center'), () => sendEvent('centerDown'), () => sendEvent('centerUp'));
press($('recal'), () => sendEvent('recal'));
press($('less'), () => sendEvent('sensDown'));
press($('more'), () => sendEvent('sensUp'));
addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
