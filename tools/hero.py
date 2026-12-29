import os
os.environ["OPENBLAS_NUM_THREADS"] = "1"
import json, struct, sys, time
import numpy as np

A = lambda *v: np.array(v, np.float32)
def unit(v): v = np.asarray(v, np.float32); return v / np.linalg.norm(v)
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def cone(P, a, b, r0, r1, flat=None):
    ab = b - a; t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1); q = P - a - t[:, None] * ab
    if flat is not None: n, k = flat; h = q @ n; q = q + h[:, None] * (1 / k - 1) * n
    return np.sqrt((q * q).sum(1)) - (r0 + (r1 - r0) * t)
def along(P, a, b): ab = b - a; return ((P - a) @ ab) / (ab @ ab)
def ball(P, c, r): q = (P - A(*c)) / A(*r); return (np.sqrt((q * q).sum(1)) - 1) * min(r)
def box(P, c, h, r): q = np.abs(P - A(*c)) - A(*h) + r; return np.sqrt((np.maximum(q, 0) ** 2).sum(1)) + np.minimum(q.max(1), 0) - r
def loft(P, table, power=2.4):
    y, w, d, z = np.array(table, np.float32)[np.argsort([t[0] for t in table])].T
    W, D, Z = (np.interp(P[:, 1], y, v) for v in (w, d, z)); u, v = np.abs(P[:, 0]) / W, np.abs(P[:, 2] - Z) / D
    side = ((u ** power + v ** power) ** (1 / power) - 1) * np.minimum(W, D); return np.maximum(side, np.maximum(P[:, 1] - y[-1], y[0] - P[:, 1]))
def rot(axis, deg):
    x, y, z = unit(axis); c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg)); C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]], np.float32)
def half(P): Q = P.copy(); Q[:, 0] = np.abs(Q[:, 0]); return Q
ridge = lambda x: 1 - 2 * np.abs((x / np.pi) % 1 - .5) * 2
def chain(P, pts, r, k=.004, flat=None):
    d = None
    for i in range(len(pts) - 1): c = cone(P, pts[i], pts[i + 1], r[i], r[i + 1], flat); d = c if d is None else smin(d, c, k)
    return d

SH, EL, WR = A(.185, 1.478, -.012), A(.362, 1.248, -.02), A(.523, 1.038, .005)
HIP, KN, AN = A(.092, .945, -.005), A(.112, .515, .008), A(.122, .105, -.02)
BONES = [('hips', -1, (0, 1.0, 0)), ('spine', 0, (0, 1.14, -.005)), ('chest', 1, (0, 1.30, -.015)), ('neck', 2, (0, 1.525, -.015)), ('head', 3, (0, 1.615, 0))]
for s, n in ((1, 'L'), (-1, 'R')):
    m = lambda v: (s * float(v[0]), float(v[1]), float(v[2])); b = len(BONES)
    BONES += [('clav' + n, 2, (s * .04, 1.485, 0)), ('arm' + n, b, m(SH)), ('fore' + n, b + 1, m(EL)), ('hand' + n, b + 2, m(WR)), ('thigh' + n, 0, m(HIP)), ('shin' + n, b + 4, m(KN)), ('foot' + n, b + 5, m(AN)), ('toe' + n, b + 6, (s * .13, .03, .095))]
CHAINS = {
    'cordL': ('chest', [(.080, 1.552, .040), (.082, 1.505, .088), (.074, 1.43, .124), (.0715, 1.32, .1415)]), 'cordR': ('chest', [(-.080, 1.552, .040), (-.082, 1.505, .088), (-.074, 1.43, .124), (-.0715, 1.285, .1415)])}
for c, (up, pts) in CHAINS.items():
    for i in range(len(pts) - 1): BONES.append((f'{c}{i}', [b[0] for b in BONES].index(up if i == 0 else f'{c}{i - 1}'), pts[i]))
ID = {n: i for i, (n, _, _) in enumerate(BONES)}
END = {'hips': (0, 1.13, 0), 'spine': (0, 1.29, 0), 'chest': (0, 1.5, 0), 'neck': (0, 1.6, 0), 'head': (0, 1.84, 0)}
for s, n in ((1, 'L'), (-1, 'R')):
    f = lambda v: (s * v[0], v[1], v[2])
    END |= {'clav' + n: f((.16, 1.485, 0)), 'arm' + n: f(EL), 'fore' + n: f(WR), 'hand' + n: f((.62, .92, .01)), 'thigh' + n: f(KN), 'shin' + n: f(AN), 'foot' + n: f((.13, .04, .09)), 'toe' + n: f((.13, .03, .2))}
for c, (up, pts) in CHAINS.items(): END |= {f'{c}{i}': pts[i + 1] for i in range(len(pts) - 1)}

def spline(pts, r, n):
    k = np.array([[*p, w] for p, w in zip(pts, r)]); k = np.vstack([2 * k[0] - k[1], k, 2 * k[-1] - k[-2]]); out = []
    for i in range(1, len(k) - 2):
        a, b, c, d = k[i - 1:i + 3]
        for t in np.arange(n) / n: out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(k[-2]); return [A(*o[:3]) for o in out], [max(float(o[3]), .0005) for o in out]
def sleeve(P):
    Q = half(P); t, u = along(Q, SH, EL), along(Q, EL, WR)
    d = cone(Q, SH + A(-.012, -.012, 0), EL, .056, .064); f = cone(Q, EL, EL + (WR - EL) * .80, .065, .068); d = smin(d, f, .03)
    a = np.arctan2(Q[:, 2], (Q[:, 0] - .3) + (Q[:, 1] - 1.25))
    d += .0075 * np.exp(-((t - 1.0) / .16) ** 2) * ridge(t * 24 + 2.6 * np.sin(a + t * 3)) - .004
    d += .0085 * np.exp(-((u - .70) / .14) ** 2) * ridge(u * 21 + 2.4 * np.sin(a + 1 + u * 4) + .8 * np.sin(a * 3))
    return d
