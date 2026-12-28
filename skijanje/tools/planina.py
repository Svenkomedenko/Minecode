#!/usr/bin/env python3
"""Stvara cijelu planinu „Bijeli rub“ u shared/planina (vidi ARHITEKTURA.md). Isti kod uvijek daje iste datoteke.

    python3 tools/planina.py            sve datoteke i izvješće provjere
    python3 tools/planina.py --slike    i pregledne slike u playground/

Pomoćni moduli: planina_staze (zamisao), planina_teren (šum i erozija), planina_lift, planina_oprema, planina_format, planina_pregled.

Spajanje daljine: daljina.bin je mreža 257x257 s korakom 96 m, pa rub igrive karte (±1536) leži točno na njezinim linijama
(indeksi 112 i 144). Prikaz treba izostaviti 32x32 polja unutar tog kvadrata (ondje je ionako spuštena ispod pravog terena),
a rubni vrhovi imaju točnu visinu pravog terena; sam pravi teren uz rub prelazi u ravne odsječke od 96 m, pa spoj nema pukotina.
"""
import json
import sys
import time
from pathlib import Path
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d

import planina_lift as lift
import planina_oprema as oprema
import planina_staze as st
from planina_format import CELL, HALF, N, Spline, bilinear, grid_axis, pack, predict
from planina_teren import erode, fbm, ridged, smoothstep, solve_macro, upsample

OUT = Path(__file__).resolve().parent.parent / 'shared' / 'planina'
FAR_N, FAR_CELL = 257, 96.0
T0 = time.time()


def log(msg):
    print(f'[{time.time() - T0:5.1f} s] {msg}', flush=True)


def along(line, step):
    p = np.array(line, float)
    t = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))])
    q = np.arange(0, t[-1], step)
    return np.stack([np.interp(q, t, p[:, k]) for k in range(3)], 1)


# ------------------------------------------------------------------ uređene plohe izvan staza

def ell(X, Z, c, r):
    return (1 - np.hypot((X - c[0]) / r[0], (Z - c[1]) / r[1])) * min(r)


def capsule(X, Z, a, b, r):
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    t = np.clip(((X - a[0]) * d[0] + (Z - a[1]) * d[1]) / (d @ d), 0, 1)
    return r - np.hypot(X - a[0] - t * d[0], Z - a[1] - t * d[1]), t


def softmax(a, b, k):
    return (a + b + np.sqrt((a - b) ** 2 + k * k)) / 2


def areas(X, Z, macro):
    """(sdf, visina, uređeno, širina prijelaza) za platoe, postaje i selo."""
    m = lambda x, z: float(bilinear(macro, x, z))
    out = []
    top = st.TOP_Y + 2.1 - softmax(np.zeros_like(Z), (Z + 1052) * 0.062, 0.5)
    out.append((ell(X, Z, (0, -1047), (122, 30)), top, True, 26))
    out.append((ell(X, Z, (-15, 892), (178, 96)), softmax(np.full_like(Z, 1202.6), st.APRON_Y - (Z - 818) * 0.062, 1.0), True, 40))
    d, t = capsule(X, Z, (238, 858), (70, 905), 38)
    out.append((d, 1216.6 - t * 8.9, True, 30))
    c = m(256, 60)
    out.append((ell(X, Z, (256, 62), (30, 27)), np.full_like(X, c), True, 26))
    c = m(103, -972)
    out.append((ell(X, Z, (104, -970), (31, 25)), c + 0.8 - 0.035 * np.maximum(0, Z + 966), True, 24))
    out.append((ell(X, Z, (281, 874), (20, 18)), np.full_like(X, 1216.9), True, 20))
    out.append((ell(X, Z, (408, 495), (22, 15)), np.full_like(X, 1263.0), True, 14))
    d, _ = capsule(X, Z, (-260, 1085), (250, 1085), 62)
    out.append((d, 1201.4 - (Z - 1040) * 0.012, False, 45))
    out.append((ell(X, Z, (-6, 1010), (34, 34)), np.full_like(X, 1202.6), True, 25))
    # Restoran i kuće uz staze stoje na malim zaravnima.
    for x, z, r in oprema.PADS:
        out.append((ell(X, Z, (x, z), (r, r)), np.full_like(X, m(x, z)), False, 16))
    return out


