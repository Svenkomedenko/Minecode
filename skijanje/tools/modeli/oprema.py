"""Ratrak, top za snijeg, rasvjeta, oznake, klupe, ograde, križ, strunjače i vrata za utrke."""
from __future__ import annotations

import math

import numpy as np

from graditelj import SNOW, TAG, TAU, Glb, Part, bake_ao, box, cull_hidden, cyl, flip, join, lathe, loft, make, noise3, pillow, prism, srgb, tube
from liftovi import smooth_path

DARK = srgb('1f2327')
STEEL = srgb('8d969e')
STEEL_DARK = srgb('4a5259')
RED = srgb('b8261e')
BLUE = srgb('1d4f9c')
WOOD = srgb('7f5a39')
WOOD_DARK = srgb('543a26')
YELLOW = srgb('d9a21b')
WHITE = srgb('e6e9ec')
GLASS = np.array([*srgb('2b3a46')[:3], 0.0])
LAMP = np.array([*srgb('fff3d6')[:3], 0.0])


def shade(c, k):
    return np.array([c[0] * k, c[1] * k, c[2] * k, c[3]])


def done(p, dist, strength=0.8, low=0.0) -> Part:
    return bake_ao(cull_hidden(join(p), low), dist, strength)


def groomer() -> Part:
    """Ratrak: kabina, gusjenice, prednja daska i stražnja freza. Naprijed je -Z, širina daske 5 m."""
    p = []
    for s in (-1, 1):
        x = s * 1.35
        # Gusjenica: zaobljeni pojas s poprečnim letvama.
        out = [(-1.75 + 0.46 * math.cos(a), 0.50 + 0.46 * math.sin(a)) for a in np.linspace(math.pi / 2, 3 * math.pi / 2, 6)]
        out += [(1.75 + 0.46 * math.cos(a), 0.50 + 0.46 * math.sin(a)) for a in np.linspace(-math.pi / 2, math.pi / 2, 6)]
        P = np.array(out)
        p.append(loft([np.column_stack([np.full(len(P), x + o), P[:, 1], P[:, 0]]) for o in (-0.55, 0.55)], DARK, True, True, 50))
        seg = np.vstack([P, P[:1]])
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(seg, axis=0), axis=1))]
        for t in np.linspace(0, d[-1], 26, endpoint=False):
            z, y = np.interp(t, d, seg[:, 0]), np.interp(t, d, seg[:, 1])
            u = (t + 0.05) % d[-1]
            z2, y2 = np.interp(u, d, seg[:, 0]), np.interp(u, d, seg[:, 1])
            p.append(box(1.14, 0.05, 0.07, STEEL, 0).rot(x=-math.atan2(y2 - y, z2 - z)).move(x, y, z))
        for z in (-1.75, -0.87, 0, 0.87, 1.75):
            big = abs(z) > 1.7
            p.append(cyl(0.36 if big else 0.30, 0.06, RED if big else STEEL_DARK, 10, (x + s * 0.55 - (0.0 if s > 0 else 0.06), 0.50, z), axis='x'))
        p.append(box(1.2, 0.07, 3.6, RED, 0.03, (x, 1.06, 0.05)))
    p.append(box(1.6, 0.55, 3.9, STEEL_DARK, 0.05, (0, 0.80, 0)))

    # Kabina: velika nagnuta stakla i tamni stupovi.
    def ring(y, z0, z1, w):
        return np.array([[w, y, z0 + 0.25], [w * 0.72, y, z0], [-w * 0.72, y, z0], [-w, y, z0 + 0.25], [-w, y, z1], [w, y, z1]])

    p.append(loft([ring(1.05, -1.75, 0.35, 1.02), ring(1.42, -1.86, 0.35, 1.06)], RED, True, True, 30))
    glass = loft([ring(1.42, -1.84, 0.33, 1.03), ring(2.32, -1.28, 0.25, 0.92)], GLASS, True, False, 20)
    p.append(glass if ((glass.T.mean(1) - [0, 1.9, -0.7]) * glass.N.mean(1)).sum() > 0 else flip(glass))
    a, b = ring(1.42, -1.86, 0.35, 1.05), ring(2.32, -1.30, 0.27, 0.94)
    for i in range(6):
        p.append(tube([a[i], b[i]], 0.045, DARK, 4, caps=False))
    p.append(loft([ring(2.30, -1.42, 0.33, 0.98), ring(2.40, -1.42, 0.33, 0.98), ring(2.47, -1.2, 0.2, 0.8)], RED, True, True, 35))
    p.append(box(1.7, 0.85, 1.5, RED, 0.06, (0, 1.48, 1.20)))
    p.append(box(1.4, 0.05, 1.2, DARK, 0, (0, 1.93, 1.20)))
    for i in range(5):
        p.append(box(1.35, 0.05, 0.05, STEEL_DARK, 0, (0, 1.96, 0.75 + i * 0.22)))
    p.append(tube(smooth_path([[0.75, 1.6, 0.55], [0.75, 2.5, 0.55], [0.75, 2.65, 0.7]], 2), 0.06, STEEL, 8))
    for x in (-0.7, -0.35, 0.35, 0.7):
        p.append(box(0.22, 0.14, 0.12, DARK, 0, (x, 2.55, -1.18)))
        p.append(box(0.18, 0.10, 0.03, LAMP, 0, (x, 2.55, -1.245)))
    p.append(cyl(0.07, 0.14, np.array([*srgb('ff8a1a')[:3], 0.0]), 8, (0, 2.46, -0.2)))
    # Ralica: zakrivljen presjek po širini, s bočnim krilima.
    prof = [(0.30, 0.02), (0.05, 0.10), (-0.08, 0.38), (-0.06, 0.70), (0.10, 1.00)]
    bl = loft([[[x, y, -3.05 + dz - z] for z, y in prof] for x, dz in ((-2.5, -0.50), (-1.9, 0.0), (1.9, 0.0), (2.5, -0.50))], RED, False, False, 60)
    p += [bl, flip(bl)]
    p.append(box(4.0, 0.06, 0.10, STEEL, 0, (0, 0.06, -3.38)))
    for s in (-1, 1):
        p.append(tube([[s * 0.55, 0.65, -1.85], [s * 0.75, 0.50, -2.95]], 0.09, STEEL_DARK, 6, caps=False))
        p.append(tube([[s * 0.35, 1.0, -1.85], [s * 0.45, 0.80, -2.92]], 0.05, STEEL, 6, caps=False))
        p.append(tube([[s * 0.5, 0.9, 1.9], [s * 0.7, 0.5, 2.7]], 0.08, STEEL, 6, caps=False))
    # Freza s gumenim zagladilom.
    p.append(box(4.7, 0.36, 0.60, RED, 0.08, (0, 0.36, 2.95)))
    p.append(cyl(0.19, 4.5, STEEL_DARK, 8, (-2.25, 0.20, 3.18), axis='x'))
    fl = make([[-2.35, 0.24, 3.30], [2.35, 0.24, 3.30], [2.35, 0.02, 4.05], [-2.35, 0.02, 4.05]], [[0, 2, 1], [0, 3, 2]], DARK, 10)
    p.append(fl if fl.N[..., 1].mean() > 0 else flip(fl))
    p.append(pillow(1.5, 1.0, 0.10, 3, 3, SNOW, 0.2).move(0, 2.44, -0.55))
    return done(p, 1.0)


