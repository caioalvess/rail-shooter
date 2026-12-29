import * as THREE from 'three';
import { GLTFLoader } from './jsm/loaders/GLTFLoader.js';
import { ACCENT, handSkin } from './hero.js';

const RAD = Math.PI / 180;
const FINGERS = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
const { lerp: mix, clamp } = THREE.MathUtils;
const smooth = (k) => k * k * (3 - 2 * k);
export const COLORS = { ray: 0x3aa2ff, fire: 0xff6a1a, ice: 0x7ff3ee };
export const RITE = { beats: { ray: [0, 330, 610], fire: [0, 230, 365, 495, 620, 745], ice: [0, 240, 400, 560, 715] }, hold: 1050, end: 1300, quick: 300 };

const full = (c, f) => (Array.isArray(c) ? [...c] : f ? [c * 0.85, c * 1.05, c * 0.72, 0] : [0, c * 0.7, c * 0.9, 0]);
const pose = (at, turn, curl, spread = 5, elbow = null) => ({ at, turn, curl: curl.map(full), spread, elbow });
const REST = { right: [0.36, -0.5, -0.08], left: [-0.38, -0.52, -0.1] };
export const POSES = {
  ray: {
    right: pose([0.125, -0.115, -0.46], { dir: [-0.46, 0.36, -0.8], back: [0.35, 0.86, 0.3] }, [[-6, 14, 18, 0], [6, 34, 24, 0], [2, 32, 24, 0], [6, 34, 24, 0], [10, 36, 26, 0]], 9),
    left: pose([0.068, -0.136, -0.394], { dir: [0.9, 0.1, -0.42], back: [0.1, 0.8, 0.55] }, [[24, 24, 20, 0], [44, 52, 30, 0], [46, 54, 32, 0], [48, 56, 32, 0], [50, 58, 34, 0]], 1, [-0.3, -0.42, -0.1]),
    cast: pose([0.07, -0.125, -0.56], { dir: [-0.12, 0.34, -0.93], back: [0.22, 0.92, 0.3] }, [[-10, 4, 6, 0], [-6, 14, 12, 0], [-8, 10, 10, 0], [-6, 12, 12, 0], [-4, 16, 14, 0]], 11),
  },
  fire: {
    right: pose([0.15, -0.21, -0.41], { dir: [-0.3, 0.94, -0.12], back: [0.6, 0.15, 0.78] }, [[22, 44, 40, 0], [2, 4, 2, 0], [2, 4, 2, 0], [80, 98, 58, 0], [80, 98, 58, 0]], 0),
    left: pose([-0.225, -0.225, -0.45], [30, -22, 170], [22, 34, 32, 34, 40], 7),
    cast: pose([0.105, -0.185, -0.25], { dir: [-0.52, 0.8, -0.3], back: [0.68, 0.3, 0.66] }, [[22, 26, 34, 0], [44, 62, 34, 0], [26, 40, 26, 0], [14, 30, 22, 0], [6, 24, 18, 0]], 5),
  },
  ice: {
    right: pose([0.205, -0.19, -0.46], [64, 14, 6], [14, 3, 2, 3, 5], 0),
    left: pose([-0.165, -0.215, -0.42], { dir: [0.16, 0.98, -0.08], back: [-0.35, 0.1, 0.92] }, [[24, 46, 42, 0], [2, 3, 2, 0], [2, 3, 2, 0], [80, 98, 58, 0], [80, 98, 58, 0]], 0),
    cast: pose([0.16, -0.14, -0.55], [80, 10, 0], [-4, -4, -5, -4, -2], 11),
  },
};
const IN = { right: [0.27, -0.42, -0.2], left: [-0.27, -0.42, -0.2] }, WIDE = { right: [0.36, -0.24, -0.3], left: [-0.36, -0.24, -0.3] };
const way = (at, dir, back, curl, spread = 0, elbow = null) => pose(at, { dir, back }, curl, spread, elbow);
const both = (at, dir, back, curl, spread, elbow, shift = 0) => ({ right: way([at[0], at[1], at[2] + shift], dir, back, curl, spread, elbow.right), left: way([-at[0], at[1], at[2] - shift], [-dir[0], dir[1], dir[2]], [-back[0], back[1], back[2]], curl, spread, elbow.left) });
const LACE = [38, 88, 42, 0], UP = [4, 0, 0, 0], CLOSED = [84, 100, 62, 0];
export const SIGNS = {
  snake: both([0.021, -0.19, -0.42], [-0.04, 1, 0], [1, 0.04, 0.12], [[6, 18, 14, 0], LACE, LACE, LACE, LACE], 0, IN, 0.0055),
  tiger: both([0.021, -0.2, -0.42], [-0.1, 1, 0], [1, 0.1, 0.12], [[-14, -8, -4, -18], UP, UP, LACE, LACE], 0, IN, 0.0055),
  ram: { right: way([0.03, -0.215, -0.43], [-0.1, 1, 0], [1, 0.1, 0.3], [[10, 30, 30, 0], UP, UP, CLOSED, CLOSED], 0, IN.right), left: way([-0.035, -0.165, -0.42], [0.2, 1, 0], [-1, 0.2, 0.3], [[10, 20, 20, 0], UP, UP, LACE, LACE], 0, IN.left) },
  monkey: { right: way([0.085, -0.09, -0.4], [-1, 0, 0], [0, 1, 0.1], [[4, 10, 10, 0], 6, 6, 6, 6], 0, WIDE.right), left: way([-0.085, -0.125, -0.4], [1, 0, 0], [0, -1, -0.1], [[4, 10, 10, 0], 6, 6, 6, 6], 0, WIDE.left) },
  boar: both([0.057, 0.01, -0.43], [0, -1, 0.05], [1, 0, 0.25], [[10, 30, 40, 0], 88, 88, 88, 88], 0, { right: [0.34, -0.1, -0.2], left: [-0.34, -0.1, -0.2] }),
  horse: both([0.12, -0.17, -0.42], [-0.75, 0.66, 0], [0, 0, -1], [[0, 20, 40, 0], [0, 0, 0, 0], [52, 72, 40, 0], [52, 72, 40, 0], [52, 72, 40, 0]], 0, WIDE),
  ox: { right: way([0.11, -0.065, -0.43], [-1, 0, 0], [0, 0, -1], [[10, 20, 20, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], 5, WIDE.right), left: way([-0.015, -0.175, -0.4], [0, 1, 0], [0, 0, 1], [[10, 20, 20, 0], [0, 0, 0, 0], [40, 60, 40, 0], [40, 60, 40, 0], [0, 0, 0, 0]], 5, IN.left) },
  hare: { right: way([0.09, -0.075, -0.42], [-1, 0, 0], [0, 1, 0], [[10, 30, 20, 0], 80, 80, 80, [0, 0, 0, 0]], 0, WIDE.right), left: way([-0.09, -0.135, -0.42], [1, 0, 0], [0, 0, -1], [[-10, -10, -5, -10], [0, 0, 0, 0], 86, 88, 88], 0, WIDE.left) },
  bird: both([0.075, -0.19, -0.42], [-0.42, 0.9, 0], [0.9, 0.42, 0], [[30, 10, 0, 0], [0, 4, 4, 0], [30, 70, 30, 0], [0, 4, 4, 0], [30, 70, 30, 0]], 0, IN),
  dog: { right: way([0.07, -0.108, -0.42], [-1, 0, 0], [0, 1, 0], [[20, 40, 30, 0], 88, 88, 88, 88], 0, WIDE.right), left: way([-0.085, -0.0795, -0.425], [1, 0.03, 0], [0, 1, 0], [[10, 10, 5, 0], 2, 2, 2, 2], 0, WIDE.left) },
};
export const SEALS = { ray: ['ox', 'hare', 'monkey'], fire: ['snake', 'ram', 'monkey', 'boar', 'horse', 'tiger'], ice: ['bird', 'snake', 'monkey', 'horse', 'dog'] };
const PULL = pose([-0.2, -0.165, -0.47], [58, -12, 26], [-6, 4, 2, 4, 6], 13);
const GRAB = pose([-0.215, -0.2, -0.43], [44, -22, 60], [40, 74, 78, 80, 82], 0);

const steps = new THREE.DataTexture(new Uint8Array([132, 132, 255, 255]), 4, 1, THREE.RedFormat);
steps.minFilter = steps.magFilter = THREE.NearestFilter; steps.needsUpdate = true;
const RIM = { value: new THREE.Color(COLORS.ray) }, SUN = 2.1;
const SHADE = `float lum = dot(outgoingLight, vec3(0.33)) / max(dot(diffuseColor.rgb, vec3(0.33)), 0.02);
  outgoingLight = mix(diffuseColor.rgb * SHADOW, diffuseColor.rgb, step(0.62, lum)) + rim * 0.0;
  float edge = 1.0 - abs(dot(normalize(vViewPosition), normal));
  outgoingLight = mix(outgoingLight, rim * 0.9 + 0.22, step(0.76, edge) * step(0.62, lum) * 0.55);`;
function toon(color, { side = THREE.FrontSide, map = null, shadow = 'vec3(0.62, 0.56, 0.74)' } = {}) {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: steps, side, map });
  m.onBeforeCompile = (s) => {
    s.uniforms.rim = RIM;
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform vec3 rim;\nvoid main() {').replace('#include <opaque_fragment>', `${SHADE.replace('SHADOW', shadow)}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `toon${shadow}`;
  return m;
}
function knit() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 8; const g = c.getContext('2d');
  for (let i = 0; i < 32; i++) { const s = g.createLinearGradient(i * 16, 0, i * 16 + 16, 0); s.addColorStop(0, '#0c0e14'); s.addColorStop(0.45, '#3b4356'); s.addColorStop(0.8, '#1c202b'); s.addColorStop(1, '#0c0e14'); g.fillStyle = s; g.fillRect(i * 16, 0, 16, 8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function emblem(sign, color) {
  const c = document.createElement('canvas'); c.width = c.height = 768;
  const g = c.getContext('2d'), ring = (r, w) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); };
  g.translate(384, 384); g.strokeStyle = g.fillStyle = color;
  ring(366, 9); ring(338, 4); ring(236, 6);
  for (let i = 0; i < 36; i++) { g.save(); g.rotate(i * Math.PI / 18); g.fillRect(-3, -334, 6, i % 3 ? 22 : 46); g.restore(); }
  for (const turn of [0, Math.PI / 4]) { g.lineWidth = 5; g.beginPath(); for (let i = 0; i < 4; i++) { const a = turn + i * Math.PI / 2; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 290, Math.sin(a) * 290); } g.closePath(); g.stroke(); }
  const wheel = new THREE.CanvasTexture(c), k = document.createElement('canvas'); k.width = k.height = 512;
  const t = k.getContext('2d'); t.font = '800 400px "Yu Gothic", "Yu Mincho", system-ui'; t.textAlign = 'center'; t.textBaseline = 'middle'; t.lineJoin = 'round';
  t.lineWidth = 34; t.strokeStyle = '#14121c'; t.strokeText(sign, 256, 270); t.fillStyle = color; t.fillText(sign, 256, 270);
  const mark = new THREE.CanvasTexture(k);
  for (const x of [wheel, mark]) x.colorSpace = THREE.SRGBColorSpace;
  return { wheel, mark };
}
function ink(width) {
  const m = new THREE.MeshBasicMaterial({ color: 0x14121c, side: THREE.BackSide });
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normalize(normal) * ${width.toFixed(5)};`); };
  m.customProgramCacheKey = () => `ink${width}`;
  return m;
}

const turnOf = ([x, y, z], twist = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -twist * RAD))
  .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x * RAD, y * RAD, 0, 'YXZ')))
  .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), z * RAD));
const frame = (dir, up) => {
  const z = dir.clone().normalize().negate(), x = up.clone().cross(z).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
};
const facing = ({ dir, back }) => frame(new THREE.Vector3(...dir), new THREE.Vector3(...back));

export const goal = (p, side) => ({ at: new THREE.Vector3(...p.at), q: Array.isArray(p.turn) ? turnOf(p.turn) : facing(p.turn), curl: p.curl.map((c) => [...c]), spread: p.spread, elbow: new THREE.Vector3(...(p.elbow ?? REST[side])) });
function blend(a, b, k) {
  a.at.lerp(b.at, k); a.q.slerp(b.q, k); a.elbow.lerp(b.elbow, k);
  a.curl = a.curl.map((c, f) => c.map((v, i) => mix(v, b.curl[f][i], k))); a.spread = mix(a.spread, b.spread, k);
  return a;
}
const flex = (curl, add) => curl.map((c, f) => { const d = add(f); return [c[0] + d * 0.8, c[1] + d, c[2] + d * 0.6, c[3]]; });

function shapes(mesh) {
  const { attributes: a, index } = mesh.geometry;
  return Object.fromEntries(['right', 'left'].map((side) => {
    const geo = new THREE.BufferGeometry(), flip = (src) => { const v = src.array.slice(); if (side === 'left') for (let i = 0; i < v.length; i += 3) v[i] = -v[i]; return new THREE.BufferAttribute(v, 3); };
    geo.setAttribute('position', flip(a.position)); geo.setAttribute('normal', flip(a.normal)); geo.setAttribute('rest', a.position);
    geo.setAttribute('skinIndex', a._joint); geo.setAttribute('skinWeight', a._weight); geo.setAttribute('local', a._local);
    const order = index.array.slice(); if (side === 'left') for (let i = 0; i < order.length; i += 3) [order[i], order[i + 1]] = [order[i + 1], order[i]];
    geo.setIndex(new THREE.BufferAttribute(order, 1)); return [side, geo];
  }));
}

class Hand {
  constructor(geometry, plan, side, glow) {
    this.side = side; this.sign = side === 'right' ? 1 : -1; this.root = new THREE.Group();
    const flip = ([x, y, z]) => new THREE.Vector3(x * this.sign, y, z), palm = new THREE.Bone(), bones = [palm]; this.root.add(palm);
    this.fingers = plan.joints.map((joints, f) => {
      const j = joints.map(flip), up = flip(plan.ups[f]); let parent = palm, world = new THREE.Matrix4();
      return [0, 1, 2, 3].map((i) => {
        const bone = i < 3 ? new THREE.Bone() : new THREE.Object3D(), dir = i < 3 ? j[i + 1].clone().sub(j[i]) : j[3].clone().sub(j[2]);
        const here = new THREE.Matrix4().compose(j[i], frame(dir, up), new THREE.Vector3(1, 1, 1));
        world.clone().invert().multiply(here).decompose(bone.position, bone.quaternion, bone.scale);
        parent.add(bone); parent = bone; world = here; if (i < 3) bones.push(bone);
        return { bone, rest: bone.quaternion.clone() };
      });
    });
    this.fore = new THREE.Bone(); palm.add(this.fore); bones.push(this.fore);
    this.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones);
    for (const material of [handSkin(SUN), ink(0.00105)]) {
      const mesh = new THREE.SkinnedMesh(geometry, material); mesh.frustumCulled = false; this.root.add(mesh); mesh.bind(skeleton, new THREE.Matrix4());
      mesh.castShadow = mesh.receiveShadow = material.type === 'MeshLambertMaterial';
    }
    const tube = (r0, r1, from, to, material, { line = 0.0012, flat = 0.8, open = false } = {}) => {
      const geo = new THREE.CylinderGeometry(r1, r0, to - from, 40, 1, open).rotateX(Math.PI / 2).translate(0, 0, (from + to) / 2).scale(1, flat, 1), mesh = new THREE.Mesh(geo, material);
      this.fore.add(mesh); if (line) this.fore.add(new THREE.Mesh(geo, ink(line)));
      return mesh;
    };
    tube(0.0292, 0.0375, 0.024, 0.2, toon(0xffffff, { map: knit() }));
    this.bands = [0, 1, 2].map((i) => tube(0.0318 + i * 0.0014, 0.0321 + i * 0.0014, 0.044 + i * 0.023, 0.051 + i * 0.023, new THREE.MeshBasicMaterial({ color: 0xffffff }), { line: 0.0009 }));
    tube(0.056, 0.074, 0.135, 0.5, toon(0x20242f, { side: THREE.DoubleSide }), { open: true, flat: 0.88 });
    this.hem = tube(0.0573, 0.0585, 0.134, 0.146, new THREE.MeshBasicMaterial({ color: 0xffffff }), { open: true, flat: 0.88 });
    this.halo = new THREE.Sprite(glow.clone()); this.core = new THREE.Sprite(glow.clone()); this.core.material.color.set(0xffffff);
    this.light = new THREE.PointLight(0x58b7ff, 0.1, 0.8, 1.6);
    this.now = goal(POSES.ray[side], side);
  }

  apply(state, twist) {
    this.root.position.copy(state.at);
    this.root.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -twist * RAD).multiply(state.q);
    this.fingers.forEach((parts, f) => parts.forEach(({ bone, rest }, i) => {
      if (i === 3) return;
      const c = state.curl[f]; bone.quaternion.copy(rest);
      if (i === 0) bone.rotateY(((f ? (2 - f) * state.spread : 0) + c[3]) * this.sign * RAD);
      bone.rotateX(-c[i] * RAD);
    }));
    const back = state.elbow.clone().sub(state.at).normalize().applyQuaternion(this.root.quaternion.clone().invert());
    this.fore.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), back);
    this.root.updateMatrixWorld(true);
  }

  palm(distance) { return this.root.localToWorld(new THREE.Vector3(0, -distance, -0.085)); }
  tip(f) { return this.fingers[f].at(-1).bone.getWorldPosition(new THREE.Vector3()); }
}

export class Hands {
  constructor() {
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 5);
    this.scene.add(new THREE.HemisphereLight(0xe8edff, 0x8a7f96, 1.5));
    const sun = new THREE.DirectionalLight(0xfff4e2, SUN); sun.position.set(-0.35, 0.62, 0.22); sun.target.position.set(0, -0.12, -0.42); this.scene.add(sun, sun.target);
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.0012;
    Object.assign(sun.shadow.camera, { left: -0.36, right: 0.36, top: 0.3, bottom: -0.3, near: 0.2, far: 1.7 });
    this.twist = 0; this.lower = 0; this.energy = 1; this.x = 0; this.y = 0; this.pull = 0; this.seal = 0; this.tint = new THREE.Color(COLORS.ray);
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [k, a] of [[0, 1], [0.18, 0.75], [0.45, 0.22], [1, 0]]) grad.addColorStop(k, `rgba(255,255,255,${a})`);
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    this.glow = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: COLORS.ray, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(8, 5), new THREE.MeshBasicMaterial({ color: 0x0b0a14, transparent: true, opacity: 0, depthWrite: false })); this.shade.position.z = -1.4;
    const flat = () => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    this.wheel = flat(); this.mark = flat(); this.wheel.position.set(0, 0.02, -1.1); this.mark.position.set(0, 0.02, -1.05);
    this.shade.renderOrder = -3; this.wheel.renderOrder = -2; this.mark.renderOrder = -1;
    this.scene.add(this.shade, this.wheel, this.mark);
    this.emblems = { ray: emblem('雷', '#59b8ff'), fire: emblem('炎', '#ff8a1f'), ice: emblem('氷', '#8df1ee') };
    this.ready = this.load();
  }

  async load() {
    const loader = new GLTFLoader();
    const model = (await loader.loadAsync('/models/hand.glb')).scene.getObjectByName('hand'), geo = shapes(model);
    this.right = new Hand(geo.right, model.userData, 'right', this.glow); this.left = new Hand(geo.left, model.userData, 'left', this.glow);
    for (const h of [this.right, this.left]) this.scene.add(h.root, h.halo, h.core, h.light);
  }

  update({ x, y, twist, down, energy, moving, cast, castPower = 'ray', gain, power = 'ray', since: switched = 1e9, long = false, charged = false, incoming, now, dt }) {
    if (!this.right) return;
    this.power = power;
    const near = (ms) => 1 - Math.exp(-dt / ms), t = now / 1000, age = now - cast;
    this.x += (clamp(x, 0, 1) - 0.5 - this.x) * near(35); this.y += (0.5 - clamp(y, 0, 1) - this.y) * near(35);
    this.twist += (clamp(twist, -75, 75) * 0.4 - this.twist) * near(45);
    this.lower += ((down ? 1 : 0) - this.lower) * near(down ? 60 : 110);
    this.energy += ((down ? 0 : energy) - this.energy) * near(90);
    this.pull += ((incoming ? 1 : 0) - this.pull) * near(incoming ? 45 : 90);
    this.tint.lerp(new THREE.Color(COLORS[power]), near(60));
    const wide = Math.min(1.15, this.camera.aspect / (16 / 9)), walk = moving ? 1 : 0;
    const bobX = Math.sin(t * 5.4) * 0.006 * walk, bobY = Math.abs(Math.cos(t * 5.4)) * 0.008 * walk + Math.sin(t * 1.7) * 0.0025;
    const set = POSES[power], caught = Math.max(0, 1 - (now - gain) / 260);
    const [open, shut] = long ? [RITE.hold, RITE.end - 40] : [190, RITE.quick];
    const seal = switched < shut ? smooth(Math.min(1, switched / (long ? 120 : 80))) * (1 - smooth(clamp((switched - open) / (shut - open), 0, 1))) : 0;
    const beats = RITE.beats[power], beat = long ? beats.findLastIndex((at) => switched >= at) : beats.length - 1, form = SIGNS[SEALS[power][beat]], since = switched - (long ? beats[beat] : 0) - 45;
    const clap = seal && since > 0 ? Math.exp(-since / 70) * Math.sin(since / 14) * 0.007 : 0;
    const sealed = (side) => { const p = goal(form[side], side); p.at.y += clap + (long ? 0.03 : -0.05); p.at.z += long ? 0.085 : -0.04; p.at.x += (side === 'right' ? 1 : -1) * clap * 0.6; return p; };
    this.seal = long ? seal : 0;
    this.ritual(power, long ? switched : 1e9, seal, t);
    const thrown = castPower === 'ray' ? [35, 60, 190] : [55, 130, 260];
    const kick = age < thrown[0] ? age / thrown[0] : age < thrown[1] ? 1 : 1 - smooth(clamp((age - thrown[1]) / thrown[2], 0, 1));
    const tremble = (power === 'fire' ? 0.0022 : power === 'ray' ? 0.0009 : 0) * this.energy;

    const r = goal(set.right, 'right');
    r.at.x = r.at.x * wide + this.x * 0.1 + bobX + Math.sin(t * 61) * tremble; r.at.y += this.y * 0.07 + bobY + Math.cos(t * 53) * tremble;
    r.q.premultiply(turnOf([this.y * 26, -this.x * 34, 0])); r.curl = flex(r.curl, (i) => Math.sin(t * 2 + i) * 1.5);
    blend(r, sealed('right'), seal * (1 - kick));
    this.right.now = blend(this.right.now, r, near(this.seal ? 11 : 34));
    const shown = { ...this.right.now, at: this.right.now.at.clone(), q: this.right.now.q.clone(), elbow: this.right.now.elbow.clone(), curl: this.right.now.curl.map((c) => [...c]) };
    if (kick > 0) { const c = goal(POSES[castPower].cast, 'right'); c.at.x = c.at.x * wide + this.x * 0.1; c.at.y += this.y * 0.07; c.q.premultiply(turnOf([this.y * 26, -this.x * 34, 0])); blend(shown, c, kick); }

    const l = goal(set.left, 'left');
    const grip = power === 'ray'; l.at.x = l.at.x * wide + this.x * (grip ? 0.1 : 0.03) - bobX * (grip ? -1 : 1); l.at.y += this.y * (grip ? 0.07 : 0.025) + bobY * (grip ? 1 : 0.8);
    l.curl = flex(l.curl, (i) => Math.sin(t * 2.3 + i * 0.9) * 3);
    if (this.pull > 0.01) { const p = goal(PULL, 'left'); p.at.x *= wide; if (incoming) { p.at.x += (clamp(incoming.x, 0, 1) - 0.5) * 0.05; p.at.y += (0.5 - clamp(incoming.y, 0, 1)) * 0.05; } p.curl = flex(p.curl, (i) => Math.sin(t * 26 + i * 1.8) * 4); blend(l, p, this.pull); }
    if (caught > 0) blend(l, goal(GRAB, 'left'), Math.sin(Math.PI * caught) * 0.9);
    blend(l, sealed('left'), seal);
    this.left.now = blend(this.left.now, l, near(this.seal ? 11 : 38));

    const drop = this.lower * 0.24;
    shown.at.y -= drop; const held = { ...this.left.now, at: this.left.now.at.clone() }; held.at.y -= drop * 1.05;
    this.right.apply(shown, this.twist * (1 - seal)); this.left.apply(held, 0);

    const pulse = 1 + 0.08 * Math.sin(t * 11) + 0.05 * Math.sin(t * 23), e = Math.min(1, this.energy * 5) * (1 - 0.85 * this.seal);
    const lit = (h, p, size) => {
      h.halo.position.copy(p); h.core.position.copy(p); h.light.position.copy(p); h.halo.material.color.copy(this.tint); h.light.color.copy(this.tint).lerp(new THREE.Color(0xffffff), 0.45);
      h.halo.scale.setScalar(size * 1.6 * pulse * e + 1e-4); h.core.scale.setScalar(size * 0.5 * pulse * e + 1e-4); h.light.intensity = (1 - 0.8 * this.seal) * (0.02 + size * 0.22) * e * pulse;
    };
    const front = this.right.palm(0.045); ACCENT.value.copy(this.tint).multiplyScalar(0.35 + 0.65 * this.energy);
    lit(this.right, front, 0.05 + kick * 0.085 + (charged ? 0.05 + 0.015 * Math.sin(t * 16) : 0)); lit(this.left, this.left.palm(0.05), 0.03 + 0.05 * this.energy + 0.05 * caught);
    for (const h of [this.right, this.left]) h.hem.material.color.copy(this.tint).multiplyScalar(0.3 + 0.45 * this.energy);
    for (const h of [this.right, this.left]) h.bands.forEach((b, i) => {
      const wave = h === this.left ? Math.max(0, 1 - Math.abs((now - gain) / 90 - i)) : Math.max(0, 1 - Math.abs(2 - i - age / 45));
      b.material.color.copy(this.tint).multiplyScalar(this.energy * 3 > i ? 0.75 : 0.12).lerp(new THREE.Color(0xffffff), wave * 0.9);
    });
  }

  ritual(power, age, seal, t) {
    const { wheel, mark } = this.emblems[power], burst = clamp((age - RITE.hold) / (RITE.end - RITE.hold), 0, 1), on = age < RITE.end;
    this.shade.visible = this.wheel.visible = this.mark.visible = on; RIM.value.copy(this.tint);
    if (!on) return;
    this.shade.material.opacity = 0.58 * seal;
    this.wheel.material.map = wheel; this.mark.material.map = mark;
    const grow = smooth(clamp(age / 200, 0, 1)), fade = Math.min(grow, 1 - burst);
    this.wheel.scale.setScalar((0.5 + 0.42 * grow) * (1 + burst * 0.9)); this.wheel.rotation.z = t * 0.9 + burst; this.wheel.material.opacity = fade * 0.95;
    this.mark.scale.setScalar(0.4 * (1.7 - 0.7 * grow) * (1 + burst * 0.7)); this.mark.position.y = 0.26; this.mark.material.opacity = fade;
  }

  warm(gl) {
    const maps = Object.values(this.emblems).flatMap((e) => [e.wheel, e.mark]);
    for (const m of maps) gl.initTexture(m);
    this.wheel.material.map = this.emblems.ray.wheel; this.mark.material.map = this.emblems.ray.mark;
    const flats = [this.shade, this.wheel, this.mark], target = new THREE.WebGLRenderTarget(64, 64);
    for (const o of flats) o.visible = true;
    gl.setRenderTarget(target); gl.render(this.scene, this.camera); gl.setRenderTarget(null); gl.render(this.scene, this.camera); target.dispose();
  }

  screen(v) { const p = v.clone().project(this.camera); return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 }; }
  middle() { const p = this.left.palm(0.02).add(this.right.palm(0.02)).multiplyScalar(0.5); return this.screen(p); }
  store() { return this.right && this.power === 'ray' && this.pull < 0.3 ? this.screen(this.right.palm(0.035)) : this.left ? this.screen(this.left.halo.position) : { x: 0.28, y: 0.8 }; }
  muzzle() { return this.right ? this.screen(this.right.halo.position) : { x: 0.7, y: 0.9 }; }
  spark() { return this.power === 'ray' ? this.screen(this.right.palm(0.035)) : this.store(); }
  tips() { const h = this.power === 'ray' ? this.right : this.left; return h ? [0, 1, 2, 3, 4].map((f) => this.screen(h.tip(f))) : []; }
}
