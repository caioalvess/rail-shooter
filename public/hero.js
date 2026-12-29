import * as THREE from 'three';
import { GLTFLoader } from './jsm/loaders/GLTFLoader.js';
import * as art from './hero-art.js';

const V = (...v) => new THREE.Vector3(...v), RAD = Math.PI / 180;
export const OUTFIT = { ray: new THREE.Color(0x2f9bff), fire: new THREE.Color(0xffc814), ice: new THREE.Color(0xd2eaff) };
export const ACCENT = { value: OUTFIT.ray.clone() };
export const NEON_ONLY = { value: 0 };
export const CLOCK = { value: 0 }, BLINK = { value: 0 }, GAZE = { value: new THREE.Vector2() };
const LOOKS = {
  black: ['#5d6680', '#232731', '#101219', '#05060a'], hood: ['#5d6680', '#1f232d', '#0e1017', '#04050a'], rib: ['#6a7490', '#2b303d', '#14171f', '#07080c'], grey: ['#8c95a8', '#4a505e', '#232733', '#0c0e14'], cargo: ['#6b7385', '#2c313b', '#14171e', '#07080c'], leather: ['#7c86a0', '#20222e', '#0d0e16', '#030306'], strap: ['#8b95ac', '#3a4150', '#1a1e28', '#090b10'],
  bone: ['#ffffff', '#c3c8d2', '#737a8d', '#2d3242'], metal: ['#ffffff', '#aab4c8', '#4e566e', '#171926'], gold: ['#aab6cc', '#4c5466', '#20242f', '#0a0c12'], skin: ['#fff0e2', '#e6b595', '#a4674f', '#4d2a24'], face: ['#ffecdd', '#dba686', '#95583f', '#40211c'], ink: ['#18141c', '#0c090f', '#060408', '#020103'],
  lining: ['#5fa8e8', '#17477c', '#0b2342', '#040b17'], mask: ['#ff9a88', '#a00f1a', '#520713', '#180206'], tooth: ['#ffffff', '#ece6da', '#9a94a0', '#3d3846'], hair: ['#59617c', '#0c0c11', '#060609', '#020204'], locks: ['#6b7590', '#1b1c24', '#0b0b11', '#030305'], bead: ['#ff9a70', '#6e1c20', '#350c17', '#10040a'], paper: ['#fff6dc', '#e8d3a2', '#a4805f', '#4b3032'], accent: ['#bfe6ff', '#2a86d8', '#123f74', '#07172c'],
};
const GLSL = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float grain(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float layers(vec2 p) { return grain(p) * 0.55 + grain(p * 2.1 + 7.0) * 0.3 + grain(p * 4.3 + 3.0) * 0.15; }
  float thread(float d, float w) { float a = fwidth(d) + 1e-5; return 1.0 - smoothstep(w, w + a, abs(d)); }`;
const CLOTH = 'vec2 a = vec2(p.x + p.z * 0.8, p.y); float px = length(fwidth(a)); float weave = (abs(sin(a.x * 2400.0 + a.y * 1300.0)) * 0.00022) * (1.0 - smoothstep(0.0004, 0.0012, px)); float slub = grain(vec2(a.x * 900.0, a.y * 140.0)) * 0.00035 * (1.0 - smoothstep(0.0006, 0.002, px)); return weave + slub + layers(a * 26.0) * 0.0030 + layers(a * 90.0 + 5.0) * 0.0004;';
const HIDE = 'vec2 a = vec2(p.x + p.z * 0.9, p.y + p.z * 0.3); float px = length(fwidth(a)); return layers(a * 420.0) * 0.0007 * (1.0 - smoothstep(0.0008, 0.0025, px)) + layers(a * 60.0) * 0.0022;';
const LIMB = `const vec3 SH = vec3(0.185, 1.478, -0.012), EL = vec3(0.362, 1.248, -0.02), WR = vec3(0.523, 1.038, 0.005);
  vec2 wrap(vec3 q, vec3 a, vec3 b) { vec3 d = b - a, w = normalize(d); float t = dot(q - a, d) / dot(d, d); vec3 e = q - a - w * dot(q - a, w), s = normalize(cross(w, vec3(0, 0, 1))); return vec2(atan(dot(e, s), dot(e, cross(s, w))) / 6.2832, t); }`;

function cel(look, extra = {}) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: extra.side ?? THREE.FrontSide }), c = LOOKS[look].map((v) => new THREE.Color(v));
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { cHi: { value: c[0] }, cLit: { value: c[1] }, cShade: { value: c[2] }, cDeep: { value: c[3] }, accent: ACCENT, clock: CLOCK, neonOnly: NEON_ONLY, ...extra.uniforms });
    s.vertexShader = s.vertexShader.replace('void main() {', `attribute vec3 rest; attribute vec2 tone;\nvarying vec3 vRest; varying vec2 vTone;\n${extra.vertex ?? ''}\nvoid main() {\nvRest = rest; vTone = tone;\n${extra.pass ?? ''}`);
    s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform vec3 cHi, cLit, cShade, cDeep, accent; uniform float clock, neonOnly; const vec3 RIM = vec3(0.50, 0.64, 0.86);\nvarying vec3 vRest; varying vec2 vTone;\n${extra.fragment ?? ''}\n${GLSL}\nfloat relief(vec3 p) { ${extra.relief ?? 'return 0.0;'} }\nvoid main() {`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 at = -vViewPosition, dx = dFdx(at), dy = dFdy(at); float bump = relief(vRest); vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1); vec3 slope = sign(det) * (dFdx(bump) * r1 + dFdy(bump) * r2); normal = normalize(abs(det) * normal - slope); }`)
      .replace('#include <opaque_fragment>', `
        vec3 hi = cHi, lit = cLit, shade = cShade, deep = cDeep; float glow = 0.0, ao = vTone.x, bend = vTone.y, worn = 1.0, shiny = ${(extra.shiny ?? 0).toFixed(2)};
        vec3 N = normalize(normal), V = normalize(vViewPosition), W = inverseTransformDirection(N, viewMatrix), R = inverseTransformDirection(reflect(-V, N), viewMatrix);
        vec2 brush = vec2(vRest.x * 1.0 + vRest.z * 0.8, vRest.y); float streak = layers(vec2(brush.x * 330.0 + brush.y * 60.0, brush.y * 70.0 - brush.x * 40.0)), blot = layers(brush * 26.0);
        ${extra.clean ? 'streak = 0.5; blot = 0.5;' : ''}
        ${extra.paint ?? ''}
        float sun = dot(reflectedLight.directDiffuse, vec3(0.333)) * ${(3.14159 / (extra.sun ?? 1)).toFixed(4)}, sky = W.y * 0.5 + 0.5, open = smoothstep(0.12, 0.8, ao);
        float form = sun * mix(0.72, 1.0, open) + (streak - 0.5) * ${(extra.rough ?? 0.22).toFixed(2)};
        vec3 low = mix(deep, shade, smoothstep(0.2, 0.55, ao + (streak - 0.5) * 0.24)); low = mix(low, mix(shade, vec3(0.16, 0.24, 0.42), 0.22) * 1.12, smoothstep(0.45, 0.95, sky) * 0.5 * open); low += vec3(0.02, 0.05, 0.13) * smoothstep(0.45, 0.0, sky) * 0.3 * open;
        vec3 top = mix(lit * 0.80, lit * 1.10, smoothstep(0.32, 0.8, form)) * (0.88 + 0.24 * blot); top = mix(top, hi, smoothstep(0.88, 0.93, form) * 0.42);
        float cut = smoothstep(0.33, 0.37, form); outgoingLight = mix(low, top, cut); outgoingLight = mix(outgoingLight, mix(lit, shade, 0.4) * ${extra.warm ? 'vec3(1.14, 0.88, 0.84)' : 'vec3(1.0)'}, smoothstep(0.27, 0.31, form) * (1.0 - cut) * 0.75);
        outgoingLight = mix(outgoingLight, hi, smoothstep(0.10, 0.34, bend + (streak - 0.5) * 0.24) * mix(0.16, 0.62, cut) * worn); outgoingLight *= mix(1.0, 0.42, smoothstep(0.10, 0.38, -bend));
        float hatch = step(0.62, fract((gl_FragCoord.x + gl_FragCoord.y) * 0.13)) * smoothstep(0.44, 0.14, form) * smoothstep(0.75, 0.35, ao); outgoingLight *= 1.0 - ${extra.clean ? '0.0' : '0.12'} * hatch;
        if (shiny > 0.0) { float s1 = smoothstep(0.93, 0.945, dot(R, normalize(vec3(-0.5, 0.75, 0.62)))), s2 = smoothstep(0.55, 0.62, R.y) * (1.0 - smoothstep(0.7, 0.8, R.y)); outgoingLight += (hi * s1 * 1.1 + hi * s2 * 0.10) * shiny * open; }
        float edge = 1.0 - abs(dot(V, N)), side = smoothstep(0.02, 0.5, dot(W, normalize(vec3(0.75, 0.2, -0.72)))), other = smoothstep(0.05, 0.55, dot(W, normalize(vec3(-0.85, 0.05, -0.55))));
        outgoingLight += ${extra.tinted ? 'accent' : 'RIM'} * smoothstep(0.56, 0.68, edge + (streak - 0.5) * 0.12) * side * open * ${(extra.rim ?? 0.85).toFixed(2)}; outgoingLight += vec3(0.16, 0.42, 1.0) * smoothstep(0.60, 0.72, edge) * other * open * ${((extra.rim ?? 0.85) * 0.55).toFixed(2)};
        outgoingLight = mix(outgoingLight, accent * (1.15 + 0.35 * cut) * (0.72 + 0.28 * open) + 0.04, glow); outgoingLight = mix(outgoingLight, accent * glow, neonOnly);
        #include <opaque_fragment>
        gl_FragColor.a += glow;`);
  };
  m.customProgramCacheKey = () => `${look}${extra.key ?? ''}${extra.sun ?? ''}`;
  return m;
}
function hull(width) {
  const m = new THREE.MeshBasicMaterial({ color: 0x08070c, side: THREE.BackSide });
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normalize(normal) * ${width.toFixed(5)};`); };
  m.customProgramCacheKey = () => `hull${width}`;
  return m;
}