def snow_gun() -> Part:
    """Ventilatorski top na postolju; puše prema -Z."""
    p = [cyl(0.42, 0.10, STEEL_DARK, 12, (0, 0.62, 0)), tube([[0, 0.1, 0], [0, 1.25, 0]], 0.10, STEEL, 8, caps=False)]
    for i in range(3):
        a = i / 3 * TAU + math.pi / 2
        p.append(tube([[0, 0.55, 0], [1.0 * math.cos(a), 0.02, 1.0 * math.sin(a)]], 0.05, STEEL, 6))
        p.append(cyl(0.14, 0.05, STEEL_DARK, 8, (1.0 * math.cos(a), 0.0, 1.0 * math.sin(a))))
    for s in (-1, 1):
        p.append(box(0.06, 0.75, 0.22, YELLOW, 0.02, (s * 0.52, 1.55, 0)))
    p.append(box(1.08, 0.10, 0.22, YELLOW, 0.02, (0, 1.20, 0)))
    barrel = lathe([(0.40, -0.62), (0.49, -0.58), (0.47, -0.2), (0.45, 0.40), (0.50, 0.60), (0.50, 0.68), (0.42, 0.68), (0.38, 0.55), (0.36, -0.3)],
                   np.array([YELLOW, YELLOW, YELLOW, YELLOW, STEEL, STEEL, DARK, DARK, DARK]), 18, 40)
    q = [barrel, cyl(0.12, 0.9, STEEL_DARK, 10, (0, -0.4, 0), r2=0.05), lathe([(0.40, -0.63), (0.0, -0.60)], DARK, 18)]
    for i in range(7):
        q.append(box(0.34, 0.02, 0.12, STEEL, 0, (0.22, 0, 0)).rot(x=0.5).rot(y=i / 7 * TAU).move(0, -0.1, 0))
    for i in range(16):
        a = i / 16 * TAU
        q.append(box(0.04, 0.05, 0.04, STEEL, 0, (0.46 * math.cos(a), 0.70, 0.46 * math.sin(a))))
    p.append(join(q).rot(x=-math.pi / 2 + 0.45).move(0, 1.72, 0))
    p.append(box(0.42, 0.55, 0.26, STEEL, 0.03, (0.0, 0.92, 0.30)))
    p.append(box(0.16, 0.10, 0.02, LAMP, 0, (0.05, 1.05, 0.44)))
    p.append(tube(smooth_path([[0.1, 0.7, 0.45], [0.3, 0.05, 0.9], [0.9, 0.04, 1.2], [1.4, 0.03, 1.0]], 3), 0.045, BLUE, 6))
    p.append(pillow(0.7, 0.55, 0.12, 3, 3, SNOW, 0.18).rot(x=0.45).move(0, 2.16, 0.03))
    return done(p, 0.6)


