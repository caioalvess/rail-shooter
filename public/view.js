import * as THREE from 'three';
import { Hands } from './hands.js';
import { RULES } from './stage.js';

const RAD = Math.PI / 180;
const GREY = { floor: 0x5c6168, wall: 0x7d848d, box: 0xa3aab3 };
const TINT = { gun: 0xe0672f, heavy: 0x8d3bd1, runner: 0xe0b02f, shot: 0xff4d3d };

export class View {
  constructor(canvas) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.camera = new THREE.PerspectiveCamera(RULES.fov, 1, 0.1, 120);
    this.camera.rotation.order = 'YXZ';
    this.hands = new Hands(); this.hands.ready.then(() => this.hands.warm(this.gl)); this.gl.autoClear = false; this.gl.shadowMap.enabled = true;
    this.cube = new THREE.BoxGeometry(1, 1, 1);
    this.ball = new THREE.IcosahedronGeometry(1, 2);
    this.disc = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
    this.shade = new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.3, depthWrite: false });
  }

  resize(w, h, ratio) { this.gl.setPixelRatio(ratio); this.gl.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.hands.camera.aspect = w / h; this.hands.camera.updateProjectionMatrix(); }

  load(stage) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9aa7b5);
    this.scene.fog = new THREE.Fog(0x9aa7b5, 22, 70);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6b6f76, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(6, 12, 9); this.scene.add(sun);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 200).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: GREY.floor }));
    floor.position.set(15, 0, -50); this.scene.add(floor);
    const grid = new THREE.GridHelper(200, 100, 0x4b5057, 0x4b5057);
    grid.position.set(14, 0.01, -50); this.scene.add(grid);
    const walls = stage.script.walls.length;
    const mesh = new THREE.InstancedMesh(this.cube, new THREE.MeshLambertMaterial(), stage.boxes.length), m = new THREE.Matrix4();
    stage.boxes.forEach((b, i) => {
      m.makeScale(b[3] - b[0], b[4] - b[1], b[5] - b[2]).setPosition((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2);
      mesh.setMatrixAt(i, m); mesh.setColorAt(i, new THREE.Color(i < walls ? GREY.wall : GREY.box));
    });
    mesh.frustumCulled = false; this.scene.add(mesh);
    this.actors = new Map(); this.corpses = [];
  }

  part(group, geometry, color, scale, at) {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
    mesh.scale.set(...scale); mesh.position.set(...at); mesh.userData.color = color; group.add(mesh);
    return mesh;
  }

  build(e) {
    const root = new THREE.Group(), body = new THREE.Group(), color = TINT[e.type];
    root.add(body);
    if (e.type === 'shot') { this.part(body, this.ball, color, [0.3, 0.3, 0.3], [0, 0, 0]); }
    else if (e.type === 'boss') {
      this.part(body, this.cube, 0x4a4f57, [3, 1.75, 2], [0, 0.875, 0]); this.part(body, this.cube, 0x4a4f57, [3, 0.85, 2], [0, 3.575, 0]);
      this.part(body, this.cube, 0x4a4f57, [0.85, 1.4, 2], [-1.075, 2.45, 0]); this.part(body, this.cube, 0x4a4f57, [0.85, 1.4, 2], [1.075, 2.45, 0]);
      root.userData.core = this.part(body, this.ball, 0xff4d3d, [0.62, 0.62, 0.62], [0, 2.5, 0.55]);
      root.userData.doors = [this.part(body, this.cube, 0x32363c, [0.68, 1.45, 0.3], [-0.33, 2.45, 1.05]), this.part(body, this.cube, 0x32363c, [0.68, 1.45, 0.3], [0.33, 2.45, 1.05])];
    } else {
      const k = e.type === 'heavy' ? 1.2 : 1;
      this.part(body, this.cube, color, [0.62 * k, 0.75 * k, 0.36 * k], [0, 1.02 * k, 0]);
      root.userData.legs = [-0.17, 0.17].map((x) => this.part(body, this.cube, 0x3a3e45, [0.22 * k, 0.66 * k, 0.26 * k], [x * k, 0.33 * k, 0]));
      this.part(body, this.ball, 0xf2d9bd, [0.24 * k, 0.24 * k, 0.24 * k], [0, 1.64 * k, 0]);
      this.part(body, this.cube, color, [0.16 * k, 0.16 * k, 0.6 * k], [0.36 * k, 1.2 * k, 0.28 * k]);
      if (e.type !== 'runner') this.part(body, this.cube, 0x1e2126, [0.09, 0.14, 0.5], [0.36 * k, 1.25 * k, 0.75 * k]);
      const shade = new THREE.Mesh(this.disc, this.shade); shade.scale.setScalar(0.5 * k); shade.position.y = 0.02; root.add(shade);
    }
    root.userData.body = body; this.scene.add(root);
    return root;
  }

  drop(root) { this.scene.remove(root); root.traverse((o) => { if (o.isMesh && o.material !== this.shade) o.material.dispose(); }); }

  kill(corpse, time) { if (corpse.type !== 'shot') this.corpses.push({ root: this.build(corpse), corpse, t: time }); }

  face(root) { root.rotation.y = Math.atan2(this.camera.position.x - root.position.x, this.camera.position.z - root.position.z); }

  render(stage, hands) {
    const c = stage.camera(), t = stage.time;
    this.camera.position.set(c.x, c.y, c.z); this.camera.rotation.set(c.pitch * RAD, -c.yaw * RAD, 0);
    for (const [e, root] of this.actors) if (!stage.enemies.includes(e)) { this.drop(root); this.actors.delete(e); }
    for (const e of stage.enemies) {
      let root = this.actors.get(e);
      if (!root) this.actors.set(e, root = this.build(e));
      const p = stage.position(e, t), { body, legs, core, doors } = root.userData;
      root.visible = e.phase !== 'wait' || e.type === 'boss';
      root.position.set(p[0], p[1], p[2]);
      if (e.type === 'boss') root.rotation.y = -stage.stop.yaw * RAD; else this.face(root);
      body.position.y = -stage.crouch(e, t);
      if (legs) { const swing = !e.frozen && ['in', 'back', 'run'].includes(e.phase) ? 0.7 * Math.sin(t / 70) : 0; legs[0].rotation.x = swing; legs[1].rotation.x = -swing; }
      if (doors) {
        const k = e.phase === 'open' ? Math.min(1, (t - e.t0) / 180) : Math.max(0, e.phase === 'closed' ? 1 - (t - e.t0) / 180 : 0);
        doors[0].position.x = -0.33 - 0.62 * k; doors[1].position.x = 0.33 + 0.62 * k;
        core.position.z = 0.55 + 0.5 * k;
      }
      const lit = t - e.hitAt < 90 ? 0xffffff : e.frozen > 0 ? 0x1f8fa8 : 0;
      if (lit !== root.userData.lit) { root.userData.lit = lit; for (const m of body.children) m.material.emissive.setHex(lit); }
    }
    this.corpses = this.corpses.filter((k) => { const ok = t - k.t < 900 && t >= k.t; if (!ok) this.drop(k.root); return ok; });
    for (const { root, corpse, t: at } of this.corpses) {
      const k = Math.min(1, (t - at) / 420), late = Math.max(0, (t - at - 500) / 400);
      root.position.set(corpse.pos[0], corpse.pos[1] - late * 0.8, corpse.pos[2]); this.face(root);
      root.userData.body.position.y = -corpse.low * (1 - k);
      root.userData.body.rotation.x = -k * k * 1.5;
    }
    this.gl.clear(); this.gl.render(this.scene, this.camera);
    if (hands) { this.hands.update({ ...hands, moving: stage.phase === 'move', energy: stage.energy / RULES.energy }); this.gl.clearDepth(); this.gl.render(this.hands.scene, this.hands.camera); }
  }
}