const frame = (dir, up) => { const z = dir.clone().normalize().negate(), x = up.clone().cross(z).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z)); };
const SKIN = {
  key: 'hand', warm: true, vertex: 'attribute vec4 local; varying vec4 vLocal;', pass: 'vLocal = local;', fragment: 'varying vec4 vLocal;', rough: 0.03, rim: 0.5,
  paint: `float s = vLocal.x, up = vLocal.y, across = vLocal.z, top0 = smoothstep(-0.1, 0.25, up); ao = 0.92; worn = 0.3; bool digit = vLocal.w >= 0.0 && s > 0.12; float joint = 0.0; for (int i = 1; i < 3; i++) joint = max(joint, exp(-pow((s - float(i)) / 0.18, 2.0)));
    if (digit) { lit = mix(lit, lit * vec3(1.03, 0.90, 0.86), joint * 0.5 * top0); for (int i = 1; i < 3; i++) { float d = s - float(i), c = up > 0.0 ? 0.55 * thread(d - 0.03 * across * across, 0.005) * (1.0 - smoothstep(0.15, 0.45, abs(across))) : 0.8 * thread(d, 0.006); lit = mix(lit, shade * 1.3, 0.5 * c); } }
    vec2 q = vec2((s - 2.66) / 0.24, across / 0.58); float e = length(q * vec2(1.0, 1.0 + 0.12 * q.x)), es = fwidth(e) + 1e-4; if (up > 0.15 && digit) { float rim = 1.0 - smoothstep(1.09, 1.09 + es, e), n = 1.0 - smoothstep(1.0, 1.0 + es, e); lit = mix(lit, mix(lit, shade, 0.6), rim); vec3 nail = mix(vec3(0.80, 0.50, 0.42), vec3(0.93, 0.80, 0.74), smoothstep(0.55, 0.75, q.x)); nail = mix(nail, vec3(1.0, 0.92, 0.88), step(abs(q.y + 0.25), 0.12) * step(-0.4, q.x) * step(q.x, 0.5) * 0.6); lit = mix(lit, nail, n); shade = mix(shade, nail * 0.5, n); }
    float hem = -0.064; if (vRest.z > hem && (vLocal.w < 0.5 && s < 0.75 || s < 0.05)) { lit = vec3(0.020, 0.023, 0.032) * (0.85 + 0.3 * blot); shade = vec3(0.007, 0.008, 0.012); deep = vec3(0.002); hi = vec3(0.13, 0.16, 0.22); worn = 0.7; float trim = max(thread(vRest.z - hem - 0.002, 0.002), thread(vRest.z + 0.012, 0.0008)); lit = mix(lit, vec3(0.07, 0.08, 0.11), trim); if (vRest.y > 0.0) { float panel = max(abs(vRest.x + 0.0005) - 0.017, abs(vRest.z + 0.040) - 0.0125); lit = mix(lit, vec3(0.045, 0.052, 0.070), step(panel, 0.0)); lit *= 1.0 - 0.7 * thread(panel, 0.0007); glow = 0.9 * step(abs(vRest.x + 0.0005), 0.0105) * thread(vRest.z + 0.0315, 0.0009); } }`,
};
const STITCH = (d, along, w = '0.0011') => `{ float seam = thread(${d}, 0.0009), dash = thread(${d} - 0.0052, ${w}) * step(0.38, fract((${along}) * 118.0)) + thread(${d} + 0.0052, ${w}) * step(0.38, fract((${along}) * 118.0)); lit *= 1.0 - 0.72 * seam; shade *= 1.0 - 0.7 * seam; hi *= 1.0 - 0.7 * seam; lit = mix(lit, vec3(0.17, 0.20, 0.27), dash * 0.8); shade = mix(shade, vec3(0.05, 0.06, 0.09), dash * 0.8); }`;
const WEAVE = `worn = 0.45; { vec2 t = vec2(brush.x + brush.y, brush.x - brush.y) * 720.0; float far = 1.0 - smoothstep(0.35, 1.0, fwidth(t.x)); float tw = (step(0.5, fract(t.x)) - 0.5) * 0.18 * far; lit *= 1.0 + tw + (blot - 0.5) * 0.35; shade *= 1.0 + tw * 0.7 + (blot - 0.5) * 0.3; }`;