def coat(P):
    Q = half(P); y = Q[:, 1]
    d = loft(Q, [(1.555, .075, .075, -.02), (1.52, .125, .098, -.022), (1.485, .174, .112, -.02), (1.42, .19, .128, -.014), (1.28, .188, .137, -.008), (1.12, .194, .14, -.004), (1.02, .199, .142, -.002), (.985, .186, .13, 0), (.955, .18, .126, 0)], 2.2)
    d += .010 * np.exp(-((y - 1.045) / .06) ** 2) * ridge(Q[:, 0] * 46 + Q[:, 2] * 30 + 2 * np.sin(y * 30)) + .006 * np.exp(-((y - 1.27) / .1) ** 2) * ridge(y * 34 + Q[:, 0] * 22)
    d = smin(d, cone(Q, A(.045, 1.532, -.022), A(.176, 1.482, -.015), .040, .050), .03); return smin(d, sleeve(P), .05)
def opening(P): return np.abs(P[:, 0] - .006) - np.interp(P[:, 1], [.95, 1.1, 1.35, 1.5], [.058, .05, .062, .085])
def coat_open(P): return smax(coat(P), -np.maximum(opening(P), np.where(P[:, 1] > 1.47, .0, .03) - P[:, 2]), .008)
def hem(P): d = loft(P, [(1.002, .19, .134, 0), (.945, .181, .127, 0)], 2.2); return np.maximum(d - .004 - .0022 * np.sin(np.arctan2(P[:, 2], P[:, 0]) * 74), -np.maximum(opening(P), .03 - P[:, 2]))
def cuffs(P):
    Q = half(P); a, b = EL + (WR - EL) * .80, EL + (WR - EL) * 1.0; w = unit(WR - EL); q = Q - a - ((Q - a) @ w)[:, None] * w
    return np.maximum(cone(Q, a, b, .047, .0395) + .0015 * np.sin(np.arctan2(q[:, 2], q[:, 0] + q[:, 1]) * 26), (Q - b) @ w - .004)
def shirt(P):
    y = P[:, 1]; low = np.where((np.abs(P[:, 0] - .006) < .060) & (P[:, 2] > 0), .925, .968); d = loft(P, [(1.56, .07, .07, -.02), (1.46, .15, .106, -.012), (1.25, .16, .119, -.006), (1.05, .164, .121, 0), (.9, .182, .134, .0), (.78, .186, .138, .004)], 2.2)
    return np.maximum(d + .006 * ridge(P[:, 0] * 36 + y * 9) * np.exp(-((y - .93) / .12) ** 2), low - y)
def leg(P):
    Q = half(P); t = Q[:, 1]; a = np.arctan2(Q[:, 2], Q[:, 0] - .11)
    d = cone(Q, HIP + A(.006, .02, 0), KN + A(.01, 0, 0), .094, .072); s = cone(Q, KN + A(.01, 0, 0), A(.126, .225, -.012), .072, .069); d = smin(d, s, .03); d = smin(d, cone(Q, A(.126, .22, -.012), A(.123, .165, -.015), .071, .056), .025)
    d = np.maximum(d, .15 - t)
    d += .0065 * np.exp(-((t - .5) / .06) ** 2) * ridge(t * 52 + 2.8 * np.sin(a + .6)) + .0095 * np.exp(-((t - .235) / .05) ** 2) * ridge(t * 66 + 2.9 * np.sin(a + 1) + .9 * np.sin(a * 3)) + .005 * np.exp(-((t - .86) / .06) ** 2) * ridge(t * 30 + a * 4)
    return d
def pants(P):
    Q = half(P); d = loft(Q, [(1.03, .158, .112, 0), (.97, .168, .122, -.002), (.88, .186, .13, -.004), (.84, .15, .11, -.004)], 2.2); return smin(d, leg(P), .025)
def pocket(P):
    Q = half(P); R = Q - A(.205, .665, .005); d = box(R @ rot((0, 0, 1), 3), (0, 0, 0), (.024, .078, .066), .012); f = box(R @ rot((0, 0, 1), 3), (.004, .062, 0), (.026, .024, .071), .007); return np.minimum(d, f)
FOOT = lambda Q: (Q - A(.122, 0, 0)) @ rot((0, 1, 0), 7)
def boot(P):
    R = FOOT(half(P)); d = cone(R, A(0, .262, -.022), A(0, .10, -.022), .0665, .058); d = smin(d, chain(R, [A(0, .082, -.03), A(0, .074, .06), A(0, .062, .118)], (.054, .052, .047), .02), .03)
    d = np.maximum(d, np.maximum(.03 - R[:, 1], R[:, 1] - .268)); t = R[:, 1]
    return d + .004 * np.exp(-((t - .14) / .03) ** 2) * ridge(t * 130 + R[:, 2] * 40)
def sole(P):
    R = FOOT(half(P)); x, y, z = R.T; w = np.interp(z, [-.1, -.06, 0, .07, .13, .175], [.036, .052, .048, .058, .054, .03]); d = np.maximum(np.maximum(np.abs(x) - w, np.maximum(-.094 - z, z - .178)), np.maximum(-y, y - (.042 + .012 * np.clip((z - .1) / .08, 0, 1))))
    tread = np.maximum(np.abs((z / .028) % 1 - .5) * .028 - .0052, y - .014); return smax(d, -tread, .002) * .8
def toecap(P): R = FOOT(half(P)); return np.maximum(boot(P) - .0045, .098 - R[:, 2] - .25 * (R[:, 1] - .04))
def laces(P):
    R = FOOT(half(P)); d = None
    for i in range(6):
        y = .108 + i * .026; z = np.interp(y, [.1, .13, .17, .26], [.075, .05, .042, .044]) - .001
        for s in (1, -1): c = cone(R, A(-.026 * s, y, z - .006), A(.026 * s, y + .02, z - .004), .0036, .0036); d = c if d is None else np.minimum(d, c)
    return d
