"""Koliba, restoran, kuće, kućica službe spašavanja, startna kućica i ciljni luk."""
from __future__ import annotations

import math

import numpy as np

from graditelj import SNOW, Glb, Part, bake_ao, box, cull_hidden, cyl, flip, join, lathe, loft, make, pillow, prism, srgb, tube
from liftovi import smooth_path

LOG = srgb('8a5a35')
LOG_DARK = srgb('5a3a24')
PLANK = srgb('70462a')
TRIM = srgb('e4ddcf')
STONE = srgb('8b8781')
PLASTER = srgb('ddd3c0')
DARK = srgb('23272b')
RED = srgb('a9261f')
GREEN = srgb('2f5b46')
STEEL = srgb('8d969e')
WIN = np.array([*srgb('33424d')[:3], 0.0])
LAMP = np.array([*srgb('fff0cf')[:3], 0.0])
SNOWY = SNOW


# Gruba inačica istih zgrada za daljinu: prozori su jedna ploha, a sitni dijelovi se preskaču.
COARSE = False


def shade(c, k):
    return np.array([c[0] * k, c[1] * k, c[2] * k, c[3]])


def face(w, h, color, at) -> Part:
    """Jedna ploha prema -Z: za sve što se ionako ne vidi s druge strane."""
    x, y, z = at
    V = [[x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z]]
    return make(V, [[0, 2, 1], [0, 3, 2]], color, 10)


def window(w, h, frame=TRIM, shutters=None, cross=True) -> Part:
    """Prozor u ravnini XY, lice prema -Z, ishodište u sredini otvora."""
    if COARSE:
        return face(w, h, WIN, (0, 0, -0.10))
    t = 0.07
    p = [box(w + 2 * t, h + 2 * t, 0.12, frame, 0, (0, 0, -0.02)), face(w, h, WIN, (0, 0, -0.086))]
    if cross:
        p.append(face(0.045, h, frame, (0, 0, -0.092)))
        p.append(face(w, 0.045, frame, (0, h * 0.12, -0.092)))
    p.append(box(w + 0.30, 0.08, 0.24, SNOW * np.array([.95, .96, 1, 1]), 0, (0, -h / 2 - t - 0.01, -0.09)))
    if shutters is not None:
        for s in (-1, 1):
            x = s * (w / 2 + t + 0.04 + w * 0.24)
            p.append(box(w * 0.46, h + 0.1, 0.07, shutters, 0, (x, 0, -0.03)))
            for k in (-0.26, 0.26):
                p.append(face(w * 0.36, h * 0.38, shade(shutters, 0.72), (x, k * h, -0.069)))
    return join(p)


def door(w=0.95, h=2.05, col=LOG_DARK, glass=True) -> Part:
    """Ishodište na dnu praga, lice prema -Z."""
    p = [box(w, h, 0.08, col, 0, (0, h / 2, -0.02))]
    for s in (-1, 1):
        p.append(box(0.10, h + 0.1, 0.16, TRIM, 0, (s * (w / 2 + 0.05), h / 2 + 0.05, -0.02)))
    p.append(box(w + 0.3, 0.12, 0.18, TRIM, 0, (0, h + 0.06, -0.02)))
    if glass:
        p.append(box(w * 0.55, h * 0.34, 0.03, WIN, 0, (0, h * 0.70, -0.065)))
    p.append(box(0.04, 0.16, 0.06, STEEL, 0, (w * 0.36, h * 0.48, -0.09)))
    return join(p)


def lamp_wall() -> Part:
    return join(box(0.06, 0.10, 0.16, DARK, 0, (0, 0.10, -0.08)), box(0.15, 0.22, 0.15, LAMP, 0, (0, -0.05, -0.17)), box(0.20, 0.04, 0.20, DARK, 0, (0, 0.08, -0.17)))


