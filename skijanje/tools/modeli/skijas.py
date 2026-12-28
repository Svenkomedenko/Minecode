"""Skijaš 1,78 m: tijelo iz glatko spojenih implicitnih oblika, kostur, skije i štapovi u jednoj koži."""
from __future__ import annotations

import math

import numpy as np

from graditelj import TAG, Glb, Part, bake_ao, ball, box, cyl, join, loft, make, noise3, rot4, srgb, trans4, tube

# Mirni položaj: x > 0 je desno, naprijed je -Z, ishodište na snijegu između skija.
ARM = np.array([0.643, -0.766, 0.0])
SHOULDER = np.array([0.185, 1.465, 0.005])
ELBOW = SHOULDER + ARM * 0.285
WRIST = ELBOW + ARM * 0.255
GRIP = WRIST + ARM * 0.085
HIP, KNEE, ANKLE = np.array([0.095, 1.005, 0.0]), np.array([0.100, 0.565, -0.012]), np.array([0.105, 0.145, 0.03])
SIDE = {'pelvis': (0, 1.03, 0.0), 'spine': (0, 1.13, 0.005), 'chest': (0, 1.29, 0.01), 'neck': (0, 1.52, 0.012), 'head': (0, 1.62, 0.0)}
SOLE = 0.045
POLE_TIP = 1.13

BONES: list[tuple[str, str | None, np.ndarray]] = [(n, p, np.array(SIDE[n], float)) for n, p in
                                                   (('pelvis', None), ('spine', 'pelvis'), ('chest', 'spine'), ('neck', 'chest'), ('head', 'neck'))]
for _s, _k in (('L', -1.0), ('R', 1.0)):
    _m = np.array([_k, 1, 1])
    BONES += [(f'upperArm{_s}', 'chest', SHOULDER * _m), (f'foreArm{_s}', f'upperArm{_s}', ELBOW * _m), (f'hand{_s}', f'foreArm{_s}', WRIST * _m),
              (f'thigh{_s}', 'pelvis', HIP * _m), (f'shin{_s}', f'thigh{_s}', KNEE * _m), (f'foot{_s}', f'shin{_s}', ANKLE * _m)]
for _s, _k in (('L', -1.0), ('R', 1.0)):
    # Skija i štap su kosti u istoj koži: cijeli skijaš je jedan poziv crtanja.
    BONES += [(f'ski{_s}', f'foot{_s}', np.array([_k * ANKLE[0], 0.0, 0.0])), (f'pole{_s}', f'hand{_s}', GRIP * np.array([_k, 1, 1]))]
BONE = {b[0]: i for i, b in enumerate(BONES)}

# Alfa nosi oznaku područja koje igra boji; 1 su vlastite boje.
REGION = {'fixed': 1.0, 'jacket': 0.8, 'accent': 0.6, 'trousers': 0.4, 'helmet': 0.2}
JACKET, ACCENT, TROUSERS, HELMET = (np.array([1.0, 1.0, 1.0, REGION[k]]) for k in ('jacket', 'accent', 'trousers', 'helmet'))
BLACK = srgb('1b1d21')
SHELL = srgb('23262b')
GREY = srgb('5a6068')
METAL = srgb('a7adb3')
SKIN = srgb('d39a78')
LENS = srgb('c8641e')
LENS_TOP = srgb('5b2a6e')
BUFF = srgb('2f3a4c')


# ---------------------------------------------------------------- implicitni oblici (negativno je unutra)

def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def cap(P, a, b, ra, rb=None):
    rb = ra if rb is None else rb
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    t = np.clip((P - a) @ d / (d @ d), 0, 1)
    return np.linalg.norm(P - a - t[:, None] * d, axis=1) - (ra + (rb - ra) * t)