def band(field, off, n, c, w, thick=.005): n = unit(n); return lambda P: np.maximum(field(P) - off - thick, np.abs(P @ n - c) - w)
def limb(field, a, b, t, w, thick=.005, side=0):
    n = unit(b - a); c = float((a + (b - a) * t) @ n)
    def f(P):
        d = np.maximum(field(P) - thick, np.abs(half(P) @ n - c) - w); return np.maximum(d, -P[:, 0] * side) if side else d
    return f
def union(*f): return lambda P: np.minimum.reduce([g(P) for g in f])

FACE_NOSE = [None, None]
def skull(P, nose=True):
    Q = half(P); d = ball(Q, (0, 1.745, -.008), (.0765, .094, .094)); j = chain(Q, [A(.030, 1.674, .010), A(.010, 1.630, .050)], (.0385, .0190), .01); d = smin(d, j, .035)
    d = smin(d, ball(Q, (0, 1.667, .029), (.043, .043, .049)), .02); d = smax(d, -ball(Q, (.031, 1.7225, .112), (.024, .013, .024)), .016); d = smin(d, cone(Q, FACE_NOSE[0], FACE_NOSE[1], .0045, .0045), .012) if nose else d
    ear = ball((Q - A(.077, 1.712, -.008)) @ rot((0, 1, 0), 28), (0, 0, 0), (.0075, .029, .018)); d = smin(d, ear, .005); return d
def front(x, y):
    a, b = 0.0, .14
    for _ in range(24):
        m = (a + b) / 2; inside = skull(np.array([[x, y, m]], np.float32), False)[0] < 0; a, b = (m, b) if inside else (a, m)
    return a
def on(x, y, lift=0.0): return A(x, y, front(x, y) + lift)
def neck(P): return cone(P, A(0, 1.5, -.02), A(0, 1.655, -.012), .054, .05)
grin = lambda P: (np.abs(P[:, 0]) / .0355) ** 2.4 + (np.abs(P[:, 1] - 1.6425 - 5.0 * P[:, 0] ** 2) / .0140) ** 2.4
EDGE = np.linspace(0, .09, 91); RISE = np.interp(np.abs(np.linspace(-.02, .11, 131)), [0, .012, .03, .05, .068, .082], [1.7215, 1.7135, 1.7005, 1.7060, 1.7250, 1.736]); RISE = np.convolve(RISE, np.hanning(15) / np.hanning(15).sum(), 'same')[20:111]
TOP = lambda x: np.interp(x, EDGE, RISE)
def shell(P):
    Q = half(P); x, y, z = Q.T; s = skull(Q, False); return np.maximum(np.maximum(s - .0032, -(s + .0045)), np.maximum(y - TOP(x), .004 - z + .30 * np.maximum(1.67 - y, 0)))
FACE_NOSE[:] = [on(0, 1.734, -.0015), on(0, 1.712, -.0005)]
NOSE_Y = np.linspace(1.676, 1.724, 25); NOSE_Z = np.array([front(0, y) for y in NOSE_Y]) + np.interp(NOSE_Y, [1.676, 1.6885, 1.695, 1.708, 1.7205, 1.724], [.0120, .0118, .0112, .0082, .0048, .0036])
CHEEK = spline([on(.0150, 1.6990, .0010), on(.0300, 1.6965, .0016), on(.0450, 1.7005, .0016), on(.0580, 1.7100, .0004)], (.0010, .0032, .0034, .0008), 6)
FOLD = spline([on(.0125, 1.6930, .0036), on(.0215, 1.6850, .0036), on(.0350, 1.6735, .0036), on(.0440, 1.6620, .0038), on(.0475, 1.6500, .0042)], (.0005, .0016, .0020, .0016, .0003), 8)
def mask(P):
    Q = half(P); d = shell(P); x, y, z = Q.T; base = skull(Q, False); d = smin(d, chain(Q, *CHEEK, .002), .0060)
    top = np.interp(y, NOSE_Y, NOSE_Z); wall = np.interp(y, [1.688, 1.697, 1.710, 1.7215], [.90, 1.05, 1.15, .90]); nose = np.maximum.reduce([(z - top + wall * np.sqrt(x * x + 2.2e-6)) * .70, (1.6868 - y + .30 * (top - z)) * .95, y - TOP(x) - .0004]); d = smin(d, np.maximum(nose, .055 - z), .0042)
    d = smin(d, ball(Q, on(.0098, 1.6902, .0022), (.0042, .0036, .0046)), .0036)
    d = smax(d, -chain(Q, *FOLD, .001), .0026); g = grin(Q) ** .5; d = smin(d, np.hypot((g - 1.13) * .0140, base - .0036) - .0020, .0018)
    return smax(d, -np.maximum((g - 1) * .013, .04 - z), .0010)
def maw(P): Q = half(P); return np.maximum(np.abs(skull(Q) - .0018) - .0016, (grin(Q) ** .5 - 1.35) * .012)
def gild(P):
    Q = half(P); x, y, z = Q.T; return np.maximum(np.maximum(shell(P + A(0, -.0002, 0)) - .0016, -z), np.abs(y - TOP(x) + .0012) * .8 - .0015)
def teeth(P):
    Q = half(P); d = None
    for row, y0 in ((0, 1.6490), (1, 1.6352)):
        for i in range(5):
            x = .0034 + i * .0067; y = y0 + 5.0 * x * x; z = front(x, y) + .0030; h = .85 * (.0080, .0079, .0084, .0076, .0066)[i] if not row else .85 * (.0070, .0070, .0070, .0066, .0058)[i]; R = (Q - A(x, y, z)) @ rot((0, 1, 0), 34 * x / .031); w = R[:, 1] / h * (1 if row else -1)
            R[:, 0] *= 1 + .08 * np.clip(-w, -1, 1); c = box(R, (0, 0, 0), (.0033, h, .0032), .0016); d = c if d is None else np.minimum(d, c)
    return d