# ------------------------------------------------------------------ teren

def terrain(pistes):
    ax6 = np.linspace(-HALF, HALF, 513)
    pts = []
    for L in st.RIDGES:
        pts += [(*q, 0.5) for q in along(L, 20)]
    for L in st.HOLLOWS:
        pts += [(*q, 0.4) for q in along(L, 20)]
    pts += [(*q, 0.3) for q in st.SPOTS]
    for p in pistes:
        k = np.arange(0, len(p.s), 4)
        pts += [(a, b, c, 4.0) for a, b, c in zip(p.x[k], p.z[k], p.y[k])]
    pts += [(x, z, st.TOP_Y + 2, 2.0) for x in (-90, -45, 0, 45, 90) for z in (-1062, -1050)]
    pts += [(256, 60, 1337, 0.5)]
    macro = solve_macro(257, 12.0, HALF, pts, plate=2.0, membrane=0.003)
    log(f'gruba ploha {macro.min():.0f}..{macro.max():.0f} m')
    macro3 = upsample(macro, N)
    X6, Z6 = np.meshgrid(ax6, ax6)
    ax = grid_axis()
    X, Z = np.meshgrid(ax, ax)

    # Udaljenost do svega što je uređeno: ondje teren mora ostati miran.
    keep = np.zeros((N, N), bool)
    proj = []
    for p in pistes:
        idx, s, lat, d = st.project(p, X, Z, 95)
        proj.append((idx, s, lat, p.width(s) / 2 - d))
        keep.ravel()[idx[proj[-1][3] > 0]] = True
    ar = areas(X, Z, macro3)
    for sdf, *_ in ar:
        keep |= sdf > 0
    for sp in st.LIFTS:
        keep |= capsule(X, Z, sp['a'], sp['b'], 7)[0] > 0
    dist = distance_transform_edt(~keep) * CELL
    dist6 = dist[::2, ::2]
    m6 = macro3[::2, ::2]
    calm = smoothstep(6, 120, dist6)
    high = smoothstep(1260, 1640, m6)
    wx = X6 + 55 * fbm(X6, Z6, 330, 3, 11)
    wz = Z6 + 55 * fbm(X6, Z6, 330, 3, 12)
    crest = ridged(wx, wz, 430, 6, 21)
    h = m6 + calm * ((crest - 0.42) * (18 + 120 * high) + fbm(wx, wz, 210, 5, 31) * (5 + 13 * high))
    talus = np.tan(np.radians(36 + 16 * smoothstep(0.35, 0.75, ridged(wx, wz, 260, 4, 41)) * high + 4 * fbm(X6, Z6, 90, 3, 42)))
    K = 0.0016 * (0.03 + 0.97 * smoothstep(12, 90, dist6)) * (0.6 + 0.8 * high)
    h, _ = erode(h, K, 6.0, 34, talus, diffuse=0.025)
    log('erozija 6 m')
    calm3 = smoothstep(8, 80, dist)
    h = upsample(h, N)
    gx, gz = np.gradient(gaussian_filter(h, 2), CELL)
    steep = np.hypot(gx, gz)
    rocky = smoothstep(0.66, 1.0, steep) * calm3
    wx3 = X + 9 * fbm(X, Z, 60, 3, 51)
    # Slojevi stijene: police i brazde na strmim licima.
    h += rocky * ((ridged(wx3, Z + 0.5 * h, 64, 5, 52, gain=0.6) - 0.4) * 17 + (ridged(X * 0.35, h * 1.9, 30, 2, 53) - 0.5) * 3.2)
    h += calm3 * fbm(X, Z, 70, 4, 54) * 1.3
    h, area = erode(h, 0.0011 * calm3 * (0.4 + rocky), CELL, 5, np.full_like(h, np.tan(np.radians(56))))
    log('erozija 3 m')
    # Snijeg ispunjava udubine i zaobljuje sve što nije presrmo za njega.
    gx, gz = np.gradient(gaussian_filter(h, 1.2), CELL)
    bare = smoothstep(0.75, 1.0, np.hypot(gx, gz))
    drift = gaussian_filter(np.maximum(h, gaussian_filter(h, 2.2)), 1.6)
    h = drift * (1 - bare) + h * bare
    # Potok: korito usječeno u dno istočne drage.
    bed = np.full_like(h, 1e9)
    path = along(st.HOLLOWS[1][2:] + [(700, 1212, 1190.5)], 6)
    bend = fbm(np.zeros((1, len(path))), path[:, 1][None], 150, 3, 57, gain=0.6)[0]
    path[:, 0] += 46 * bend
    for q in path:
        i0, j0 = int((q[0] + HALF) / CELL), int((q[1] + HALF) / CELL)
        sl = (slice(max(0, j0 - 9), j0 + 10), slice(max(0, i0 - 9), i0 + 10))
        bed[sl] = np.minimum(bed[sl], np.hypot(X[sl] - q[0], Z[sl] - q[1]))
    creek = np.exp(-(bed / 7.5) ** 2) * calm3
    h -= 3.4 * creek

    h = carve(h, macro3, pistes, proj, ar, X, Z)
    log('staze ukopane')
    h = settle_border(h)
    sdf, lateral, own, lines = masks_sdf(pistes, proj, ar)
    return h, macro3, sdf, lateral, own, lines, dist, creek, X, Z


