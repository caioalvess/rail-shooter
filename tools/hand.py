import json, struct, sys
import numpy as np

MCP = {1: (-.0275, .004, -.089), 2: (-.0055, .0065, -.0935), 3: (.0155, .0045, -.089), 4: (.034, -.0005, -.0795)}
LEN = {1: (.045, .029, .0235), 2: (.050, .0325, .0245), 3: (.046, .0305, .024), 4: (.036, .0225, .0215)}
FAN = {1: -.07, 2: -.005, 3: .055, 4: .15}
RAD = {1: (.0097, .0087, .0074, .0056), 2: (.0099, .0089, .0076, .0057), 3: (.0094, .0084, .0072, .0054), 4: (.0083, .0073, .0063, .0048)}
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)

joints, ups = {}, {}
for f in MCP:
    d = unit((FAN[f], -.03, -1)); p = np.array(MCP[f]); joints[f] = [p]
    for n in LEN[f]: p = p + d * n; joints[f].append(p)
    ups[f] = unit(np.array([0, 1, 0]) - d * d[1])
joints[0] = [np.array(p) for p in ((-.017, -.008, -.020), (-.045, -.0135, -.050), (-.0625, -.0155, -.081), (-.0725, -.0165, -.108))]
RAD[0] = (.0135, .0108, .0098, .0066)
d = unit(joints[0][3] - joints[0][1]); u = np.array([-.62, .78, 0]); ups[0] = unit(u - d * (u @ d))

def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def cone(P, a, b, r0, r1, up=None, flat=1.0):
    ab = b - a; t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1); q = P - a - t[..., None] * ab
    if up is not None and flat != 1: h = q @ up; q = q + h[..., None] * (1 / flat - 1) * up
    return np.linalg.norm(q, axis=-1) - (r0 + (r1 - r0) * t)
def ball(P, c, r): q = (P - np.array(c)) / np.array(r); n = np.linalg.norm(q, axis=-1); return (n - 1) * min(r)

def finger(P, f):
    J, r, up = joints[f], RAD[f], ups[f]; d = None
    first = 1 if f == 0 else 0
    for i in range(first, 3):
        a, b = J[i], J[i + 1]
        if i == 2: b = b - unit(b - a) * r[3]
        w = unit(b - a); c = cone(P, a, b, r[i], r[i + 1] * (1.03 if i == 2 else .97), up, .93)
        d = c if d is None else smin(d, c, .003)
        if i < 2:
            mid = a + (b - a) * .5; d = smin(d, ball(P, mid - up * r[i] * .22, (r[i] * .86, r[i] * .86, np.linalg.norm(b - a) * .4)), .004)
        if i > first: d = smin(d, cone(P, a - w * .003 + up * r[i] * .18, a + w * .003 + up * r[i] * .18, r[i] * .88, r[i] * .86), .0025)
    a, b = J[2], J[3]; w = unit(b - a)
    return smin(d, cone(P, b - w * r[3] * 2.3 - up * r[3] * .2, b - w * r[3] * 1.15 - up * r[3] * .05, r[3] * 1.12, r[3] * .92), .003)

def palm(P):
    d = None
    for f in (1, 2, 3, 4):
        a = np.array([MCP[f][0] * .5, .001, -.012]); b = np.array(MCP[f]) + (0, -.003, .004)
        c = cone(P, a, b, .0145, .0112 if f < 4 else .0098); d = c if d is None else smin(d, c, .012)
        d = smin(d, ball(P, np.array(MCP[f]) + (0, .0022, .001), (.0088, .0085, .0095)), .004)
    d = smin(d, ball(P, (.0225, -.0085, -.036), (.0135, .0125, .031)), .01)
    d = smin(d, ball(P, (.003, -.007, -.076), (.031, .0085, .012)), .008)
    J = joints[0]; d = smin(d, cone(P, J[0], J[1], .0148, .0112), .013)
    d = smin(d, ball(P, (-.022, -.0105, -.036), (.0145, .0125, .023)), .01)
    q = P.copy(); q[..., 1] *= 1.38; arm = cone(q, np.array([0, 0, -.004]), np.array([0, 0, .075]), .0262, .031)
    return smin(d, arm * .8, .02)

