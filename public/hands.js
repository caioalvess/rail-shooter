import * as THREE from 'three';
import { GLTFLoader } from './jsm/loaders/GLTFLoader.js';

const RAD = Math.PI / 180;
const FINGERS = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
const { lerp: mix, clamp } = THREE.MathUtils;
const smooth = (k) => k * k * (3 - 2 * k);
export const COLORS = { ray: 0x3aa2ff, fire: 0xff6a1a, ice: 0x7ff3ee };
export const SEAL = 300;

const pose = (at, turn, curl, spread = 5, elbow = null) => ({ at, turn, curl, spread, elbow });
const REST = { right: [0.36, -0.5, -0.08], left: [-0.38, -0.52, -0.1] };
export const POSES = {
  ray: {
    right: pose([0.2, -0.165, -0.46], [20, 16, -58], [-8, 0, 6, 82, 86], 2),
    left: pose([-0.235, -0.215, -0.46], [22, -34, 158], [10, 20, 26, 30, 30], 12),
    cast: pose([0.195, -0.135, -0.4], [46, 14, -58], [-14, 0, 4, 82, 86], 2),
  },
  fire: {
    right: pose([0.2, -0.165, -0.45], [38, 16, -14], [40, 82, 84, 86, 88], 0),
    left: pose([-0.225, -0.225, -0.45], [30, -22, 170], [22, 34, 32, 34, 40], 7),
    cast: pose([0.165, -0.125, -0.53], [66, 16, 4], [-6, 4, 0, 2, 8], 14),
  },
  ice: {
    right: pose([0.205, -0.19, -0.46], [64, 14, 6], [14, 3, 2, 3, 5], 0),
    left: pose([-0.205, -0.215, -0.44], [74, -8, 158], [58, 0, 0, 84, 88], 0),
    cast: pose([0.16, -0.14, -0.55], [80, 10, 0], [-4, -4, -5, -4, -2], 11),
  },
};
const SEALS = {
  right: pose([0.034, -0.262, -0.43], [78, 6, -72], [40, 0, 0, 84, 88], 0, [0.3, -0.5, -0.1]),
  left: pose([-0.034, -0.262, -0.43], [78, -6, 72], [40, 0, 0, 84, 88], 0, [-0.3, -0.5, -0.1]),
};
const PULL = pose([-0.2, -0.165, -0.47], [58, -12, 26], [-6, 4, 2, 4, 6], 13);
const GRAB = pose([-0.215, -0.2, -0.43], [44, -22, 60], [40, 74, 78, 80, 82], 0);