def log_wall(length, height, y0, z, col=LOG, r=0.14, over=0.22) -> list[Part]:
    """Zid od oblica: vanjski polukrug od tri točke po trupcu, zaobljen normalama."""
    p = []
    if COARSE:
        return [face(length, height, shade(col, 0.9), (0, y0 + height / 2, z - r * 0.6))]
    n = max(1, int(round(height / (2 * r * 0.93))))
    step = height / n
    rng = np.random.default_rng(int(length * 100 + height * 10))
    L = length / 2 + over
    for i in range(n):
        yc = y0 + step * (i + 0.5)
        prof = [(0.0, yc - step / 2), (-r * 0.95, yc - step * 0.20), (-r * 0.95, yc + step * 0.20), (0.0, yc + step / 2)]
        V = np.array([[s * L, y, z + dz] for s in (-1, 1) for dz, y in prof])
        q = make(V, [t for k in range(3) for t in ([k, 5 + k, 4 + k], [k, 1 + k, 5 + k])], shade(col, rng.uniform(0.86, 1.1)), 80)
        p.append(q if q.N[..., 2].mean() < 0 else flip(q))
        for s in (-1, 1):
            end = make(np.array([[s * L, y, z + dz] for dz, y in prof]), [[0, 1, 2], [0, 2, 3]], srgb('c39a6b'), 10)
            p.append(end if end.N[..., 0].mean() * s > 0 else flip(end))
    return p


def log_box(w, d, h, y0, r=0.14) -> list[Part]:
    p = [box(w - 0.02, h, d - 0.02, LOG_DARK, 0, (0, y0 + h / 2, 0))]
    p += [q for s in (0, math.pi) for q in [join(log_wall(w, h, y0, -d / 2 - 0.02, r=r)).rot(y=s)]]
    p += [q for s in (math.pi / 2, -math.pi / 2) for q in [join(log_wall(d, h, y0 + r * 0.45, -w / 2 - 0.02, r=r)).rot(y=s)]]
    return p


def planks(w, h, z, col, y0=0.0, n=None, x0=0.0) -> list[Part]:
    """Okomite daske različitih tonova: samo lica, tamni razmaci pripadaju zidu iza njih."""
    if COARSE:
        return [face(w, h, shade(col, 0.9), (x0, y0 + h / 2, z - 0.02))]
    n = n or max(2, int(w / 0.34))
    rng = np.random.default_rng(int(w * 97 + h * 31))
    s = w / n
    q = [face(s * 0.95, h, shade(col, rng.uniform(0.80, 1.12)), (x0 - w / 2 + s * (i + 0.5), y0 + h / 2, z - 0.02)) for i in range(n)]
    return q


def gable_roof(w, d, y, rise, over_x, over_z, seed, snow=0.42, col=LOG_DARK, rafters=True, edge=0.32) -> list[Part]:
    """Dvostrešan krov, sljeme po Z; snijeg je zaobljena naslaga koja visi preko strehe."""
    a = math.atan2(rise, w / 2)
    sl = math.hypot(w / 2, rise) + over_x
    L = d + 2 * over_z
    p = []
    for s in (-1, 1):
        plate = box(sl, 0.14, L, col, 0, (sl / 2, 0, 0))
        if COARSE:
            sn = box(sl + 0.12, snow * 0.8, L + 0.08, SNOWY, 0, (sl / 2 + 0.04, 0.07 + snow * 0.4, 0))
        else:
            sn = pillow(sl + 0.12, L + 0.08, snow, 3, 5, SNOWY, edge, 0.16, seed + s, 0.05).move(sl / 2 + 0.04, 0.07, 0)
        q = join(plate, sn).rot(z=-a).move(0, y + rise + 0.05, 0)
        p.append(q if s > 0 else q.scale(-1, 1, 1))
    if COARSE:
        return p
    p.append(pillow(0.8, L + 0.06, snow * 0.62, 3, 5, SNOWY, 0.36, 0.12, seed + 7).move(0, y + rise + 0.04 + snow * 0.38, 0))
    if rafters:
        for z in (-L / 2 + 0.14, L / 2 - 0.14):
            for s in (-1, 1):
                b = box(sl - 0.05, 0.15, 0.12, col, 0, (sl / 2, -0.14, z)).rot(z=-a).move(0, y + rise + 0.02, 0)
                p.append(b if s > 0 else b.scale(-1, 1, 1))
        for z in (-L / 2 + 0.02, L / 2 - 0.02):
            for s in (-1, 1):
                b = box(sl, 0.24, 0.06, shade(col, 1.25), 0, (sl / 2, -0.02, z)).rot(z=-a).move(0, y + rise + 0.03, 0)
                p.append(b if s > 0 else b.scale(-1, 1, 1))
    return p