TUSK = spline([on(.0298, 1.6365, .0010), on(.0338, 1.6435, .0060), on(.0360, 1.6540, .0075), on(.0358, 1.6650, .0062)], (.0036, .0035, .0024, .0004), 6); FANG = spline([on(.0168, 1.6580, .0040), on(.0176, 1.6480, .0072), on(.0178, 1.6380, .0066)], (.0034, .0029, .0004), 6)
def tusks(P):
    Q = half(P); return np.minimum(chain(Q, *TUSK, .002), chain(Q, *FANG, .002))

def veil(P):
    x, y, z = P.T; d = ball(P, (0, 1.750, -.016), (.0985, .112, .110)); d = smin(d, cone(P, A(0, 1.700, -.020), A(0, 1.470, -.022), .091, .092), .03)
    a = np.arctan2(x, z + .03); return d + .0032 * ridge(np.abs(a) * 5 + y * 20 + 1.2 * np.sin(y * 30)) * np.clip((1.78 - y) / .12, .1, 1) * np.clip((np.abs(a) - .9) / .5, 0, 1) - .001
def seam(P): return np.maximum(np.maximum(veil(P) - .0050, -(veil(P) + .008)), np.maximum(np.abs(P[:, 1] - 1.531 - .16 * P[:, 2] - .10 * np.abs(P[:, 0])) - .0085, -throat(P)))
def gape(P): x, y, z = P.T; return np.hypot(x / (.071 - .007 * np.clip((y - 1.74) / .08, 0, 1)), (y - 1.700) / np.where(y > 1.7, .122, .155)) - 1
def throat(P): x, y, z = P.T; return np.maximum(np.maximum(np.abs(x - .003) - np.interp(y, [1.44, 1.50, 1.545, 1.60, 1.64], [.070, .078, .072, .058, .050]), y - 1.66), .004 - z)
def mouth(P): x, y, z = P.T; return smin(gape(P) * .085, np.maximum(np.abs(x) - np.interp(y, [1.44, 1.50, 1.545, 1.60, 1.64], [.070, .078, .072, .058, .050]), y - 1.66), .012)
def hood(P): d = veil(P); return np.maximum(np.maximum(np.maximum(d, -(d + .013)), -np.maximum(mouth(P), -.02 - P[:, 2])), 1.462 - P[:, 1])
def hoodrim(P): d = veil(P); return np.maximum(np.maximum(np.maximum(d - .0035, -(d + .015)), np.abs(mouth(P) - .0030) - .0062), np.maximum(-.012 - P[:, 2], 1.49 - P[:, 1]))
def strings(P):
    d = None
    for s, l in ((1, 0), (-1, -.035)): p, q = spline([A(s * .080, 1.552, .040), A(s * .082, 1.505, .088), A(s * .074, 1.43, .124), A(s * .071, 1.352 + l, .141)], (.0036,) * 4, 4); c = chain(P, p, q, .001); d = c if d is None else np.minimum(d, c)
    return d
def tips(P): return np.minimum(cone(P, A(.071, 1.356, .141), A(.0715, 1.322, .1415), .0055, .0062), cone(P, A(-.071, 1.321, .141), A(-.0715, 1.287, .1415), .0055, .0062))

def hair(P): return np.maximum(ball(P, (0, 1.752, -.016), (.0820, .0875, .0935)), 1.780 - P[:, 1] + .30 * np.maximum(P[:, 2], 0) - .8 * np.maximum(-P[:, 2], 0))
def blades():
    rng = np.random.default_rng(23); V, N, F, T = [], [], [], []; ident = [0]
    def blade(root, tip, w, lift, curl=0.0, steps=9):
        c = A(*tip); lim = .064 if c[1] < 1.80 else .056; c[0] = np.clip(c[0], -lim, lim); curl = float(np.clip(c[0] + curl, -lim - .004, lim + .004) - c[0]); a = A(*root); out = unit(a - A(0, 1.752, -.016)); b = (a + c) / 2 + out * lift + A(0, .004, .004); base = len(V); ident[0] += 1
        for i in range(steps + 1):
            t = i / steps; p = (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c + A(curl * t ** 3, 0, 0); g = unit(2 * (1 - t) * (b - a) + 2 * t * (c - b) + A(3 * curl * t * t, 0, 0)); face = unit(p - A(0, 1.742, -.020)); side = unit(np.cross(g, face)); n = np.cross(side, g)
            k = w * (.62 + 1.05 * t - .55 * t * t) * (1 - t ** 2.6) + .00012; ao = min(1, .30 + .95 * t)
            for u, h, m in ((-1, 0, -side * .75 + n * .65), (0, .36, n), (1, 0, side * .75 + n * .65), (0, -.22, -n)): V.append(p + side * u * k + n * h * k); N.append(unit(m)); T.append((ident[0] + ao * .9, u))
        for i in range(steps):
            for j in range(4): q = base + i * 4; e = [q + j, q + (j + 1) % 4, q + 4 + (j + 1) % 4, q + 4 + j]; F.extend(([e[0], e[1], e[2]], [e[0], e[2], e[3]]))
    j = lambda v: rng.uniform(-v, v)
    for i in range(20): x = -.062 + .124 * i / 19; blade((x * .92 + j(.002), 1.806 - 3.2 * x * x + j(.003), .058 - 4.4 * x * x), (x * 1.12 + .007 + j(.007), 1.755 - 1.4 * abs(x) ** 1.4 + j(.012), .1005 - 5.2 * x * x), .0062 + j(.0016), .011, j(.012))
    for i in range(16): x = -.056 + .112 * i / 15; blade((x * .82 + j(.003), 1.813 - 3.0 * x * x, .050 - 4.0 * x * x), (x * 1.30 + .008 + j(.009), 1.768 - 1.5 * abs(x) ** 1.4 + j(.013), .112 - 5.2 * x * x), .0066 + j(.0018), .018, j(.016))
    for i in range(12): x = -.046 + .092 * i / 11; blade((x * .75 + j(.003), 1.819 - 3.0 * x * x, .040 - 3.4 * x * x), (x * 1.55 + .006 + j(.011), 1.786 - 1.6 * abs(x) ** 1.4 + j(.012), .114 - 5.4 * x * x), .0064 + j(.0018), .016, j(.018))
    for s in (1, -1):
        for i in range(7): y = 1.790 - .008 * i; blade((s * .070, y, .040 - .002 * i), (s * (.077 + rng.uniform(0, .006)), y - .036 + j(.006), .062 - .003 * i + j(.004)), .0052, .004)
    F = np.array(F); V = np.array(V, np.float32); N = np.array(N, np.float32); tri = V[F]; bad = np.einsum('ij,ij->i', np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), N[F].sum(1)) < 0; F[bad] = F[bad][:, ::-1]
    return V, N, F, np.array(T, np.float32)