def floodlight() -> Part:
    p = [cyl(0.36, 0.7, srgb('9a9a96'), 12, (0, -0.4, 0), bevel=0.04), tube([[0, 0.2, 0], [0, 5, 0], [0, 10.0, 0]], [0.13, 0.10, 0.07], STEEL, 8, caps=False)]
    p.append(box(1.9, 0.10, 0.12, STEEL_DARK, 0, (0, 9.95, 0)))
    for x in (-0.75, 0.0, 0.75):
        lamp = [box(0.52, 0.40, 0.14, DARK, 0.03), box(0.44, 0.32, 0.02, LAMP, 0, (0, 0, -0.08)), box(0.06, 0.2, 0.06, STEEL_DARK, 0, (0, 0.22, 0.06))]
        p.append(join(lamp).rot(x=-0.75, y=x * -0.5).move(x, 9.70, -0.12))
    p.append(box(0.22, 0.4, 0.14, STEEL, 0.02, (0, 1.4, -0.16)))
    p.append(pillow(1.9, 0.18, 0.07, 3, 3, SNOW, 0.08).move(0, 9.99, 0))
    return done(p, 0.5)


def piste_marker() -> Part:
    """Motka s kolutom u boji staze (magenta se zamjenjuje)."""
    p = [tube([[0, -0.3, 0], [0, 2.05, 0]], 0.022, srgb('d8662a'), 6, caps=False), cyl(0.026, 0.06, SNOW, 6, (0, 2.02, 0), r2=0.012)]
    disc = join(cyl(0.23, 0.035, TAG, 20, (0, 0, -0.0175), axis='z'), lathe([(0.23, -0.02), (0.25, -0.02), (0.25, 0.02), (0.23, 0.02)], WHITE, 20).rot(x=math.pi / 2))
    p.append(disc.move(0, 1.72, -0.045))
    return done(p, 0.3, 0.5)