def carve(nat, macro, pistes, proj, ar, X, Z):
    num = np.zeros(N * N)
    den = np.zeros(N * N)
    out = np.ones(N * N)
    gz, gx = np.gradient(gaussian_filter(macro, 3), CELL)
    fine = fbm(X, Z, 38, 2, 61).ravel()
    flat = nat.ravel()
    limits = dict(green=0.10, blue=0.11, red=0.14, black=0.17)
    for p, (idx, s, lat, sdf) in zip(pistes, proj):
        tx, tz = p.tangent(p.s)
        side = -tz * bilinear(gx, p.x, p.z) + tx * bilinear(gz, p.x, p.z)
        lim = limits[p.spec['color']]
        p.tilt = gaussian_filter1d(np.clip(side * 0.55, -lim, lim) - np.clip(p.curvature() * 5, -0.05, 0.05), 9)
        y = np.interp(s, p.s, p.y) + np.interp(s, p.s, p.tilt) * np.clip(lat, -p.width(s) / 2 - 7, p.width(s) / 2 + 7)
        y += fine[idx] * 0.22 + jump_line(p, s, lat)
        # Krajevi se stapaju u plato, odnosno u stazu na koju se nastavljaju.
        ends = smoothstep(0, 45, s) * smoothstep(0, p.spec.get('fade', 45), p.s[-1] - s)
        blend = np.clip(17 + np.abs(flat[idx] - y) * 1.5, 17, 48)
        w = smoothstep(0, 1, (sdf + blend) / (blend - 2.0)) * ends
        num[idx] += w**2 * y
        den[idx] += w**2
        out[idx] *= 1 - w
    for sdf, y, _, blend in ar:
        w = smoothstep(0, 1, (sdf + blend) / blend).ravel()
        # Usred zaravni postaje njezina visina nadjačava staze koje je dodiruju.
        k = w**2 * (1 + 8 * smoothstep(2, 9, sdf).ravel() * (blend < 30))
        num += k * y.ravel()
        den += k
        out *= 1 - w
    W = 1 - out
    t = np.where(den > 1e-9, num / np.maximum(den, 1e-9), flat)
    h = (flat * (1 - W) + t * W).reshape(N, N)
    W = W.reshape(N, N)
    return h * (1 - W) + gaussian_filter(h, 1.1) * W