def buckle(c, n, s=.017): n = unit(n); u = unit(np.cross((0, 1, 0), n)); v = np.cross(n, u); R = np.stack([u, v, n], 1).astype(np.float32); return lambda P: np.maximum(box((P - A(*c)) @ R, (0, 0, 0), (s, s * .8, .006), .003), -box((P - A(*c)) @ R, (0, 0, 0), (s * .62, s * .42, .02), .002))
fold_plane = unit((.62, .78, 0))
def coat_worn(P):
    Q = half(P); x, y, z = Q.T; side = np.sign(P[:, 0]); fade = np.clip((np.abs(P[:, 0] - .006) - .06) / .05, 0, 1); el = np.exp(-(((Q - EL) ** 2).sum(1)) / .012); pit = np.exp(-(((Q - A(.19, 1.38, 0)) ** 2).sum(1)) / .010); low = np.exp(-((y - 1.05) / .06) ** 2) * (x < .23)
    return coat_open(P) - fade * ((.0024 + .0050 * el + .0055 * pit + .0050 * low) * rumple(x + .2 * side, y, z, 31) + .0014 * rumple(z, y, x, 70))
def rumple(x, y, z, k): u = x * k + 1.7 * np.sin(y * k * .55 + z * k * .4) + 1.1 * np.sin(z * k * .9 - x * k * .3 + 2); v = y * k * .55 + 1.5 * np.sin(x * k * .6 + 1.3) + 1.2 * np.sin(z * k * .7); return (1 - np.abs(np.sin(u * .5 + v))) ** 2.2 - .28
def pants_worn(P):
    Q = half(P); x, y, z = Q.T; side = np.sign(P[:, 0]); near = lambda c, w: np.exp(-((y - c) / w) ** 2); amp = .0022 + .0055 * near(.50, .10) + .0060 * near(.24, .09) + .0050 * near(.86, .07); return pants(P) - amp * rumple(x + .31 * side, y, z, 34) - .0016 * rumple(z, y * .8, x, 74)
def zipper(P): y = P[:, 1]; d = np.maximum(np.maximum(np.abs(coat(P) - .0005) - .0042, np.abs(opening(P) - .0005) - .0038), np.maximum(np.abs((y / .0105) % 1 - .5) * .0105 - .0034, .02 - P[:, 2])); return np.maximum(d, np.maximum(y - 1.475, .965 - y))
def ziptape(P): return np.maximum(np.maximum(np.abs(coat(P)) - .0032, np.abs(opening(P) - .006) - .0062), np.maximum(np.maximum(P[:, 1] - 1.49, .955 - P[:, 1]), .02 - P[:, 2]))
def plate(field, cx, cy, w, h, t, tilt=0):
    c, s = np.cos(tilt), np.sin(tilt)
    def f(P): u, v = P[:, 0] - cx, P[:, 1] - cy; u, v = c * u + s * v, c * v - s * u; q = np.maximum(np.abs(u) - w, np.abs(v) - h); return np.maximum(np.maximum(field(P) - t, -(field(P) + .004)), np.maximum(q, .0 - P[:, 2]))
    return f
def loop():
    out = []
    for i in range(27): a = (i / 26 - .5) * 2; out.append(A(a * .118 * (1 - .25 * a * a) * (1 + .1 * a * a), 1.305 + .205 * abs(a) ** 2.1, .152 - .052 * abs(a) ** 2.6))
    return out
JUZU = loop(); w_ = unit(WR - EL); s_ = unit(np.cross(w_, (0, 0, 1))); f_ = np.cross(s_, w_); WRIST = [EL + (WR - EL) * .905 + (s_ * np.cos(a) + f_ * np.sin(a)) * .0535 for a in np.arange(17) / 17 * 2 * np.pi]
def chainmail(P):
    d = None; n = 19
    for i in range(n):
        t = i / (n - 1); u = t * 2 - 1; at = lambda t: A(-.055 - .135 * t, .885 - .135 * (1 - (2 * t - 1) ** 2), .147 - .085 * t ** 2.2 + .02 * (1 - (2 * t - 1) ** 2)); c = at(t); g = unit(at(min(1, t + .02)) - at(max(0, t - .02))); m = unit(np.cross(g, (0, 0, 1) if i % 2 else unit((.1, .9, .5)))); q = P - c; l = q @ g; h = q @ m; o = np.sqrt(np.maximum((q * q).sum(1) - l * l - h * h, 0)); e = np.sqrt((np.hypot(np.maximum(np.abs(l) - .0042, 0), o) - .0052) ** 2 + h * h) - .0019; d = e if d is None else np.minimum(d, e)
    return d