def field(P):
    d = palm(P)
    for f in range(5): d = smin(d, finger(P, f), .0065 if f else .008)
    return d

def surface(h):
    lo, hi = np.array([-.095, -.045, -.215]), np.array([.062, .045, .075]); n = np.ceil((hi - lo) / h).astype(int)
    ax = [lo[i] + h * np.arange(n[i] + 1) for i in range(3)]; G = np.stack(np.meshgrid(*ax, indexing='ij'), -1); D = field(G); I = D < 0
    count = sum(I[i:I.shape[0] - 1 + i, j:I.shape[1] - 1 + j, k:I.shape[2] - 1 + k].astype(int) for i in (0, 1) for j in (0, 1) for k in (0, 1))
    live = (count > 0) & (count < 8); idx = -np.ones(live.shape, int); idx[live] = np.arange(live.sum())
    P = lo + h * (np.argwhere(live) + .5)
    for _ in range(12):
        v, g = field(P), grad(P); P = P - np.clip(v, -h, h)[:, None] * g * .8
    F = []
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3
        s0 = np.moveaxis(I, a, 0)[:-1]; s1 = np.moveaxis(I, a, 0)[1:]; e = np.argwhere(s0 != s1)
        other = [x for x in range(3) if x != a]; full = np.zeros_like(e); full[:, a] = e[:, 0]; full[:, other[0]] = e[:, 1]; full[:, other[1]] = e[:, 2]
        full = full[(full[:, b] > 0) & (full[:, c] > 0) & (full[:, b] < n[b]) & (full[:, c] < n[c])]
        def at(db, dc): q = full.copy(); q[:, b] -= db; q[:, c] -= dc; return idx[q[:, 0], q[:, 1], q[:, 2]]
        quad = np.stack([at(1, 1), at(0, 1), at(0, 0), at(1, 0)], 1); inside = I[full[:, 0], full[:, 1], full[:, 2]]
        quad[~inside] = quad[~inside][:, ::-1]; F.append(quad)
    F = np.concatenate(F); return P, np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])

def grad(P, e=2e-4):
    g = np.stack([field(P + np.eye(3)[i] * e) - field(P - np.eye(3)[i] * e) for i in range(3)], -1); return g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-9)