const SLEEVE = {
  black: { rough: 0.10, relief: CLOTH, side: THREE.DoubleSide, fragment: LIMB, paint: `${WEAVE} { vec2 fore = wrap(vec3(abs(vRest.x), vRest.yz), EL, WR); ${STITCH('(fore.x - 0.27) * 0.42', 'fore.y * 0.26')} }` },
  accent: { paint: 'glow = 0.9;' },
};
export const handSkin = (sun) => cel('skin', { ...SKIN, sun, tinted: true });
export const sleeveSkin = (look, sun, accent) => cel(look, { ...SLEEVE[look], key: 'sleeve', sun, uniforms: { accent } });

export class Hero {
  constructor() { this.root = new THREE.Group(); this.bones = {}; this.solid = []; this.ready = this.load(); }
  async load() {
    const loader = new GLTFLoader(), [body, hand] = await Promise.all(['hero', 'hand'].map((f) => loader.loadAsync(`./models/${f}.glb`)));
    const plan = body.scene.userData.bones; this.rest = {}; const list = plan.map(([name, parent, at]) => { const b = new THREE.Bone(); b.name = name; this.bones[name] = b; this.rest[name] = V(...at); if (parent < 0) this.root.add(b); else this.bones[plan[parent][0]].add(b); b.position.copy(this.rest[name]).sub(parent < 0 ? V(0, 0, 0) : this.rest[plan[parent][0]]); return b; });
    this.root.updateMatrixWorld(true); const skeleton = new THREE.Skeleton(list), [paint, glow] = art.face(), tex = (o) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]));
    const cloth = tex({ backArt: art.back() }), decl = `uniform sampler2D backArt; ${LIMB}`;
    const special = {
      black: { rough: 0.10, relief: CLOTH, side: THREE.DoubleSide, uniforms: cloth, fragment: decl, paint: `${WEAVE} { vec3 q = vec3(abs(vRest.x), vRest.yz); vec2 fore = wrap(q, EL, WR), arm = wrap(q, SH, EL); float onArm = step(0.215, q.x), low = step(q.y, 0.86);
        if (q.y > 0.94 && onArm < 0.5) { ${STITCH('q.x - 0.150 + 0.02 * sin(q.y * 6.0)', 'q.y')} ${STITCH('q.y - 1.425 - 0.10 * (q.x - 0.10)', 'q.x')} }
        if (onArm > 0.5) { ${STITCH('(fore.x - 0.27) * 0.42', 'fore.y * 0.26')} }
        vec2 b = vec2(0.5 - vRest.x / 0.33, (vRest.y - 1.075) / 0.33); if (vRest.z < -0.05 && onArm < 0.5 && b.x > 0.0 && b.x < 1.0 && b.y > 0.0 && b.y < 1.0) glow = smoothstep(0.4, 0.6, texture2D(backArt, b).r) * smoothstep(0.24, 0.32, layers(brush * 95.0)); }` },
      hood: { rough: 0.10, relief: CLOTH, side: THREE.DoubleSide, paint: `${WEAVE} ${STITCH('vRest.x - 0.004', 'vRest.y + vRest.z')} ${STITCH('vRest.y - 1.60 + 0.25 * vRest.z', 'vRest.x')} if (!gl_FrontFacing) { lit = shade = hi = deep * 0.7; worn = 0.0; }` },
      cargo: { rough: 0.10, relief: CLOTH, paint: `${WEAVE} { float x = abs(vRest.x); ${STITCH('vRest.z - 0.01', 'vRest.y')} ${STITCH('vRest.y - 0.60 + 0.3 * vRest.z', 'vRest.z + x')} ${STITCH('vRest.y - 0.36 - 0.2 * vRest.z', 'vRest.z + x')} float dirt = smoothstep(0.35, 0.12, vRest.y) * smoothstep(0.35, 0.7, blot); lit = mix(lit, vec3(0.30, 0.22, 0.17), dirt * 0.45); }` },
      bone: { relief: CLOTH, paint: `lit *= 0.90 + 0.2 * blot; ${WEAVE} if (vRest.y < 0.1) { float dirt = smoothstep(0.35, 0.7, blot); lit = mix(lit, vec3(0.34, 0.25, 0.22), dirt * 0.55); }` },
      face: { key: 'face', clean: true, warm: true, rough: 0.0, rim: 0.3, uniforms: { ...tex({ facePaint: paint, faceMask: glow }), blink: BLINK, gaze: GAZE }, fragment: 'uniform sampler2D facePaint, faceMask; uniform float blink; uniform vec2 gaze;', paint: `worn = 0.35; float scalp = smoothstep(1.788, 1.792, vRest.y); vec2 uv = vec2(vRest.x / 0.2 + 0.5, (vRest.y - 1.64) / 0.2);
        if (vRest.z > 0.02 && uv.y > 0.0 && uv.y < 1.0) { vec4 t = texture2D(facePaint, uv); float eye = smoothstep(0.4, 0.6, texture2D(faceMask, uv).g), lid = mix(1.7300, 1.7125, blink); lit = mix(lit, t.rgb, t.a); hi = mix(hi, t.rgb, t.a); shade = mix(shade, t.rgb * 0.6, t.a); deep = mix(deep, t.rgb * 0.4, t.a);
          if (vRest.y < lid && eye > 0.0) { vec2 p = vec2(vRest.x - sign(vRest.x) * 0.0325, vRest.y - 1.7176) - gaze; float r = length(p); vec3 c = mix(vec3(0.42, 0.36, 0.36), vec3(0.78, 0.75, 0.73), smoothstep(1.7240, 1.7170, vRest.y)); float iris = 1.0 - smoothstep(0.0056, 0.0061, r); vec3 brown = mix(vec3(0.10, 0.045, 0.022), vec3(0.030, 0.014, 0.010), smoothstep(-0.004, 0.005, p.y)); c = mix(c, mix(brown, vec3(0.012, 0.008, 0.008), smoothstep(0.0042, 0.0056, r)), iris); c = mix(c, vec3(0.006), 1.0 - smoothstep(0.0022, 0.0026, r)); c = mix(c, vec3(1.0), 1.0 - smoothstep(0.0008, 0.0012, length(p - vec2(-0.0020, 0.0018))));
            lit = mix(lit, c, eye); shade = mix(shade, c * 0.62, eye); deep = mix(deep, c * 0.5, eye); hi = mix(hi, c, eye); worn *= 1.0 - eye; } }
        lit = mix(lit, vec3(0.012, 0.012, 0.018), scalp); shade = mix(shade, vec3(0.006), scalp); deep = mix(deep, vec3(0.003), scalp); hi = mix(hi, vec3(0.03), scalp);` },
      skin: { rough: 0.06, rim: 0.4 }, accent: { paint: 'glow = 0.9;' }, lining: { relief: CLOTH, side: THREE.DoubleSide, paint: WEAVE },
      hair: { rough: 0.08, rim: 0.7, paint: 'float strand = layers(vec2(brush.x * 900.0 + vRest.z * 300.0, brush.y * 30.0)); lit *= 0.75 + 0.5 * strand; shade *= 0.8 + 0.4 * strand; worn = 0.35;' },
      locks: { rough: 0.0, rim: 0.55, paint: `float id = floor(ao), across = bend; ao = fract(ao) / 0.9; bend = 0.0; float fibre = grain(vec2(across * 5.0 + id * 17.0, ao * 2.0)) * 0.6 + grain(vec2(across * 12.0 + id * 31.0, ao * 3.0)) * 0.4, tint = 0.8 + 0.4 * hash(vec2(id, 1.0)); lit *= tint * (0.45 + 1.2 * fibre); shade *= tint * (0.5 + 1.1 * fibre); float gloss = smoothstep(0.10, 0.02, abs(ao - 0.62 - 0.10 * (fibre - 0.5))) * step(0.50, fibre); lit = mix(lit, hi, gloss * 0.75); shade = mix(shade, hi * 0.35, gloss * 0.5);` },
      tooth: { clean: true, rough: 0.0, rim: 0.2, shiny: 0.5 },
      metal: { rough: 0.08, shiny: 1.0 }, gold: { rough: 0.05, shiny: 1.0 }, leather: { relief: HIDE, shiny: 0.55, rough: 0.12 }, strap: { relief: CLOTH, rough: 0.1, shiny: 0.15, paint: 'lit *= 0.92 + 0.16 * step(0.5, fract((brush.x - brush.y) * 260.0));' },
      mask: { clean: true, rough: 0.0, shiny: 1.0, rim: 0.7, paint: 'worn = 0.55; lit = mix(lit, shade, 0.45 * smoothstep(0.05, 0.4, -bend)); lit = mix(lit, lit * vec3(0.62, 0.5, 0.6), smoothstep(0.050, 0.085, abs(vRest.x)));' },
    };
    for (const o of [...body.scene.children]) this.add(this.root, o.geometry, cel(o.userData.look, special[o.userData.look]), skeleton, /teeth|laces|metal|gild|chain|ofuda|zip|bead|juzu|pull|string|maw|tassel/.test(o.name) ? 0.0010 : /locks/.test(o.name) ? 0.0007 : /mask|tusks|head|hair/.test(o.name) ? 0.0012 : 0.0023, o.name, o.userData.group);
    this.chains = Object.entries(body.scene.userData.chains).map(([name, [parent, pts]]) => ({ name, parent, rest: pts.map((q) => V(...q)), face: /cord|juzu|charm|sash/.test(name) ? 1 : 0, stiff: { tail: 0.010, cord: 0.030, juzu: 0.045, sash: 0.012, band: 0.02, char: 0.016 }[name.slice(0, 4)], drag: name.startsWith('juzu') ? 0.3 : name.startsWith('tail') ? 1 : 0.7 })); this.hands = {}; const model = hand.scene.getObjectByName('hand');
    for (const [n, sign] of [['R', 1], ['L', -1]]) this.hands[n] = this.hand(model, n, sign);
  }
  add(parent, source, material, skeleton, width, name, group = '') {
    const geo = new THREE.BufferGeometry(), a = source.attributes; geo.setAttribute('position', a.position); geo.setAttribute('normal', a.normal); geo.setAttribute('rest', a.rest ?? a.position); geo.setAttribute('skinIndex', a._joint); geo.setAttribute('skinWeight', a._weight); geo.setAttribute('tone', a.tone ?? a._tone ?? new THREE.BufferAttribute(new Float32Array(a.position.count * 2).fill(0), 2)); if (a._local) geo.setAttribute('local', a._local); geo.setIndex(source.index);
    for (const m of [material, hull(width)]) { const mesh = new THREE.SkinnedMesh(geo, m); mesh.name = name; mesh.userData.group = group; mesh.frustumCulled = false; parent.add(mesh); mesh.bind(skeleton, new THREE.Matrix4()); if (m === material) { mesh.castShadow = mesh.receiveShadow = true; this.solid.push(mesh); } else mesh.layers.set(1); }
  }
  hand(model, side, sign) {
    const root = new THREE.Group(), bones = [new THREE.Bone()], plan = model.userData, flip = ([x, y, z]) => V(x * sign, y, z); root.add(bones[0]);
    const fingers = plan.joints.map((joints, f) => { const j = joints.map(flip), up = flip(plan.ups[f]); let parent = bones[0], world = new THREE.Matrix4(); return [0, 1, 2].map((i) => { const bone = new THREE.Bone(), here = new THREE.Matrix4().compose(j[i], frame(j[i + 1].clone().sub(j[i]), up), V(1, 1, 1)); world.clone().invert().multiply(here).decompose(bone.position, bone.quaternion, bone.scale); parent.add(bone); parent = bone; world = here; bones.push(bone); return { bone, rest: bone.quaternion.clone() }; }); });
    const fore = new THREE.Bone(); bones[0].add(fore); bones.push(fore); root.updateMatrixWorld(true);
    const g = model.geometry, geo = new THREE.BufferGeometry(), mirror = (src) => { const v = src.array.slice(); if (sign < 0) for (let i = 0; i < v.length; i += 3) v[i] = -v[i]; return new THREE.BufferAttribute(v, 3); }, order = g.index.array.slice();
    if (sign < 0) for (let i = 0; i < order.length; i += 3) [order[i], order[i + 1]] = [order[i + 1], order[i]];
    geo.setAttribute('position', mirror(g.attributes.position)); geo.setAttribute('normal', mirror(g.attributes.normal)); geo.setAttribute('rest', g.attributes.position); for (const k of ['_joint', '_weight', '_local']) geo.setAttribute(k, g.attributes[k]); geo.setIndex(new THREE.BufferAttribute(order, 1));
    this.add(root, geo, cel('skin', SKIN), new THREE.Skeleton(bones), 0.0011, `hand${side}`);
    const dir = this.rest[`hand${side}`].clone().sub(this.rest[`fore${side}`]).normalize(), out = V(-sign * 0.79, 0.6, 0.12); root.quaternion.copy(frame(dir, out)); root.scale.setScalar(1.08); this.bones[`hand${side}`].add(root);
    return { root, fingers, fore, sign, base: root.quaternion.clone() };
  }
  grip(side, curls, spread = 4) { const { fingers, sign } = this.hands[side]; fingers.forEach((parts, f) => parts.forEach(({ bone, rest }, i) => { const c = curls[f]; bone.quaternion.copy(rest); if (i === 0) bone.rotateY(((f ? (2 - f) * spread : 0) + (c[3] ?? 0)) * sign * RAD); bone.rotateX(-c[i] * RAD); })); }
  turn(name, x = 0, y = 0, z = 0) { this.bones[name].quaternion.setFromEuler(new THREE.Euler(x * RAD, y * RAD, z * RAD, 'YXZ')); }
  world(name, q) { const b = this.bones[name], p = b.parent.getWorldQuaternion(new THREE.Quaternion()); b.quaternion.copy(p.invert().multiply(q)); b.updateMatrixWorld(true); }
  bend([a, b, c], target, pole) {
    this.root.updateMatrixWorld(true); const R = this.rest, A = this.bones[a].getWorldPosition(V()), la = R[a].distanceTo(R[b]), lb = R[b].distanceTo(R[c]), to = target.clone().sub(A), d = Math.min(to.length(), la + lb - 1e-4); to.normalize();
    const x = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, la * la - x * x)), side = pole.clone().sub(A); side.addScaledVector(to, -side.dot(to)).normalize(); const E = A.clone().addScaledVector(to, x).addScaledVector(side, h), W = A.clone().addScaledVector(to, d);
    const aim = (n, from, dir) => this.world(n, new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), dir.clone().normalize()));
    aim(a, R[b].clone().sub(R[a]), E.clone().sub(A)); aim(b, R[c].clone().sub(R[b]), W.clone().sub(E)); return E;
  }
  swing(dt, t, wind) {
    this.root.updateMatrixWorld(true); const q = new THREE.Quaternion(), at = V(), to = V(), n = Math.min(6, Math.max(1, Math.round(dt * 120))), h = 1 / 120, legs = ['L', 'R'].flatMap((s) => [[`thigh${s}`, `shin${s}`, 0.103], [`shin${s}`, `foot${s}`, 0.08]]).map(([a, b, r]) => [this.bones[a].getWorldPosition(V()), this.bones[b].getWorldPosition(V()), r]);
    for (const c of this.chains) {
      const P = this.bones[c.parent], M = P.matrixWorld, back = M.clone().invert(), base = this.rest[c.parent]; P.getWorldQuaternion(q); const goal = c.rest.map((p) => p.clone().sub(base)), root = goal[0].clone().applyMatrix4(M); c.at ??= goal.map((p) => p.clone().applyMatrix4(M)); c.old ??= c.at.map((p) => p.clone());
      if (c.at[0].distanceTo(root) > 0.6) goal.forEach((p, i) => { c.at[i].copy(p).applyMatrix4(M); c.old[i].copy(c.at[i]); });
      const from = c.at[0].clone();
      for (let k = 1; k <= n; k++) {
        c.at[0].lerpVectors(from, root, k / n);
        for (let i = 1; i < c.at.length; i++) {
          const p = c.at[i], o = c.old[i], len = goal[i].distanceTo(goal[i - 1]), gust = (0.55 + 0.45 * Math.sin(t * 1.1 + i * 0.7)) * (0.7 + 0.3 * Math.sin(t * 2.9 + c.rest[0].x * 9 + i)); at.copy(p);
          p.x += (p.x - o.x) * 0.982 + wind.x * gust * c.drag * h * h; p.y += (p.y - o.y) * 0.982 - 9.8 * h * h; p.z += (p.z - o.z) * 0.982 + wind.z * gust * c.drag * h * h; o.copy(at);
          to.copy(goal[i]).sub(goal[i - 1]).applyQuaternion(q).add(c.at[i - 1]); p.lerp(to, c.stiff);
          if (c.name !== 'band') for (const [a, b, r] of legs) { const ab = to.copy(b).sub(a), f = Math.max(0, Math.min(1, at.copy(p).sub(a).dot(ab) / ab.lengthSq())); at.copy(a).addScaledVector(ab, f); const d = p.distanceTo(at); if (d < r) p.sub(at).multiplyScalar(r / Math.max(d, 1e-5)).add(at); }
          if (c.face) { at.copy(p).applyMatrix4(back); if (at.z < goal[i].z - 0.004) { at.z = goal[i].z - 0.004; p.copy(at.applyMatrix4(M)); } }
          p.sub(c.at[i - 1]).setLength(len).add(c.at[i - 1]);
        }
      }
      const turn = q.clone(); for (let i = 0; i < c.at.length - 1; i++) { const dir = goal[i + 1].clone().sub(goal[i]).normalize().applyQuaternion(turn), aim = c.at[i + 1].clone().sub(c.at[i]).normalize(), next = new THREE.Quaternion().setFromUnitVectors(dir, aim).multiply(turn); this.bones[`${c.name}${i}`].quaternion.copy(turn.clone().invert().multiply(next)); turn.copy(next); }
    }
  }
  point(side, dir, up) { const h = this.hands[side]; this.world(`hand${side}`, frame(dir, up).multiply(h.base.clone().invert())); const back = this.bones[`fore${side}`].getWorldPosition(V()).sub(this.bones[`hand${side}`].getWorldPosition(V())).normalize().applyQuaternion(h.root.getWorldQuaternion(new THREE.Quaternion()).invert()); h.fore.quaternion.setFromUnitVectors(V(0, 0, 1), back); }
}

