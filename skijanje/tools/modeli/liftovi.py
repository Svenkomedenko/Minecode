"""Sjedežnica, gondola, vučnica: nosači, stupovi, kotači i postaje. Uže je u y = 0 kod svega što visi."""
from __future__ import annotations

import math

import numpy as np

from graditelj import SNOW, TAU, Glb, Part, bake_ao, box, cull_hidden, cyl, flip, join, lathe, loft, make, pillow, prism, srgb, tube

STEEL = srgb('8d969e')
STEEL_DARK = srgb('4a5259')
DARK = srgb('1d2126')
RUBBER = srgb('17181a')
PAD = srgb('1f3f66')
RED = srgb('b3261f')
WHITE = srgb('dfe3e6')
GLASS_DARK = srgb('26333d')
WINDOW = np.array([*srgb('2b3a46')[:3], 0.0])
LAMP = np.array([*srgb('fff3d6')[:3], 0.0])
WOOD = srgb('8a5f3a')
CONCRETE = srgb('9a9a96')
YELLOW = srgb('d9a21b')

CHAIR_GAUGE, GONDOLA_GAUGE, TBAR_GAUGE = 2.6, 3.0, 1.2
CHAIR_ROPE, GONDOLA_ROPE, TBAR_ROPE = 4.1, 4.1, 3.6


def baked(p, dist, strength, ground_y=None, **kw) -> Part:
    return bake_ao(cull_hidden(p if isinstance(p, Part) else join(p), ground_y), dist, strength, **kw)


def pipe(pts, r, col=STEEL, sides=6, **kw) -> Part:
    return tube(pts, r, col, sides, **kw)


def smooth_path(pts, n=4) -> np.ndarray:
    """Zaobljeni lomovi (Catmull-Rom), za savijene cijevi."""
    P = np.asarray(pts, float)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(P) - 2):
        for k in range(n):
            t = k / n
            a, b, c, d = P[i - 1:i + 3]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(P[-2])
    return np.array(out)


def grip() -> list[Part]:
    """Stezaljka na užetu: čeljusti, opruga i vodeći kotačići."""
    return [box(0.16, 0.14, 0.46, STEEL_DARK, 0.03, (0, 0.02, 0)), box(0.24, 0.10, 0.22, STEEL, 0.02, (0.03, -0.10, 0)),
            cyl(0.075, 0.05, RUBBER, 10, (0.09, 0.03, -0.16), axis='x'), cyl(0.075, 0.05, RUBBER, 10, (0.09, 0.03, 0.16), axis='x')]


# ---------------------------------------------------------------- sjedežnica

SEAT_Y = -3.6


def chair() -> Part:
    p = grip()
    # Nosač se od stezaljke blago povija unatrag i ulazi u poprečnu gredu okvira.
    p.append(pipe(smooth_path([[0, -0.10, 0], [0, -0.8, 0.06], [0, -1.65, 0.24], [0, -2.02, 0.26]], 3), 0.045, STEEL, 8))
    p.append(box(0.30, 0.14, 0.16, STEEL_DARK, 0.03, (0, -2.02, 0.26)))
    for s in (-1, 1):
        p.append(pipe(smooth_path([[s * 0.10, -2.02, 0.26], [s * 0.80, -2.06, 0.27], [s * 1.07, -2.30, 0.28], [s * 1.10, -3.0, 0.27], [s * 1.10, -3.52, 0.20],
                                   [s * 1.08, -3.66, 0.08], [s * 1.06, -3.68, -0.22]], 3), 0.030, STEEL, 6))
        p.append(box(0.07, 0.05, 0.40, DARK, 0.02, (s * 1.10, -3.30, 0.02)))
    p.append(pipe([[-1.08, -3.70, 0.12], [1.08, -3.70, 0.12]], 0.028))
    p.append(pipe([[-1.06, -3.69, -0.18], [1.06, -3.69, -0.18]], 0.024))
    p.append(pipe([[-1.09, -3.02, 0.29], [1.09, -3.02, 0.29]], 0.024))
    for i in range(4):
        x = (i - 1.5) * 0.525
        p.append(box(0.50, 0.09, 0.47, PAD, 0.035, (x, SEAT_Y - 0.045, -0.03)))
        p.append(box(0.50, 0.56, 0.075, PAD, 0.03, (0, 0, 0)).rot(x=0.20).move(x, SEAT_Y + 0.33, 0.245))
        p.append(box(0.46, 0.035, 0.10, WHITE * np.array([.8, .8, .8, 1]), 0.012, (x, SEAT_Y + 0.60, 0.30)))
    return baked(join(p), 0.7, 0.8, ground=False)


BAR_PIVOT = (0.0, -2.95, 0.27)