def jump_line(p, s, lat):
    """Doskočišta: uzvišenje iza ruba skakaonice pada strmije od staze, pa je doskok mekši."""
    out = np.zeros_like(s)
    for k in oprema.KICKERS:
        if k['piste'] == p.id:
            u = s - k['s']
            side = np.exp(-(((lat - k['lat']) / 6.5) ** 4))
            rise = smoothstep(-30, -4, u) * (1 - smoothstep(k['gap'], k['gap'] + k['down'], u))
            out += k['mound'] * rise * side
    return out


def settle_border(h):
    """Uz rub karte teren prelazi u odsječke od 96 m, kakve crta i mreža daljine."""
    q = np.arange(N)
    knots = np.arange(0, N, 32)
    smooth = gaussian_filter(h, 5)
    edge = [np.interp(q, knots, smooth[0, knots]), np.interp(q, knots, smooth[-1, knots]),
            np.interp(q, knots, smooth[knots, 0]), np.interp(q, knots, smooth[knots, -1])]
    for row, y in ((0, edge[0]), (-1, edge[1])):
        for d in range(16):
            w = 1 - smoothstep(1, 15, d)
            r = d if row == 0 else N - 1 - d
            h[r] = h[r] * (1 - w) + y * w
    for col, y in ((0, edge[2]), (-1, edge[3])):
        for d in range(16):
            w = 1 - smoothstep(1, 15, d)
            c = d if col == 0 else N - 1 - d
            h[:, c] = h[:, c] * (1 - w) + y * w
    return h


def masks_sdf(pistes, proj, ar):
    sdf = np.full(N * N, -99.0)
    lateral = np.zeros(N * N)
    own = np.full(N * N, -1)
    for k, (idx, s, lat, d) in enumerate(proj):
        better = d > sdf[idx]
        i = idx[better]
        sdf[i] = d[better]
        lateral[i] = lat[better]
        own[i] = k
    lateral[sdf < -7] = 0
    lines = sdf.reshape(N, N).copy()
    for a, _, groomed, _ in ar:
        if groomed:
            sdf = np.maximum(sdf, a.ravel())
    return sdf.reshape(N, N), lateral.reshape(N, N), own.reshape(N, N), lines


def surface_masks(h, sdf, own, creek, pistes, X, Z):
    gz, gx = np.gradient(gaussian_filter(h, 0.8), CELL)
    slope = np.degrees(np.arctan(np.hypot(gx, gz)))
    n = fbm(X, Z, 26, 3, 71)
    rock = smoothstep(37, 47, slope + 9 * n + 3 * smoothstep(1450, 1700, h))
    rock = gaussian_filter(rock, 0.6) * smoothstep(-3, -11, sdf)
    rock = np.maximum(rock, 0.45 * creek * smoothstep(0.2, 0.6, fbm(X, Z, 15, 2, 72)) * smoothstep(-3, -10, sdf))
    level = np.zeros(6)
    level[:5] = [{'green': 0.03, 'blue': 0.10, 'red': 0.24, 'black': 0.55}[p.spec['color']] for p in pistes]
    patch = smoothstep(0.12, 0.62, fbm(X, Z, 62, 3, 73) + 0.35 * fbm(X, Z, 17, 2, 74) + level[own] - 0.12)
    ice = patch * (0.25 + 1.3 * level[own]) * smoothstep(-1, 3, sdf)
    # Vjetar na grebenu otpuhuje snijeg do kore.
    ice = np.maximum(ice, 0.55 * smoothstep(1640, 1740, h) * smoothstep(0.1, 0.6, fbm(X, Z, 48, 3, 75)) * (sdf < 0))
    return rock, np.clip(ice, 0, 0.95), slope


# ------------------------------------------------------------------ daljina

