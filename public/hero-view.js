import * as THREE from 'three';
import { Hero, Ink, ACCENT, CLOCK, BLINK, GAZE, OUTFIT } from './hero.js';

const V = (...v) => new THREE.Vector3(...v), canvas = document.getElementById('c'), gl = new THREE.WebGLRenderer({ canvas, antialias: true }), ink = new Ink(gl), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, 0.05, 20);
gl.shadowMap.enabled = true; gl.setClearColor(0x07070d);
const sun = new THREE.DirectionalLight(0xffffff, 1); sun.position.set(-1.9, 3.6, 2.5); sun.target.position.set(0, 0.95, 0); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.005; Object.assign(sun.shadow.camera, { left: -1.1, right: 1.1, top: 1.25, bottom: -1.2, near: 0.5, far: 9 }); scene.add(sun, sun.target);
const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { aspect: { value: 1 } }, vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }', fragmentShader: 'varying vec2 p; uniform float aspect; void main() { float r = length(vec2(p.x * aspect * 0.8, p.y - 0.15)); gl_FragColor = vec4(mix(vec3(0.215, 0.232, 0.262), vec3(0.060, 0.066, 0.080), smoothstep(0.0, 1.5, r)), 1.0); }' })); sky.frustumCulled = false; sky.renderOrder = -10; sky.layers.set(2); scene.add(sky);
const floor = new THREE.Mesh(new THREE.CircleGeometry(2, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.45 })); floor.position.y = 0.002; floor.receiveShadow = true; floor.layers.set(2); scene.add(floor);
const hero = new Hero(); scene.add(hero.root);
const VIEWS = { body: [[0, 0.95, 0], 5.0, 18, -1], face: [[0.0, 1.66, 0.08], 1.35, 16, -1], hands: [[-0.10, 0.88, 0.05], 2.1, 12, 3], back: [[0, 0.95, 0], 5.0, 200, 2], side: [[0, 1.45, 0], 2.6, 92, 2], eyes: null };
const want = { at: V(0, 0.98, 0), far: 4.9, yaw: 14, pitch: 3 }, now = { at: want.at.clone(), far: 4.9, yaw: 14, pitch: 3 }; let eyes = false, first = 0, last = 0;
const look = (name) => { for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === name);  eyes = name === 'eyes'; if (!eyes) { const [at, far, yaw, pitch] = VIEWS[name]; want.at.set(...at); Object.assign(want, { far, yaw, pitch }); } };
document.querySelector('nav').addEventListener('click', ({ target: t }) => { if (t.dataset.view) look(t.dataset.view); });
let power = 'ray'; const wear = (name) => { power = name; for (const b of document.querySelectorAll('[data-power]')) b.setAttribute('aria-pressed', b.dataset.power === name); };
document.querySelector('nav.power').addEventListener('click', ({ target: t }) => { if (t.dataset.power) wear(t.dataset.power); });
canvas.addEventListener('pointerdown', (e) => canvas.setPointerCapture(e.pointerId)); canvas.addEventListener('pointermove', (e) => { if (e.buttons) { want.yaw -= e.movementX * 0.4; want.pitch = Math.max(-20, Math.min(60, want.pitch + e.movementY * 0.25)); } }); canvas.addEventListener('wheel', (e) => { want.far = Math.max(0.6, Math.min(7, want.far * (1 + e.deltaY * 0.001))); }, { passive: true });
const fit = () => { const r = Math.min(devicePixelRatio, 2); gl.setPixelRatio(r); gl.setSize(innerWidth, innerHeight, false); ink.resize(innerWidth * r, innerHeight * r); camera.aspect = innerWidth / innerHeight; sky.material.uniforms.aspect.value = camera.aspect; camera.updateProjectionMatrix(); }; addEventListener('resize', fit); fit();