def gable_wall(w, rise, d, y, col, n=0) -> list[Part]:
    p = [prism([(-w / 2, y), (w / 2, y), (0, y + rise)], d, col, 0)]
    if n and not COARSE:
        for s in (-1, 1):
            for i in range(n):
                x = -w / 2 + w * (i + 0.5) / n
                h = rise * (1 - abs(x) / (w / 2)) - 0.12
                if h > 0.15:
                    f = face(w / n * 0.95, h, shade(col, 0.85 + 0.22 * ((i * 7) % 5) / 4), (x, y + h / 2, -d / 2 - 0.02))
                    p.append(f if s < 0 else f.rot(y=math.pi))
    return p


def chimney(x, z, y0, h, w=0.75) -> list[Part]:
    rng = np.random.default_rng(int(abs(x * 100) + h * 10))
    p = [box(w, h, w, STONE, 0, (x, y0 + h / 2, z))]
    for r in range(4):
        q = [face(w * rng.uniform(0.35, 0.55), 0.24, shade(STONE, rng.uniform(0.72, 1.2)), (rng.uniform(-0.12, 0.12), y0 + h - 0.3 - i * 0.36, -w / 2 - 0.012)) for i in range(4)]
        p.append(join(q).rot(y=r * math.pi / 2).move(x, 0, z))
    p.append(box(w + 0.18, 0.12, w + 0.18, shade(STONE, 0.75), 0, (x, y0 + h + 0.05, z)))
    p.append(pillow(w + 0.16, w + 0.16, 0.22, 3, 3, SNOWY, 0.22).move(x, y0 + h + 0.10, z))
    return p


def foundation(w, d, h=0.7, col=STONE) -> list[Part]:
    """Kameni temelj: seže ispod tla jer se zgrada spušta na nagib."""
    p = [box(w, h + 1.6, d, col, 0, (0, h - (h + 1.6) / 2, 0))]
    if COARSE:
        return p
    rng = np.random.default_rng(int(w * 10 + d))
    for turn, L, off in ((0, w, d / 2), (math.pi, w, d / 2), (math.pi / 2, d, w / 2), (-math.pi / 2, d, w / 2)):
        n = int(L / 1.0)
        q = [face(L / n * rng.uniform(0.7, 0.95), h * 0.40, shade(col, rng.uniform(0.72, 1.22)), (-L / 2 + L / n * (i + 0.5) + (0.10 if r else -0.04), h * (0.26 + 0.46 * r), -off - 0.012))
             for i in range(n) for r in range(2)]
        p.append(join(q).rot(y=turn))
    return p


def railing(w, y, col=LOG_DARK, step=0.32, h=0.95, snow=True) -> Part:
    """Ograda duž X od okomitih dasaka, ishodište u sredini."""
    if COARSE:
        f = face(w, h * 0.85, col, (0, y + h * 0.55, 0))
        return join(f, flip(f))
    p = [box(w, 0.07, 0.11, SNOWY if snow else col, 0, (0, y + h + 0.05, 0)), box(w, 0.08, 0.10, col, 0, (0, y + h - 0.03, 0)), box(w, 0.06, 0.05, col, 0, (0, y + 0.14, 0))]
    n = max(2, int(w / step))
    for i in range(n):
        f = face(step * 0.62, h - 0.22, shade(col, 1.0 + 0.3 * ((i * 5) % 3) / 2), (-w / 2 + w * (i + 0.5) / n, y + 0.15 + (h - 0.2) / 2, -0.01))
        p += [f, flip(f)]
    return join(p)


def table() -> Part:
    wood = srgb('9a744d')
    p = [box(1.9, 0.06, 0.75, wood, 0, (0, 0.74, 0)), pillow(1.85, 0.7, 0.10, 5, 4, SNOWY, 0.12).move(0, 0.77, 0)]
    for s in (-1, 1):
        p.append(box(1.9, 0.05, 0.28, wood, 0, (0, 0.45, s * 0.72)))
        p.append(box(0.07, 0.72, 0.6, LOG_DARK, 0, (s * 0.7, 0.36, 0)))
        p.append(box(0.07, 0.07, 1.6, LOG_DARK, 0, (s * 0.7, 0.40, 0)))
    return join(p)


def parasol(col) -> Part:
    c = np.array([col, col, SNOWY, SNOWY])
    return join(cyl(0.035, 2.4, STEEL, 6), lathe([(1.45, 1.95), (1.42, 2.02), (0.75, 2.30), (0.0, 2.50)], c, 8, 25), lathe([(0.0, 2.44), (1.45, 1.95)], shade(col, 0.6), 8, 25))