def sign_board() -> Part:
    """Putokaz: dva stupa, tri ploče u boji staze sa strelicama; natpis dodaje igra."""
    p = []
    for s in (-1, 1):
        p.append(cyl(0.065, 2.55, WOOD_DARK, 8, (s * 0.72, -0.35, 0.05)))
    w = 1.72
    poly = [(-w / 2, -0.15), (w / 2, -0.15), (w / 2 + 0.18, 0), (w / 2, 0.15), (-w / 2, 0.15)]
    for i, y in enumerate((1.85, 1.45, 1.05)):
        q = join(prism(poly, 0.05, WHITE, 0.0), prism([(x * 0.965, k * 0.80) for x, k in poly], 0.012, TAG, 0).move(0, 0, -0.031),
                 prism([(0.60, -0.07), (0.72, 0), (0.60, 0.07)], 0.01, WHITE, 0).move(0, 0, -0.041),
                 box(0.9, 0.035, 0.01, WHITE, 0, (-0.05, 0, -0.041)), cyl(0.055, 0.01, WHITE, 10, (-0.68, 0, -0.046), axis='z'))
        p.append((q if i % 2 == 0 else q.mirror_x()).move(0, y, -0.03))
    p.append(prism([(-1.0, 0.0), (0, 0.26), (1.0, 0.0), (1.0, 0.06), (0, 0.33), (-1.0, 0.06)], 0.34, WOOD, 0).move(0, 2.12, 0.02))
    for s in (-1, 1):
        p.append(pillow(1.02, 0.36, 0.11, 3, 3, SNOW, 0.12).rot(z=-s * 0.255).move(s * 0.50, 2.31, 0.02))
    return done(p, 0.4)


def bench() -> Part:
    p = []
    for s in (-1, 1):
        p.append(tube([[s * 0.65, -0.1, -0.20], [s * 0.65, 0.42, -0.20]], 0.045, WOOD_DARK, 6, caps=False))
        p.append(tube([[s * 0.65, -0.1, 0.22], [s * 0.65, 0.42, 0.20], [s * 0.65, 0.86, 0.32]], 0.045, WOOD_DARK, 6))
        p.append(box(0.07, 0.06, 0.46, WOOD_DARK, 0, (s * 0.65, 0.39, 0)))
    for z in (-0.17, 0.0, 0.17):
        p.append(box(1.8, 0.045, 0.145, WOOD, 0.012, (0, 0.445, z)))
    for y, z in ((0.62, 0.255), (0.80, 0.30)):
        p.append(box(1.8, 0.14, 0.04, WOOD, 0.012).rot(x=0.25).move(0, y, z))
    p.append(pillow(1.76, 0.46, 0.13, 5, 3, SNOW, 0.14, 0.3, 2).move(0, 0.465, -0.02))
    p.append(pillow(1.76, 0.09, 0.05, 4, 2, SNOW, 0.05).move(0, 0.865, 0.315))
    return done(p, 0.4)


def ski_simple(L, col, col2) -> Part:
    """Skija prislonjena na stalak: silueta bez vezova u punoj razradi."""
    ys = [0.0, 0.12, 0.5, 0.88, 0.97, 1.0]
    ws = [0.045, 0.055, 0.037, 0.056, 0.035, 0.008]
    zs = [0.02, 0.0, -0.01, 0.0, 0.03, 0.055]
    rings = [[[-w, y * L, z], [w, y * L, z], [w, y * L, z + 0.018], [-w, y * L, z + 0.018]] for y, w, z in zip(ys, ws, zs)]
    return join(loft(rings, np.array([col, col, col2, col2, col, col]), True, True, 30), box(0.05, 0.30, 0.05, DARK, 0, (0, L * 0.47, -0.035)))