def far_range(near):
    ax = (np.arange(FAR_N) - 128) * FAR_CELL
    X, Z = np.meshgrid(ax, ax)
    wx, wz = X + 900 * fbm(X, Z, 5200, 3, 81), Z + 900 * fbm(X, Z, 5200, 3, 82)
    r = np.hypot(X, Z)
    valley = np.exp(-((Z - 1260 + 0.06 * X + 420 * np.sin(X / 3600)) / (560 + 0.03 * np.abs(X))) ** 2)
    side = np.exp(-((X + 5200 - 0.35 * Z + 420 * np.sin(Z / 2300)) / 750) ** 2) * (Z < 1500)
    rng = ridged(wx, wz, 4300, 7, 83, gain=0.6, sharp=1.35)
    grow = smoothstep(1800, 9500, r)
    big = smoothstep(-2500, -9000, Z) * 520 + smoothstep(5000, 10500, np.abs(X)) * 260 + smoothstep(3500, 9500, Z) * 380
    h = 1050 + rng * (900 + 1750 * grow) + big + 150 * fbm(wx, wz, 2600, 4, 84)
    h += (ridged(wz, wx, 1500, 5, 87, gain=0.6, sharp=1.2) - 0.45) * 620 * grow
    low = 1192 - 0.003 * X
    h = h * (1 - 0.93 * valley) + low * 0.93 * valley
    h = h * (1 - 0.7 * side) + low * 0.7 * side
    # Vanjska visina se uz rub karte odmiče od zadane visine ruba postupno.
    c = np.clip
    bx, bz = c(X, -HALF, HALF), c(Z, -HALF, HALF)
    d = np.hypot(X - bx, Z - bz)
    edge = bilinear(near, bx, bz)
    out = d > 0
    f = (1 - smoothstep(0, 1500, d)) ** 1.5
    h = np.where(out, h * (1 - f) + edge * f, h)
    talus = np.full_like(h, np.tan(np.radians(41)))
    K = 0.0011 * smoothstep(200, 1500, d)
    h, _ = erode(h, K, FAR_CELL, 26, talus)
    # Vrhovi se rastežu do najviše 2990 m.
    peak = h[out].max()
    if peak > 2300:
        h = np.where(h > 1700, 1700 + (h - 1700) * (2990 - 1700) / (peak - 1700), h)
    ins = (np.abs(X) < HALF) & (np.abs(Z) < HALF)
    nodes = Spline(near).nodes()
    for j, i in zip(*np.nonzero(ins)):
        cj, ci = (j - 112) * 32, (i - 112) * 32
        h[j, i] = nodes[max(0, cj - 34):cj + 35, max(0, ci - 34):ci + 35].min() - 25
    on = (np.maximum(np.abs(X), np.abs(Z)) == HALF)
    h[on] = bilinear(nodes, X[on], Z[on])
    return h


def write(name, raw):
    (OUT / name).write_bytes(pack(raw))
    log(f'{name}: {(OUT / name).stat().st_size / 1024:.0f} kB')


