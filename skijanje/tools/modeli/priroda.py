"""Drveće pod snijegom i stijene."""
from __future__ import annotations

import math

import numpy as np

from graditelj import SNOW, TAU, Glb, Part, bake_ao, cyl, join, make, noise3, srgb, tube

GREEN = srgb('27433a')
GREEN_DEEP = srgb('14231c')
FROST = srgb('9fb6b4')
BARK = srgb('4d3b30')


def lerp(a, b, t):
    return a + (b - a) * t


def turned(p: Part, up: bool) -> Part:
    """Plohe usmjerene prema gore odnosno dolje, neovisno o redoslijedu vrhova."""
    if (p.N[..., 1].mean() > 0) == up:
        return p
    return Part(p.T[:, ::-1], -p.N[:, ::-1], p.C[:, ::-1])


def soft_normals(p: Part, amount=0.55) -> Part:
    """Normale krošnje povučene prema van: grane ne trepere pri promjeni kuta, a krošnja se čita kao cjelina."""
    o = p.T.reshape(-1, 3) * np.array([1, 0, 1])
    o /= np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-6)
    o[:, 1] = 0.55
    o /= np.linalg.norm(o, axis=1, keepdims=True)
    n = p.N.reshape(-1, 3) * (1 - amount) + o * amount
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    return Part(p.T, n.reshape(p.N.shape), p.C)


def bough(y0, ang, L, W, droop, rng, fine: bool) -> list[Part]:
    """Grana kao povijena lepeza: snijeg uz hrbat, tamne iglice na rubu i odozdo."""
    c, s = math.cos(ang), math.sin(ang)

    def at(x, z, y):
        return np.array([c * x - s * z, y0 + y, s * x + c * z])

    def j(a):
        return rng.uniform(-a, a)

    def drop(x):
        return 0.10 * L * math.sin(min(x / L, 1) * math.pi) - droop * L * (x / L) ** 1.6

    sn = rng.uniform(0.82, 1.0)
    snow = lerp(GREEN, SNOW, sn - 0.12)
    inner = lerp(GREEN_DEEP, GREEN, 0.5)
    edge = lerp(GREEN, FROST, rng.uniform(0.0, 0.14))
    tipc = lerp(GREEN, SNOW, rng.uniform(0.05, 0.30))
    if fine:
        ka, kb = 0.82 + j(0.05), 0.82 + j(0.05)
        V = [at(0.06 * L, 0, drop(0) + 0.05 * L), at(0.45 * L, j(0.04) * W, drop(0.45 * L) + 0.11 * L),
             at(0.74 * L, j(0.05) * W, drop(0.74 * L) + 0.07 * L), at(L, j(0.1) * W, drop(L)),
             at(0.40 * L, -0.5 * W, drop(0.4 * L) - 0.10 * L), at(0.40 * L, 0.5 * W, drop(0.4 * L) - 0.10 * L),
             at(0.58 * L, -0.27 * W, drop(0.58 * L) - 0.01 * L), at(0.58 * L, 0.27 * W, drop(0.58 * L) - 0.01 * L),
             at(ka * L, -0.36 * W, drop(0.84 * L) - 0.07 * L), at(kb * L, 0.36 * W, drop(0.84 * L) - 0.07 * L),
             at(0.85 * L, -0.13 * W, drop(0.85 * L)), at(0.85 * L, 0.13 * W, drop(0.85 * L))]
        F = [[0, 4, 1], [0, 1, 5], [4, 6, 1], [1, 7, 5], [6, 8, 2], [6, 2, 1], [1, 2, 7], [7, 2, 9], [8, 10, 2], [2, 11, 9], [10, 3, 2], [2, 3, 11]]
        half = lerp(edge, snow, 0.1)
        C = np.array([inner, snow, snow, tipc, edge, edge, half, half, edge, edge, half, half])
        U = [[0, 5, 4], [4, 5, 9], [4, 9, 8], [8, 9, 3]]
    else:
        k = rng.uniform(0.55, 0.72)
        V = [at(0.06 * L, 0, drop(0) + 0.05 * L), at(0.56 * L, j(0.08) * W, drop(0.56 * L) + 0.11 * L), at(L, j(0.12) * W, drop(L)),
             at(k * L, -0.5 * W, drop(k * L) - 0.09 * L), at((k + j(0.06)) * L, 0.5 * W, drop(k * L) - 0.09 * L)]
        F = [[0, 3, 1], [0, 1, 4], [3, 2, 1], [1, 2, 4]]
        C = np.array([inner, snow, tipc, edge, edge])
        U = [[0, 4, 3], [3, 4, 2]]
    V = np.array(V)
    return [turned(make(V, F, C, 180), True), turned(make(V - np.array([0, 0.012 * L, 0]), U, lerp(GREEN_DEEP, GREEN, 0.35), 180), False)]


