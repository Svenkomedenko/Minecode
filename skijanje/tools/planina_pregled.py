"""Pregledne slike u playground/: osjenčana karta, nagibi i perspektivni prikazi."""
from pathlib import Path
import numpy as np
from numba import njit, prange
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter
from planina_format import CELL, HALF, N, bilinear

OUT = Path(__file__).resolve().parent.parent / 'playground'
COL = dict(green=(40, 160, 70), blue=(40, 110, 220), red=(215, 40, 40), black=(20, 20, 24))


def shade(h, az=2.3, alt=0.62, cell=CELL):
    gz, gx = np.gradient(h, cell)
    L = np.array([np.sin(az) * np.cos(alt), np.sin(alt), np.cos(az) * np.cos(alt)])
    n = np.sqrt(gx**2 + gz**2 + 1)
    return np.clip((-gx * L[0] + L[1] - gz * L[2]) / n, 0, 1)


@njit(cache=True, parallel=True)
def _render(H, C, W2, H2, ex, ey, ez, yaw, pitch, fov, sx, sy, sz, haze, FH):
    img = np.zeros((H2, W2, 3))
    n = H.shape[0]
    cy, syaw, cp, sp = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch)
    f = 0.5 * W2 / np.tan(fov / 2)

    def height(x, z):
        u, v = (x + 1536) / 3, (z + 1536) / 3
        if u < 0 or v < 0 or u >= n - 1 or v >= n - 1:
            u, v = (x + 12288) / 96, (z + 12288) / 96
            if u < 0 or v < 0 or u >= 256 or v >= 256:
                return -1e9
            i, j = int(u), int(v)
            a, b = u - i, v - j
            return (FH[j, i] * (1 - a) + FH[j, i + 1] * a) * (1 - b) + (FH[j + 1, i] * (1 - a) + FH[j + 1, i + 1] * a) * b
        i, j = int(u), int(v)
        a, b = u - i, v - j
        return (H[j, i] * (1 - a) + H[j, i + 1] * a) * (1 - b) + (H[j + 1, i] * (1 - a) + H[j + 1, i + 1] * a) * b

    for py in prange(H2):
        for px in range(W2):
            dx = (px - W2 / 2) / f
            d0y = -(py - H2 / 2) / f
            dy = d0y * cp + sp
            dz = -cp + d0y * sp
            wx, wz = dx * cy + dz * syaw, -dx * syaw + dz * cy
            L = np.sqrt(wx * wx + dy * dy + wz * wz)
            wx, wy, wz = wx / L, dy / L, wz / L
            t, step, hit = 3.0, 1.0, False
            pt = t
            while t < 16000:
                x, y, z = ex + wx * t, ey + wy * t, ez + wz * t
                if y > 3100 and wy > 0:
                    break
                g = height(x, z)
                if y < g:
                    a, b = pt, t
                    for _ in range(12):
                        m = (a + b) / 2
                        if ey + wy * m < height(ex + wx * m, ez + wz * m):
                            b = m
                        else:
                            a = m
                    t = b
                    hit = True
                    break
                pt = t
                step = max(0.35, min(60.0, (y - g) * 0.35, 0.02 * t + 2.0))
                t += step
            sky = max(0.0, wy)
            sr, sg, sb = 0.62 - 0.42 * min(1, sky * 2.2), 0.76 - 0.34 * min(1, sky * 2.2), 0.93 - 0.14 * min(1, sky * 2.2)
            if hit:
                x, z = ex + wx * t, ez + wz * t
                e = max(1.2, 0.0015 * t)
                if max(abs(x), abs(z)) > 1530:
                    e = 48.0
                gx = (height(x + e, z) - height(x - e, z)) / (2 * e)
                gz = (height(x, z + e) - height(x, z - e)) / (2 * e)
                q = 1 / np.sqrt(1 + gx * gx + gz * gz)
                lit = max(0.0, (-gx * sx + sy - gz * sz) * q)
                g0 = height(x, z)
                s = 4.0
                sh = 1.0
                while s < 1800 and sh > 0:
                    k = height(x + sx * s, z + sz * s) - (g0 + sy * s + 0.5)
                    if k > 0:
                        sh = 0.0
                    s *= 1.12
                    s += 1.5
                u, v = (x + 1536) / 3, (z + 1536) / 3
                if 0 <= u < n - 1 and 0 <= v < n - 1:
                    i, j = int(u + 0.5), int(v + 0.5)
                    r, gg, b = C[j, i, 0], C[j, i, 1], C[j, i, 2]
                else:
                    st = min(1.0, max(0.0, (np.sqrt(gx * gx + gz * gz) - 0.75) * 3))
                    r, gg, b = 0.93 * (1 - st) + 0.36 * st, 0.95 * (1 - st) + 0.35 * st, 1.0 * (1 - st) + 0.37 * st
                    if g0 < 1500:
                        r, gg, b = r * 0.5, gg * 0.56, b * 0.55
                a = 0.34 + 0.10 * q
                sun = lit * sh
                r, gg, b = r * (a * 0.72 + 0.86 * sun), gg * (a * 0.88 + 0.80 * sun), b * (a * 1.18 + 0.70 * sun)
                fo = 1 - np.exp(-t / haze)
                r, gg, b = r * (1 - fo) + 0.66 * fo, gg * (1 - fo) + 0.78 * fo, b * (1 - fo) + 0.92 * fo
                img[py, px, 0], img[py, px, 1], img[py, px, 2] = r, gg, b
            else:
                img[py, px, 0], img[py, px, 1], img[py, px, 2] = sr, sg, sb
    return img