def finish(p, dist, strength) -> Part:
    if COARSE:
        size = [np.linalg.norm(np.ptp(q.T.reshape(-1, 3), axis=0)) for q in p]
        big = [q for q, s in zip(p, size) if q.tris == 2 or s > 10 or (q.tris <= 40 and s > 2.6)]
        return bake_ao(cull_hidden(join(big), 0.0), dist, strength)
    # Temelji se vide na nizbrdici, zato je zamišljeno tlo za rezanje niže od stvarnoga.
    return bake_ao(cull_hidden(join(p), -1.4), dist, strength)


# ---------------------------------------------------------------- zgrade

def hut() -> Part:
    w, d, h, b = 8.4, 6.4, 2.6, 0.7
    p = foundation(w + 0.2, d + 0.2, b) + log_box(w, d, h, b)
    p += gable_wall(w, 2.5, d - 0.05, b + h, PLANK, 22)
    p += gable_roof(w, d, b + h, 2.5, 0.95, 1.1, 21)
    z = -d / 2 - 0.20
    p.append(door().move(-0.9, b, z))
    p.append(lamp_wall().move(-0.05, b + 1.75, z))
    for x in (1.3, 3.0, -2.9):
        p.append(window(0.85, 0.95, TRIM, GREEN).move(x, b + 1.35, z))
    p.append(window(0.8, 0.9, TRIM, GREEN).move(0, b + h + 1.05, -d / 2 - 0.05))
    p.append(window(0.8, 0.9, TRIM, GREEN).rot(y=math.pi).move(0, b + h + 1.05, d / 2 + 0.05))
    for s, r in ((1, -math.pi / 2), (-1, math.pi / 2)):
        for q in (-1.5, 1.5):
            p.append(window(0.9, 0.95, TRIM, GREEN).rot(y=r).move(s * (w / 2 + 0.20), b + 1.35, q))
    # Trijem s klupom i cjepanicama.
    p.append(box(w, 0.12, 1.7, srgb('7c5b3e'), 0, (0, b - 0.08, -d / 2 - 0.95)))
    p.append(box(1.7, 0.18, 0.4, STONE, 0, (-0.9, 0.42, -d / 2 - 2.0)))
    p.append(box(1.7, 0.18, 0.4, STONE, 0, (-0.9, 0.16, -d / 2 - 2.35)))
    p.append(railing(4.2, b, step=0.36).move(2.1, 0, -d / 2 - 1.75))
    p.append(railing(2.2, b, step=0.36).move(-3.1, 0, -d / 2 - 1.75))
    for x in (-w / 2 + 0.1, w / 2 - 0.1):
        p.append(box(0.18, h - 0.1, 0.18, LOG_DARK, 0, (x, b + h / 2, -d / 2 - 1.72)))
        p.append(box(0.16, 0.18, 1.9, LOG_DARK, 0, (x, b + h - 0.08, -d / 2 - 0.9)))
    p.append(box(1.8, 0.07, 0.42, srgb('9a744d'), 0, (2.1, b + 0.42, z - 0.28)))
    for x in (1.4, 2.8):
        p.append(box(0.08, 0.4, 0.36, LOG_DARK, 0, (x, b + 0.2, z - 0.28)))
    rng = np.random.default_rng(5)
    for r in range(4):
        for i in range(8):
            c = shade(srgb('a07c55'), rng.uniform(0.7, 1.15))
            p.append(cyl(0.085, 0.5, c, 6, (w / 2 + 0.24, 0.16 + r * 0.155, -0.9 + (i + 0.5 * (r % 2)) * 0.175), axis='x', crease=20))
    p += chimney(2.4, 1.0, b + h + 0.4, 2.9)
    return finish(p, 1.4, 0.9)