def pull(P): return union(cone_part(A(.066, 1.10, .150), A(.069, 1.055, .155), .0036, .0055), cone_part(A(.004, .892, .152), A(.004, .86, .156), .003, .003))(P)
def cone_part(a, b, r0, r1): return lambda P: cone(P, a, b, r0, r1)
PARTS = [
    ('coat', 'black', coat_worn, ((-.5, .94, -.2), (.5, 1.58, .18)), .0068, 'torso'),
    ('hem', 'rib', hem, ((-.21, .93, -.15), (.21, 1.01, .15)), .0045, 'torso'),
    ('cuffs', 'rib', cuffs, ((-.58, 1.0, -.07), (.58, 1.17, .07)), .0045, 'arms'),
    ('shirt', 'bone', shirt, ((-.21, .77, -.16), (.21, 1.56, .16)), .0068, 'torso'),
    ('hood', 'hood', hood, ((-.2, 1.45, -.25), (.2, 1.9, .13)), .004, 'hood'),
    ('seam', 'rib', seam, ((-.13, 1.49, -.15), (.13, 1.57, .10)), .0028, 'hood'),
    ('hoodrim', 'rib', hoodrim, ((-.15, 1.47, -.03), (.15, 1.86, .14)), .0027, 'hood'),
    ('strings', 'accent', strings, ((-.1, 1.29, .02), (.1, 1.59, .16)), .0028, 'cords'),
    ('stringtips', 'gold', tips, ((-.09, 1.27, .125), (.09, 1.37, .155)), .0026, 'cords'),
    ('pants', 'cargo', pants_worn, ((-.26, .14, -.15), (.26, 1.04, .15)), .0068, 'legs'),
    ('pockets', 'black', pocket, ((-.26, .56, -.09), (.26, .77, .1)), .005, 'legs'),
    ('boots', 'leather', boot, ((-.22, .02, -.11), (.22, .28, .19)), .0048, 'feet'),
    ('soles', 'bone', sole, ((-.22, -.004, -.11), (.22, .062, .2)), .004, 'feet'),
    ('toecaps', 'black', toecap, ((-.22, .03, .05), (.22, .13, .19)), .004, 'feet'),
    ('laces', 'accent', laces, ((-.19, .09, -.03), (.19, .27, .11)), .003, 'feet'),
    ('stripes', 'accent', union(limb(sleeve, SH, EL, .44, .012), limb(sleeve, SH, EL, .60, .004), limb(sleeve, EL, WR, .50, .004), limb(sleeve, EL, WR, .63, .010)), ((-.55, 1.0, -.13), (.55, 1.5, .12)), .0045, 'arms'),
    ('harness', 'strap', union(lambda P: np.maximum(band(coat, 0, fold_plane, 1.045, .0145, .006)(P), np.abs(P[:, 0]) - .19), lambda P: np.maximum(band(coat, 0, (0, 1, 0), 1.175, .0125, .0055)(P), np.abs(P[:, 0]) - .23)), ((-.25, .94, -.2), (.25, 1.56, .18)), .0045, 'torso'),
    ('thighs', 'strap', union(limb(leg, HIP, KN, .47, .013, .006, -1), limb(leg, HIP, KN, .60, .009, .006, -1), limb(leg, KN, AN, .30, .010, .006, 1), limb(leg, KN, AN, .42, .010, .006, 1)), ((-.26, .3, -.15), (.26, .8, .15)), .0045, 'legs'),
    ('bootstraps', 'strap', union(band(boot, 0, (0, 1, 0), .232, .010, .006), band(boot, 0, (0, 1, 0), .118, .010, .006)), ((-.22, .09, -.12), (.22, .26, .13)), .004, 'feet'),
    ('belt', 'strap', lambda P: np.maximum(np.maximum(loft(P, [(.95, .178, .128, 0), (.87, .188, .136, 0)], 2.2) - .006, np.abs(P[:, 1] - .905 - .10 * P[:, 0]) - .015), -P[:, 1]), ((-.21, .86, -.16), (.21, .95, .16)), .0045, 'hips'),
    ('metal', 'metal', union(buckle((.0, .905, .143), (0, 0, 1), .022), buckle((.118, .886, .137), (.3, 0, 1), .014), buckle((-.108, 1.175, .124), (-.35, 0, 1), .017), buckle((.086, 1.272, .129), (.2, 0, 1), .017)), ((-.16, .86, .1), (.16, 1.3, .17)), .003, 'torso'),
    ('head', 'face', skull, ((-.1, 1.58, -.12), (.1, 1.86, .12)), .0036, 'head'),
    ('neck', 'skin', neck, ((-.07, 1.48, -.09), (.07, 1.68, .06)), .006, 'neck'),
    ('mask', 'mask', mask, ((-.1, 1.565, -.045), (.1, 1.755, .145)), .0014, 'head'),
    ('gild', 'leather', gild, ((-.1, 1.62, -.045), (.1, 1.755, .13)), .0017, 'head'),
    ('maw', 'ink', maw, ((-.07, 1.6, .02), (.07, 1.69, .12)), .0024, 'head'),
    ('teeth', 'tooth', teeth, ((-.05, 1.615, .055), (.05, 1.675, .105)), .0016, 'head'),
    ('tusks', 'tooth', tusks, ((-.075, 1.615, .05), (.075, 1.71, .11)), .0021, 'head'),
    ('hair', 'hair', hair, ((-.1, 1.75, -.12), (.1, 1.86, .1)), .003, 'head'),
    ('zipper', 'gold', zipper, ((-.12, .95, .02), (.13, 1.5, .17)), .0021, 'torso'),
    ('ziptape', 'rib', ziptape, ((-.12, .94, .02), (.13, 1.5, .17)), .0034, 'torso'),
    ('plates', 'strap', union(plate(coat, .132, 1.345, .042, .046, .0062), plate(coat, .132, 1.383, .046, .013, .0105), plate(coat, -.128, 1.10, .040, .032, .0062, .25)), ((-.2, 1.04, 0), (.2, 1.41, .17)), .0042, 'torso'),
    ('chain', 'metal', chainmail, ((-.21, .73, .04), (-.04, .91, .185)), .00175, 'hang'),
    ('pulls', 'gold', pull, ((-.01, .85, .13), (.08, 1.11, .17)), .0022, 'torso'),
]
GROUPS = {'torso': ['hips', 'spine', 'chest', 'clavL', 'clavR', 'armL', 'armR', 'foreL', 'foreR'], 'arms': ['armL', 'armR', 'foreL', 'foreR'], 'neck': ['chest', 'neck'], 'head': ['head'], 'legs': ['hips', 'thighL', 'thighR', 'shinL', 'shinR'], 'feet': ['shinL', 'shinR', 'footL', 'footR', 'toeL', 'toeR'],
          'hips': ['hips'], 'hang': ['hips'], **{c: [f'{c}{i}' for i in range(len(pts) - 1)] for c, (up, pts) in CHAINS.items() if c[:4] != 'tail'}, 'cords': [f'cord{s}{i}' for s in 'LR' for i in range(3)], 'hood': ['chest', 'neck', 'head']}