step = lambda x: (lambda k: k * k * (3 - 2 * k))(np.clip(x, 0, 1))
def skin(P):
    W = np.zeros((len(P), 17)); L = np.zeros((len(P), 4)); D = np.stack([finger(P, f) for f in range(5)], -1)
    share = np.exp(-np.clip(D - D.min(1, keepdims=True), 0, .02) / .0011); share /= share.sum(1, keepdims=True)
    for f in range(5):
        J, r, up = joints[f], RAD[f], ups[f]; base = 1 + f * 3; w = unit(J[3] - J[1 if f == 0 else 0]); s = (P - J[0]) @ w if f else (P - J[1]) @ w
        marks = [0, *np.cumsum(LEN[f])] if f else [0, np.linalg.norm(J[2] - J[1]), np.linalg.norm(J[2] - J[1]) + np.linalg.norm(J[3] - J[2])]
        B = [step((s - m + r[i] * .95) / (r[i] * 1.9)) for i, m in enumerate(marks[:-1])]
        if f:
            B[0] = step((s + .011) / .021)
            parts = {0: 1 - B[0], base: B[0] * (1 - B[1]), base + 1: B[1] * (1 - B[2]), base + 2: B[2]}
        else:
            near = step(1 - (cone(P, J[0], J[1], .0148, .0112) + .004) / .014) * step(((P - J[0]) @ unit(J[1] - J[0]) + .004) / .03)
            root = np.maximum(near, B[0]); parts = {0: 1 - root, base: root * (1 - B[0]), base + 1: root * B[0] * (1 - B[1]), base + 2: root * B[1]}
        for b, x in parts.items(): W[:, b] += x * share[:, f]
        pick = D.argmin(1) == f; t = np.interp(s, marks, range(len(marks))) + (0 if f else 1)
        body = np.clip(finger(P, f) - palm(P) + (.004 if f else .001), 0, .02) / .012
        t = np.where(s < 0, s / .045 + (0 if f else 1), t); t = t - body * (1 if f == 0 else 0); ends = np.array([J[1 if f == 0 else 0] + w * x for x in np.clip(s, 0, marks[-1])]); q = P - ends; side = np.cross(w, up); rr = np.interp(t, range(4), r)
        L[pick] = np.stack([t, (q @ up) / rr, (q @ side) / rr, np.full(len(P), f)], -1)[pick]
    fore = step((P[:, 2] + .012) / .034); W *= (1 - fore)[:, None]; W[:, 16] = fore
    order = np.argsort(-W, 1)[:, :4]; V = np.take_along_axis(W, order, 1); return order.astype(np.uint8), (V / V.sum(1, keepdims=True)).astype(np.float32), L.astype(np.float32)

def build(out, h):
    P, F = surface(h)
    N = grad(P); J4, W4, L = skin(P); tri = P[F]; wind = np.einsum('ij,ij->i', np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), N[F[:, 0]])
    if np.median(wind) < 0: F = F[:, ::-1]
    order = np.argsort(P[:, 2]); 
    blobs = [(P.astype(np.float32), 5126, 'VEC3'), (N.astype(np.float32), 5126, 'VEC3'), (J4, 5121, 'VEC4'), (W4, 5126, 'VEC4'), (L, 5126, 'VEC4'), (F.astype(np.uint16).reshape(-1), 5123, 'SCALAR')]
    assert len(P) < 65536
    raw, views, acc = b'', [], []
    for a, kind, shape in blobs:
        b = a.tobytes(); b += b'\0' * (-len(b) % 4); views.append({'buffer': 0, 'byteOffset': len(raw), 'byteLength': len(b)}); raw += b
        acc.append({'bufferView': len(views) - 1, 'componentType': kind, 'count': len(a), 'type': shape})
    acc[0].update(min=P.min(0).tolist(), max=P.max(0).tolist())
    extras = {'joints': [np.round(joints[f], 6).tolist() for f in range(5)], 'ups': [np.round(ups[f], 6).tolist() for f in range(5)], 'radii': [RAD[f] for f in range(5)]}
    doc = {'asset': {'version': '2.0', 'generator': 'tools/hand.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0, 'name': 'hand', 'extras': extras}], 'buffers': [{'byteLength': len(raw)}], 'bufferViews': views, 'accessors': acc,
           'meshes': [{'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1, '_JOINT': 2, '_WEIGHT': 3, '_LOCAL': 4}, 'indices': 5}]}]}
    text = json.dumps(doc).encode(); text += b' ' * (-len(text) % 4)
    open(out, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(raw)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(raw), b'BIN\0') + raw)
    print(len(P), 'vertices', len(F), 'triangles')

if __name__ == '__main__':
    h = float(sys.argv[1]) if len(sys.argv) > 1 else .0021
    for f in RAD: RAD[f] = tuple(r * k for r, k in zip(RAD[f], (1.02, 1.03, 1.03, 1.02)))
    for f in MCP: joints[f] = [joints[f][0]] + [joints[f][0] + (j - joints[f][0]) * 1.02 for j in joints[f][1:]]; LEN[f] = tuple(n * 1.02 for n in LEN[f])
    build(sys.argv[2] if len(sys.argv) > 2 else 'public/models/hand.glb', h)