def camera(name, H, C, FH, eye, look, fov=60, size=(1280, 720), sun=(0.62, 0.52, 0.42), haze=16000):
    e, l = np.array(eye, float), np.array(look, float)
    d = l - e
    yaw = np.arctan2(-d[0], -d[2])
    pitch = np.arctan2(d[1], np.hypot(d[0], d[2]))
    s = np.array(sun) / np.linalg.norm(sun)
    img = _render(H, C, size[0], size[1], *e, yaw, pitch, np.radians(fov), *s, float(haze), FH)
    img = np.clip(img, 0, 1) ** (1 / 1.25)
    Image.fromarray((img * 255).astype(np.uint8)).save(OUT / name)


def run(d, snow, sdf, own, rock, ice, forest, trees, rocks, far, pistes):
    OUT.mkdir(exist_ok=True)
    h = snow.nodes()
    sh = shade(h)
    base = np.stack([sh * 235 + 15, sh * 238 + 14, sh * 235 + 20], -1)
    base = base * (1 - rock[..., None] * 0.45)
    f = forest[..., None] * 0.55
    base = base * (1 - f) + np.array([40, 78, 60]) * f * (0.4 + sh[..., None])
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8)).resize((2050, 2050), Image.BICUBIC)
    dr = ImageDraw.Draw(img, 'RGBA')
    P = lambda x, z: ((x + HALF) / CELL * 2, (z + HALF) / CELL * 2)
    for p in d['pistes']:
        L = np.array(p['line'])
        t = np.gradient(L[:, :2], axis=0)
        t /= np.hypot(*t.T)[:, None]
        l = [P(a[0] + n[1] * a[2] / 2, a[1] - n[0] * a[2] / 2) for a, n in zip(L, t)]
        r = [P(a[0] - n[1] * a[2] / 2, a[1] + n[0] * a[2] / 2) for a, n in zip(L, t)]
        dr.polygon(l + r[::-1], fill=(*COL[p['color']], 95), outline=(*COL[p['color']], 255))
    for l in d['lifts']:
        dr.line([P(a[0], a[2]) for a in l['loop']], fill=(240, 120, 0, 255), width=2)
        for t in l['towers']:
            x, y = P(t['x'], t['z'])
            dr.rectangle([x - 4, y - 4, x + 4, y + 4], fill=(90, 40, 0, 255))
    for r in d['races']:
        for g in r['gates']:
            c, s = np.cos(g['heading']) * g['width'] / 2, -np.sin(g['heading']) * g['width'] / 2
            dr.line([P(g['x'] - c, g['z'] - s), P(g['x'] + c, g['z'] + s)], fill=(255, 255, 0, 255), width=2)
    for n in d['nets']:
        dr.line([P(a[0], a[2]) for a in n['points']], fill=(255, 0, 255, 255), width=2)
    for p in d['props']:
        x, y = P(p['x'], p['z'])
        q = 1 if p['kind'] in ('pisteMarker', 'fence') else 3
        dr.ellipse([x - q, y - q, x + q, y + q], fill=(255, 220, 0, 255) if p['kind'] == 'floodlight' else (120, 0, 160, 255))
    img.save(OUT / 'karta.png')
    img.crop((512, 256, 1536, 1792)).save(OUT / 'karta-staze.png')
    gz, gx = np.gradient(h, CELL)
    sl = np.degrees(np.arctan(np.hypot(gx, gz)))
    pal = np.array([(245, 245, 245), (190, 230, 190), (120, 190, 240), (240, 160, 90), (200, 50, 50), (70, 20, 60)])
    Image.fromarray(pal[np.digitize(sl, [5, 12, 20, 28, 38])].astype(np.uint8)).save(OUT / 'nagibi.png')
    # Za perspektivu su stabla samo izbočine u mreži visina; pravi izgled daje igra.
    H = h.copy()
    C = np.stack([0.95 - 0.55 * rock, 0.965 - 0.57 * rock, 1.0 - 0.58 * rock], -1)
    C *= (1 - 0.10 * ice[..., None] * np.array([1.0, 0.5, 0.1]))
    on = np.clip(sdf / 2, 0, 1)[..., None]
    C = C * (1 - on * 0.05)
    x, z = trees['x'] / 65535 * 3072 - HALF, trees['z'] / 65535 * 3072 - HALF
    i, j = np.round((x + HALF) / CELL).astype(int), np.round((z + HALF) / CELL).astype(int)
    tall = np.array([13, 12, 11, 10, 4.5, 3.2, 11, 9])[trees['k']] * (0.5 + trees['s'] / 255 * 1.5)
    H[j, i] += tall * 0.8
    C[j, i] = np.array([0.13, 0.22, 0.17]) + 0.05 * (trees['t'] / 255)[:, None]
    x, z = rocks['x'] / 65535 * 3072 - HALF, rocks['z'] / 65535 * 3072 - HALF
    i, j = np.round((x + HALF) / CELL).astype(int), np.round((z + HALF) / CELL).astype(int)
    H[j, i] += np.array([0.4, 0.8, 1.6, 3])[rocks['k']]
    C[j, i] = 0.4
    y = lambda a, b, up: (a, float(snow.h(a, b)) + up, b)
    camera('pogled-dolina.png', H, C, far, (-250, 1420, 1500), (-20, 1470, -300), 62)
    camera('pogled-zapad.png', H, C, far, (-1500, 1820, 700), (0, 1430, -250), 62, sun=(0.75, 0.45, 0.35))
    camera('pogled-istok.png', H, C, far, (1250, 1850, 250), (250, 1500, -550), 60, sun=(0.55, 0.5, 0.6))
    camera('pogled-vrh.png', H, C, far, y(20, -1075, 9), (60, 1520, 0), 75)
    o = pistes[2]
    a, b = o.point(560), o.point(760)
    camera('pogled-crvena.png', H, C, far, y(*map(float, a), 3), y(*map(float, b), 0), 70)
    o = pistes[3]
    a, b = o.point(300), o.point(520)
    camera('pogled-crna.png', H, C, far, y(*map(float, a), 3), y(*map(float, b), 0), 72)
    a, b = pistes[1].point(1430), pistes[1].point(1800)
    camera('pogled-slalom.png', H, C, far, y(*map(float, a), 4), y(*map(float, b), 0), 65)