def chair_bar() -> Part:
    """Zatvoren položaj, ishodište u osi okretanja."""
    p = []
    front, y = -0.62, -0.28
    for s in (-1, 1):
        p.append(pipe(smooth_path([[s * 1.0, 0, 0], [s * 1.0, 0.03, -0.35], [s * 1.0, y + 0.08, front + 0.06], [s * 0.94, y, front]], 3), 0.022, STEEL, 6))
    p.append(pipe([[-0.96, y, front], [0.96, y, front]], 0.026, RUBBER, 8))
    p.append(pipe([[-1.0, 0, 0], [1.0, 0, 0]], 0.018, STEEL_DARK))
    for s in (-1, 1):
        x = s * 0.525
        p.append(pipe(smooth_path([[x, y, front], [x, -0.70, front - 0.09], [x, -1.10, front - 0.02]], 3), 0.022, STEEL, 6))
        p.append(pipe([[x - 0.42, -1.10, front - 0.02], [x + 0.42, -1.10, front - 0.02]], 0.030, RUBBER, 8))
    return baked(join(p), 0.3, 0.5, ground=False, rays=48)


def chair_lod() -> Part:
    p = [tube([[0, 0, 0], [0, -2.05, 0.26]], 0.06, STEEL, 3, caps=False), box(2.1, 0.06, 0.06, STEEL, 0, (0, -2.05, 0.26)),
         box(2.1, 0.09, 0.48, PAD, 0, (0, SEAT_Y - 0.04, -0.03)), box(2.1, 0.55, 0.07, PAD, 0, (0, SEAT_Y + 0.33, 0.25)),
         tube([[-1.1, -2.05, 0.27], [-1.1, -3.6, 0.2]], 0.045, STEEL, 3, caps=False), tube([[1.1, -2.05, 0.27], [1.1, -3.6, 0.2]], 0.045, STEEL, 3, caps=False)]
    return join(p)


# ---------------------------------------------------------------- gondola

FLOOR = -3.8
SILL = -2.92
ROOF = -1.72
DOOR_HALF = 0.55


def rounded(w, d, r, y, n=4) -> np.ndarray:
    """Zaobljeni pravokutnik, suprotno od kazaljke gledano odozgo, počinje na sredini +X stranice."""
    pts = [(w / 2, 0)]
    for cx, cz, a0 in ((w / 2 - r, -(d / 2 - r), 0), (-(w / 2 - r), -(d / 2 - r), 1), (-(w / 2 - r), d / 2 - r, 2), (w / 2 - r, d / 2 - r, 3)):
        for k in range(n + 1):
            a = (a0 + k / n) * TAU / 4
            pts.append((cx + r * math.cos(a), cz - r * math.sin(a)))
    return np.array([[x, y, z] for x, z in pts])


def cabin_ring(y, inset=0.0) -> np.ndarray:
    """Presjek kabine: najširi u razini prozorskog ruba, prema podu i krovu uži."""
    t = np.interp(y, [FLOOR - 0.14, FLOOR, -3.35, SILL, -2.3, ROOF], [0.80, 0.90, 0.975, 1.0, 0.985, 0.93])
    return rounded(1.98 * t - 2 * inset, 2.16 * t - 2 * inset, 0.34 * t, y)


def open_ring(y, inset=0.0) -> np.ndarray:
    """Isti presjek bez otvora vrata na +X strani."""
    q = cabin_ring(y, inset)[1:]
    x = q[0][0]
    a = np.array([[x, y, -DOOR_HALF]])
    b = np.array([[x, y, DOOR_HALF]])
    # Prvi luk počinje kod -Z ugla: prije njega dolazi dovratak, na kraju drugi dovratak.
    return np.vstack([a, q, b])


def shell(ys, color, thick=0.045) -> list[Part]:
    out = [open_ring(y) for y in ys]
    inn = [open_ring(y, thick) for y in ys]
    a = loft(out, color, closed=False, caps=False, crease=50)
    c = np.array([0, np.mean(ys), 0])
    out_ok = ((a.T.mean(1) - c) * a.N.mean(1)).sum() > 0
    a = a if out_ok else flip(a)
    b = loft(inn, srgb('b9bec2'), closed=False, caps=False, crease=50)
    in_ok = ((b.T.mean(1) - c) * b.N.mean(1)).sum() < 0
    b = b if in_ok else flip(b)
    rim = loft([out[-1], inn[-1]], DARK, closed=False, caps=False)
    rim = rim if rim.N[..., 1].mean() > 0 else flip(rim)
    ends = []
    for k in (0, -1):
        strip = loft([[o[k] for o in out], [i[k] for i in inn]], DARK, closed=False, caps=False)
        want = 1 if k == 0 else -1
        ends.append(strip if strip.N[..., 2].mean() * want > 0 else flip(strip))
    return [a, b, rim, *ends]


def band(idx, color, inset=0.0, ys=(SILL, -2.3, ROOF)) -> Part:
    rows = [open_ring(y, inset)[idx] for y in ys]
    p = loft(rows, color, closed=False, caps=False, crease=60)
    c = np.array([0, -2.4, 0])
    return p if ((p.T.mean(1) - c) * p.N.mean(1)).sum() > 0 else flip(p)


def two_sided(p: Part) -> Part:
    return join(p, flip(p))