def grad(f, P, e=4e-4):
    g = np.stack([f(P + np.eye(3, dtype=np.float32)[i] * e) - f(P - np.eye(3, dtype=np.float32)[i] * e) for i in range(3)], -1); return g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-9)
def surface(f, lo, hi, h):
    lo, hi = np.array(lo, np.float32), np.array(hi, np.float32); n = np.ceil((hi - lo) / h).astype(int); ax = [lo[i] + h * np.arange(n[i] + 1, dtype=np.float32) for i in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3).astype(np.float32); D = np.concatenate([f(c) for c in np.array_split(G, max(1, len(G) // 400000))]).reshape(n + 1); I = D < 0
    for a in range(3):
        for end in (0, -1): e = [slice(None)] * 3; e[a] = end; D[tuple(e)] = np.maximum(D[tuple(e)], h * .5)
    I = D < 0
    cut = [slice(None, -1), slice(1, None)]; count = sum(I[i, j, k].astype(np.int8) for i in cut for j in cut for k in cut); live = (count > 0) & (count < 8); idx = -np.ones(live.shape, int); idx[live] = np.arange(live.sum()); S = np.zeros((live.sum(), 3)); N = np.zeros(live.sum()); C = np.argwhere(live)
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3
        for db in (0, 1):
            for dc in (0, 1):
                p = C.copy(); p[:, b] += db; p[:, c] += dc; q = p.copy(); q[:, a] += 1; u, v = D[tuple(p.T)], D[tuple(q.T)]; m = (u < 0) != (v < 0); t = np.where(m, u / np.where(u == v, 1, u - v), 0); x = p.astype(float); x[:, a] += t; S[m] += x[m]; N[m] += 1
    P = (lo + h * (S / np.maximum(N, 1)[:, None])).astype(np.float32)
    F = []
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3; m = np.moveaxis(I, a, 0); e = np.argwhere(m[:-1] != m[1:]); other = [x for x in range(3) if x != a]; g = np.zeros_like(e); g[:, a] = e[:, 0]; g[:, other[0]] = e[:, 1]; g[:, other[1]] = e[:, 2]
        g = g[(g[:, b] > 0) & (g[:, c] > 0) & (g[:, b] < n[b]) & (g[:, c] < n[c])]
        def at(db, dc): q = g.copy(); q[:, b] -= db; q[:, c] -= dc; return idx[tuple(q.T)]
        quad = np.stack([at(1, 1), at(0, 1), at(0, 0), at(1, 0)], 1); inside = I[tuple(g.T)]; quad[~inside] = quad[~inside][:, ::-1]; F.append(quad)
    F = np.concatenate(F); F = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]); N = grad(f, P); tri = P[F]
    if np.median(np.einsum('ij,ij->i', np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), N[F[:, 0]])) < 0: F = F[:, ::-1]
    return P, N.astype(np.float32), F

def everything(P):
    d = np.full(len(P), .2, np.float32)
    for name, look, f, (lo, hi), h, group in PARTS:
        m = np.all((P > A(*lo)) & (P < A(*hi)), 1)
        if m.any(): d[m] = np.minimum(d[m], f(P[m]))
    return d
def tone(f, P, N):
    ao = sum(w * np.clip(everything(P + N * t) / t, 0, 1) for t, w in ((.010, .30), (.026, .34), (.062, .36))); a = np.cross(N, A(.31, .9, .29)); a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-6); b = np.cross(N, a); base = f(P)
    bend = sum(np.clip((f(P + v * e) + f(P - v * e) - 2 * base) / (2 * e), -1, 1) for v in (a, b) for e in (.0035,)); return np.stack([ao, np.clip(bend, -1, 1)], 1).astype(np.float32)
def weights(P, group):
    names = GROUPS[group]; D = []
    for n in names:
        a, b = A(*BONES[ID[n]][2]), A(*END[n]); d = cone(P, a, b, 0, 0); wrong = (n[-1] in 'LR' and n not in ('hips',)) and n[:-1] in ('clav', 'arm', 'fore', 'thigh', 'shin', 'foot', 'toe', 'tailL', 'tailR')
        if n[:4] == 'tail': d = d + np.maximum(-P[:, 0] * (1 if n[4] == 'L' else -1), 0) * 6
        if wrong: d = d + np.maximum(-P[:, 0] * (1 if n[-1] == 'L' else -1), 0) * (6 if n[:-1] not in ('thigh', 'clav') else 1.2)
        if n in ('hips', 'spine', 'chest') and group == 'torso': d = np.maximum(d - .09, 0)
        if n[:-1] in ('arm',) and group == 'torso': d = np.maximum(d - .045, 0) + .0
        D.append(d)
    D = np.stack(D, 1); W = np.exp(-(D - D.min(1, keepdims=True)) / (.02 if group not in ('tails',) else .03)); o = np.argsort(-W, 1)[:, :4]; V = np.take_along_axis(W, o, 1); J = np.array([ID[n] for n in names])[o]
    if o.shape[1] < 4: pad = 4 - o.shape[1]; J = np.pad(J, ((0, 0), (0, pad))); V = np.pad(V, ((0, 0), (0, pad)))
    return J.astype(np.uint8), (V / V.sum(1, keepdims=True)).astype(np.float32)

