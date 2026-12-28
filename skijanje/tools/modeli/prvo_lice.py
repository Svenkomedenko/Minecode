"""Rukavice, štap, pancerice i skije za pogled iz prvog lica i VR: vidljivi su izbliza i odozgo."""
from __future__ import annotations

import numpy as np

from graditelj import Glb, Part, bake_ao, box, cyl, flip, join, loft, srgb, tube
from skijas import (ACCENT, ANKLE, BLACK, BUFF, GREY, JACKET, METAL, POLE_TIP, REGION, SHELL, TROUSERS, boot, cap, fist_field, mesh, paint, rbox, ski, ski_profile, smax, smin, step)

LEATHER = srgb('3a332e')
RUBBER = srgb('14161a')


def frame(P):
    """Os drške je Y (palac gore), podlaktica dolazi od +Z; dlan desne ruke gleda prema -X."""
    return -P[:, 2], P[:, 1], -P[:, 0]


def glove() -> Part:
    def f(P):
        d, u, n = frame(P)
        g = fist_field(d, u, n, 1.06)
        # Podstavljena nadlanica s dva poprečna šava.
        pad = rbox(np.column_stack([d, u, n]), (-0.030, 0.0, -0.036), (0.034, 0.036, 0.010), 0.009)
        g = smin(g, pad - 0.0015 * np.cos((d + 0.03) * 230), 0.010)
        cuff = cap(P, (0.004, -0.002, 0.090), (0.010, -0.004, 0.165), 0.036, 0.050)
        cuff = smax(cuff, P[:, 2] - 0.160, 0.008)
        d2 = smin(g, cuff, 0.018)
        return d2 + 0.0012 * np.sin(P[:, 2] * 420) * step(0.085, 0.10, P[:, 2]) * step(0.128, 0.115, P[:, 2])
    p = mesh(f, (-0.075, -0.075, -0.07), (0.075, 0.085, 0.18), 0.0032, 760, BLACK, None, 5)
    p = paint(p, [lambda P: 0.029 - P[:, 0], lambda P: P[:, 2] - 0.058, lambda P: 0.006 - P[:, 2], lambda P: np.abs(P[:, 1]) - 0.027], ACCENT)
    p = paint(p, [lambda P: P[:, 0] + 0.004, lambda P: P[:, 2] - 0.085], LEATHER)
    p = paint(p, [lambda P: P[:, 2] - 0.158, lambda P: 0.147 - P[:, 2]], ACCENT)
    # Rukav jakne: otvoren, vidi se samo do lakta.
    ring = lambda c, r, k: [[c[0] + r * np.cos(a), c[1] + r * np.sin(a) * k, c[2]] for a in np.linspace(0, 2 * np.pi, 14, endpoint=False)]
    rows = [((0.010, -0.004, 0.132), 0.038), ((0.010, -0.004, 0.120), 0.050), ((0.011, -0.005, 0.150), 0.054), ((0.014, -0.010, 0.190), 0.051), ((0.018, -0.016, 0.240), 0.058),
            ((0.022, -0.022, 0.290), 0.057), ((0.026, -0.030, 0.360), 0.066)]
    sleeve = loft([ring(c, r, 1.06) for c, r in rows], JACKET, True, False, 70)
    if ((sleeve.T.mean(1) - [0.015, -0.01, 0.2]) * sleeve.N.mean(1))[:, :2].sum() < 0:
        sleeve = flip(sleeve)
    return join(p, sleeve)


def pole_fine() -> Part:
    """Ishodište u sredini drške, vrh štapa prema -Y."""
    g = [tube([[0, -0.062, 0], [0, -0.050, 0], [0, -0.030, 0], [0, -0.010, 0.001], [0, 0.012, 0], [0, 0.034, 0.001], [0, 0.055, 0], [0, 0.068, 0], [0, 0.084, 0], [0, 0.092, 0]],
              [0.011, 0.0165, 0.0145, 0.0160, 0.0145, 0.0160, 0.0150, 0.0215, 0.0200, 0.0120], RUBBER, 12, crease=60)]
    g.append(cyl(0.012, 0.004, ACCENT, 12, (0, 0.092, 0)))
    g.append(tube([[0, -0.06, 0], [0, -0.55, 0], [0, -POLE_TIP + 0.05, 0]], [0.0088, 0.0082, 0.0058], METAL, 10, caps=False))
    g.append(tube([[0, -0.26, 0], [0, -0.60, 0]], [0.0092, 0.0087], JACKET, 10, caps=False))
    g.append(tube([[0, -0.61, 0], [0, -0.63, 0]], [0.0090, 0.0089], ACCENT, 10, caps=False))
    y = -POLE_TIP
    g.append(tube([[0, y + 0.115, 0], [0, y + 0.085, 0], [0, y + 0.078, 0], [0, y + 0.070, 0]], [0.011, 0.018, 0.040, 0.034], RUBBER, 14, crease=30))
    g.append(tube([[0, y + 0.07, 0], [0, y + 0.02, 0], [0, y, 0]], [0.0075, 0.0055, 0.002], METAL, 8))
    # Remen oko zapešća.
    g.append(tube([[0, 0.080, 0.012], [0.028, 0.062, 0.050], [0.036, 0.010, 0.082], [0.012, -0.036, 0.088], [-0.022, -0.020, 0.074], [-0.020, 0.040, 0.040], [0, 0.076, 0.014]], 0.0065, BUFF, 6, caps=False, flat=0.3))
    return join(g)