def cabin_parts():
    red, frame = RED, DARK
    p = []
    base = [open_ring(FLOOR - 0.14, 0.06), open_ring(FLOOR - 0.05)]
    under = loft(base, frame, closed=False, caps=False)
    p.append(under if under.N[..., 1].mean() < 0 else flip(under))
    p += shell([FLOOR - 0.05, -3.66, -3.66, -3.35, -3.14, -3.14, SILL], np.array([frame, frame, red, red, red, WHITE, WHITE]))
    # Pod i donja ploča.
    for y, ins, up, col in ((FLOOR, 0.02, True, srgb('4b4f53')), (FLOOR - 0.14, 0.06, False, frame)):
        r = cabin_ring(y, ins)
        c = r.mean(0)
        f = make(np.vstack([c, r]), [[0, 1 + i, 1 + (i + 1) % len(r)] for i in range(len(r))], col)
        p.append(f if (f.N[..., 1].mean() > 0) == up else flip(f))
    p.append(box(0.10, 0.10, 2 * DOOR_HALF, STEEL_DARK, 0, (0.90, FLOOR - 0.06, 0)))
    # Stupovi: četiri zaobljena ugla i dovratci.
    n = len(open_ring(0))
    corners = [3 + 5 * k for k in range(4)]
    for i in corners:
        p.append(tube([open_ring(y, 0.03)[i] for y in (SILL - 0.02, -2.3, ROOF)], 0.052, frame, 5, caps=False))
    for s in (-1, 1):
        rows = [cabin_ring(y)[0] for y in (FLOOR, SILL, -2.3, ROOF)]
        p.append(tube([[r[0] - 0.02, r[1], s * (DOOR_HALF + 0.035)] for r in rows], 0.05, frame, 4, caps=False, phase=TAU / 8))
    # Krov s okapnicom, strop i žlijeb za skije.
    lip = [cabin_ring(ROOF, -0.05) + [0, y, 0] for y in (0.0, 0.05)]
    dome = [rounded(1.98 * k, 2.16 * k, 0.36 * k, ROOF + y) for k, y in ((0.90, 0.13), (0.72, 0.21), (0.30, 0.26))]
    p.append(loft([*lip, *dome], np.array([DARK, WHITE, WHITE, WHITE, WHITE]), True, True, 60))
    # Klupe, nasloni i rukohvat.
    for s in (-1, 1):
        p.append(box(1.60, 0.07, 0.40, srgb('3a4148'), 0.03, (0, FLOOR + 0.46, s * 0.74)))
        p.append(box(1.56, 0.40, 0.05, srgb('3a4148'), 0, (0, FLOOR + 0.22, s * 0.90)))
        p.append(box(1.60, 0.36, 0.06, srgb('3a4148'), 0.025, (0, FLOOR + 0.72, s * 0.965)))
    p.append(pipe([[0, FLOOR, 0], [0, ROOF, 0]], 0.02, STEEL, 6, caps=False))
    # Nosač do užeta: dvije cijevi u okviru s prigušenjem.
    p += grip()
    p.append(box(0.42, 0.10, 0.62, STEEL_DARK, 0.03, (0, ROOF + 0.30, 0)))
    p.append(pipe(smooth_path([[0, ROOF + 0.32, 0], [0, -0.95, 0], [0, -0.55, 0], [0, -0.10, 0]], 2), [0.07] * 5 + [0.055, 0.05], STEEL, 8))
    for s in (-1, 1):
        p.append(pipe([[0, -0.75, 0], [0, ROOF + 0.33, s * 0.27]], 0.022, STEEL, 5, caps=False))
        # Košare za skije uz vrata.
        x = 1.04
        p.append(box(0.10, 0.05, 0.30, STEEL_DARK, 0, (x, -3.30, s * 0.86)))
        p.append(box(0.10, 0.12, 0.30, STEEL_DARK, 0.02, (x - 0.02, -3.62, s * 0.86)))
    body = bake_ao(join(p), 0.9, 0.75, ground=False)

    tint = np.array([0.42, 0.58, 0.66, 0.32])
    k = {'inset': 0.02}
    sides = [list(range(a, b + 1)) for a, b in zip([0, *corners], [*corners, n - 1])]
    glass = join(*[band(ix, tint, **k) for ix in sides])
    return body, two_sided(glass)


def cabin_door(side: int):
    """Krilo vrata: donja ploča i okvir oko prozora, u zatvorenom položaju na +X strani."""
    ys = (FLOOR + 0.01, -3.35, SILL, -2.3, ROOF - 0.03)
    x = {y: cabin_ring(y)[0][0] + 0.035 for y in ys}
    z0, z1 = sorted((0.006 * side, DOOR_HALF * side))
    pts = [[x[y], y] for y in ys]
    p = []
    low = (ys[0], -3.66, -3.66, -3.35, -3.14, -3.14, SILL)
    xs = np.interp(low, ys, [x[y] for y in ys])
    p.append(loft([[[a + o, y, z] for o, z in ((0, z0), (0, z1), (-0.04, z1), (-0.04, z0))] for a, y in zip(xs, low)],
                  np.array([DARK, DARK, RED, RED, RED, WHITE, WHITE]), True, True, 50))
    for z in (z0 + 0.03, z1 - 0.03):
        p.append(tube([[a - 0.02, b, z] for a, b in pts[2:]], 0.032, DARK, 4, caps=False, phase=TAU / 8))
    p.append(box(0.045, 0.06, z1 - z0, DARK, 0, (x[ys[-1]] - 0.02, ROOF - 0.05, (z0 + z1) / 2)))
    g = loft([[[x[y] - 0.02, y, z] for z in (z0 + 0.03, z1 - 0.03)] for y in ys[2:]], np.array([0.42, 0.58, 0.66, 0.32]), False, False)
    return baked(join(p), 0.3, 0.4, ground=False, rays=48), two_sided(g)