const Q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180, 'YXZ'));
const LOOSE = [[8, 18, 20, 0], [14, 26, 18], [20, 32, 22], [26, 36, 24], [30, 38, 26]], flex = (g, t, k = 1) => g.map((c, i) => [c[0] + k * 2.5 * Math.sin(t * 1.3 + i * 0.7), c[1] + k * 3 * Math.sin(t * 1.1 + i), c[2], c[3] ?? 0]);
const STANCES = {
  stand(h, t, b, slow) {
    h.bones.hips.position.set(-0.018 + slow * 0.006, 0.988 + b * 0.0015, 0); h.turn('hips', 0, -3, 2 + slow * 0.6); h.turn('spine', -1, 1, -1.6); h.turn('chest', 1 + b * 1.1, 2, -0.8 - slow * 0.4); h.turn('neck', 5, 0, 0.4); h.turn('head', 5 + b * 0.4, 3 + 5 * Math.sin(t * 0.31), 0.6 + slow * 0.8); h.turn('clavL', 0, 0, -5 + b * 0.8); h.turn('clavR', 0, 0, 5 - b * 0.8); h.root.updateMatrixWorld(true);
    h.bend(['thighR', 'shinR', 'footR'], V(-0.135, 0.105, -0.02), V(-0.4, 0.5, 1.6)); h.bend(['thighL', 'shinL', 'footL'], V(0.165, 0.105, 0.035), V(0.6, 0.5, 1.6)); h.world('footR', Q(0, -9, 0)); h.world('footL', Q(0, 15, 0));
    h.bend(['armR', 'foreR', 'handR'], V(-0.315, 0.905 + b * 0.002, 0.055), V(-1.0, 1.2, -1.1)); h.point('R', V(0.05, -0.97, 0.20), V(-0.90, 0.0, 0.40)); h.grip('R', flex(LOOSE, t, 0.6), 2.5);
    h.bend(['armL', 'foreL', 'handL'], V(0.310, 0.900 + b * 0.002, 0.065), V(1.0, 1.2, -1.1)); h.point('L', V(-0.05, -0.97, 0.22), V(0.90, 0.0, 0.40)); h.grip('L', flex(LOOSE, t + 2, 0.6), 2.5);
  },
  own(h, t, b) {
    h.bend(['armR', 'foreR', 'handR'], V(-0.175, 1.385 + b * 0.004, 0.40), V(-0.9, 0.4, 0.1)); h.point('R', V(0.16, 0.34, 0.92), V(-0.34, 0.86, -0.32)); h.grip('R', flex([[4, 10, 12, 0], [6, 14, 8], [8, 17, 10], [11, 20, 12], [15, 23, 14]], t), 5);
    h.bend(['armL', 'foreL', 'handL'], V(0.185, 1.345 + b * 0.004, 0.36), V(0.9, 0.4, 0.1)); h.point('L', V(-0.18, 0.30, 0.93), V(0.40, 0.84, -0.30)); h.grip('L', flex([[4, 12, 14, 0], [12, 24, 14], [16, 28, 16], [20, 30, 18], [24, 32, 20]], t + 1.7), 5);
  },
};
function pose(t) {
  const b = Math.sin(t * 1.6), slow = Math.sin(t * 0.5); hero.root.rotation.y = 0; STANCES.stand(hero, t, b, slow); if (eyes) STANCES.own(hero, t, b);
  const beat = (t + 0.4) % 4.3; BLINK.value = first ? 0 : Math.max(0, 1 - Math.abs(beat - 0.09) / 0.09); const g = Math.floor(t / 2.3), n = (k) => { const v = Math.sin(g * 12.9 + k) * 43758.5; return v - Math.floor(v) - 0.5; }; GAZE.value.lerp(new THREE.Vector2(first ? 0.001 : n(1) * 0.006, first ? 0.001 : n(2) * 0.003), 0.25);
}
const WIND = V(0.5, 0, -0.4);
function draw(ms) {
  const t = first ? 0.35 : ms / 1000, k = first ? 1 : 0.12, dt = Math.min(0.05, Math.max(0.001, t - last)); last = t; CLOCK.value = t; ACCENT.value.lerp(OUTFIT[power], first ? 1 : 1 - Math.exp(-dt / 0.12)); pose(t);
  for (const n of ['far', 'yaw', 'pitch']) now[n] += (want[n] - now[n]) * k; now.at.lerp(want.at, k); hero.root.rotation.y = eyes ? 0 : -now.yaw * Math.PI / 180; if (first) for (let i = 0; i < 50; i++) hero.swing(0.05, t + i * 0.05, WIND); else hero.swing(dt, t, WIND); hero.root.updateMatrixWorld(true);
  for (const m of hero.root.children) if (m.isSkinnedMesh) m.visible = !(eyes && (m.userData.group === 'head' || m.userData.group === 'hood' || m.name === 'cowl' || m.userData.group === 'cords'));
  if (eyes) { camera.fov = 58; const p = hero.bones.head.getWorldPosition(V()).add(V(0.0, 0.09, 0.10)); camera.position.copy(p); camera.lookAt(p.x, p.y - 0.62, p.z + 0.80); } else { camera.fov = camera.aspect < 0.7 ? 38 : 24; const p = now.pitch * Math.PI / 180, c = Math.cos(now.yaw * Math.PI / 180), s = Math.sin(now.yaw * Math.PI / 180), x = now.at.x * c - now.at.z * s; camera.position.set(x, Math.max(0.12, now.at.y + Math.sin(p) * now.far), Math.cos(p) * now.far); camera.lookAt(x, now.at.y, 0); }
  camera.updateProjectionMatrix(); camera.updateMatrixWorld(true); ink.render(scene, camera);
}
hero.ready.then(() => { window.__hero = { look, wear, go: (v) => document.querySelector(`[data-view=${v}]`).click(), still: () => { first = 1; now.at.copy(want.at); draw(0); draw(0); }, hero }; const loop = (ms) => { if (!first) draw(ms); requestAnimationFrame(loop); }; loop(0); });