def ell(P, c, r):
    r = np.asarray(r, float)
    q = P - np.asarray(c, float)
    k0 = np.linalg.norm(q / r, axis=1)
    k1 = np.linalg.norm(q / (r * r), axis=1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def rbox(P, c, h, r):
    q = np.abs(P - np.asarray(c, float)) - (np.asarray(h, float) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r


def stack(P, rows, power=2.3):
    """Trup iz vodoravnih presjeka (y, pola širine, pola dubine, pomak z), zaobljen kao superelipsa."""
    r = np.array(sorted(rows))
    y = P[:, 1]
    w, d, c = (np.interp(y, r[:, 0], r[:, i]) for i in (1, 2, 3))
    e = (np.abs(P[:, 0] / w) ** power + np.abs((P[:, 2] - c) / d) ** power) ** (1 / power)
    return (e - 1) * np.minimum(w, d) * 0.9


def folds(P, a, b, at, width, amp, turns, seed):
    """Nabori tkanine poprijeko uda, najjači na mjestu pregiba."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    t = (P - a) @ d / np.linalg.norm(d)
    n = noise3(P, 9.0, seed) * 1.6
    return amp * np.sin(t * turns + n * 2.0) * np.exp(-((t - at) / width) ** 2)


def mesh(f, lo, hi, step, tris, color, crease=None, hardest=9) -> Part:
    from skimage.measure import marching_cubes
    import fast_simplification as fs
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    ax = [np.arange(lo[i], hi[i] + step, step) for i in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
    D = f(G.reshape(-1, 3)).reshape(G.shape[:3])
    V, F, _, _ = marching_cubes(D, 0.0, spacing=(step,) * 3, gradient_direction='ascent')
    V = V + lo
    if len(F) > tris:
        for agg in range(3, hardest + 1, 2):
            V, F = fs.simplify(V.astype(np.float32), F.astype(np.int32), target_count=int(tris), agg=agg)
            if len(F) < tris * 1.1:
                break
    V = V.astype(float)
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    if np.einsum('ij,ij->i', a, np.cross(b, c)).sum() < 0:
        F = F[:, ::-1]
    p = make(V, F, color, crease or 60)
    if crease is None:
        # Normala iz polja čuva nabore i zaobljenost i kad je mreža gruba.
        e = step * 0.75
        n = np.stack([f(V + np.eye(3)[i] * e) - f(V - np.eye(3)[i] * e) for i in range(3)], 1)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        cr = V[F]
        good = np.linalg.norm(np.cross(cr[:, 1] - cr[:, 0], cr[:, 2] - cr[:, 0]), axis=1) > 1e-10
        p = Part(p.T, n[F[good]], p.C)
        # Na oštrom rubu polje daje krivu stranu; tamo vrijedi normala plohe.
        fn = np.cross(p.T[:, 1] - p.T[:, 0], p.T[:, 2] - p.T[:, 0])
        fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
        bad = np.einsum('mij,mj->mi', p.N, fn) < 0.35
        p.N[bad] = np.repeat(fn[:, None], 3, 1)[bad]
    return p


def paint(p: Part, fields, color) -> Part:
    """Boji presjek polja (sva negativna) i pritom dijeli trokute točno po rubu: oštar rub boje i na gruboj mreži."""
    fields = fields if isinstance(fields, list) else [fields]
    for i, field in enumerate(fields):
        near = np.ones(len(p.T), bool)
        for g in fields[:i] + fields[i + 1:]:
            near &= (g(p.T.reshape(-1, 3)).reshape(-1, 3) < 0).any(1)
        p = _split(p, field, near)
    cen = p.T.mean(1)
    inside = np.all([g(cen) < 0 for g in fields], axis=0)
    C = p.C.copy()
    C[inside] = color
    return Part(p.T, p.N, C)


def _split(p: Part, field, near) -> Part:
    d = field(p.T.reshape(-1, 3)).reshape(-1, 3)
    d = np.where(np.abs(d) < 4e-4, 4e-4, d)
    T, N, C = [], [], []
    for t, n, c, s, use in zip(p.T, p.N, p.C, d, near):
        neg = s < 0
        if not use or neg.all() or not neg.any():
            T.append(t); N.append(n); C.append(c)
            continue
        i = int(np.flatnonzero(neg == (neg.sum() == 1))[0])
        j, l = (i + 1) % 3, (i + 2) % 3
        u, v = s[i] / (s[i] - s[j]), s[i] / (s[i] - s[l])
        for out, q in ((T, t), (N, n), (C, c)):
            a, b = q[i] * (1 - u) + q[j] * u, q[i] * (1 - v) + q[l] * v
            out += [np.stack([q[i], a, b]), np.stack([a, q[j], q[l]]), np.stack([a, q[l], b])]
    N = np.array(N)
    return Part(np.array(T), N / np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9), np.array(C))


def sym(P):
    return np.column_stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]])


# ---------------------------------------------------------------- dijelovi tijela

def jacket_field(P):
    Q = sym(P)
    body = stack(P, [(0.86, .212, .152, .004), (0.93, .206, .150, .004), (1.02, .186, .137, .006), (1.10, .172, .126, .008), (1.22, .182, .132, .006),
                     (1.34, .192, .140, .006), (1.43, .176, .126, .010), (1.49, .128, .100, .014), (1.54, .080, .080, .014), (1.60, .074, .078, .006)])
    body = body + 0.004 * np.sin(P[:, 1] * 62 + noise3(P, 6, 4) * 3) * np.exp(-((P[:, 1] - 1.07) / 0.10) ** 2)
    # Jakna uvijek prekriva hlače, pa ih u nijednom položaju ne probijaju.
    body = smin(body, np.maximum(trousers_field(P) - 0.032, 0.90 - P[:, 1]), 0.03)
    d = smin(body, cap(Q, (0.05, 1.492, 0.012), SHOULDER - [0.004, 0.012, 0], 0.064, 0.072), 0.08)
    arm = smin(cap(Q, SHOULDER - [0.004, 0.012, 0], ELBOW, 0.072, 0.062), cap(Q, ELBOW, WRIST - ARM * 0.01, 0.064, 0.049), 0.03)
    arm = arm + folds(Q, SHOULDER, WRIST, 0.285, 0.085, 0.0050, 95, 7) + folds(Q, SHOULDER, WRIST, 0.47, 0.05, 0.003, 120, 9)
    d = smin(d, arm, 0.045)
    # Donji rub jakne i kraj rukava ravno su odrezani.
    d = smax(d, 0.905 + 0.018 * np.cos(np.clip(P[:, 2], -.15, .15) * 12) - P[:, 1], 0.012)
    d = smax(d, (Q - (WRIST + ARM * 0.004)) @ ARM, 0.010)
    return smax(d, P[:, 1] - 1.592 - 0.10 * (P[:, 2] - 0.0), 0.012)


def jacket(tris, detail=2) -> Part:
    p = mesh(jacket_field, (-0.63, 0.88, -0.21), (0.63, 1.63, 0.21), 0.010 if detail else 0.016, tris, JACKET)
    if detail:
        # Svijetla ramena, crta patentnog zatvarača i traka na rukavu.
        p = paint(p, lambda P: 1.405 - 0.22 * np.abs(P[:, 0]) - 0.10 * np.abs(P[:, 2]) - P[:, 1] + 0.6 * np.maximum((sym(P) - SHOULDER) @ ARM - 0.045, 0), ACCENT)
    if detail > 1:
        p = paint(p, [lambda P: P[:, 0] - 0.006, lambda P: -P[:, 0] - 0.006, lambda P: P[:, 2]], BLACK)
        for k in (-1, 1):
            t = lambda P: (P * [k, 1, 1] - SHOULDER) @ ARM - 0.385
            p = paint(p, [lambda P: t(P) - 0.014, lambda P: -t(P) - 0.014, lambda P: 0.24 - k * P[:, 0]], ACCENT)
        p = paint(p, lambda P: P[:, 1] - 0.932, BLACK)
    return p


def trousers_field(P):
    Q = sym(P)
    d = stack(P, [(0.80, .19, .125, .006), (0.90, .190, .132, .006), (0.99, .180, .128, .008), (1.08, .165, .120, .008)])
    d = smax(d, 0.86 - P[:, 1], 0.05)
    d = smax(d, P[:, 1] - 1.02, 0.03)
    d = smin(d, ell(Q, (0.080, 0.945, 0.050), (0.090, 0.095, 0.092)), 0.04)
    hem = ANKLE + (KNEE - ANKLE) * 0.30
    leg = smin(cap(Q, HIP - [0, 0.03, 0], KNEE, 0.100, 0.076), cap(Q, KNEE, hem, 0.076, 0.082), 0.03)
    leg = smin(leg, ell(Q, KNEE + [0, 0.0, -0.022], (0.062, 0.085, 0.066)), 0.03)
    leg = leg + folds(Q, HIP, KNEE, 0.44, 0.09, 0.0050, 80, 3) + folds(Q, HIP, KNEE, 0.68, 0.07, 0.0050, 75, 5) + folds(Q, HIP, KNEE, 0.06, 0.07, 0.004, 70, 6)
    d = smin(d, leg, 0.035)
    d = d + 0.014 * step(0.86, 0.92, P[:, 1])
    return smax(d, hem[1] - P[:, 1], 0.010)


def trousers(tris, detail=2) -> Part:
    # Gruba mreža nema prostora za dva sloja pa hlače završavaju pod rubom jakne.
    f = trousers_field if detail > 1 else lambda P: np.maximum(trousers_field(P), P[:, 1] - 0.955)
    p = mesh(f, (-0.24, 0.24, -0.2), (0.24, 1.10, 0.2), 0.010 if detail else 0.014, tris, TROUSERS)
    if detail > 1:
        # Uska svijetla crta niz vanjski šav.
        for k in (-1, 1):
            p = paint(p, [lambda P: P[:, 2] - 0.022, lambda P: 0.004 - P[:, 2], lambda P: 0.135 - k * P[:, 0]], ACCENT)
    return p


def boot(tris, detail=2) -> Part:
    """Desna pancerica s kopčama; lijeva je zrcalna."""
    x = ANKLE[0]
    top = ANKLE + (KNEE - ANKLE) * 0.44
    if detail < 2:
        ends = ((-0.18, 0.085, 0.032), (-0.12, 0.125, 0.045), (0.0, 0.17, 0.048), (0.125, 0.17, 0.040)) if detail else ((-0.18, 0.09, 0.04), (0.13, 0.17, 0.04))
        foot = loft([[[x - w, SOLE, z], [x - w, y - 0.02, z], [x - w * 0.6, y, z], [x + w * 0.6, y, z], [x + w, y - 0.02, z], [x + w, SOLE, z]] for z, y, w in ends], SHELL, True, True, 35)
        return join(foot, tube([[x, 0.12, 0.03], top], [0.060, 0.070], SHELL, 7 if detail else 5, caps=False))

    def f(P):
        shell = smin(ell(P, (x, 0.100, -0.035), (0.050, 0.055, 0.135)), cap(P, (x, 0.115, 0.030), (x, 0.135, 0.030), 0.056), 0.05)
        shell = smin(shell, ell(P, (x, 0.092, -0.105), (0.047, 0.036, 0.062)), 0.03)
        cuff = cap(P, ANKLE + [0, 0.02, 0.0], top, 0.060, 0.070)
        cuff = smax(cuff, (P - top) @ ((KNEE - ANKLE) / np.linalg.norm(KNEE - ANKLE)), 0.008)
        d = smin(shell, cuff, 0.022)
        sole = rbox(P, (x, 0.060, -0.026), (0.034, 0.016, 0.158), 0.008)
        return smin(smax(d, 0.055 - P[:, 1], 0.006), sole, 0.012)
    p = mesh(f, (x - 0.09, 0.03, -0.21), (x + 0.09, 0.36, 0.14), 0.008 if detail > 1 else 0.014, tris, SHELL, None, 5)
    p = paint(p, lambda P: P[:, 1] - 0.064, GREY) if detail > 1 else p
    if detail > 1:
        out = [p]
        for y, z, w in ((0.124, -0.098, 0.018), (0.148, -0.056, 0.018)):
            out.append(box(0.055, 0.007, w, METAL, 0, (0, 0, 0)).rot(x=0.35, z=-0.5).move(x + 0.026, y + 0.012, z))
        axis = (KNEE - ANKLE) / np.linalg.norm(KNEE - ANKLE)
        for t in (0.095, 0.145):
            c = ANKLE + axis * t
            out.append(box(0.072, 0.016, 0.008, METAL, 0, (0, 0, -0.063 - t * 0.02)).rot(y=-0.5).move(*c))
        p = join(out)
    return p


# Šaka koja drži štap: d je smjer podlaktice, u prema palcu (vrh drške), n prema dlanu; ishodište na osi drške.
def fist_field(d, u, n, knuckle=1.0):
    P = np.column_stack([d, u, n])
    r = 0.0142
    f = smin(rbox(P, (-0.036, 0.0, -0.021), (0.046, 0.043, 0.017), 0.015), cap(P, (-0.095, 0, -0.006), (-0.045, 0, -0.018), 0.031, 0.030), 0.025)
    f = smin(f, cap(P, (-0.070, 0.024, 0.000), (-0.040, 0.036, 0.012), 0.022, 0.019), 0.02)
    for i, u0 in enumerate((0.033, 0.011, -0.011, -0.032)):
        k = 0.010 - 0.004 * abs(i - 1.2)
        a, b, c, e = (k, u0, -0.030), (0.036 + k * 0.4, u0, -0.004), (0.026, u0 * 0.97, 0.027), (-0.008, u0 * 0.95, 0.031)
        g = np.minimum(np.minimum(cap(P, a, b, r * 1.03 * knuckle, r), cap(P, b, c, r, r * 0.98)), cap(P, c, e, r * 0.98, r * 0.88))
        f = smin(f, g, 0.006)
    th = np.minimum(cap(P, (-0.044, 0.038, 0.010), (-0.012, 0.050, 0.026), 0.0175, 0.0155), cap(P, (-0.012, 0.050, 0.026), (0.016, 0.040, 0.034), 0.0155, 0.0135))
    return smin(f, th, 0.007)


PALM = np.array([-0.766, -0.643, 0.0])
THUMB = np.array([0.0, 0.0, -1.0])


def glove(tris, detail=2) -> Part:
    def f(P):
        q = P - GRIP
        d, u, n = q @ ARM, q @ THUMB, q @ PALM
        g = fist_field(d, u, n)
        cuff = cap(P, WRIST - ARM * 0.030, WRIST + ARM * 0.005, 0.047, 0.040)
        cuff = smax(cuff, (WRIST - ARM * 0.028 - P) @ ARM, 0.006)
        return smin(g, cuff, 0.012)
    lo, hi = WRIST - [0.09, 0.09, 0.08], GRIP + [0.09, 0.08, 0.08]
    p = mesh(f, np.minimum(lo, GRIP - 0.09), np.maximum(hi, WRIST + 0.09), 0.0045 if detail else 0.008, tris, BLACK)
    if detail > 1:
        p = paint(p, [lambda P: (P - GRIP) @ PALM + 0.030, lambda P: (P - GRIP) @ ARM + 0.014, lambda P: -(P - GRIP) @ ARM - 0.052], ACCENT)
    return p


HEAD = np.array([0.0, 1.715, -0.006])


def helmet_field(P):
    q = P - HEAD
    d = ell(P, HEAD + [0, 0.028, 0.010], (0.112, 0.120, 0.136))
    d = smin(d, ell(P, HEAD + [0, -0.035, 0.022], (0.100, 0.082, 0.098)), 0.04)
    # Otvor za lice, ravni donji rub i plitki otvori za zrak.
    face = np.maximum(np.maximum(q[:, 2] + 0.040 + 0.25 * np.maximum(-q[:, 1] - 0.02, 0), q[:, 1] - 0.054), -q[:, 1] - 0.3)
    d = smax(d, -face, 0.010)
    d = smax(d, -q[:, 1] - 0.092 + 0.18 * q[:, 2], 0.012)
    for x in (0.028, 0.066):
        v = np.maximum(np.maximum(np.abs(np.abs(q[:, 0]) - x) - 0.008, np.abs(q[:, 2] + 0.02) - 0.052), 0.08 - q[:, 1])
        d = smax(d, -np.maximum(v, -(ell(P, HEAD + [0, 0.028, 0.010], (0.105, 0.113, 0.129)))), 0.005)
    return d


def head(tris, detail=2) -> Part:
    c = HEAD
    if not detail:
        return join(ball(0.112, 0.128, 0.132, HELMET, 7, 5, c + [0, 0.018, 0.012]), box(0.165, 0.075, 0.05, BLACK, 0, c + [0, 0.012, -0.10]),
                    tube([[0, 1.52, 0.01], [0, 1.66, -0.03]], [0.066, 0.062], BUFF, 5, caps=False))
    out = [mesh(helmet_field, c - [0.13, 0.13, 0.14], c + [0.13, 0.17, 0.17], 0.0065 if detail else 0.011, tris * 0.50, HELMET)]

    def face(P):
        d = ell(P, c + [0, 0, 0.0], (0.076, 0.112, 0.094))
        return smin(d, cap(P, c + [0, -0.012, -0.092], c + [0, -0.040, -0.106], 0.010, 0.015), 0.018)
    out.append(mesh(face, c - [0.1, 0.13, 0.14], c + [0.1, 0.05, 0.03], 0.007 if detail else 0.013, tris * 0.12, SKIN))

    def goggle(P, grow=0.0):
        q = P - c
        d = ell(P, c + [0, 0.012, 0.004], (0.094 + grow, 0.122 + grow, 0.114 + grow))
        rim = rbox(np.column_stack([q[:, 0], q[:, 1] - 0.013 + 0.10 * np.maximum(0.03 - np.abs(q[:, 0]), 0), 0 * q[:, 0]]), (0, 0, 0), (0.083 + grow * 0.4, 0.040 + grow * 0.4, 0.5), 0.026)
        return smax(smax(d, rim, 0.008), q[:, 2] + 0.020, 0.004)
    g = mesh(goggle, c - [0.11, 0.05, 0.15], c + [0.11, 0.08, 0.0], 0.0055 if detail else 0.010, tris * 0.22, BLACK)
    if detail:
        def lens(P):
            q = P - c
            return rbox(np.column_stack([q[:, 0], q[:, 1] - 0.013 + 0.10 * np.maximum(0.03 - np.abs(q[:, 0]), 0), 0 * q[:, 0]]), (0, 0, 0), (0.073, 0.031, 0.5), 0.020)
        g = paint(g, lambda P: np.maximum(lens(P), P[:, 2] - c[2] + 0.045), LENS)
        g = g.tint(lambda P, N, C: np.where(np.abs(C[:, :1] - LENS[0]) < 1e-6, C + (LENS_TOP - C) * np.clip((P[:, 1:2] - c[1] + 0.012) / 0.05, 0, 1), C))
    out.append(g)
    if detail > 1:
        def strap(P):
            q = P - c
            d = np.minimum(ell(P, c + [0, 0.028, 0.010], (0.1175, 0.1255, 0.1415)), ell(P, c + [0, -0.035, 0.022], (0.105, 0.087, 0.103)))
            return np.maximum(np.maximum(d, np.abs(q[:, 1] - 0.013) - 0.017), -q[:, 2] - 0.046)
        out.append(mesh(strap, c - [0.13, 0.03, 0.06], c + [0.13, 0.05, 0.16], 0.005, tris * 0.16, BLACK, 35))

    def buff(P):
        q = P - c
        d = smin(ell(P, c + [0, -0.060, -0.024], (0.066, 0.055, 0.078)), cap(P, (0, 1.53, 0.010), (0, 1.63, 0.004), 0.066, 0.060), 0.03)
        d = d + 0.0035 * np.sin(q[:, 1] * 260 + 60 * np.abs(q[:, 0]))
        return smax(d, q[:, 1] + 0.036 + 0.12 * q[:, 2], 0.006)
    out.append(mesh(buff, (-0.09, 1.50, -0.13), (0.09, 1.70, 0.09), 0.007 if detail else 0.013, tris * 0.16, BUFF))
    return join(out)


# ---------------------------------------------------------------- oprema

def ski_profile(z):
    """Pola širine i visina donje plohe za z od -0.95 (vrh) do 0.75 (rep)."""
    w = np.interp(z, [-0.95, -0.935, -0.90, -0.85, -0.76, -0.50, -0.05, 0.40, 0.66, 0.73, 0.75], [.006, .026, .043, .054, .0595, .048, .0355, .045, .0525, .050, .040])
    y = np.interp(z, [-0.95, -0.90, -0.84, -0.77, -0.68, 0.70, 0.75], [.072, .046, .020, .005, 0.0, 0.0, .010])
    return w, y


def ski(detail=2, top=JACKET, second=ACCENT) -> Part:
    zs = {2: [-0.95, -0.935, -0.90, -0.85, -0.76, -0.62, -0.40, -0.05, 0.40, 0.66, 0.73, 0.75], 1: [-0.95, -0.92, -0.84, -0.74, -0.05, 0.62, 0.75], 0: [-0.95, -0.80, -0.05, 0.75]}[detail]
    rings, cols = [], []
    for z in zs:
        w, y = ski_profile(z)
        t = np.interp(z, [-0.95, -0.8, -0.25, 0.25, 0.75], [.005, .010, .021, .021, .008])
        rings.append([[-w, y, z], [-w, y + 0.004, z], [-w * 0.86, y + t, z], [w * 0.86, y + t, z], [w, y + 0.004, z], [w, y, z]])
    p = loft(rings, BLACK, True, True, 25).tint(lambda P, N, C: np.where(N[:, 1:2] > 0.85, top, C))
    if detail > 1:
        up = lambda P: 0.008 - P[:, 1] + np.interp(P[:, 2], [-0.95, -0.90, -0.84, -0.77, -0.68], [.072, .046, .020, .005, 0.0])
        s = lambda P: P[:, 2] + 0.9 * P[:, 0]
        for a, b, col in ((-0.53, -0.38, second), (-0.60, -0.56, BLACK), (0.50, 9.0, second)):
            p = paint(p, [up, lambda P: a - s(P), lambda P: s(P) - b], col)
        p = join(p, box(0.062, 0.018, 0.46, SHELL, 0.004, (0, 0.030, -0.015)), box(0.058, 0.040, 0.085, BLACK, 0.012, (0, 0.056, -0.215)),
                 box(0.030, 0.020, 0.05, METAL, 0.006, (0, 0.080, -0.225)), box(0.056, 0.055, 0.075, BLACK, 0.012, (0, 0.062, 0.170)),
                 box(0.034, 0.012, 0.075, second, 0.004, (0, 0.094, 0.195)).rot(x=0.0))
    elif detail:
        p = join(p, box(0.06, 0.03, 0.46, SHELL, 0, (0, 0.034, -0.015)))
    return p


def pole(detail=2, color=JACKET) -> Part:
    """Os štapa je +Z od drške prema vrhu, ishodište u sredini drške."""
    s = {2: 6, 1: 4, 0: 3}[detail]
    p = [tube([[0, 0, 0.05], [0, 0, 0.55], [0, 0, POLE_TIP]], [0.0085, 0.008, 0.005], METAL, s, caps=False)]
    if detail:
        p.append(tube([[0, 0, -0.085], [0, 0, -0.070], [0, 0, -0.050], [0, 0, 0.055], [0, 0, 0.085]], [0.010, 0.020, 0.0165, 0.0145, 0.010], BLACK, s + 2))
        p.append(tube([[0, 0, 0.30], [0, 0, 0.62]], [0.0095, 0.0092], color, s, caps=False))
        p.append(tube([[0, 0, POLE_TIP - 0.105], [0, 0, POLE_TIP - 0.075], [0, 0, POLE_TIP - 0.070]], [0.010, 0.036, 0.012], BLACK, s + 2))
    else:
        p.append(tube([[0, 0, POLE_TIP - 0.10], [0, 0, POLE_TIP - 0.07]], [0.008, 0.034], BLACK, 3))
    return join(p)


# ---------------------------------------------------------------- koža

def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bind(p: Part, kind: str, k=0.0) -> Part:
    """Težine po dijelu odjeće: prijelazi samo na zglobovima, kruta oprema na jednoj kosti."""
    P = p.T.reshape(-1, 3)
    n = len(P)
    W = np.zeros((n, len(BONES)))
    if kind == 'jacket':
        y = P[:, 1]
        sp, ch, nk = step(1.03, 1.15, y), step(1.17, 1.31, y), step(1.49, 1.57, y) * 0.85
        t = (sym(P) - SHOULDER) @ ARM
        side = np.abs(P[:, 0])
        # Bok trupa leži u produžetku ramena, ali je predaleko od osi ruke da bi je pratio.
        axis = np.linalg.norm(sym(P) - SHOULDER - np.maximum(t, 0)[:, None] * ARM, axis=1)
        up = step(-0.045, 0.085, t) * step(0.10, 0.19, side + np.maximum(y - 1.44, 0) * 0.5) * step(0.145, 0.095, axis)
        fo = step(0.285 - 0.055, 0.285 + 0.055, t)
        for s, m in (('L', P[:, 0] < 0), ('R', P[:, 0] >= 0)):
            W[m, BONE[f'upperArm{s}']] = (up * (1 - fo))[m]
            W[m, BONE[f'foreArm{s}']] = (up * fo)[m]
        rest = 1 - up
        W[:, BONE['pelvis']] = rest * (1 - sp)
        W[:, BONE['spine']] = rest * sp * (1 - ch)
        W[:, BONE['chest']] = rest * ch * (1 - nk)
        W[:, BONE['neck']] = rest * ch * nk
        # Prednji donji rub popušta bedru da ga u čučnju ne probije.
        soft = step(1.04, 0.92, y) * np.maximum(0.45 * step(0.02, -0.12, P[:, 2]), 0.35 * step(0.13, 0.19, side))
        r = step(-0.05, 0.05, P[:, 0])
        W[:, BONE['pelvis']] *= 1 - soft
        W[:, BONE['thighL']] += rest * (1 - sp) * soft * (1 - r)
        W[:, BONE['thighR']] += rest * (1 - sp) * soft * r
    elif kind == 'trousers':
        y = P[:, 1]
        th = step(1.03, 0.87, y - 0.35 * P[:, 2])
        sh = step(KNEE[1] + 0.065, KNEE[1] - 0.065, y)
        r = step(-0.035, 0.035, P[:, 0])
        W[:, BONE['pelvis']] = 1 - th
        for s, m in (('L', 1 - r), ('R', r)):
            W[:, BONE[f'thigh{s}']] = th * m * (1 - sh)
            W[:, BONE[f'shin{s}']] = th * m * sh
    elif kind == 'boot':
        s = 'R' if k > 0 else 'L'
        sh = step(ANKLE[1] - 0.005, ANKLE[1] + 0.085, P[:, 1])
        W[:, BONE[f'shin{s}']] = sh
        W[:, BONE[f'foot{s}']] = 1 - sh
    elif kind == 'head':
        nk = step(1.63, 1.57, P[:, 1])
        W[:, BONE['head']] = 1 - nk
        W[:, BONE['neck']] = nk
    else:
        W[:, BONE[kind]] = 1
    o = np.argsort(-W, axis=1, kind='stable')[:, :4]
    w = np.take_along_axis(W, o, 1)
    w /= w.sum(1, keepdims=True)
    o = np.where(w > 1e-3, o, 0)
    return Part(p.T, p.N, p.C, o.reshape(-1, 3, 4), np.where(w > 1e-3, w, 0).reshape(-1, 3, 4))


def mirror(p: Part) -> Part:
    return p.mirror_x()


def parts(lod: int) -> list[tuple[Part, str, float]]:
    n = {0: (520, 380, 130, 180, 500), 1: (180, 120, 70, 32, 110), 2: (104, 52, 12, 10, 40)}[lod]
    d = 2 - lod
    b, g = boot(n[2], d), glove(n[3], d)
    sk = ski(d)
    out = [(jacket(n[0], d), 'jacket', 0.0), (trousers(n[1], d), 'trousers', 0.0), (head(n[4], d), 'head', 0.0),
           (b, 'boot', 1.0), (mirror(b), 'boot', -1.0), (g, 'handR', 0.0), (mirror(g), 'handL', 0.0)]
    po = pole(d)
    for s, k in (('R', 1), ('L', -1)):
        out.append((sk.move(k * ANKLE[0], 0, 0), f'ski{s}', 0.0))
        out.append((po.move(*(GRIP * [k, 1, 1])), f'pole{s}', 0.0))
    return out


def seated() -> Part:
    """Putnik na sjedalu, ishodište na sjedalu ispod zdjelice; jakna nosi boju oznake da je igra može mijenjati."""
    turn = {}

    def set_turn(names, x, z=0.0):
        for n in names:
            a = np.eye(4)
            a[:3, :3] = rot4(x, 0, z)[:3, :3]
            turn[n] = a
    set_turn(('pelvis', 'spine', 'chest', 'neck', 'head'), 0.10)
    for s, k in (('L', -1), ('R', 1)):
        set_turn((f'thigh{s}',), 1.45, 0.06 * k)
        set_turn((f'shin{s}', f'foot{s}', f'ski{s}'), 0.30)
        set_turn((f'upperArm{s}',), 0.55, -0.45 * k)
        set_turn((f'foreArm{s}', f'hand{s}', f'pole{s}'), 1.35, -0.95 * k)
    world = []
    for n, parent, rest in BONES:
        m = np.eye(4)
        m[:3, :3] = turn[n][:3, :3]
        if parent is None:
            at = rest
        else:
            q = world[BONE[parent]]
            at = q[:3, :3] @ (rest - BONES[BONE[parent]][2]) + q[:3, 3]
        m[:3, 3] = at
        world.append(m)
    skin = np.array([w @ trans4(*(-b[2])) for w, b in zip(world, BONES)])
    ps = [bind(p, kind, k) for p, kind, k in parts(2) if not kind.startswith('pole')]
    p = Part(*(np.concatenate([getattr(q, a) for q in ps]) for a in 'TNCJW'))
    M = np.einsum('mvk,mvkij->mvij', p.W, skin[p.J])
    T = np.einsum('mvij,mvj->mvi', M[..., :3, :3], p.T) + M[..., :3, 3]
    N = np.einsum('mvij,mvj->mvi', M[..., :3, :3], p.N)
    C = p.C.copy()
    a = np.round(C[..., 3], 2)
    C[a == REGION['jacket']] = TAG
    C[a == REGION['accent']] = [0.8, 0.8, 0.8, 1]
    C[a == REGION['helmet']] = [0.75, 0.75, 0.75, 1]
    C[a == REGION['trousers']] = srgb('262f42')
    C[..., 3] = 1
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    return bake_ao(Part(T, N, C).move(0, -(HIP[1] - 0.10), 0), 0.3, 0.7, ground=False)


def assembled(lod: int) -> Part:
    ps = parts(lod)
    whole = bake_ao(join([p for p, _, _ in ps]), 0.22, 0.75, ground=False)
    out, i = [], 0
    for p, kind, k in ps:
        q = Part(whole.T[i:i + p.tris], whole.N[i:i + p.tris], whole.C[i:i + p.tris])
        i += p.tris
        out.append(bind(q, kind, k))
    return Part(*(np.concatenate([getattr(q, a) for q in out]) for a in 'TNCJW'))


def build(path) -> tuple[Glb, dict]:
    g = Glb(4096)
    m = g.material('skier', rough=0.75)
    ids: list[int] = []
    rest = np.array([b[2] for b in BONES])
    root = g.node('skier')
    for name, parent, p in BONES:
        at = p if parent is None else p - rest[BONE[parent]]
        ids.append(g.node(name, None, root if parent is None else ids[BONE[parent]], at))
    sk = g.skin('skier', ids, rest)
    for lod in (0, 1, 2):
        g.node(f'skier_lod{lod}', [(assembled(lod), m)], root, skin=sk)
    g.save(path)
    return g, {'skier': {'file': 'skijas.glb', 'lods': [f'skier_lod{i}' for i in range(3)], 'regions': REGION, 'poleLength': POLE_TIP, 'sole': SOLE,
                         'bones': [{'name': n, 'parent': p, 'rest': [round(float(x), 4) for x in r]} for n, p, r in BONES]}}