def cabin_lod() -> Part:
    def r(w, d, y):
        return np.array([[w / 2, y, -d / 2], [-w / 2, y, -d / 2], [-w / 2, y, d / 2], [w / 2, y, d / 2]])
    a = loft([r(1.6, 1.8, FLOOR - 0.14), r(1.9, 2.1, SILL)], RED, True, True, 30)
    b = loft([r(1.9, 2.1, SILL), r(1.78, 1.98, ROOF)], GLASS_DARK, True, False, 30)
    c = loft([r(1.86, 2.06, ROOF), r(0.9, 1.0, ROOF + 0.24)], WHITE, True, True, 30)
    b = b if ((b.T.mean(1) - [0, -2.4, 0]) * b.N.mean(1)).sum() > 0 else flip(b)
    return join(a, b, c, tube([[0, ROOF + 0.2, 0], [0, 0, 0]], 0.07, STEEL, 4, caps=False), box(0.16, 0.14, 0.46, STEEL_DARK, 0, (0, 0.02, 0)))


# ---------------------------------------------------------------- vučnica

def tbar() -> Part:
    p = grip()
    p.append(pipe([[0, -0.12, 0], [0, -0.42, 0]], 0.028, STEEL, 6))
    p.append(cyl(0.21, 0.15, RED, 18, (-0.075, -0.60, 0), axis='x', bevel=0.03))
    p.append(cyl(0.09, 0.19, STEEL_DARK, 10, (-0.095, -0.60, 0), axis='x', bevel=0.015))
    p.append(cyl(0.045, 0.10, DARK, 8, (0, -0.88, 0)))
    return baked(join(p), 0.4, 0.6, ground=False)


def tbar_bar() -> Part:
    """T: ishodište na vrhu motke gdje se hvata uže; poprečna drška je na dnu."""
    p = [cyl(0.03, 0.05, DARK, 8, (0, -0.05, 0)), pipe([[0, -0.04, 0], [0, -1.08, 0]], 0.019, srgb('c9b48a'), 8)]
    p.append(tube(smooth_path([[-0.50, -1.09, 0], [-0.32, -1.145, 0], [0, -1.12, 0], [0.32, -1.145, 0], [0.50, -1.09, 0]], 3), [0.024] + [0.030] * 11 + [0.024], RED, 8))
    p.append(box(0.12, 0.14, 0.075, DARK, 0.02, (0, -1.09, 0)))
    return baked(join(p), 0.2, 0.5, ground=False, rays=48)


# ---------------------------------------------------------------- stupovi

def tower_tube() -> Part:
    def col(P):
        k = np.clip(P[:, 1:2], 0, 1)
        return np.hstack([STEEL[:3] * (0.62 + 0.38 * np.clip(k * 9, 0, 1)), np.ones((len(P), 1))])
    return tube([[0, -0.15, 0], [0, 0.10, 0], [0, 0.55, 0], [0, 1.0, 0]], [0.42, 0.40, 0.34, 0.28], col, 14, caps=False)


def tower_base() -> Part:
    p = [cyl(0.95, 1.1, CONCRETE, 16, (0, -0.75, 0), r2=0.80, bevel=0.05), cyl(0.58, 0.05, STEEL_DARK, 16, (0, 0.35, 0))]
    for i in range(10):
        a = i / 10 * TAU
        p.append(cyl(0.035, 0.09, STEEL, 5, (0.51 * math.cos(a), 0.38, 0.51 * math.sin(a))))
    ring = lathe([(0.98, -0.1), (0.95, 0.10), (0.80, 0.20), (0.60, 0.16)], SNOW, 16, 180)
    return baked(join([*p, ring]), 0.6, 0.7)


def sheaves(x, n, r, length) -> list[Part]:
    """Baterija kotača: kotači nose uže odozdo, svaka dva na svojoj klackalici."""
    p = []
    zs = np.linspace(-length / 2, length / 2, n)
    s = np.sign(x)
    for z in zs:
        p.append(lathe([(r * 0.35, -0.035), (r, -0.035), (r, 0.035), (r * 0.35, 0.035)], RUBBER, 9, 40).rot(z=math.pi / 2).move(x, -r - 0.025, z))
        p.append(cyl(r * 0.36, 0.10, STEEL, 6, (x - 0.05, -r - 0.025, z), axis='x'))
    for a, b in zip(zs[::2], zs[1::2]):
        p.append(box(0.035, 0.09, b - a + 0.12, STEEL_DARK, 0, (x - s * 0.075, -r - 0.05, (a + b) / 2)))
    p.append(prism([(-length * 0.36, -0.02), (length * 0.36, -0.02), (length * 0.10, -0.24), (-length * 0.10, -0.24)], 0.05, STEEL_DARK, 0, 'x').move(x - s * 0.13, -r - 0.05, 0))
    return p