def clean(o, digits=2):
    if isinstance(o, dict):
        return {k: (round(float(v), 4) if k in ('heading', 'rot') else clean(v, 4 if k in ('spacing', 'loopLength', 'unloadAt', 'heightScale', 'farHeightScale') else digits)) for k, v in o.items()}
    if isinstance(o, np.ndarray):
        return [clean(v, digits) for v in o.tolist()]
    if isinstance(o, (list, tuple)):
        return [clean(v, digits) for v in o]
    if isinstance(o, (float, np.floating)):
        r = round(float(o), digits)
        return int(r) if r == int(r) else r
    if isinstance(o, np.integer):
        return int(o)
    return o


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    pistes = st.build_pistes()
    h, macro, sdf, lateral, own, lines, dist, creek, X, Z = terrain(pistes)
    lo = float(np.floor(h.min() - 2))
    scale = 0.015
    v = np.round((h - lo) / scale)
    assert v.max() < 65536
    q = v.astype(np.uint16)
    snow = Spline(lo + q.astype(np.float64) * scale)
    rock, ice, slope = surface_masks(h, sdf, own, creek, pistes, X, Z)

    lifts, infos = [], []
    for sp in st.LIFTS:
        # Platoi dopuštaju stup samo ako ga nema gdje drugdje, a staze nikad.
        blocked = lambda x, z: 1.0 * (bilinear(lines, x, z) > -2.5) + 0.002 * (bilinear(sdf, x, z) > -2.5)
        d, info = lift.build(sp, snow.h, blocked)
        lifts.append(d)
        infos.append(info)
    log('liftovi')
    ctx = oprema.Context(snow, sdf, own, rock, slope, dist, pistes, lifts, X, Z)
    data = ctx.build()
    trees, rocks, forest = ctx.scatter()
    log(f'{len(trees)} stabala, {len(rocks)} stijena, {len(data["props"])} predmeta')

    far = far_range(snow.c)
    flo = float(np.floor(far.min() - 1))
    fscale = 0.05
    fq = np.round((far - flo) / fscale).astype(np.uint16)
    write('visine.bin', predict(q).astype('<u2').tobytes())
    m8 = lambda a: np.clip(np.round(a), 0, 255).astype(np.uint8)
    # Sitne razlike u maskama oko se ne vide, a jako kvare sažimanje: zato grublja kvantizacija.
    coarse = lambda a, n: m8(np.round(np.clip(a, 0, 1) * n) * (255 / n))
    planes = [m8(128 + np.clip(sdf, -32, 31.75) * 4), coarse(ice, 32), coarse(rock, 32), coarse(forest, 24)]
    write('maske.bin', b''.join(predict(p).tobytes() for p in planes))
    lat = np.round(lateral * 100 / 2) * 2
    write('bocno.bin', predict(np.clip(lat, -32768, 32767).astype(np.int16)).astype('<u2').tobytes())
    write('drvece.bin', trees.tobytes())
    write('stijene.bin', rocks.tobytes())
    write('daljina.bin', predict(fq).astype('<u2').tobytes())
    lengths = []
    for p in pistes:
        k = np.arange(0, len(p.s), 4)
        if k[-1] != len(p.s) - 1:
            k = np.append(k, len(p.s) - 1)
        y = snow.h(p.x, p.z)
        L = float(np.hypot(np.diff(p.s), np.diff(y)).sum())
        g = np.degrees(np.arctan(-np.gradient(gaussian_filter1d(y, 2), p.s)))
        lengths.append(dict(id=p.id, number=p.spec['number'], name=dict(hr=p.spec['hr'], en=p.spec['en']), color=p.spec['color'],
                            line=np.stack([p.x[k], p.z[k], p.w[k]], 1), length=round(L), drop=round(float(y[0] - y[-1])),
                            avgSlope=round(float(np.degrees(np.arcsin((y[0] - y[-1]) / L))), 1), maxSlope=round(float(g.max()), 1),
                            floodlit=p.spec['floodlit']))
    full = dict(version=1, size=3072, cells=1024, minHeight=lo, heightScale=scale, farSize=24576, farCells=256, farMinHeight=flo,
                farHeightScale=fscale, pistes=lengths, lifts=lifts, **data)
    (OUT / 'planina.json').write_text(json.dumps(clean(full), ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    log(f'planina.json: {(OUT / "planina.json").stat().st_size / 1024:.0f} kB, sažeto {len(pack((OUT / "planina.json").read_bytes())) / 1024:.0f} kB')
    total = sum(f.stat().st_size if f.suffix == '.bin' else len(pack(f.read_bytes())) for f in OUT.iterdir())
    log(f'ukupno sažeto {total / 1e6:.2f} MB')

    import planina_provjera
    ok = planina_provjera.run(full, snow, sdf, lines, pistes, trees, rocks, infos, rock)
    if '--slike' in sys.argv:
        import planina_pregled
        planina_pregled.run(full, snow, sdf, own, rock, ice, forest, trees, rocks, far, pistes)
        log('slike')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