def skirt(r, y_top, y_tip, tips, rng) -> Part:
    """Sloj krošnje za daljinu: zvjezdasti plašt nejednakih krakova."""
    n = tips * 2
    ph = rng.uniform(0, TAU)
    V = [np.array([0, y_top, 0])]
    C = [lerp(GREEN, SNOW, 0.16)]
    for i in range(n):
        tip = i % 2 == 0
        rr = r * (rng.uniform(0.85, 1.12) if tip else rng.uniform(0.55, 0.68))
        a = ph + (i + rng.uniform(-0.18, 0.18)) / n * TAU
        y = y_tip + (rng.uniform(-0.06, 0.06) if tip else 0.30) * (y_top - y_tip)
        V.append(np.array([rr * math.cos(a), y, -rr * math.sin(a)]))
        C.append(lerp(GREEN, SNOW, rng.uniform(0.22, 0.42) if tip else 0.0))
    F = [[0, 1 + i, 1 + (i + 1) % n] for i in range(n)]
    return make(np.array(V), F, np.array(C), 60)


def spruce(H, R, whorls, per0, per1, seed, detail, shape=0.85, droop=0.42, bare=0.07) -> Part:
    """detail: 3 = izbliza, 2 = lod0, 1 = lod1, 0 = lod2."""
    rng = np.random.default_rng(seed)
    y0 = H * bare

    def env(t):
        return R * ((1 - t) ** shape) * (0.95 + 0.05 * math.sin(3 + 9 * t + seed)) + 0.03 * R

    parts: list[Part] = []
    trunk_top = H * 0.35 if detail < 2 else H * 0.8
    parts.append(tube([[0, -0.4, 0], [0, y0 + 0.3, 0], [0, trunk_top, 0]], [0.021 * H, 0.016 * H, 0.006 * H], BARK, {3: 8, 2: 6, 1: 4, 0: 3}[detail], caps=False))
    if detail >= 2:
        # Tamna jezgra zatvara poglede kroz krošnju bez ijedne prozirne plohe.
        ts = np.linspace(0, 1, 5)
        parts.append(tube([[0, y0 + 0.25 + (H * 0.93 - y0) * t, 0] for t in ts], [env(t) * (0.34 if t else 0.1) for t in ts],
                          lerp(GREEN_DEEP, GREEN, 0.6), 7 if detail == 3 else 6, caps=False))
        ph = rng.uniform(0, TAU)
        for w in range(whorls):
            # Prema vrhu su pršljeni gušći jer su i grane kraće.
            t = 1 - (1 - w / whorls) ** 1.45
            y = y0 + (H * 0.965 - y0) * t
            r = env(t)
            n = max(3, int(round(per0 + (per1 - per0) * t)))
            ph += 2.399963
            for b in range(n):
                L = r * rng.uniform(0.84, 1.16) + 0.03 * R
                a = ph + (b + rng.uniform(-0.22, 0.22)) / n * TAU
                W = TAU * r * 0.62 / n * rng.uniform(1.2, 1.55)
                parts += bough(y + rng.uniform(-0.12, 0.12) * r + 0.18 * L, a, L, min(W, L * 1.0),
                               droop * rng.uniform(0.75, 1.25) * (1 - 0.25 * t), rng, detail == 3)
        # Vrh: uska zasniježena šiljka.
        parts.append(tube([[0, H * 0.9, 0], [0.01 * H, H * 0.955, 0], [0, H, 0]], [0.04 * R, 0.07 * R, 0.0], np.array([GREEN, SNOW, SNOW]), 5, caps=False, crease=180))
    else:
        layers, tips = (8, 6) if detail == 1 else (3, 4)
        step = (H - y0) / layers
        for k in range(layers):
            t = k / layers
            r = env(t) * (1.02 if detail else 1.06)
            y = y0 + (H - y0) * t
            parts.append(skirt(r, min(H, y + step * (2.0 if detail else 1.75)), y - 0.10 * r, max(3, tips - (k * 3) // layers), rng))
        r = env(0) * 0.8
        parts.append(cyl(r, 0.01, GREEN_DEEP, 6 if detail else 4, (0, y0 + 0.25 * r, 0), r2=0.02))
    crown = soft_normals(join(parts))

    # Dublje u krošnji manje je svjetla.
    def shade(P, N, C):
        rad = np.linalg.norm(P[:, [0, 2]], axis=1)
        t = np.clip((P[:, 1] - y0) / (H - y0), 0, 1)
        e = np.array([env(x) for x in t])
        d = np.clip(rad / np.maximum(e, 1e-3), 0, 1)
        k = 0.62 + 0.38 * d if detail >= 2 else 0.86 + 0.14 * d
        C[:, :3] *= k[:, None] * np.array([0.97, 0.99, 1.02])
        return C
    return bake_ao(crown.tint(shade), 0.10 * H, 0.75 if detail >= 2 else 0.5, rays=64)


def larch(H, R, seed, detail) -> Part:
    """Ariš bez iglica: tanke, blago povijene grane sa snijegom na gornjoj strani."""
    rng = np.random.default_rng(seed)
    parts = []
    bend = rng.uniform(-0.03, 0.03, 2) * H

    def axis(t):
        return np.array([bend[0] * math.sin(t * 2.6), H * t - 0.4 * (t == 0), bend[1] * math.sin(t * 2.1)])

    ts = np.linspace(0, 1, {3: 9, 2: 6, 1: 4, 0: 3}[detail])
    parts.append(tube([axis(t) for t in ts], [0.016 * H * (1 - t) ** 0.8 + 0.004 for t in ts], srgb('6a5548'), {3: 7, 2: 5, 1: 3, 0: 3}[detail], caps=False))
    n = {3: 58, 2: 34, 1: 17, 0: 7}[detail]
    wood, tipc = srgb('5d4a3d'), srgb('8b7a6c')
    for i in range(n):
        t = 0.16 + 0.82 * (i / n)
        L = R * (1 - t) ** 0.75 * rng.uniform(0.75, 1.2) + 0.12 * R
        a = i * 2.399963 + rng.uniform(-0.3, 0.3)
        d = np.array([math.cos(a), 0, -math.sin(a)])
        s = np.array([-d[2], 0, d[0]])
        p0 = axis(t)
        th = (0.0042 if detail >= 2 else 0.0075 if detail == 1 else 0.02) * H * (1.1 - 0.7 * t)
        end = p0 + d * L + np.array([0, -0.16 * L, 0]) + s * rng.uniform(-0.1, 0.1) * L
        if detail < 2:
            pts, rad, cs = [p0, end], [th, 0.0], np.array([wood, tipc])
        else:
            pts, rad, cs = [p0, p0 + d * L * 0.5 + np.array([0, 0.02 * L, 0]), end], [th, th * 0.7, 0.0], np.array([wood, wood, tipc])
        parts.append(tube(pts, rad, cs, 3, caps=False, phase=math.pi / 2, crease=180))
        if detail >= 2:
            k = 5 if detail == 3 else 2
            for q in range(k):
                u = 0.35 + 0.55 * (q + 0.5) / k
                b = p0 + d * L * u + np.array([0, -0.02 * L, 0])
                e = b + d * L * 0.22 + s * (1 if q % 2 else -1) * L * rng.uniform(0.18, 0.3) + np.array([0, -0.10 * L, 0])
                parts.append(tube([b, e], [th * 0.55, 0], np.array([wood, tipc]), 3, caps=False, crease=180))

    def snow(P, N, C):
        k = np.clip((N[:, 1] - 0.25) / 0.45, 0, 1) * (P[:, 1] > 0.3)
        return C + (SNOW * np.array([0.92, 0.92, 0.94, 1]) - C) * (k * 0.9)[:, None]
    return bake_ao(join(parts).tint(snow), 0.08 * H, 0.5, rays=48)


def icosphere(level):
    g = (1 + 5 ** 0.5) / 2
    V = [(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)]
    F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    V = [np.array(v) / np.linalg.norm(v) for v in V]
    for _ in range(level):
        mid, G = {}, []

        def m(a, b):
            k = (min(a, b), max(a, b))
            if k not in mid:
                q = V[a] + V[b]
                mid[k] = len(V)
                V.append(q / np.linalg.norm(q))
            return mid[k]
        for a, b, c in F:
            x, y, z = m(a, b), m(b, c), m(c, a)
            G += [(a, x, z), (b, y, x), (c, z, y), (x, y, z)]
        F = G
    return np.array(V), np.array(F)


def rock(r, seed, tris) -> Part:
    """Stijena: kugla odrezana nasumičnim ravninama, a snijeg je stvarna naslaga na gornjim plohama."""
    import fast_simplification as fs
    rng = np.random.default_rng(seed)
    V, F = icosphere(4)
    V = V * np.array([1.0, 0.78, 0.86])
    for _ in range(16):
        n = rng.normal(size=3)
        n[1] = abs(n[1]) * 0.8
        n /= np.linalg.norm(n)
        over = V @ n - rng.uniform(0.52, 0.80)
        V = V - np.where(over > 0, over * 0.94, 0)[:, None] * n
    V *= (1 + 0.05 * noise3(V, 3.2, seed))[:, None]
    n = np.zeros_like(V)
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    for k in range(3):
        np.add.at(n, F[:, k], fn)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    cover = np.clip((n[:, 1] + 0.16 * noise3(V, 2.2, seed + 1) - 0.52) / 0.14, 0, 1)
    V = V + np.outer(cover, [0, 0.10, 0])
    V[:, 1] = V[:, 1] - V[:, 1].min() - 0.36
    V *= r
    Vs, Fs = fs.simplify(V.astype(np.float32), F.astype(np.int32), target_count=tris)
    # Ispod snijega se ne vidi: donje plohe otpadaju.
    Fs = Fs[(Vs[Fs][:, :, 1] > -0.02 * r).any(1)]
    base, dark, warm = srgb('6b6964'), srgb('414447'), srgb('857a6d')

    def col(P):
        k = np.clip(0.5 + 0.7 * noise3(P / r, 2.6, seed + 2), 0, 1)[:, None]
        q = np.clip(noise3(P / r, 5.0, seed + 3), 0, 1)[:, None]
        return lerp(lerp(dark, base, k), warm, 0.4 * q)

    def snow(P, N, C):
        k = np.clip((N[:, 1] + 0.10 * noise3(P / r, 3.0, seed + 1) - 0.55) / 0.16, 0, 1)
        low = np.clip(1 - P[:, 1] / (0.10 * r), 0, 1) * 0.6
        return C + (SNOW - C) * np.maximum(k, low)[:, None]
    return bake_ao(make(Vs, Fs, col, 30).tint(snow), 0.8 * r, 0.8, rays=64)


TREES = [
    ('spruceLargeA', 13.0, lambda d, H: spruce(H, 2.65, 21 if d == 3 else 15, 8 if d == 3 else 6, 4, 3, d, droop=0.58)),
    ('spruceLargeB', 12.0, lambda d, H: spruce(H, 2.75, 20 if d == 3 else 14, 8 if d == 3 else 6, 4, 11, d, shape=0.72, droop=0.66, bare=0.05)),
    ('spruceSlimA', 11.0, lambda d, H: spruce(H, 1.65, 21 if d == 3 else 17, 7 if d == 3 else 5, 4, 23, d, shape=0.80, droop=0.78, bare=0.05)),
    ('spruceSlimB', 10.0, lambda d, H: spruce(H, 1.45, 20 if d == 3 else 16, 7 if d == 3 else 5, 4, 37, d, shape=0.62, droop=0.85, bare=0.04)),
    ('spruceSmallA', 4.5, lambda d, H: spruce(H, 1.25, 14 if d == 3 else 10, 7 if d == 3 else 6, 4, 41, d, shape=0.85, droop=0.52, bare=0.02)),
    ('spruceSmallB', 3.2, lambda d, H: spruce(H, 1.05, 11 if d == 3 else 8, 7 if d == 3 else 6, 4, 53, d, shape=0.80, droop=0.52, bare=0.01)),
    ('larchA', 11.0, lambda d, H: larch(H, 2.7, 61, d)),
    ('larchB', 9.0, lambda d, H: larch(H, 2.3, 79, d)),
]
ROCKS = [('rockSmall', 0.5, 5, (110, 44, 16)), ('rockMedium', 1.0, 8, (190, 64, 20)), ('rockLarge', 2.0, 14, (320, 96, 26)), ('rockHuge', 3.6, 21, (460, 130, 34))]


def build(path) -> tuple[Glb, dict]:
    g = Glb()
    m = g.material('model', rough=0.85)
    index: dict = {'trees': [], 'rocks': []}
    for name, H, fn in TREES:
        # Najfiniju inačicu imaju samo oblici A; preglednik je koristi izbliza, Quest nikad.
        hi = name in ('spruceLargeA', 'spruceSlimA', 'spruceSmallA')
        for suffix, d in (('_hi', 3), ('_lod0', 2), ('_lod1', 1), ('_lod2', 0))[0 if hi else 1:]:
            g.node(name + suffix, [(fn(d, H), m)])
        index['trees'].append({'file': 'priroda.glb', 'node': name, 'hi': name + '_hi' if hi else None, 'height': H, 'lods': [f'{name}_lod{i}' for i in range(3)]})
    for name, r, seed, tr in ROCKS:
        for i, t in enumerate(tr):
            g.node(f'{name}_lod{i}', [(rock(r, seed, t), m)])
        index['rocks'].append({'file': 'priroda.glb', 'node': name, 'radius': r, 'lods': [f'{name}_lod{i}' for i in range(3)]})
    g.save(path)
    return g, index