def walkway(x, length) -> list[Part]:
    """Uska staza s ogradom uz kotače, kakvu imaju stvarni stupovi."""
    s = np.sign(x)
    w = x + s * 0.55
    p = [box(0.42, 0.04, length, STEEL_DARK, 0, (w, -0.72, 0))]
    for z in np.linspace(-length / 2 + 0.05, length / 2 - 0.05, 3):
        p.append(tube([[w + s * 0.2, -0.72, z], [w + s * 0.2, 0.30, z]], 0.018, YELLOW, 4, caps=False))
    for y in (-0.2, 0.30):
        p.append(tube([[w + s * 0.2, y, -length / 2], [w + s * 0.2, y, length / 2]], 0.018, YELLOW, 4, caps=False))
    return p


def tower_head(half, n, r, length, detail=True) -> Part:
    y = -0.58
    arm = [(-half - 0.35, y - 0.07), (-half - 0.35, y + 0.07), (-0.4, y + 0.16), (0.4, y + 0.16), (half + 0.35, y + 0.07), (half + 0.35, y - 0.07), (0.45, y - 0.24), (-0.45, y - 0.24)]
    if not detail:
        p = [prism(arm, 0.26, STEEL, 0)]
        for s in (-1, 1):
            p += [box(0.10, 0.42, length, RUBBER, 0, (s * half, -0.24, 0)), box(0.42, 0.04, length, STEEL_DARK, 0, (s * (half + 0.55), -0.72, 0))]
        return join(p)
    p = [prism(arm, 0.28, STEEL, 0.03), cyl(0.36, 0.12, STEEL_DARK, 14, (0, y - 0.36, 0))]
    for s in (-1, 1):
        p += sheaves(s * half, n, r, length) + walkway(s * half, length * 0.85)
        p.append(box(0.10, 0.30, 0.20, STEEL_DARK, 0.02, (s * (half - 0.14), -0.42, 0)))
        # Montažni okvir iznad užadi.
        p.append(pipe([[s * 0.75, y + 0.1, 0], [s * 1.0, 0.85, 0]], 0.045, STEEL, 5, caps=False))
    p.append(box(2 * half + 0.3, 0.12, 0.10, STEEL, 0.02, (0, 0.88, 0)))
    p.append(pillow(1.6, 0.24, 0.09, 4, 3, SNOW, 0.10).move(0, y + 0.14, 0))
    return baked(join(p), 0.6, 0.7, ground=False, rays=64)


def tower_head_tbar() -> Part:
    h, y = TBAR_GAUGE, -0.40
    p = [prism([(-h - 0.2, y - 0.05), (-h - 0.2, y + 0.05), (0, y + 0.10), (h + 0.2, y + 0.05), (h + 0.2, y - 0.05), (0, y - 0.16)], 0.16, STEEL, 0.02),
         cyl(0.24, 0.08, STEEL_DARK, 10, (0, y - 0.22, 0))]
    for s in (-1, 1):
        p += sheaves(s * h, 2, 0.17, 0.5)[:-1]
        p.append(box(0.06, 0.24, 0.14, STEEL_DARK, 0.01, (s * h - s * 0.12, -0.29, 0)))
    p.append(pillow(1.3, 0.15, 0.06, 4, 3, SNOW, 0.07).move(0, y + 0.08, 0))
    return baked(join(p), 0.5, 0.7, ground=False, rays=64)


def bullwheel() -> Part:
    """Polumjer 1 po dnu žlijeba; visina je stvarna jer se mjeri samo XZ."""
    n = 28
    rim = lathe([(0.90, -0.09), (1.06, -0.09), (1.06, -0.05), (0.985, 0.0), (1.06, 0.05), (1.06, 0.09), (0.90, 0.09), (0.90, -0.09)],
                np.array([YELLOW, YELLOW, RUBBER, RUBBER, RUBBER, YELLOW, YELLOW, YELLOW]), n, 40)
    p = [rim, cyl(0.17, 0.30, STEEL_DARK, 14, (0, -0.15, 0), bevel=0.02)]
    for i in range(6):
        a = i / 6 * TAU
        p.append(box(0.78, 0.10, 0.07, YELLOW, 0, (0.53, 0, 0)).rot(y=a))
    return baked(join(p), 0.3, 0.6, ground=False, rays=64)


# ---------------------------------------------------------------- postaje