def restaurant() -> Part:
    w, d, b = 17.0, 10.0, 0.6
    p = foundation(w + 0.2, d + 0.2, b)
    p.append(box(w, 3.0, d, PLASTER, 0, (0, b + 1.5, 0)))
    y1 = b + 3.0
    p.append(box(w + 0.1, 2.0, d + 0.1, LOG_DARK, 0, (0, y1 + 1.0, 0)))
    for r in (0, math.pi):
        p.append(join(planks(w, 2.0, -d / 2 - 0.08, PLANK, y1, 44)).rot(y=r))
    p.append(join(planks(d, 2.0, -w / 2 - 0.08, PLANK, y1, 26)).rot(y=math.pi / 2))
    p.append(join(planks(d, 2.0, -w / 2 - 0.08, PLANK, y1, 26)).rot(y=-math.pi / 2))
    p.append(box(w + 0.3, 0.22, d + 0.3, LOG_DARK, 0, (0, y1, 0)))
    # Sljeme po X: krov građen po Z pa zakrenut.
    roof = gable_wall(d, 2.9, w - 0.1, y1 + 2.0, PLANK, 26) + gable_roof(d, w, y1 + 2.0, 2.9, 1.2, 1.2, 31, 0.48)
    p.append(join(roof).rot(y=math.pi / 2))
    z = -d / 2 - 0.04
    # Velika ostakljena stijena prema terasi.
    for i in range(6):
        x = -6.6 + i * 2.35
        if i == 3:
            p.append(door(1.7, 2.3).move(x, b, z))
            p.append(lamp_wall().move(x - 1.2, b + 2.15, z))
            continue
        p.append(window(1.95, 2.05, LOG_DARK, None).move(x, b + 1.35, z))
    for i in range(7):
        p.append(window(0.95, 1.05, TRIM, GREEN).move(-6.9 + i * 2.3, y1 + 1.05, z - 0.09))
    for i in range(6):
        p.append(window(0.95, 1.05, TRIM, GREEN).rot(y=math.pi).move(-6.0 + i * 2.4, y1 + 1.05, d / 2 + 0.13))
        p.append(window(1.0, 1.1, TRIM, None).rot(y=math.pi).move(-6.0 + i * 2.4, b + 1.6, d / 2 + 0.05))
    for s, r in ((1, -math.pi / 2), (-1, math.pi / 2)):
        for q in (-2.7, 0, 2.7):
            p.append(window(1.0, 1.05, TRIM, GREEN).rot(y=r).move(s * (w / 2 + 0.13), y1 + 1.05, q))
            p.append(window(1.2, 1.3, TRIM, None).rot(y=r).move(s * (w / 2 + 0.05), b + 1.6, q))
        p.append(window(1.1, 1.1, TRIM, None).rot(y=r).move(s * (w / 2 + 0.08), y1 + 3.0, 0))
    # Balkon
    p.append(box(w - 1, 0.14, 1.2, LOG_DARK, 0, (0, y1 + 0.02, -d / 2 - 0.6)))
    p.append(railing(w - 1, y1 + 0.06, step=0.40).move(0, 0, -d / 2 - 1.15))
    for x in np.linspace(-w / 2 + 0.8, w / 2 - 0.8, 5):
        p.append(prism([(0, 0), (0, -0.9), (0.9, 0)], 0.14, LOG_DARK, 0).rot(y=math.pi / 2).move(x, y1 - 0.06, -d / 2))
    # Terasa sa stolovima
    tz = -d / 2 - 4.2
    p.append(box(w, 1.8, 8.0, srgb('86654a'), 0, (0, b - 0.92, tz)))
    for i in range(11):
        p.append(box(w - 0.1, 0.02, 0.05, LOG_DARK, 0, (0, b - 0.01, tz - 3.6 + i * 0.72)))
    p.append(railing(6.6, b - 0.02, step=0.42).move(-5.1, 0, tz - 3.9))
    p.append(railing(6.6, b - 0.02, step=0.42).move(5.1, 0, tz - 3.9))
    for s in (-1, 1):
        p.append(railing(7.6, b - 0.02, step=0.42).rot(y=math.pi / 2).move(s * (w / 2 - 0.1), 0, tz))
    for i in range(3):
        p.append(box(3.2, 0.2, 0.42, STONE, 0, (0, b - 0.16 - i * 0.18, tz - 4.2 - i * 0.36)))
    cols = [RED, srgb('d9a21b'), RED, srgb('d9a21b')]
    for i, x in enumerate((-6.3, -3.1, 3.1, 6.3)):
        for k, z in enumerate((tz - 2.0, tz + 0.9)):
            p.append(table().move(x, b, z))
        p.append(parasol(cols[i]).move(x, b, tz - 0.55))
    p += chimney(-4.5, 1.6, y1 + 3.6, 2.6, 0.95)
    p.append(box(4.6, 0.75, 0.10, LOG_DARK, 0, (0.45, y1 + 0.55, -d / 2 - 1.26)))
    p.append(box(4.2, 0.45, 0.04, srgb('e9d9b0'), 0, (0.45, y1 + 0.55, -d / 2 - 1.32)))
    return finish(p, 2.0, 0.9)


