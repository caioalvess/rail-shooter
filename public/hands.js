import * as THREE from 'three';
import { GLTFLoader } from './jsm/loaders/GLTFLoader.js';

const RAD = Math.PI / 180;
const FINGERS = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
const mix = THREE.MathUtils.lerp;

export const POSES = {
  right: { side: 1, at: [0.205, -0.19, -0.46], turn: [48, 14, -6], elbow: [0.36, -0.5, -0.08], curl: [18, 14, 10, 16, 24], spread: 7 },
  left: { side: -1, at: [-0.235, -0.215, -0.46], turn: [22, -34, 158], elbow: [-0.38, -0.52, -0.1], curl: [16, 26, 30, 34, 38], spread: 6 },
};
const CAST = { curl: [4, 2, 0, 2, 6], spread: 12 };

class Hand {
  constructor(gltf, pose, glow) {
    this.pose = pose; this.root = new THREE.Group(); this.bones = {};
    const model = gltf.scene;
    model.updateMatrixWorld(true);
    model.traverse((o) => { if (o.isBone || /wrist|finger|thumb/.test(o.name)) this.bones[o.name] = o; if (o.isMesh) { o.frustumCulled = false; o.material = new THREE.MeshStandardMaterial({ color: 0xb9805f, roughness: 0.62 }); } });
    const wrist = this.bones.wrist;
    this.fingers = FINGERS.map((f) => {
      const parts = ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((p) => this.bones[`${f}-${p}`]).filter(Boolean);
      parts.reduce((parent, bone) => { parent.attach(bone); return bone; }, wrist);
      return parts.map((bone) => ({ bone, rest: bone.quaternion.clone() }));
    });
    const inner = new THREE.Group();
    inner.applyMatrix4(wrist.matrixWorld.clone().invert()); inner.add(model); this.root.add(inner);

    const cloth = new THREE.MeshStandardMaterial({ color: 0x23262d, roughness: 0.9 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x4d5563, roughness: 0.5 });
    this.arm = new THREE.Group();
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.06, 0.44, 28, 1).translate(0, -0.21, 0).scale(1, 1, 0.82), cloth);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.042, 0.022, 28).translate(0, 0.004, 0).scale(1, 1, 0.82), trim);
    this.arm.add(sleeve, cuff);
    this.halo = new THREE.Sprite(glow.clone()); this.core = new THREE.Sprite(glow.clone());
    this.core.material.color.set(0xffffff);
    this.light = new THREE.PointLight(0x58b7ff, 0.1, 0.8, 1.6);
  }

  set(at, turn, twist, curl, spread) {
    this.root.position.set(...at);
    this.root.rotation.set(0, 0, 0);
    this.root.rotateZ(-twist * RAD); this.root.rotateY(turn[1] * RAD); this.root.rotateX(turn[0] * RAD); this.root.rotateZ(turn[2] * RAD);
    this.fingers.forEach((parts, f) => parts.forEach(({ bone, rest }, i) => {
      bone.quaternion.copy(rest);
      if (i === 0) return;
      if (i === 1 && f) bone.rotateY((2 - f) * this.pose.side * spread * RAD);
      if (i < parts.length - 1) bone.rotateX(-curl[f] * (i === 1 ? 0.8 : 1.15) * RAD);
    }));
    const wrist = this.root.position, elbow = new THREE.Vector3(...this.pose.elbow);
    this.arm.position.copy(wrist);
    this.arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), elbow.sub(wrist).normalize());
    this.root.updateMatrixWorld(true);
  }

  palm(distance) { return this.root.localToWorld(new THREE.Vector3(0, -distance, -0.085)); }
}