def capsule_section(hw, y0, y1, r) -> np.ndarray:
    """Poprečni presjek kućišta: ravno dno, zaobljeni gornji rubovi."""
    pts = [(-hw + 0.25, y0), (hw - 0.25, y0), (hw, y0 + 0.25)]
    for k in range(4):
        a = k / 3 * TAU / 4
        pts.append((hw - r + r * math.cos(a), y1 - r + r * math.sin(a)))
    for k in range(4):
        a = TAU / 4 + k / 3 * TAU / 4
        pts.append((-hw + r + r * math.cos(a), y1 - r + r * math.sin(a)))
    pts.append((-hw, y0 + 0.25))
    return np.array(pts)


def housing(hw, z0, z1, y0, y1, r) -> list[Part]:
    """Kućište nad kotačem: zaobljeni krajevi, tamni pojas prozora i snijeg na krovu."""
    ts = [(z0, 0.55, 0.45), (z0 + 0.25, 0.80, 0.22), (z0 + 0.8, 0.96, 0.06), (z0 + 1.6, 1, 0), (z1 - 1.8, 1, 0), (z1 - 0.9, 0.93, 0.05), (z1 - 0.3, 0.74, 0.2), (z1, 0.5, 0.4)]
    rings = []
    for z, w, dy in ts:
        c = capsule_section(hw * w, y0 + dy * 0.3, y1 - dy, r * w)
        rings.append(np.column_stack([c, np.full(len(c), z)]))

    def col(P):
        t = (P[:, 1] - y0) / (y1 - y0)
        c = np.where((t < 0.10)[:, None], DARK, WHITE)
        return c
    body = loft(rings, col, True, True, 40)
    L = z1 - z0
    p = [body]
    for s in (-1, 1):
        x = s * (hw + 0.005)
        p.append(box(0.03, 0.42, L - 4.2, DARK, 0, (x, y0 + 0.62, (z0 + z1) / 2)))
        p.append(box(0.04, 0.16, L - 3.9, RED, 0, (x, y0 + 0.30, (z0 + z1) / 2)))
        for i in range(5):
            zc = z0 + 2.4 + (L - 4.8) * (i + 0.5) / 5
            p.append(box(0.035, 0.34, (L - 4.8) / 5 - 0.12, WINDOW, 0, (x + s * 0.01, y0 + 0.62, zc)))
    p.append(pillow(2 * hw - 1.0, L - 1.8, 0.34, 6, 9, SNOW, 0.7, seed=4).move(0, y1 - 0.07, (z0 + z1) / 2))
    return p


def coarse(p) -> list[Part]:
    size = [np.linalg.norm(np.ptp(q.T.reshape(-1, 3), axis=0)) for q in p]
    return [q for q, s in zip(p, size) if s > 9 or (s > 4.4 and q.tris <= 60)]


def station_chair(top: bool, far=False) -> Part:
    g = CHAIR_GAUGE
    y0 = CHAIR_ROPE + 0.42
    # Kućište se pruža od kotača prema liniji: kod donje postaje uzbrdo (-Z).
    p = housing(g + 1.15, -9.0, 4.1, y0, y0 + 1.65, 0.62)
    for z in (0.0, -6.0):
        p.append(tube([[0, -0.6, z], [0, 0.35, z], [0, y0 + 0.1, z]], [0.62, 0.56, 0.46], STEEL, 14, caps=False))
        p.append(cyl(0.95, 0.75, CONCRETE, 14, (0, -0.45, z), bevel=0.05))
        p.append(prism([(-1.7, y0 + 0.05), (1.7, y0 + 0.05), (0.5, y0 - 0.55), (-0.5, y0 - 0.55)], 0.5, STEEL_DARK, 0.03).move(0, 0, z))
    # Vodilice uz kućište po kojima se nosači usporavaju.
    for s in (-1, 1):
        p.append(box(0.12, 0.14, 11.0, STEEL_DARK, 0, (s * (g + 0.28), CHAIR_ROPE + 0.30, -2.6)))
        for k in range(12):
            p.append(cyl(0.16, 0.06, RUBBER, 8, (s * (g + 0.12), CHAIR_ROPE + 0.32, -7.6 + k * 0.9), axis='x'))
        p.append(box(0.10, 0.10, 0.5, LAMP, 0, (s * 1.9, y0 - 0.06, -3.0)))
    if far:
        p = coarse(p)
    if top:
        p = [q.scale(1, 1, -1) for q in p]
    return baked(p, 2.2, 0.85, -0.8)