def house(w, d, floors, rise, wall_col, wood_col, shutters, seed, cross=False) -> Part:
    """Kuća ili manji hotel: žbukano prizemlje, drveni katovi, balkoni pod zabatom."""
    b, fh = 0.6, 2.7
    p = foundation(w + 0.2, d + 0.2, b)
    p.append(box(w, fh, d, wall_col, 0, (0, b + fh / 2, 0)))
    top = b + fh * floors
    if floors > 1:
        p.append(box(w + 0.12, fh * (floors - 1), d + 0.12, wood_col, 0, (0, (b + fh + top) / 2, 0)))
        for f in range(1, floors):
            p.append(box(w + 0.26, 0.20, d + 0.26, LOG_DARK, 0, (0, b + fh * f, 0)))
            for k in range(1, 6, 2):
                for r, L, off in ((0, w, d / 2), (math.pi, w, d / 2), (math.pi / 2, d, w / 2), (-math.pi / 2, d, w / 2)):
                    p.append(face(L + 0.1, 0.045, shade(wood_col, 0.6), (0, b + fh * f + fh * k / 6, -off - 0.066)).rot(y=r))
    p += gable_wall(w + 0.1, rise, d, top, wood_col, int(w / 0.42))
    p += gable_roof(w, d, top, rise, 1.15, 1.3, seed, 0.5)
    n = int(w // 2.5)
    for f in range(floors):
        y = b + fh * f + 1.42
        for i in range(n):
            x = -w / 2 + w * (i + 0.5) / n
            if f == 0 and i == n // 2:
                p.append(door(1.2, 2.15, LOG_DARK).move(x, b, -d / 2 - 0.02))
                p.append(lamp_wall().move(x + 1.0, b + 2.0, -d / 2 - 0.02))
                p.append(box(1.9, 0.12, 1.1, LOG_DARK, 0, (x, b + 2.5, -d / 2 - 0.55)))
                p.append(pillow(2.0, 1.2, 0.25, 4, 4, SNOWY, 0.22).move(x, b + 2.55, -d / 2 - 0.56))
            else:
                p.append(window(0.95, 1.2, TRIM, shutters).move(x, y, -d / 2 - (0.04 if f == 0 else 0.10)))
            p.append(window(0.95, 1.2, TRIM, shutters).rot(y=math.pi).move(x, y, d / 2 + (0.04 if f == 0 else 0.10)))
        m = int(d // 2.8)
        for i in range(m):
            q = -d / 2 + d * (i + 0.5) / m
            for s, r in ((1, -math.pi / 2), (-1, math.pi / 2)):
                p.append(window(0.95, 1.2, TRIM, shutters).rot(y=r).move(s * (w / 2 + (0.04 if f == 0 else 0.10)), y, q))
        if f >= 1:
            yb = b + fh * f
            p.append(box(w - 0.5, 0.14, 1.15, LOG_DARK, 0, (0, yb, -d / 2 - 0.6)))
            p.append(railing(w - 0.5, yb + 0.05, shade(wood_col, 0.8), 0.40).move(0, 0, -d / 2 - 1.12))
            for x in np.linspace(-w / 2 + 0.6, w / 2 - 0.6, 3):
                p.append(prism([(0, 0), (0, -0.7), (0.7, 0)], 0.14, LOG_DARK, 0).rot(y=math.pi / 2).move(x, yb - 0.06, -d / 2))
    p.append(window(1.1, 1.2, TRIM, shutters).move(0, top + rise * 0.36, -d / 2 - 0.08))
    p.append(window(1.1, 1.2, TRIM, shutters).rot(y=math.pi).move(0, top + rise * 0.36, d / 2 + 0.08))
    if cross:
        # Poprečni zabat na krovu za veći hotel.
        for s in (-1, 1):
            c = gable_wall(3.6, 1.5, 0.2, 0, wood_col, 9) + [window(1.3, 0.9, TRIM, None).move(0, 0.55, -0.15)] + gable_roof(3.6, 2.6, 0, 1.5, 0.5, 0.35, seed + 3, 0.34, rafters=False, edge=0.25)
            p.append(join(c).rot(y=-s * math.pi / 2).move(s * (w / 2 - 0.4), top + 0.55, 0))
    p += chimney(w * 0.2, d * 0.2, top + rise * 0.35, rise * 0.9 + 0.6, 0.8)
    return finish(p, 1.9, 0.9)


def patrol_hut() -> Part:
    w, d, h, b = 4.6, 3.6, 2.4, 0.35
    red = srgb('b32a22')
    p = foundation(w + 0.2, d + 0.2, b)
    p.append(box(w, h, d, red, 0, (0, b + h / 2, 0)))
    for r, L, off in ((0, w, d / 2), (math.pi, w, d / 2), (math.pi / 2, d, w / 2), (-math.pi / 2, d, w / 2)):
        p.append(join([box(L + 0.03, 0.03, 0.03, shade(red, 0.55), 0, (0, b + h * k / 9, -off - 0.012)) for k in range(1, 9)]).rot(y=r))
    p += gable_wall(w, 1.3, d - 0.02, b + h, red)
    p += gable_roof(w, d, b + h, 1.3, 0.6, 0.6, 41, 0.34)
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.append(box(0.16, h, 0.16, TRIM, 0, (sx * w / 2, b + h / 2, sz * d / 2)))
    z = -d / 2 - 0.02
    p.append(door(0.95, 2.0, TRIM).move(-1.1, b, z))
    p.append(window(1.3, 0.95, TRIM).move(0.95, b + 1.4, z))
    for s, r in ((1, -math.pi / 2), (-1, math.pi / 2)):
        p.append(window(1.1, 0.95, TRIM).rot(y=r).move(s * (w / 2 + 0.02), b + 1.4, 0))
    # Bijeli križ na zabatu
    p.append(cyl(0.42, 0.05, TRIM, 20, (0, b + h + 0.38, -d / 2 - 0.05), axis='z'))
    p.append(box(0.16, 0.52, 0.05, red, 0, (0, b + h + 0.38, -d / 2 - 0.075)))
    p.append(box(0.52, 0.16, 0.05, red, 0, (0, b + h + 0.38, -d / 2 - 0.077)))
    p.append(lamp_wall().move(-0.35, b + 1.95, z))
    # Čunj za spašavanje prislonjen na bočni zid
    hull = [np.array([[x * k, y, z] for x, z in ((-0.26, 0.0), (0.26, 0.0), (0.22, 0.16), (-0.22, 0.16))]) for y, k in ((0.35, 1), (1.7, 1), (2.15, 0.6))]
    p.append(loft(hull, srgb('e07b1e'), True, True, 40).rot(y=-math.pi / 2, z=0).move(w / 2 + 0.12, 0, 1.25))
    return finish(p, 1.2, 0.9)


def start_house() -> Part:
    """Startna kućica: podij s rampom prema -Z, krov na stupovima i startni štapić na dva stupića."""
    w, d, y = 4.2, 3.6, 0.9
    blue = srgb('1f4f8a')
    p = [box(w, 1.9, d, SNOWY, 0.12, (0, y - 0.95, 0.6))]
    ramp = [(-1.2, y), (-1.2, -0.9), (-4.6, -0.9), (-4.6, 0.02), (-2.6, y - 0.42)]
    p.append(prism(ramp, 2.4, SNOWY, 0.0).rot(y=-math.pi / 2))
    for sx in (-1, 1):
        for sz in (-0.95, 2.2):
            p.append(box(0.16, 2.7, 0.16, LOG_DARK, 0, (sx * (w / 2 - 0.12), y + 1.3, sz)))
        p.append(join(planks(3.1, 1.5, 0, blue, 0, 9)).rot(y=math.pi / 2).move(sx * (w / 2 - 0.1), y + 0.05, 0.62))
        p.append(box(0.12, 0.10, 3.3, TRIM, 0, (sx * (w / 2 - 0.1), y + 1.58, 0.62)))
    p.append(join(planks(w - 0.3, 2.3, 0, blue, 0, 11)).move(0, y + 0.05, 2.28))
    p += gable_roof(w, 3.9, y + 2.6, 0.95, 0.5, 0.35, 51, 0.32)
    p.append(box(w + 0.1, 0.55, 0.12, blue, 0, (0, y + 2.42, -1.12)))
    p.append(box(1.9, 0.34, 0.05, TRIM, 0, (0, y + 2.42, -1.20)))
    # Startna vrata: dva stupića, lijevo mjerni uređaj; štapić je sitan ali čitljiv.
    for sx in (-1, 1):
        p.append(box(0.12, 0.62, 0.12, srgb('d9a21b'), 0, (sx * 0.42, y + 0.30, -1.15)))
    p.append(box(0.18, 0.16, 0.18, DARK, 0, (0.42, y + 0.60, -1.15)))
    p.append(tube([[0.38, y + 0.58, -1.17], [-0.36, y + 0.58, -1.17]], 0.014, RED, 5))
    p.append(box(0.40, 0.30, 0.10, DARK, 0, (1.45, y + 2.0, -1.12)))
    p.append(box(0.34, 0.24, 0.03, np.array([*srgb('ff4a2a')[:3], 0.0]), 0, (1.45, y + 2.0, -1.18)))
    return finish(p, 1.2, 0.8)


def finish_arch() -> Part:
    """Napuhani ciljni luk, unutarnje širine 12 m."""
    pts = [(-6.7, -0.2), (-6.7, 1.6), (-6.45, 3.0), (-5.6, 4.2), (-4.2, 4.75), (0, 4.85), (4.2, 4.75), (5.6, 4.2), (6.45, 3.0), (6.7, 1.6), (6.7, -0.2)]
    red, white = srgb('c02a22'), srgb('eceff2')
    P = smooth_path([[x, y, 0] for x, y in pts], 3)
    p = []
    # Pojasevi su zasebni odsječci da prijelaz crveno-bijelo ostane oštar.
    n = len(P)
    cuts = [0, 6, 9, 13, 17, 21, 24, n - 1]
    for i, (a, b) in enumerate(zip(cuts[:-1], cuts[1:])):
        p.append(tube(P[a:b + 1], 0.66, red if i % 2 == 0 else white, 12, caps=False, up=(0, 0, 1), crease=180))
    for s in (-1, 1):
        p.append(cyl(0.86, 0.35, shade(red, 0.6), 14, (s * 6.7, -0.1, 0), bevel=0.08))
        p.append(tube([[s * 6.6, 2.9, 0], [s * 8.2, 0, 1.9]], 0.012, DARK, 4, caps=False))
        p.append(tube([[s * 6.6, 2.9, 0], [s * 8.2, 0, -1.9]], 0.012, DARK, 4, caps=False))
    p.append(box(7.4, 1.0, 0.10, srgb('16395f'), 0, (0, 4.75, -0.68)))
    p.append(box(7.4, 1.0, 0.10, srgb('16395f'), 0, (0, 4.75, 0.68)))
    # Kockasta zastavica na natpisu: dva reda polja, bez slova pa vrijedi za sve jezike.
    for f in (-1, 1):
        for i in range(24):
            for r in range(2):
                if (i + r) % 2 == 0:
                    p.append(box(0.28, 0.28, 0.03, white, 0, (-3.22 + i * 0.28, 4.61 + r * 0.28, f * 0.74)))
    p.append(pillow(8.4, 0.9, 0.22, 10, 4, SNOWY, 0.35, 0.3, 4).move(0, 5.38, 0))
    # Mjerni uređaj s okom na oba stupića
    for s in (-1, 1):
        p.append(box(0.14, 0.7, 0.14, srgb('d9a21b'), 0, (s * 5.7, 0.3, 0)))
        p.append(box(0.18, 0.16, 0.22, DARK, 0, (s * 5.7, 0.70, 0)))
    return finish(p, 1.3, 0.7)


def build(path) -> tuple[Glb, dict]:
    global COARSE
    g = Glb()
    m = g.material('model', rough=0.85)
    items = [('hut', hut), ('restaurant', restaurant), ('patrolHut', patrol_hut), ('startHouse', start_house), ('finishArch', finish_arch),
             ('houseA', lambda: house(11.0, 10.0, 2, 3.4, PLASTER, PLANK, GREEN, 61)),
             ('houseB', lambda: house(9.5, 11.5, 3, 3.0, srgb('d8c3a0'), srgb('8a5a35'), RED, 71)),
             ('houseC', lambda: house(12.5, 15.5, 3, 4.0, srgb('e3ddd0'), srgb('5f3f28'), srgb('24425f'), 81, True))]
    index = {}
    for name, fn in items:
        coarse = name in ('hut', 'restaurant', 'houseA', 'houseB', 'houseC')
        g.node(name + ('_lod0' if coarse else ''), [(fn(), m)])
        index[name] = {'file': 'zgrade.glb', 'node': name}
        if coarse:
            COARSE = True
            g.node(name + '_lod1', [(fn(), m)])
            COARSE = False
            index[name]['lods'] = [name + '_lod0', name + '_lod1']
    g.save(path)
    return g, {'props': index}