def ski_rack() -> Part:
    p = []
    for s in (-1, 1):
        p.append(prism([(-0.55, 0), (-0.43, 0), (0, 0.98), (0.43, 0), (0.55, 0), (0.06, 1.12), (-0.06, 1.12)], 0.07, WOOD_DARK, 0, 'x').move(s * 1.15, 0, 0))
    for z, y in ((-0.13, 0.92), (0.13, 0.92), (-0.42, 0.18), (0.42, 0.18)):
        p.append(box(2.4, 0.08, 0.05, WOOD, 0, (0, y, z)))
    cols = [(RED, WHITE), (BLUE, YELLOW), (DARK, srgb('4fae5b')), (WHITE, RED), (srgb('e07b1e'), DARK), (srgb('2a7f88'), WHITE), (DARK, RED)]
    for i, x in enumerate((-0.98, -0.66, -0.36, -0.05, 0.28, 0.62, 0.95)):
        for k in (0, 1):
            q = ski_simple(1.60 + 0.03 * (i % 4), *cols[i]).rot(x=-0.33 + 0.02 * k).move(x + 0.02 + 0.105 * k, 0.0, 0.52 - 0.02 * k)
            p.append(q.rot(y=math.pi) if i % 2 else q)
    p.append(pillow(2.4, 0.3, 0.07, 4, 3, SNOW, 0.1).move(0, 0.95, 0))
    return done(p, 0.5)


def summit_cross() -> Part:
    """Drveni križ visine 6 m na kamenom humku, s užadima i injem."""
    from priroda import rock
    p = [rock(0.95, 5, 90).move(-0.45, 0, 0.2), rock(0.85, 8, 80).rot(y=1.9).move(0.5, 0, 0.1), rock(0.7, 14, 70).rot(y=0.7).move(0.05, 0.0, -0.55)]
    p.append(box(0.30, 6.3, 0.30, WOOD, 0.03, (0, 2.85, 0)))
    p.append(box(2.7, 0.28, 0.26, WOOD, 0.03, (0, 4.55, 0)))
    p.append(box(0.40, 0.40, 0.36, STEEL_DARK, 0.03, (0, 4.55, 0)))
    for s in (-1, 1):
        p.append(tube([[s * 1.2, 4.45, 0], [s * 2.0, 0.0, 0.7]], 0.014, STEEL, 4, caps=False))
        p.append(tube([[s * 0.1, 3.4, 0.1], [s * 0.75, 4.42, 0.0]], 0.05, WOOD_DARK, 5, caps=False))
        p.append(pillow(1.15, 0.28, 0.15, 4, 3, SNOW, 0.13).move(s * 0.77, 4.68, 0))
    p.append(pillow(0.34, 0.34, 0.20, 3, 3, SNOW, 0.16).move(0, 5.99, 0))

    def rime(P, N, C):
        # Inje na strani izloženoj vjetru.
        k = np.clip(N[:, 0] * 0.7 + 0.25 * noise3(P, 2.0, 3), 0, 0.75)[:, None]
        return C + (SNOW - C) * k
    return done([join(p).tint(rime)], 0.8, 0.8, -0.3)


def fence() -> Part:
    """Odsječak od 3 m po X; spojevi se nastavljaju jedan na drugi."""
    p = []
    for x in (-1.5, 0.0):
        p.append(cyl(0.06, 1.55, WOOD_DARK, 7, (x, -0.4, 0)))
        p.append(pillow(0.15, 0.15, 0.10, 3, 3, SNOW, 0.07).move(x, 1.14, 0))
    for y, t in ((0.42, 0.02), (0.88, -0.02)):
        p.append(tube([[-1.55, y, -0.07], [0, y + t, -0.07], [1.55, y, -0.07]], 0.05, WOOD, 6, caps=False))
        p.append(pillow(3.06, 0.08, 0.05, 6, 2, SNOW, 0.04, 0.5, 6).move(0, y + 0.04, -0.07))
    return done(p, 0.3, 0.7, -0.4)