export class Hands {
  constructor() {
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 5);
    this.scene.add(new THREE.HemisphereLight(0xdfe8f5, 0x55504c, 1.9));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-0.6, 1, 0.7); this.scene.add(sun);
    this.twist = 0; this.lower = 0; this.energy = 1; this.x = 0; this.y = 0;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [k, a] of [[0, 1], [0.18, 0.75], [0.45, 0.22], [1, 0]]) grad.addColorStop(k, `rgba(255,255,255,${a})`);
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    this.glow = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: 0x3aa2ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.ready = this.load();
  }

  async load() {
    const loader = new GLTFLoader();
    const [right, left] = await Promise.all(['right', 'left'].map((s) => loader.loadAsync(`/models/hand-${s}.glb`)));
    this.right = new Hand(right, POSES.right, this.glow); this.left = new Hand(left, POSES.left, this.glow);
    for (const h of [this.right, this.left]) this.scene.add(h.root, h.arm, h.halo, h.core, h.light);
  }

  update({ x, y, twist, down, energy, moving, cast, gain, now, dt }) {
    if (!this.right) return;
    const near = (ms) => 1 - Math.exp(-dt / ms);
    this.x += (THREE.MathUtils.clamp(x, 0, 1) - 0.5 - this.x) * near(35); this.y += (0.5 - THREE.MathUtils.clamp(y, 0, 1) - this.y) * near(35);
    this.twist += (THREE.MathUtils.clamp(twist, -75, 75) - this.twist) * near(45);
    this.lower += ((down ? 1 : 0) - this.lower) * near(down ? 60 : 110);
    this.energy += ((down ? 0 : energy) - this.energy) * near(90);
    const wide = Math.min(1.15, this.camera.aspect / (16 / 9)), t = now / 1000, since = now - cast;
    const push = since < 45 ? since / 45 : Math.max(0, 1 - (since - 45) / 230), kick = push * push;
    const walk = moving ? 1 : 0, bobX = Math.sin(t * 5.4) * 0.006 * walk, bobY = Math.abs(Math.cos(t * 5.4)) * 0.008 * walk + Math.sin(t * 1.7) * 0.0025;
    const drop = this.lower * 0.24;

    const r = POSES.right, l = POSES.left;
    this.right.set(
      [r.at[0] * wide + this.x * 0.1 + bobX, r.at[1] + this.y * 0.07 + bobY - drop + kick * 0.012, r.at[2] - kick * 0.05],
      [r.turn[0] + this.y * 26 + kick * 16, r.turn[1] - this.x * 34, r.turn[2]], this.twist,
      r.curl.map((c, i) => mix(c + Math.sin(t * 2 + i) * 1.5, CAST.curl[i], kick)), mix(r.spread, CAST.spread, kick));
    this.left.set(
      [l.at[0] * wide + this.x * 0.03 - bobX, l.at[1] + this.y * 0.025 + bobY * 0.8 - drop * 1.05, l.at[2]],
      l.turn, 0, l.curl.map((c, i) => c + Math.sin(t * 2.3 + i * 0.9) * 3 - kick * 8), l.spread);

    const caught = Math.max(0, 1 - (now - gain) / 260);
    const pulse = 1 + 0.08 * Math.sin(t * 11) + 0.05 * Math.sin(t * 23);
    for (const [h, size, out] of [[this.right, 0.075 + kick * 0.2, 0.035 + kick * 0.03], [this.left, 0.035 + 0.055 * this.energy + 0.035 * caught, 0.05]]) {
      const p = h.palm(out), e = Math.min(1, this.energy * 5);
      h.halo.position.copy(p); h.core.position.copy(p); h.light.position.copy(p);
      h.halo.scale.setScalar(size * 1.5 * pulse * e + 1e-4); h.core.scale.setScalar(size * 0.55 * pulse * e + 1e-4);
      h.light.intensity = (0.04 + (h === this.right ? kick * 0.14 : 0)) * e * pulse;
    }
  }

  store() { const p = this.left?.halo.position.clone().project(this.camera); return p ? { x: (p.x + 1) / 2, y: (1 - p.y) / 2 } : { x: 0.28, y: 0.8 }; }

  muzzle() { const p = this.right?.halo.position.clone().project(this.camera); return p ? { x: (p.x + 1) / 2, y: (1 - p.y) / 2 } : { x: 0.7, y: 0.9 }; }
}