def operator_cabin() -> Part:
    w, d, h = 2.4, 2.2, 2.35
    wood = srgb('7a4f2e')
    p = [box(w + 0.3, 0.30, d + 0.3, CONCRETE, 0, (0, 0.0, 0)), box(w, 0.95, d, wood, 0, (0, 0.15 + 0.475, 0))]
    p += [box(w + 0.02, 0.05, d + 0.02, srgb('5b3920'), 0, (0, 0.15 + 0.95 * k, 0)) for k in (0.33, 0.66)]
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.append(box(0.12, h - 0.9, 0.12, srgb('5b3920'), 0, (sx * (w / 2 - 0.06), 0.15 + (h + 0.9) / 2, sz * (d / 2 - 0.06))))
    p.append(box(w - 0.08, h - 0.95, d - 0.08, WINDOW, 0, (0, 0.15 + (h + 0.95) / 2, 0)))
    for x in (-0.36, 0.36):
        p.append(box(0.05, h - 0.95, d - 0.04, srgb('5b3920'), 0, (x, 0.15 + (h + 0.95) / 2, 0)))
    p.append(box(0.8, 1.95, 0.06, srgb('5b3920'), 0, (0, 0.15 + 0.98, d / 2 + 0.01)))
    p.append(box(0.5, 0.75, 0.07, WINDOW, 0, (0, 1.65, d / 2 + 0.012)))
    p.append(box(w + 0.9, 0.12, d + 1.0, srgb('5b3920'), 0, (0, 0.15 + h + 0.06, 0)))
    p.append(pillow(w + 0.95, d + 1.05, 0.32, 5, 5, SNOW, 0.28, seed=9).move(0, 0.15 + h + 0.12, 0))
    return baked(p, 1.0, 0.8, -0.1)