const steps = new THREE.DataTexture(new Uint8Array([120, 185, 255, 255]), 4, 1, THREE.RedFormat);
steps.minFilter = steps.magFilter = THREE.NearestFilter; steps.needsUpdate = true;
const toon = (color) => new THREE.MeshToonMaterial({ color, gradientMap: steps });
function ink(width) {
  const m = new THREE.MeshBasicMaterial({ color: 0x14121c, side: THREE.BackSide });
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normalize(normal) * ${width.toFixed(5)};`); };
  m.customProgramCacheKey = () => `ink${width}`;
  return m;
}

const turnOf = ([x, y, z], twist = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -twist * RAD))
  .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x * RAD, y * RAD, 0, 'YXZ')))
  .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), z * RAD));

const goal = (p, side) => ({ at: new THREE.Vector3(...p.at), q: turnOf(p.turn), curl: [...p.curl], spread: p.spread, elbow: new THREE.Vector3(...(p.elbow ?? REST[side])) });
function blend(a, b, k) {
  a.at.lerp(b.at, k); a.q.slerp(b.q, k); a.elbow.lerp(b.elbow, k);
  a.curl = a.curl.map((c, i) => mix(c, b.curl[i], k)); a.spread = mix(a.spread, b.spread, k);
  return a;
}

class Hand {
  constructor(gltf, side, glow) {
    this.side = side; this.sign = side === 'right' ? 1 : -1; this.root = new THREE.Group(); this.bones = {};
    const model = gltf.scene, skins = [];
    model.updateMatrixWorld(true);
    model.traverse((o) => { if (o.isBone || /wrist|finger|thumb/.test(o.name)) this.bones[o.name] = o; if (o.isSkinnedMesh) skins.push(o); });
    for (const o of skins) {
      o.frustumCulled = false; o.material = toon(0xe0a37c);
      const line = new THREE.SkinnedMesh(o.geometry, ink(0.0014));
      line.frustumCulled = false; line.bind(o.skeleton, o.bindMatrix); o.parent.add(line); line.position.copy(o.position); line.quaternion.copy(o.quaternion); line.scale.copy(o.scale);
    }
    const wrist = this.bones.wrist;
    this.fingers = FINGERS.map((f) => {
      const parts = ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((p) => this.bones[`${f}-${p}`]).filter(Boolean);
      parts.reduce((parent, bone) => { parent.attach(bone); return bone; }, wrist);
      return parts.map((bone) => ({ bone, rest: bone.quaternion.clone() }));
    });
    const inner = new THREE.Group();
    inner.applyMatrix4(wrist.matrixWorld.clone().invert()); inner.add(model); this.root.add(inner);

    this.arm = new THREE.Group();
    const solid = (r0, r1, h, y, material, width = 0.0016) => {
      const geo = new THREE.CylinderGeometry(r0, r1, h, 32).translate(0, y, 0).scale(1, 1, 0.82), mesh = new THREE.Mesh(geo, material);
      this.arm.add(mesh); if (width) this.arm.add(new THREE.Mesh(geo, ink(width)));
      return mesh;
    };
    solid(0.038, 0.062, 0.44, -0.21, toon(0x2b2f45)); solid(0.0415, 0.043, 0.024, 0.004, toon(0xf2efe6));
    this.bands = [0, 1, 2].map((i) => solid(0.0445 + i * 0.0021, 0.045 + i * 0.0021, 0.007, -0.05 - i * 0.034, new THREE.MeshBasicMaterial({ color: 0xffffff }), 0));
    this.halo = new THREE.Sprite(glow.clone()); this.core = new THREE.Sprite(glow.clone()); this.core.material.color.set(0xffffff);
    this.light = new THREE.PointLight(0x58b7ff, 0.1, 0.8, 1.6);
    this.now = goal(POSES.ray[side], side);
  }

  apply(state, twist) {
    this.root.position.copy(state.at);
    this.root.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -twist * RAD).multiply(state.q);
    this.fingers.forEach((parts, f) => parts.forEach(({ bone, rest }, i) => {
      bone.quaternion.copy(rest);
      if (i === 0 || i === parts.length - 1) return;
      if (i === 1 && f) bone.rotateY((2 - f) * this.sign * state.spread * RAD);
      bone.rotateX(-state.curl[f] * (i === 1 ? 0.85 : 1.05) * RAD);
    }));
    this.arm.position.copy(state.at);
    this.arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), state.elbow.clone().sub(state.at).normalize());
    this.root.updateMatrixWorld(true);
  }

  palm(distance) { return this.root.localToWorld(new THREE.Vector3(0, -distance, -0.085)); }
  tip(f) { return this.fingers[f].at(-1).bone.getWorldPosition(new THREE.Vector3()); }
}

export class Hands {
  constructor() {
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 5);
    this.scene.add(new THREE.HemisphereLight(0xe8edff, 0x8a7f96, 1.5));
    const sun = new THREE.DirectionalLight(0xfff4e2, 2.1); sun.position.set(-0.7, 1, 0.8); this.scene.add(sun);
    this.twist = 0; this.lower = 0; this.energy = 1; this.x = 0; this.y = 0; this.pull = 0; this.tint = new THREE.Color(COLORS.ray);
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [k, a] of [[0, 1], [0.18, 0.75], [0.45, 0.22], [1, 0]]) grad.addColorStop(k, `rgba(255,255,255,${a})`);
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    this.glow = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: COLORS.ray, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.ready = this.load();
  }

  async load() {
    const loader = new GLTFLoader();
    const [right, left] = await Promise.all(['right', 'left'].map((s) => loader.loadAsync(`/models/hand-${s}.glb`)));
    this.right = new Hand(right, 'right', this.glow); this.left = new Hand(left, 'left', this.glow);
    for (const h of [this.right, this.left]) this.scene.add(h.root, h.arm, h.halo, h.core, h.light);
  }

  update({ x, y, twist, down, energy, moving, cast, castPower = 'ray', gain, power = 'ray', since: switched = 1e9, incoming, now, dt }) {
    if (!this.right) return;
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
    const seal = switched < SEAL ? smooth(Math.min(1, switched / 90)) * (1 - smooth(clamp((switched - 190) / (SEAL - 190), 0, 1))) : 0;
    const thrown = castPower === 'ray' ? [35, 60, 190] : [55, 130, 260];
    const kick = age < thrown[0] ? age / thrown[0] : age < thrown[1] ? 1 : 1 - smooth(clamp((age - thrown[1]) / thrown[2], 0, 1));
    const tremble = (power === 'fire' ? 0.0022 : power === 'ray' ? 0.0009 : 0) * this.energy;

    const r = goal(set.right, 'right');
    r.at.x = r.at.x * wide + this.x * 0.1 + bobX + Math.sin(t * 61) * tremble; r.at.y += this.y * 0.07 + bobY + Math.cos(t * 53) * tremble;
    r.q.premultiply(turnOf([this.y * 26, -this.x * 34, 0])); r.curl = r.curl.map((c, i) => c + Math.sin(t * 2 + i) * 1.5);
    blend(r, goal(SEALS.right, 'right'), seal * (1 - kick));
    this.right.now = blend(this.right.now, r, near(34));
    const shown = { ...this.right.now, at: this.right.now.at.clone(), q: this.right.now.q.clone(), elbow: this.right.now.elbow.clone(), curl: [...this.right.now.curl] };
    if (kick > 0) { const c = goal(POSES[castPower].cast, 'right'); c.at.x = c.at.x * wide + this.x * 0.1; c.at.y += this.y * 0.07; c.q.premultiply(turnOf([this.y * 26, -this.x * 34, 0])); blend(shown, c, kick); }

    const l = goal(set.left, 'left');
    l.at.x = l.at.x * wide + this.x * 0.03 - bobX; l.at.y += this.y * 0.025 + bobY * 0.8;
    l.curl = l.curl.map((c, i) => c + Math.sin(t * 2.3 + i * 0.9) * 3);
    if (this.pull > 0.01) { const p = goal(PULL, 'left'); p.at.x *= wide; if (incoming) { p.at.x += (clamp(incoming.x, 0, 1) - 0.5) * 0.05; p.at.y += (0.5 - clamp(incoming.y, 0, 1)) * 0.05; } p.curl = p.curl.map((c, i) => c + Math.sin(t * 26 + i * 1.8) * 4); blend(l, p, this.pull); }
    if (caught > 0) blend(l, goal(GRAB, 'left'), Math.sin(Math.PI * caught) * 0.9);
    blend(l, goal(SEALS.left, 'left'), seal);
    this.left.now = blend(this.left.now, l, near(38));

    const drop = this.lower * 0.24;
    shown.at.y -= drop; const held = { ...this.left.now, at: this.left.now.at.clone() }; held.at.y -= drop * 1.05;
    this.right.apply(shown, this.twist * (1 - seal)); this.left.apply(held, 0);

    const pulse = 1 + 0.08 * Math.sin(t * 11) + 0.05 * Math.sin(t * 23), e = Math.min(1, this.energy * 5);
    const lit = (h, p, size) => {
      h.halo.position.copy(p); h.core.position.copy(p); h.light.position.copy(p); h.halo.material.color.copy(this.tint); h.light.color.copy(this.tint).lerp(new THREE.Color(0xffffff), 0.45);
      h.halo.scale.setScalar(size * 1.6 * pulse * e + 1e-4); h.core.scale.setScalar(size * 0.5 * pulse * e + 1e-4); h.light.intensity = (0.02 + size * 0.22) * e * pulse;
    };
    const front = power === 'ray' ? this.right.tip(1) : this.right.palm(0.04);
    lit(this.right, front, 0.05 + kick * 0.085 + seal * 0.06); lit(this.left, this.left.palm(0.05), 0.03 + 0.05 * this.energy + 0.05 * caught);
    for (const h of [this.right, this.left]) h.bands.forEach((b, i) => {
      const wave = h === this.left ? Math.max(0, 1 - Math.abs((now - gain) / 90 - i)) : Math.max(0, 1 - Math.abs(2 - i - age / 45));
      b.material.color.copy(this.tint).multiplyScalar(this.energy * 3 > i ? 0.75 : 0.12).lerp(new THREE.Color(0xffffff), wave * 0.9);
    });
  }

  screen(v) { const p = v.clone().project(this.camera); return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 }; }
  store() { return this.left ? this.screen(this.left.halo.position) : { x: 0.28, y: 0.8 }; }
  muzzle() { return this.right ? this.screen(this.right.halo.position) : { x: 0.7, y: 0.9 }; }
  tips() { return this.left ? [0, 1, 2, 3, 4].map((f) => this.screen(this.left.tip(f))) : []; }
}