def arm(made, tones):
    side = A(-1, 1, 1); wrist, elbow, top = WR * side, EL * side, SH * side; z = unit(elbow - wrist); x = unit(np.cross(A(-.79, .6, .12), z)); M = np.stack([x, np.cross(z, x), z], 1); out = []
    for name, look, P, N, F, *_ in made:
        if name not in ('coat', 'cuffs', 'stripes'): continue
        near = (P[:, 0] < 0) & (np.minimum(cone(P, wrist, elbow, 0, 0), cone(P, elbow, top, 0, 0)) < .092) & (along(P, elbow, top) < .72); F = F[near[F].all(1)]; use = np.unique(F); at = np.zeros(len(P), int); at[use] = np.arange(len(use))
        out.append((name, look, (((P[use] - wrist) @ M) / 1.08).astype(np.float32), (N[use] @ M).astype(np.float32), at[F], P[use], tones[name][use]))
    return out

if __name__ == '__main__':
    from concurrent.futures import ThreadPoolExecutor
    coarse = float(sys.argv[1]) if len(sys.argv) > 1 else 1.0
    def make(p):
        name, look, f, (lo, hi), h, group = p; P, N, F = surface(f, lo, hi, h * coarse); print(name, len(F), flush=True); return (*p[:2], P, N, F, *weights(P, group))
    t = time.time()
    with ThreadPoolExecutor(3) as pool: made = list(pool.map(make, PARTS))
    keep = {'mask': .5, 'gild': .5, 'teeth': .35, 'tusks': .4, 'head': .3, 'hair': .42, 'chain': .3, 'ofudaA': .3, 'ofudaB': .3, 'ofudaC': .3, 'zipper': .45, 'hood': .35, 'juzu': .3, 'hem': .4, 'cuffs': .5, 'metal': .3, 'laces': .35, 'soles': .25, 'coat': .3, 'pants': .3}
    import os, subprocess, tempfile
    with tempfile.TemporaryDirectory() as tmp:
        src, out = os.path.join(tmp, 'a.npz'), os.path.join(tmp, 'b.npz'); np.savez(src, **{'P_' + m[0]: m[2] for m in made}, **{'F_' + m[0]: m[4] for m in made}, **{'R_' + m[0]: keep[m[0]] for m in made if m[0] in keep})
        log = subprocess.run([os.environ.get('BLENDER', r'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe'), '-b', '--factory-startup', '-P', 'tools/decimate.py', '--', src, out], check=True, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=90)
        if not os.path.exists(out): sys.exit(log.stdout.decode(errors='replace')[-1500:])
        small = dict(np.load(out))
    spec = {p[0]: p for p in PARTS}; done = []
    for m in made:
        name = m[0]; P, F = small['P_' + name], small['F_' + name]; L = P[F]; far = max(np.linalg.norm(L[:, i] - L[:, i - 1], axis=1).max() for i in range(3))
        done.append((*m[:2], P, grad(spec[name][2], P).astype(np.float32), F, *weights(P, spec[name][5])))
    made = done
    with ThreadPoolExecutor(3) as pool: tones = dict(zip([m[0] for m in made], pool.map(lambda m: tone(spec[m[0]][2], m[2], m[3]), made)))
    V, N, F, T = blades(); made.append(('locks', 'locks', V, N, F, *weights(V, 'head'))); tones['locks'] = T; spec['locks'] = (0, 0, 0, 0, 0, 'head')
    raw, views, acc, meshes, nodes = b'', [], [], [], []
    def put(a, kind, shape, **x):
        global raw
        b = a.tobytes(); b += b'\0' * (-len(b) % 4); views.append({'buffer': 0, 'byteOffset': len(raw), 'byteLength': len(b)}); raw += b; acc.append({'bufferView': len(views) - 1, 'componentType': kind, 'count': len(a), 'type': shape, **x}); return len(acc) - 1
    total = 0
    for name, look, P, N, F, J, W in made:
        total += len(F); at = {'POSITION': put(P, 5126, 'VEC3', min=P.min(0).tolist(), max=P.max(0).tolist()), 'NORMAL': put(N, 5126, 'VEC3'), '_JOINT': put(J, 5121, 'VEC4'), '_WEIGHT': put(W, 5126, 'VEC4'), '_TONE': put(tones[name], 5126, 'VEC2')}
        meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': put(F.astype(np.uint32).reshape(-1), 5125, 'SCALAR')}]}); nodes.append({'name': name, 'mesh': len(meshes) - 1, 'extras': {'look': look, 'group': spec[name][5]}}); print(f'{name:11}{len(P):7}{len(F):8}')
    doc = {'asset': {'version': '2.0', 'generator': 'tools/hero.py'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes))), 'extras': {'bones': [[n, p, [round(float(v), 5) for v in at]] for n, p, at in BONES], 'chains': {c: [up, [list(map(float, q)) for q in pts]] for c, (up, pts) in CHAINS.items()}}}], 'nodes': nodes, 'meshes': meshes, 'buffers': [{'byteLength': len(raw)}], 'bufferViews': views, 'accessors': acc}
    text = json.dumps(doc).encode(); text += b' ' * (-len(text) % 4); open('public/models/hero.glb', 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(raw)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(raw), b'BIN\0') + raw)
    raw, views, acc, meshes, nodes = b'', [], [], [], []
    for name, look, P, N, F, R, T in arm(made, tones):
        at = {'POSITION': put(P, 5126, 'VEC3', min=P.min(0).tolist(), max=P.max(0).tolist()), 'NORMAL': put(N, 5126, 'VEC3'), '_REST': put(R, 5126, 'VEC3'), '_TONE': put(T, 5126, 'VEC2')}; print('sleeve', name, len(F), P.min(0).round(3), P.max(0).round(3))
        meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': put(F.astype(np.uint32).reshape(-1), 5125, 'SCALAR')}]}); nodes.append({'name': name, 'mesh': len(meshes) - 1, 'extras': {'look': look}})
    doc = {'asset': doc['asset'], 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'buffers': [{'byteLength': len(raw)}], 'bufferViews': views, 'accessors': acc}
    text = json.dumps(doc).encode(); text += b' ' * (-len(text) % 4); open('public/models/sleeve.glb', 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(raw)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(raw), b'BIN\0') + raw)
    print(total, 'triangles', round(len(raw) / 1e6, 1), 'MB', round(time.time() - t, 1), 's')