def station_gondola(top: bool, far=False) -> Part:
    g = GONDOLA_GAUGE
    hw, z0, z1, hy = 7.0, -12.0, 6.6, 6.1
    timber, wall = srgb('7c5434'), srgb('a99b88')
    y0 = GONDOLA_ROPE + 0.45
    p = [box(2 * hw + 0.6, 0.5, z1 - z0 + 0.6, CONCRETE, 0, (0, -0.22, (z0 + z1) / 2))]
    # Pogon iznad kotača.
    p += [q for q in housing(g + 0.7, -9.4, 3.9, y0, y0 + 1.15, 0.45)[:-1]]
    for z in (0.0, -6.4):
        p.append(tube([[0, 0, z], [0, y0 + 0.1, z]], [0.55, 0.45], STEEL, 12, caps=False))
    # Nosivi okviri: lijepljeni drveni lukovi.
    for z in np.linspace(z0 + 0.4, z1 - 0.4, 5):
        for s in (-1, 1):
            p.append(box(0.32, hy, 0.42, timber, 0, (s * (hw - 0.2), hy / 2, z)))
        arch = [(-hw, hy - 0.05), (hw, hy - 0.05), (hw, hy + 0.32), (0, hy + 1.55), (-hw, hy + 0.32)]
        p.append(prism(arch, 0.26, timber, 0.02).move(0, 0, z))
    # Krovne plohe s debelim snijegom.
    L = z1 - z0 + 1.6
    a = math.atan2(1.25, hw)
    sl = math.hypot(hw, 1.25) + 0.75
    for s in (-1, 1):
        m = box(sl, 0.16, L, srgb('3c4146'), 0, (sl / 2 - 0.02, 0, 0)).rot(z=-a)
        sn = pillow(sl - 0.1, L - 0.1, 0.42, 6, 9, SNOW, 0.4, seed=12 + s).move(sl / 2, 0.08, 0).rot(z=-a)
        q = join(m, sn).move(0, hy + 1.62, (z0 + z1) / 2)
        p.append(q if s > 0 else q.scale(-1, 1, 1))
    # Bočni zidovi: donji puni dio, iznad prozori, otvor za putnike u sredini.
    for s in (-1, 1):
        for a0, a1 in ((z0, -4.0), (0.4, z1)):
            c, l = (a0 + a1) / 2, a1 - a0
            p.append(box(0.22, 1.2, l, wall, 0, (s * hw, 0.6, c)))
            p.append(box(0.10, 3.4, l, WINDOW, 0, (s * hw, 1.2 + 1.7, c)))
            p.append(box(0.22, hy - 4.6, l, timber, 0, (s * hw, 4.6 + (hy - 4.6) / 2, c)))
            for k in range(1, int(l // 1.4) + 1):
                p.append(box(0.16, 3.4, 0.09, DARK, 0, (s * hw, 2.9, a0 + k * l / (int(l // 1.4) + 1))))
        p.append(box(0.24, 0.5, 4.4, timber, 0, (s * hw, 5.3, -1.8)))
        p.append(box(0.10, 0.45, 3.4, RED, 0, (s * (hw + 0.18), 5.3, -1.8)))
    # Stražnji zid s vratima.
    p.append(box(2 * hw, 1.2, 0.22, wall, 0, (0, 0.6, z1)))
    p.append(box(2 * hw, 3.4, 0.10, WINDOW, 0, (0, 2.9, z1)))
    p.append(box(2 * hw, hy - 4.6, 0.22, timber, 0, (0, 4.6 + (hy - 4.6) / 2, z1)))
    for x in np.linspace(-hw, hw, 9)[1:-1]:
        p.append(box(0.09, 3.4, 0.16, DARK, 0, (x, 2.9, z1)))
    for s in (-1, 1):
        for z in (-9, -4.5, 0, 4.5):
            p.append(box(0.18, 0.06, 1.1, LAMP, 0, (s * 5.3, hy - 0.1, z)))
    if far:
        p = coarse(p)
    if top:
        p = [q.scale(1, 1, -1) for q in p]
    return baked(p, 3.5, 0.8, -0.4)


def station_tbar(top: bool) -> Part:
    y = TBAR_ROPE
    p = []
    if not top:
        # Pogonska postaja: nagnuti nosač, motor i uteg.
        p.append(cyl(0.75, 0.7, CONCRETE, 14, (0, -0.4, 1.9), bevel=0.05))
        p.append(tube([[0, -0.2, 2.0], [0, 2.4, 1.8], [0, y + 0.55, 0.2]], [0.30, 0.26, 0.22], STEEL, 12))
        p.append(box(0.62, 0.42, 1.5, STEEL_DARK, 0.05, (0, y + 0.62, 0.30)))
        p.append(cyl(0.22, 0.62, RED, 14, (0, y + 0.55, 0.95), axis='z', bevel=0.04))
        p.append(cyl(0.20, 0.55, STEEL, 12, (0, y + 0.10, 0), bevel=0.03))
        for s in (-1, 1):
            p.append(pipe([[s * 0.1, 0.2, 3.0], [s * 0.1, 2.5, 1.9]], 0.07, STEEL, 6))
        p.append(pillow(0.60, 1.4, 0.18, 4, 5, SNOW, 0.2, seed=3).move(0, y + 0.82, 0.30))
        hut = operator_cabin().scale(0.88).move(-3.6, 0, 1.6)
        p.append(hut)
    else:
        for s in (-1, 1):
            p.append(pipe([[s * 1.5, -0.4, -1.4], [s * 0.18, y + 0.35, -0.1]], 0.11, STEEL, 10, caps=False))
            p.append(cyl(0.42, 0.5, CONCRETE, 12, (s * 1.45, -0.3, -1.35), bevel=0.04))
            p.append(pipe([[s * 0.85, 1.55, -0.78], [0, 1.55, -0.78]], 0.05, STEEL, 6, caps=False))
        p.append(tube([[0, -0.2, 0.0], [0, y + 0.1, 0.0]], [0.24, 0.17], STEEL, 12, caps=False))
        p.append(box(0.60, 0.22, 0.90, STEEL_DARK, 0.04, (0, y + 0.40, -0.1)))
        p.append(cyl(0.16, 0.42, STEEL, 12, (0, y + 0.08, 0), bevel=0.02))
        p.append(box(0.9, 0.55, 0.05, RED, 0, (0, 2.35, 0.24)))
        p.append(pillow(0.62, 0.92, 0.16, 4, 4, SNOW, 0.18, seed=5).move(0, y + 0.51, -0.1))
    return baked(p, 1.6, 0.8, -0.4)


def build(path) -> tuple[Glb, dict]:
    g = Glb()
    m = g.material('model', rough=0.7)
    gl = g.material('glass', rough=0.08, blend=True)

    def add(name, part, mat=m, extras=None):
        g.node(name, [(part, mat)], extras=extras)

    add('chair', chair())
    add('chairBar', chair_bar(), extras={'pivot': list(BAR_PIVOT)})
    add('chairLod', chair_lod())
    body, glass = cabin_parts()
    add('cabin', body)
    add('cabinGlass', glass, gl)
    for s, k in ((-1, 'L'), (1, 'R')):
        d, dg = cabin_door(s)
        add('cabinDoor' + k, d)
        add('cabinDoorGlass' + k, dg, gl)
    add('cabinLod', cabin_lod())
    add('tbar', tbar())
    add('tbarBar', tbar_bar())
    add('towerTube', tower_tube())
    add('towerBase', tower_base())
    add('towerHeadChair', tower_head(CHAIR_GAUGE, 6, 0.21, 2.5))
    add('towerHeadGondola', tower_head(GONDOLA_GAUGE, 8, 0.23, 3.7))
    add('towerHeadChairLod', tower_head(CHAIR_GAUGE, 6, 0.21, 2.5, False))
    add('towerHeadGondolaLod', tower_head(GONDOLA_GAUGE, 8, 0.23, 3.7, False))
    add('towerHeadTbar', tower_head_tbar())
    add('bullwheel', bullwheel())
    add('operatorCabin', operator_cabin())
    from skijas import seated
    add('riderSeated', seated())
    lods = {}
    for k, f in (('Chair', station_chair), ('Gondola', station_gondola), ('Tbar', station_tbar)):
        for w, top in (('liftBottom', False), ('liftTop', True)):
            if k == 'Tbar':
                add(w + k, f(top))
                continue
            add(w + k + '_lod0', f(top))
            # Daleka inačica: samo krupni dijelovi iste postaje.
            add(w + k + '_lod1', f(top, True))
            lods[w + k] = [w + k + '_lod0', w + k + '_lod1']
    g.save(path)
    names = [s['name'] for s in g.stats]
    lifts = {n: {'file': 'liftovi.glb', 'node': n} for n in names if not n.startswith(('liftBottom', 'liftTop'))}
    props = {n: {'file': 'liftovi.glb', 'node': n} for n in ('liftBottomTbar', 'liftTopTbar', 'operatorCabin')}
    props.update({n: {'file': 'liftovi.glb', 'node': n, 'lods': v} for n, v in lods.items()})
    return g, {'lifts': lifts, 'props': props}