def hay_mat() -> Part:
    """Zaštitna strunjača uz stup: crveno-bijelo platno s remenima."""
    p = [box(2.0, 1.85, 0.42, RED, 0.09, (0, 0.80, 0)), box(2.01, 0.34, 0.425, WHITE, 0.09, (0, 1.05, 0))]
    for x in (-0.5, 0.0, 0.5):
        p.append(box(0.035, 1.75, 0.02, shade(RED, 0.5), 0, (x, 0.80, -0.215)))
    for s in (-1, 1):
        p.append(box(0.05, 1.6, 0.44, DARK, 0, (s * 0.80, 0.82, 0)))
    p.append(pillow(1.95, 0.40, 0.13, 5, 3, SNOW, 0.14, 0.3).move(0, 1.70, 0))
    return done(p, 0.5, 0.7, -0.1)


def pole_part(h, color, r=0.0145) -> Part:
    return join(tube([[0, -0.25, 0], [0, h * 0.5, 0], [0, h, 0]], [r, r, r * 0.8], color, 6), cyl(0.035, 0.05, DARK, 8, (0, 0.0, 0), r2=0.025))


def gate_slalom(col) -> Part:
    """Jedna motka: pregibni zglob u tlu, svjetlija traka pri vrhu."""
    return done([pole_part(1.80, col, 0.0150), cyl(0.0165, 0.10, WHITE, 6, (0, 1.55, 0))], 0.2, 0.4)


def gate_giant(col) -> Part:
    """Dvije motke s platnom 0,75 x 0,5 m; ishodište u sredini, platno okomito na smjer vožnje."""
    p = [pole_part(1.90, col).move(s * 0.39, 0, 0) for s in (-1, 1)]
    n, m = 7, 4
    V, C = [], []
    for j in range(m):
        for i in range(n):
            u, v = i / (n - 1), j / (m - 1)
            V.append([(u - 0.5) * 0.76, 1.22 + 0.52 * v + 0.012 * math.sin(u * math.pi), 0.030 * math.sin(u * TAU) * (1 - v * 0.5)])
            C.append(WHITE if 1 <= j <= 2 and 2 <= i <= 4 else col)
    F = [t for j in range(m - 1) for i in range(n - 1) for t in ([j * n + i, (j + 1) * n + i + 1, j * n + i + 1], [j * n + i, (j + 1) * n + i, (j + 1) * n + i + 1])]
    cloth = make(V, F, np.array(C), 180)
    return done([*p, cloth, flip(cloth)], 0.2, 0.4)


def build(path) -> tuple[Glb, dict]:
    g = Glb()
    m = g.material('model', rough=0.8)
    items = [('groomer', groomer), ('snowGun', snow_gun), ('floodlight', floodlight), ('pisteMarker', piste_marker), ('signBoard', sign_board), ('bench', bench),
             ('skiRack', ski_rack), ('summitCross', summit_cross), ('fence', fence), ('hayMat', hay_mat),
             ('gateSlalomRed', lambda: gate_slalom(RED)), ('gateSlalomBlue', lambda: gate_slalom(BLUE)),
             ('gatePanelRed', lambda: gate_giant(RED)), ('gatePanelBlue', lambda: gate_giant(BLUE))]
    for name, fn in items:
        g.node(name, [(fn(), m)])
    g.save(path)
    ref = {s['name']: {'file': 'oprema.glb', 'node': s['name']} for s in g.stats}
    return g, {'props': {k: v for k, v in ref.items() if not k.startswith('gate')}, 'gates': {k: v for k, v in ref.items() if k.startswith('gate')}}