export class Glow {
  constructor() {
    const half = { type: THREE.HalfFloatType, depthBuffer: false }, vertexShader = 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', flat = { depthTest: false, depthWrite: false, vertexShader };
    this.size = new THREE.Vector2(); this.clear = new THREE.Color(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.source = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }); this.soft = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(1, 1, half));
    this.blur = new THREE.ShaderMaterial({ ...flat, uniforms: { a: { value: null }, step: { value: new THREE.Vector2() } }, fragmentShader: 'varying vec2 u; uniform sampler2D a; uniform vec2 step; void main() { vec3 c = vec3(0.0); float n = 0.0; for (int i = -7; i < 8; i++) { float w = exp(-float(i * i) / 18.0); c += texture2D(a, u + step * float(i)).rgb * w; n += w; } gl_FragColor = vec4(c / n, 1.0); }' });
    this.add = new THREE.ShaderMaterial({ ...flat, transparent: true, blending: THREE.AdditiveBlending, uniforms: { lamp: { value: this.source.texture }, near: { value: this.soft[0].texture }, wide: { value: this.soft[2].texture } }, fragmentShader: 'varying vec2 u; uniform sampler2D lamp, near, wide; void main() { vec3 own = texture2D(lamp, u).rgb, c = texture2D(near, u).rgb * 0.12 + texture2D(wide, u).rgb * 0.62; gl_FragColor = vec4(min(c, vec3(1.0)), 1.0);\n#include <colorspace_fragment>\ngl_FragColor.rgb *= 0.8 * (1.0 - 0.85 * clamp(max(own.r, max(own.g, own.b)), 0.0, 1.0)); }' });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.add); this.quad.frustumCulled = false; this.page = new THREE.Scene(); this.page.add(this.quad);
  }
  pass(gl, material, target) { this.quad.material = material; gl.setRenderTarget(target); gl.render(this.page, this.cam); }
  render(gl, scene, camera, layer) {
    const { size, soft, blur } = this; gl.getDrawingBufferSize(size); const w = Math.ceil(size.x / 4), h = Math.ceil(size.y / 4);
    if (this.source.width !== w || this.source.height !== h) { this.source.setSize(w, h); soft.forEach((t, i) => t.setSize(i < 2 ? w : Math.ceil(w / 2), i < 2 ? h : Math.ceil(h / 2))); }
    const shadows = gl.shadowMap.autoUpdate, mask = camera.layers.mask, alpha = gl.getClearAlpha(); gl.getClearColor(this.clear);
    gl.shadowMap.autoUpdate = false; camera.layers.set(layer); NEON_ONLY.value = 1; gl.setClearColor(0x000000, 1); gl.setRenderTarget(this.source); gl.clear(); gl.render(scene, camera);
    NEON_ONLY.value = 0; camera.layers.mask = mask; gl.shadowMap.autoUpdate = shadows; gl.setClearColor(this.clear, alpha);
    for (const [from, side, to, k] of [[this.source, soft[1], soft[0], 1], [soft[0], soft[3], soft[2], 1.6]]) { blur.uniforms.a.value = from.texture; blur.uniforms.step.value.set(k / to.width, 0); this.pass(gl, blur, side); blur.uniforms.a.value = side.texture; blur.uniforms.step.value.set(0, k / to.height); this.pass(gl, blur, to); }
    this.pass(gl, this.add, null);
  }
}