def ski_fine(second=ACCENT) -> Part:
    zs = np.r_[-0.95, -0.945, -0.93, -0.905, np.linspace(-0.87, -0.68, 5), np.linspace(-0.58, 0.60, 9), 0.68, 0.72, 0.745, 0.752]
    rings = []
    for z in zs:
        w, y = ski_profile(min(z, 0.75))
        t = np.interp(z, [-0.95, -0.8, -0.25, 0.25, 0.75], [.005, .010, .021, .021, .008])
        # Čelični rub, okomita stranica, skošen pokrov s blagim hrptom.
        rings.append([[-w, y, z], [-w, y + 0.003, z], [-w * 0.985, y + 0.003, z], [-w * 0.97, y + t * 0.75, z], [-w * 0.84, y + t, z], [0, y + t * 1.06, z],
                      [w * 0.84, y + t, z], [w * 0.97, y + t * 0.75, z], [w * 0.985, y + 0.003, z], [w, y + 0.003, z], [w, y, z]])
    base = lambda z: np.interp(z, [-0.95, -0.90, -0.84, -0.77, -0.68], [.072, .046, .020, .005, 0.0])
    p = loft(rings, SHELL, True, True, 25)
    cen, up = p.T.mean(1), p.N.mean(1)[:, 1]
    p.C[up > 0.80] = JACKET
    p.C[(cen[:, 1] - base(cen[:, 2]) < 0.0032) & (up > -0.5)] = METAL
    top = lambda P: 0.007 - P[:, 1] + base(P[:, 2])
    s = lambda P: P[:, 2] + 1.1 * P[:, 0]
    for a, b, col in ((-0.56, -0.36, second), (-0.62, -0.585, BLACK), (-0.345, -0.335, BLACK), (0.42, 9.0, BLACK), (0.47, 0.56, second)):
        p = paint(p, [top, lambda P: a - s(P), lambda P: s(P) - b], col)
    q = [p, box(0.064, 0.012, 0.50, SHELL, 0.003, (0, 0.026, -0.015)), box(0.044, 0.008, 0.44, GREY, 0.002, (0, 0.034, -0.015))]
    # Prednji dio veza: krila, kućište, pokazivač; stražnji: petnica s polugom i kočnica.
    q += [box(0.060, 0.030, 0.090, BLACK, 0.010, (0, 0.052, -0.225)), box(0.040, 0.020, 0.075, JACKET, 0.008, (0, 0.074, -0.232)), box(0.016, 0.004, 0.030, second, 0.001, (0, 0.0855, -0.232)),
          box(0.022, 0.020, 0.030, BLACK, 0.006, (-0.030, 0.056, -0.182)), box(0.022, 0.020, 0.030, BLACK, 0.006, (0.030, 0.056, -0.182)),
          box(0.058, 0.044, 0.085, BLACK, 0.010, (0, 0.058, 0.178)), box(0.044, 0.030, 0.050, JACKET, 0.008, (0, 0.088, 0.168)), box(0.030, 0.010, 0.090, second, 0.003).rot(x=-0.45).move(0, 0.098, 0.222),
          box(0.054, 0.005, 0.110, METAL, 0.001, (0, 0.042, 0.06))]
    for k in (-1, 1):
        q.append(tube([[k * 0.036, 0.040, 0.06], [k * 0.046, 0.044, 0.12], [k * 0.050, 0.040, 0.20]], 0.0035, METAL, 6))
        q.append(box(0.012, 0.010, 0.050, RUBBER, 0.003, (k * 0.050, 0.040, 0.215)))
    return join(q)


def boot_fine() -> Part:
    """Desna pancerica s donjim dijelom nogavice, ishodište na snijegu ispod sredine cipele kao i skija."""
    b = boot(520).move(-ANKLE[0], 0, 0)
    ring = lambda y, z, r: [[r * np.sin(a), y, z + r * np.cos(a)] for a in np.linspace(0, 2 * np.pi, 16, endpoint=False)]
    leg = loft([ring(y, z, r) for y, z, r in ((0.262, 0.020, 0.080), (0.255, 0.020, 0.088), (0.30, 0.017, 0.087), (0.36, 0.013, 0.080), (0.44, 0.006, 0.079), (0.53, -0.004, 0.083))], TROUSERS, True, False, 70)
    if (leg.N.mean(1) * (leg.T.mean(1) - [0, 0.4, 0.01]))[:, [0, 2]].sum() < 0:
        leg = flip(leg)
    return join(b, leg)


def build(path) -> tuple[Glb, dict]:
    g = Glb(8192)
    m = g.material('skier', rough=0.7)
    gl = bake_ao(glove(), 0.05, 0.8, ground=False)
    sk, bo = ski_fine(), boot_fine()
    # Sjena cipele na skiji pečena je u obje mreže jer se uvijek crtaju zajedno.
    sk, bo = bake_ao(sk, 0.12, 0.85, ground=False, blockers=bo), bake_ao(bo, 0.12, 0.8, ground=False, blockers=sk)
    for s, k in (('L', -1), ('R', 1)):
        for name, p in ((f'glove{s}', gl), (f'skiFine{s}', sk), (f'bootFine{s}', bo)):
            g.node(name, [(p if k > 0 else p.mirror_x(), m)])
    g.node('poleFine', [(bake_ao(pole_fine(), 0.04, 0.6, ground=False), m)])
    g.save(path)
    return g, {'firstPerson': {'file': 'prvo-lice.glb', 'nodes': [s['name'] for s in g.stats], 'regions': REGION}}