export class Ink {
  constructor(gl) {
    this.gl = gl; const depth = new THREE.DepthTexture(1, 1), half = { type: THREE.HalfFloatType }; this.scene = new THREE.WebGLRenderTarget(1, 1, { samples: 4, ...half }); this.normals = new THREE.WebGLRenderTarget(1, 1, { depthTexture: depth }); this.soft = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, half));
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.flat = new THREE.MeshNormalMaterial(); const vertexShader = 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    this.blur = new THREE.ShaderMaterial({ depthTest: false, uniforms: { a: { value: null }, step: { value: new THREE.Vector2() }, first: { value: 1 } }, vertexShader, fragmentShader: `varying vec2 u; uniform sampler2D a; uniform vec2 step; uniform float first; vec3 pick(vec2 p) { vec4 s = texture2D(a, p); vec3 c = min(s.rgb, vec3(2.5)); if (first < 0.5) return c; float m = max(c.r, max(c.g, c.b)), l = min(c.r, min(c.g, c.b)); return c * max(smoothstep(0.78, 1.15, m) * smoothstep(0.25, 0.7, (m - l) / max(m, 0.01)), smoothstep(1.2, 1.7, s.a)); }
      void main() { vec3 c = vec3(0.0); float n = 0.0; for (int i = -9; i < 10; i++) { float w = exp(-float(i * i) / 32.0); c += pick(u + step * float(i)) * w; n += w; } gl_FragColor = vec4(c / n, 1.0); }` });
    this.mat = new THREE.ShaderMaterial({ depthTest: false, uniforms: { a: { value: this.scene.texture }, b: { value: this.soft[0].texture }, n: { value: this.normals.texture }, d: { value: depth }, px: { value: new THREE.Vector2() }, near: { value: 0.1 }, far: { value: 20 }, w: { value: 1 }, clock: CLOCK }, vertexShader,
      fragmentShader: `varying vec2 u; uniform sampler2D a, b, n, d; uniform vec2 px; uniform float near, far, w, clock; float z(vec2 p) { float k = texture2D(d, p).r; return near * far / (far - k * (far - near)); } float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() { vec3 c = texture2D(a, u).rgb; vec2 e = px * w; float z0 = z(u); float dn = distance(texture2D(n, u + vec2(e.x, 0)).rgb, texture2D(n, u - vec2(e.x, 0)).rgb) + distance(texture2D(n, u + vec2(0, e.y)).rgb, texture2D(n, u - vec2(0, e.y)).rgb);
          float dz = abs(z(u + vec2(e.x, 0)) + z(u - vec2(e.x, 0)) - 2.0 * z0) + abs(z(u + vec2(0, e.y)) + z(u - vec2(0, e.y)) - 2.0 * z0), line = max(smoothstep(0.8, 1.15, dn) * 0.8, smoothstep(0.006, 0.011, dz / z0)) * step(z0, far * 0.9);
          c = mix(c, vec3(0.010, 0.006, 0.014), line * 0.88); c += texture2D(b, u).rgb * 0.75; c = mix(c, c * c * (3.0 - 2.0 * min(c, 1.0)), 0.22); vec2 q = u - 0.5; c *= 1.0 - 0.62 * dot(q, q); c *= 0.965 + 0.07 * hash(floor(gl_FragCoord.xy * 0.75) + floor(clock * 12.0)); gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }` });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.page = new THREE.Scene(); this.page.add(this.quad);
  }
  resize(w, h) { this.scene.setSize(w, h); this.normals.setSize(w, h); this.small = [Math.ceil(w / 4), Math.ceil(h / 4)]; for (const t of this.soft) t.setSize(...this.small); this.mat.uniforms.px.value.set(1 / w, 1 / h); this.mat.uniforms.w.value = Math.max(0.8, h / 1500); }
  pass(material, target) { this.quad.material = material; this.gl.setRenderTarget(target); this.gl.render(this.page, this.cam); }
  render(scene, camera) {
    const { gl } = this, u = this.blur.uniforms; this.mat.uniforms.near.value = camera.near; this.mat.uniforms.far.value = camera.far;
    camera.layers.enable(1); camera.layers.enable(2); gl.setRenderTarget(this.scene); gl.render(scene, camera); camera.layers.disable(1); camera.layers.disable(2);
    const auto = gl.shadowMap.autoUpdate; gl.shadowMap.autoUpdate = false; scene.overrideMaterial = this.flat; gl.setRenderTarget(this.normals); gl.render(scene, camera); scene.overrideMaterial = null; gl.shadowMap.autoUpdate = auto;
    for (let i = 0; i < 2; i++) { const spread = 1 + i * 2.2; u.a.value = i ? this.soft[0].texture : this.scene.texture; u.first.value = i ? 0 : 1; u.step.value.set(spread / this.small[0], 0); this.pass(this.blur, this.soft[1]); u.a.value = this.soft[1].texture; u.first.value = 0; u.step.value.set(0, spread / this.small[1]); this.pass(this.blur, this.soft[0]); }
    this.pass(this.mat, null);
  }
}
