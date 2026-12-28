#!/usr/bin/env python3
"""Unaprijed izračunat prikaz za VR: svjetlo i sjene po uvjetima, ploče detalja, primjerci raslinja i spojene mreže.

    python3 tools/vr_teksture.py [--samo svjetlo,karte,raslinje,predmeti,daljina,nebo]

Sve ide u `vr/podaci/prikaz/` kao gzip, a `prikaz.json` opisuje oblik. Karte svjetla zapisane su kao EAC RG11 (8 bita po
točki, 11 bita po kanalu) jer obični ETC2 na glatkom snijegu ostavlja vidljive kvadrate.

| Datoteka | Oblik | Sadržaj |
|---|---|---|
| `svjetlo-<uvjet>.bin` | EAC RG11 2048² (snow 1024²), razine | R upad sunca na snijeg (s oblacima), G propuštena svjetlost (planina, zgrade, krošnje) |
| `reflektori.bin` | EAC R11 1024² | lokve svjetla reflektora |
| `maske.bin` | RGBA8 1024² | rub staze, led/stijena, šuma, okluzija |
| `detalj.bin` | RGBA8 512² | ploča 14 m: RG reljef, B nagib starih tragova, A šum |
| `daljina-<uvjet>.bin` | EAC RG11 1024² | R osvjetljenje, G vrsta tla dalekih planina |
| `nebo.bin` | EAC RG11 2048x512 | R gustoća oblaka, G osvijetljenost |
| `mreze.bin`, `primjerci.bin` | float32/uint8 | spojene mreže i spremnici za MultiMesh |
"""
import argparse
import gzip
import json
import math
import struct
import sys
from pathlib import Path

import numpy as np
from numba import njit, prange
from scipy.ndimage import gaussian_filter, map_coordinates, uniform_filter

sys.path.insert(0, str(Path(__file__).parent))
from planina_format import Spline, bilinear  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
HALF = 1536.0
CONDITIONS = ['day', 'sunset', 'night', 'snow']
PISTE_COLORS = {'green': 0x1F8F4A, 'blue': 0x1457B8, 'red': 0xC8202A, 'black': 0x17181C}
NET_COLORS = {'A': 0xC62828, 'B': 0xF0501E}

# ---------------------------------------------------------------- EAC

EAC = np.array([[-3, -6, -9, -15, 2, 5, 8, 14], [-3, -7, -10, -13, 2, 6, 9, 12], [-2, -5, -8, -13, 1, 4, 7, 12], [-2, -4, -6, -13, 1, 3, 5, 12],
                [-3, -6, -8, -12, 2, 5, 7, 11], [-3, -7, -9, -11, 2, 6, 8, 10], [-4, -7, -8, -11, 3, 6, 7, 10], [-3, -5, -8, -11, 2, 4, 7, 10],
                [-2, -6, -8, -10, 1, 5, 7, 9], [-2, -5, -8, -10, 1, 4, 7, 9], [-2, -4, -8, -10, 1, 3, 7, 9], [-2, -5, -7, -10, 1, 4, 6, 9],
                [-3, -4, -7, -10, 2, 3, 6, 9], [-1, -2, -3, -10, 0, 1, 2, 9], [-4, -6, -8, -9, 3, 5, 7, 8], [-3, -5, -7, -9, 2, 4, 6, 8]], np.int64)


@njit(parallel=True, cache=True)
def eac_blocks(a, table):
    """Blok 4x4 u 8 bajtova; ulaz su vrijednosti 0..2047."""
    h, w = a.shape
    bh, bw = h // 4, w // 4
    out = np.zeros((bh, bw, 8), np.uint8)
    for by in prange(bh):
        px = np.zeros(16, np.int64)
        idx = np.zeros(16, np.int64)
        best_idx = np.zeros(16, np.int64)
        for bx in range(bw):
            lo, hi = 1 << 30, -1
            for i in range(16):
                v = a[by * 4 + (i & 3), bx * 4 + (i >> 2)]
                px[i] = v
                lo = min(lo, v)
                hi = max(hi, v)
            best, bb, bm, bt = 1 << 60, 0, 0, 0
            for t in range(16):
                span = table[t, 7] - table[t, 3]
                m0 = (hi - lo) // (span * 8)
                for m in range(max(0, m0), min(15, m0 + 2) + 1):
                    step = 8 * m if m > 0 else 1
                    mid = (lo + hi) / 2 - (table[t, 7] + table[t, 3]) / 2 * step
                    b0 = int(round((mid - 4) / 8))
                    for b in range(max(0, b0 - 1), min(255, b0 + 1) + 1):
                        err = 0
                        for i in range(16):
                            e1, k1 = 1 << 40, 0
                            for k in range(8):
                                q = b * 8 + 4 + table[t, k] * step
                                q = 0 if q < 0 else 2047 if q > 2047 else q
                                e = (q - px[i]) ** 2
                                if e < e1:
                                    e1, k1 = e, k
                            err += e1
                            idx[i] = k1
                            if err >= best:
                                break
                        if err < best:
                            best, bb, bm, bt = err, b, m, t
                            best_idx[:] = idx
            bits = 0
            for i in range(16):
                bits = (bits << 3) | best_idx[i]
            out[by, bx, 0] = bb
            out[by, bx, 1] = (bm << 4) | bt
            for i in range(6):
                out[by, bx, 2 + i] = (bits >> (40 - 8 * i)) & 255
    return out


def mips(a: np.ndarray) -> list[np.ndarray]:
    out = [a]
    while max(a.shape[:2]) > 1:
        if a.shape[0] > 1:
            a = (a[0::2] + a[1::2]) / 2
        if a.shape[1] > 1:
            a = (a[:, 0::2] + a[:, 1::2]) / 2
        out.append(a)
    return out


def eac(*channels: np.ndarray) -> bytes:
    """Kanali 0..1 kao R11 ili RG11 sa svim razinama."""
    out = []
    levels = [mips(c.astype(np.float32)) for c in channels]
    for level in zip(*levels):
        parts = []
        for c in level:
            pad = [(0, -s % 4) for s in c.shape]
            v = np.clip(np.round(np.pad(c, pad, mode='edge') * 2047), 0, 2047).astype(np.int64)
            parts.append(eac_blocks(v, EAC))
        out.append(np.concatenate(parts, axis=2).tobytes())
    return b''.join(out)


def rgba(a: np.ndarray) -> bytes:
    return b''.join(np.clip(np.round(m * 255), 0, 255).astype(np.uint8).tobytes() for m in mips(a.astype(np.float32)))


# ---------------------------------------------------------------- teren i sunce

N = 4096
CELL = 0.75


def axis(n: int) -> np.ndarray:
    return (np.arange(n) + 0.5) * (3072 / n) - HALF


def ground_grid(p, n: int) -> np.ndarray:
    """Visina (B-spline i grbe) u sredinama točaka karte n x n; po recima da ne ode memorija."""
    x = axis(n)
    out = np.empty((n, n), np.float32)
    for a in range(0, n, 256):
        zz, xx = np.meshgrid(x[a:a + 256], x, indexing='ij')
        out[a:a + 256] = p.teren(xx, zz)
    return out


def sun(c: dict) -> np.ndarray:
    el, az = math.radians(c['sunElevation']), math.radians(c['sunAzimuth'])
    return np.array([math.sin(az) * math.cos(el), math.sin(el), -math.cos(az) * math.cos(el)])


@njit(cache=True)
def sweep(ground, caster, cell, d):
    """Visina sjene iznad tla (m); jedan prolaz od sunca. Pozitivno = u sjeni."""
    n = ground.shape[0]
    out = np.empty((n, n), np.float32)
    flat = math.hypot(d[0], d[2])
    major = abs(d[0]) >= abs(d[2])
    dmaj, dmin = (d[0], d[2]) if major else (d[2], d[0])
    slope = dmin / abs(dmaj)
    drop = cell * (flat / abs(dmaj)) * d[1] / flat
    line = np.full(n, -1e4, np.float32)
    nxt = np.empty(n, np.float32)
    order = range(n - 1, -1, -1) if dmaj > 0 else range(0, n, 1)
    for a in order:
        for b in range(n):
            q = b + slope
            s = -1e4
            if 0 <= q <= n - 1:
                q0 = int(q)
                f = q - q0
                s = line[q0] * (1 - f) + line[min(n - 1, q0 + 1)] * f - drop
            g = ground[b, a] if major else ground[a, b]
            c = caster[b, a] if major else caster[a, b]
            v = max(-50.0, s - g)
            if major:
                out[b, a] = v
            else:
                out[a, b] = v
            nxt[b] = max(c, s)
        line[:] = nxt
    return out


@njit(cache=True)
def tree_shadows(ground, trees, heights, radii, d, cell, half, out):
    """Sjena svake krošnje kao stošca, izravno na teren: rubovi ostaju oštri i daleko od debla."""
    n = ground.shape[0]
    flat = math.hypot(d[0], d[2])
    ax, az, tan = -d[0] / flat, -d[2] / flat, d[1] / flat
    for i in range(trees.shape[0]):
        x, z, k, s = trees[i, 0], trees[i, 1], int(trees[i, 2]), trees[i, 3]
        h, r = heights[k] * s, radii[k] * s
        gi, gj = int((x + half) / cell), int((z + half) / cell)
        if not (0 <= gi < n and 0 <= gj < n):
            continue
        y0 = ground[gj, gi]
        reach = min(190.0, h / tan * 3)
        x0, x1 = min(x, x + ax * reach) - r, max(x, x + ax * reach) + r
        z0, z1 = min(z, z + az * reach) - r, max(z, z + az * reach) + r
        larch = 0.55 if k >= 6 else 0.9
        for j in range(max(0, int((z0 + half) / cell)), min(n - 1, int((z1 + half) / cell)) + 1):
            pz = (j + 0.5) * cell - half - z
            # U retku su zanimljive samo točke blizu osi sjene.
            for q in range(max(0, int((x0 + half) / cell)), min(n - 1, int((x1 + half) / cell)) + 1):
                px = (q + 0.5) * cell - half - x
                e = abs(px * az - pz * ax)
                if e > r + 0.6:
                    continue
                along = px * ax + pz * az
                if along < -r or along > reach:
                    continue
                y = ground[j, q] + along * tan - y0
                if y > h + 1.0:
                    continue
                m = -9.0
                for t in (0.0, -0.35, -0.7):
                    yy = y + t * r * tan
                    lift = (yy - 0.1 * h) / (0.9 * h)
                    if lift < 0:
                        rr = 0.18
                    else:
                        # Grane su u katovima; rub sjene zato nije ravna crta.
                        rr = r * max(0.0, 1 - lift) * (0.86 + 0.2 * math.sin(yy * 3.3 + i))
                    m = max(m, rr - math.hypot(e, t * r))
                w = 0.35 + 0.006 * max(along, 0.0)
                c = (m + w) / (2 * w)
                if c > 0:
                    c = min(1.0, c)
                    out[j, q] *= 1 - larch * c * c * (3 - 2 * c)


@njit(parallel=True, cache=True)
def march(pts, caster, cell, half, d):
    """Vidljivost sunca iz točaka (x, y, z) nad poljem prepreka, meko 0..1."""
    n = caster.shape[0]
    out = np.empty(pts.shape[0], np.float32)
    for i in prange(pts.shape[0]):
        t, lit = 1.0, 1.0
        while t < 700 and lit > 0:
            u = (pts[i, 0] + d[0] * t + half) / cell - 0.5
            v = (pts[i, 2] + d[2] * t + half) / cell - 0.5
            if not (0 <= u < n - 1 and 0 <= v < n - 1):
                break
            a, b = int(u), int(v)
            fu, fv = u - a, v - b
            h = (caster[b, a] * (1 - fu) + caster[b, a + 1] * fu) * (1 - fv) + (caster[b + 1, a] * (1 - fu) + caster[b + 1, a + 1] * fu) * fv
            over = pts[i, 1] + d[1] * t - h
            lit = min(lit, max(0.0, 0.5 + over / (0.8 + t * 0.012)))
            t += max(0.8, min(12.0, over * 0.5))
        out[i] = min(1.0, lit)
    return out


def value_noise(n: int, cells: list[int], seed: int, gain=0.52) -> np.ndarray:
    """Šum koji se ponavlja na rubu, 0..1 oko 0,5."""
    rng = np.random.default_rng(seed)
    out, amp, total = np.zeros((n, n), np.float32), 1.0, 0.0
    for c in cells:
        lat = np.pad(rng.random((c, c)), ((2, 3), (2, 3)), mode='wrap')
        q = np.arange(n) / n * c + 2
        zz, xx = np.meshgrid(q, q, indexing='ij')
        out += amp * map_coordinates(lat, [zz, xx], order=3, prefilter=False).astype(np.float32)
        total += amp
        amp *= gain
    out /= total
    return np.clip((out - out.mean()) / (out.std() * 5) + 0.5, 0, 1)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def half_size(a: np.ndarray) -> np.ndarray:
    return (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) / 4


# ---------------------------------------------------------------- modeli

TYPES = {5126: np.float32, 5120: np.int8, 5121: np.uint8, 5123: np.uint16, 5125: np.uint32}


class Modeli:
    """Mreže iz GLB-a: položaj, normala, linearna boja (alfa 0 = prozor) i indeksi."""

    def __init__(self):
        self.nodes = {}
        for f in ('priroda', 'zgrade', 'oprema', 'liftovi'):
            b = (ROOT / 'shared' / 'modeli' / f'{f}.glb').read_bytes()
            size = struct.unpack('<I', b[12:16])[0]
            j = json.loads(b[20:20 + size])
            for node in j['nodes']:
                if 'mesh' in node:
                    self.nodes[node['name']] = (j, b[28 + size:], node['mesh'])

    def __getitem__(self, name: str):
        j, data, mesh = self.nodes[name]

        def read(k):
            a = j['accessors'][k]
            v = j['bufferViews'][a['bufferView']]
            t = np.dtype(TYPES[a['componentType']])
            w = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
            stride = v.get('byteStride', w * t.itemsize)
            start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
            raw = np.lib.stride_tricks.as_strided(np.frombuffer(data, np.uint8, offset=start), (a['count'], w * t.itemsize), (stride, 1))
            q = np.frombuffer(raw.tobytes(), t).reshape(-1, w)
            return q / np.iinfo(t).max if a.get('normalized') else q
        parts = []
        for prim in j['meshes'][mesh]['primitives']:
            at = prim['attributes']
            c = read(at['COLOR_0'])
            c = c if c.shape[1] == 4 else np.column_stack([c, np.ones(len(c))])
            parts.append((read(at['POSITION']).astype(np.float32), read(at['NORMAL']).astype(np.float32), c.astype(np.float32), read(prim['indices']).ravel().astype(np.int64)))
        return join(parts)

    def has(self, name: str) -> bool:
        return name in self.nodes


def join(parts):
    base, out = 0, [[], [], [], []]
    for v, n, c, i in parts:
        for k, a in enumerate((v, n, c, i + base)):
            out[k].append(a)
        base += len(v)
    return tuple(np.concatenate(a) for a in out)


def tag(mesh, color: int):
    v, n, c, i = mesh
    c = c.copy()
    is_tag = (c[:, 0] > 0.98) & (c[:, 1] < 0.02) & (c[:, 2] > 0.98)
    c[is_tag, :3] = [(((color >> s) & 255) / 255) ** 2.2 for s in (16, 8, 0)]
    return v, n, c, i


def cluster(mesh, cell: float):
    """Pojednostavljenje spajanjem vrhova u ćelije: dovoljno za predmet od nekoliko piksela."""
    v, n, c, i = mesh
    faces = i.reshape(-1, 3)
    # Normala ulazi u ključ da se prednja i stražnja strana tanke ploče ne stope.
    key = np.concatenate([np.floor(v / cell).astype(int), np.sign(np.round(n * 1.2)).astype(int)], axis=1)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.ravel()
    m = inv.max() + 1
    cnt = np.bincount(inv, minlength=m)[:, None]
    avg = [np.stack([np.bincount(inv, a[:, k], m) for k in range(a.shape[1])], 1) / cnt for a in (v, n, c)]
    f = inv[faces]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    f = np.unique(f, axis=0) if len(f) else f
    avg[1] /= np.maximum(np.linalg.norm(avg[1], axis=1, keepdims=True), 1e-6)
    return avg[0].astype(np.float32), avg[1].astype(np.float32), avg[2].astype(np.float32), f.ravel()


def pole(x, z, y0, y1, r, color, sides=5):
    """Uspravan kolac sa zašiljenim vrhom; zajednički vrhovi daju obla sjenčanja bez dodatnih trokuta."""
    a = np.arange(sides) / sides * math.tau
    ring = np.stack([np.cos(a), np.zeros(sides), np.sin(a)], 1)
    v = np.concatenate([ring * r + [x, y0, z], ring * r + [x, y1, z], [[x, y1 + r * 0.5, z]]])
    n = np.concatenate([ring, ring, [[0, 1, 0]]])
    c = np.tile(np.array([*color, 1.0]), (len(v), 1))
    idx = []
    for k in range(sides):
        q = (k + 1) % sides
        idx += [k, sides + q, q, k, sides + k, sides + q, sides + k, 2 * sides, sides + q]
    return v.astype(np.float32), n.astype(np.float32), c.astype(np.float32), np.array(idx)


def disc(y, r, z, color, sides=12):
    parts = []
    for s in (1, -1):
        a = np.arange(sides) / sides * math.tau * s
        v = np.concatenate([[[0, y, z + s * 0.012]], np.stack([np.cos(a) * r, y + np.sin(a) * r, np.full(sides, z + s * 0.012)], 1)])
        i = np.array([q for k in range(sides) for q in (0, 1 + (k + 1) % sides, 1 + k)])
        parts.append((v.astype(np.float32), np.tile(np.float32([0, 0, s]), (len(v), 1)), np.tile(np.float32([*color, 1]), (len(v), 1)), i))
    return join(parts)


def srgb(color: int):
    return [(((color >> s) & 255) / 255) ** 2.2 for s in (16, 8, 0)]


WHITE, ORANGE, DARK = [0.82, 0.84, 0.86], [0.85, 0.13, 0.01], [0.03, 0.03, 0.035]


class Izlaz:
    def __init__(self, out: Path):
        self.dir = out / 'prikaz'
        self.dir.mkdir(parents=True, exist_ok=True)
        f = self.dir / 'prikaz.json'
        self.info = json.loads(f.read_text()) if f.exists() else {'files': {}}
        self.meshes: list[bytes] = []
        self.at = 0

    def write(self, name: str, data: bytes, **info) -> None:
        packed = gzip.compress(data, 9, mtime=0)
        (self.dir / f'{name}.bin').write_bytes(packed)
        self.info['files'][name] = {'raw': len(data), **info}
        print(f'  {name}: {len(data) / 1e6:.2f} MB, na disku {len(packed) / 1e6:.2f} MB')

    def save(self) -> None:
        (self.dir / 'prikaz.json').write_text(json.dumps(self.info, separators=(',', ':'), sort_keys=True, default=lambda v: round(float(v), 2)))


def pack_mesh(mesh, custom0=None, custom1=None, uv=None) -> tuple[bytes, dict]:
    """Točno onaj raspored bajtova koji traži `RenderingServer.mesh_add_surface`, pa igra ništa ne pretvara.

    Položaji i oktaedarske normale, zatim isprepleteni atributi (boja, uv, custom0, custom1), zatim indeksi.
    Boja je korijen linearne da tamne iglice ne izgube nijanse.
    """
    v, n, c, i = mesh
    v = np.round(np.asarray(v, np.float64) * 512) / 512
    # Godotu je prednje lice u smjeru kazaljke, glTF-u obrnuto; mjerodavna je normala.
    f = np.array(i).reshape(-1, 3)
    out = (np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]) * (n[f[:, 0]] + n[f[:, 1]] + n[f[:, 2]])).sum(1) > 0
    f[out] = f[out][:, ::-1]
    i = f.ravel()
    n = n / np.maximum(np.abs(n).sum(1, keepdims=True), 1e-9)
    o = np.where(n[:, 2:3] >= 0, n[:, :2], (1 - np.abs(n[:, 1::-1])) * np.where(n[:, :2] >= 0, 1, -1)) * 0.5 + 0.5
    # Zadnjih pet bitova normale ne vidi se, a sažimanje datoteke bitno poboljšava.
    o = np.round(np.clip(o, 0, 1) * 2047) * 32
    q = np.clip(np.round(np.column_stack([np.sqrt(np.clip(c[:, :3], 0, 1)), c[:, 3]]) * 255), 0, 255).astype(np.uint8)
    attr = [q]
    if uv is not None:
        attr.append(uv.astype('<f4').view(np.uint8).reshape(len(v), 8))
    if custom0 is not None:
        attr.append((np.clip(np.round(custom0 * 15), 0, 15) * 17).astype(np.uint8))
    if custom1 is not None:
        attr.append(np.round(custom1 * 16384).astype(np.float64).__truediv__(16384).astype('<f4').view(np.uint8).reshape(len(v), 16))
    parts = [v.astype('<f4').tobytes(), o.astype('<u2').tobytes(), np.concatenate(attr, 1).tobytes(), i.astype('<u2' if len(v) < 65536 else '<u4').tobytes()]
    info = {'v': len(v), 'i': len(i), 'attr': sum(a.shape[1] for a in attr), 'uv': uv is not None, 'c0': custom0 is not None, 'c1': custom1 is not None,
            'lo': np.floor(v.min(0)).tolist(), 'hi': np.ceil(v.max(0)).tolist()}
    return b''.join(parts), info


# ---------------------------------------------------------------- koraci

TREE_NAMES = ['spruceLargeA', 'spruceLargeB', 'spruceSlimA', 'spruceSlimB', 'spruceSmallA', 'spruceSmallB', 'larchA', 'larchB']
TREE_H = np.array([13, 12, 11, 10, 4.5, 3.2, 11, 9], np.float64)
TREE_R = np.array([2.6, 2.7, 1.7, 1.45, 1.25, 1.05, 2.4, 2.0], np.float64)
ROCK_NAMES = ['rockSmall', 'rockMedium', 'rockLarge', 'rockHuge']
ROCK_R = np.array([0.45, 0.9, 1.7, 2.9])
LIGHT_KEEP = 0.14


class Pecnica:
    def __init__(self, p, out: Path):
        self.p = p
        self.out = Izlaz(out)
        self.cond = json.loads((ROOT / 'shared' / 'uvjeti.json').read_text('utf8'))
        self.models = Modeli()
        self._ground = self._caster = None

    @property
    def ground(self) -> np.ndarray:
        if self._ground is None:
            self._ground = ground_grid(self.p, N)
        return self._ground

    def placed(self) -> list[dict]:
        """Svi predmeti: mreže razina, položaj i udaljenosti. Redoslijed je redoslijed u planina.json."""
        out, n = [], 0
        for q in self.p.data['props']:
            color = PISTE_COLORS.get(q.get('tag'), 0xD8402A)
            kind = q['kind']
            if kind == 'pisteMarker':
                right = self._right(q)
                rgb = srgb(color)
                near = [pole(0, 0, -0.4, 1.5 if right else 1.8, 0.024, rgb)]
                far = [pole(0, 0, 0, 1.45 if right else 1.8, 0.045, rgb, 3)]
                if right:
                    near.append(pole(0, 0, 1.5, 1.84, 0.027, ORANGE))
                    far.append(pole(0, 0, 1.45, 1.84, 0.05, ORANGE, 3))
                if n % 8 == 3:
                    near = [pole(0, 0, -0.4, 2.3, 0.028, WHITE), disc(2.05, 0.25, 0.034, WHITE), disc(2.05, 0.215, 0.04, rgb)]
                    far = [pole(0, 0, 0, 2.3, 0.04, WHITE, 3), disc(2.05, 0.25, 0.034, rgb, 6)]
                n += 1
                lods, d, reach = [join(near), join(far)], 60, 480
            else:
                name = q['tag'] if q.get('tag') and any(self.models.has(q['tag'] + s) for s in ('', '_lod0')) else kind
                if self.models.has(name + '_lod0'):
                    lods = [self.models[name + '_lod0'], self.models[name + '_lod1']]
                elif self.models.has(name):
                    lods = [self.models[name]]
                    size = np.ptp(lods[0][0], axis=0).max()
                    lods.append(cluster(lods[0], max(0.16, size / 11)))
                else:
                    raise ValueError(f'nema modela {name}')
                size = np.ptp(lods[0][0], axis=0)
                d, reach = 32 + size.max() * 3.2, min(2600, max(220, size[1] * 170))
                lods = [tag(m, color) for m in lods]
            out.append({'q': q, 'lods': lods, 'd': d, 'reach': reach})
        for net in self.p.data['nets']:
            step, a_kind = (5, True) if net['kind'] == 'A' else (2, False)
            left = 0.0
            for a, b in zip(net['points'], net['points'][1:]):
                length = math.hypot(b[0] - a[0], b[2] - a[2])
                while left < length:
                    t = left / length
                    q = {'kind': 'post', 'x': a[0] + (b[0] - a[0]) * t, 'y': a[1] + (b[1] - a[1]) * t, 'z': a[2] + (b[2] - a[2]) * t, 'heading': 0, 'scale': 1}
                    m = (pole(0, 0, -0.5, 4.2, 0.055, DARK), pole(0, 0, 0, 4.2, 0.07, DARK, 3)) if a_kind else (pole(0, 0, -0.3, 2.05, 0.02, ORANGE), pole(0, 0, 0, 2.05, 0.03, ORANGE, 3))
                    out.append({'q': q, 'lods': list(m), 'd': 45, 'reach': 420 if a_kind else 150})
                    left += step
                left -= length
        return out

    def _right(self, q) -> bool:
        best, right = 1e30, False
        for s in self.p.data['pistes']:
            if s['color'] != q.get('tag'):
                continue
            a = np.array(s['line'])
            mid, d = (a[1:, :2] + a[:-1, :2]) / 2, np.diff(a[:, :2], axis=0)
            e = ((mid - [q['x'], q['z']]) ** 2).sum(1)
            k = int(e.argmin())
            if e[k] < best:
                best, right = e[k], (q['x'] - mid[k, 0]) * -d[k, 1] + (q['z'] - mid[k, 1]) * d[k, 0] > 0
        return right

    @staticmethod
    def world(mesh, q):
        v, n, c, i = mesh
        cs, sn, s = math.cos(q['heading']), math.sin(q['heading']), q['scale']
        rot = np.array([[cs, 0, sn], [0, 1, 0], [-sn, 0, cs]])
        return (v * s) @ rot.T + [q['x'], q['y'], q['z']], n @ rot.T, c, i

    @property
    def caster(self) -> np.ndarray:
        """Tlo i zgrade na 0,75 m (visina gornje plohe)."""
        if self._caster is None:
            g = self.ground.copy()
            for o in self.placed():
                if np.ptp(o['lods'][0][0], axis=0)[[0, 2]].min() < 1.2:
                    continue
                v, _, _, i = self.world(o['lods'][0], o['q'])
                raster(g, v.astype(np.float64), i.reshape(-1, 3), CELL, HALF)
            self._caster = g
        return self._caster

    def blockers(self) -> np.ndarray:
        """Prepreke svjetlu za predmete i raslinje: tlo, zgrade i krošnje na 1,5 m."""
        g = half_size(self.caster)
        stamp(g, half_size(self.ground), self.p.trees.astype(np.float64), TREE_H, TREE_R, 1.5, HALF)
        return g

    def svjetlo(self) -> None:
        g = self.ground
        gx = (np.roll(g, -1, 1) - np.roll(g, 1, 1)) / (2 * CELL)
        gz = (np.roll(g, -1, 0) - np.roll(g, 1, 0)) / (2 * CELL)
        for a in (gx[:, 0], gx[:, -1], gz[0], gz[-1]):
            a[:] = 0
        inv = 1 / np.sqrt(gx * gx + gz * gz + 1)
        cloud = value_noise(1024, [3, 6, 12, 24, 48], 51)
        cloud = np.kron(cloud, np.ones((2, 2), np.float32))
        trees = self.p.trees.astype(np.float64)
        for name in CONDITIONS:
            c = self.cond[name]
            d = sun(c)
            ndl = (-gx * d[0] + d[1] - gz * d[2]) * inv
            dif = half_size(np.clip((ndl + 0.18) / 1.18, 0, 1))
            amount = c['clouds']['shadow']
            if amount:
                dif *= 1 - amount * 0.8 * smooth(0.55, 0.78, gaussian_filter(cloud, 3, mode='wrap'))
            rel = sweep(g, self.caster, CELL, d)
            vis = 1 - smooth(-0.5, 0.5, rel)
            tree_shadows(g, trees, TREE_H, TREE_R, d, CELL, HALF, vis)
            vis = half_size(vis)
            if name == 'snow':
                dif, vis = half_size(dif), half_size(gaussian_filter(vis, 2))
            # Korijen troši razine tamo gdje ih oko vidi: nisko sunce daje tamne vrijednosti.
            self.out.write(f'svjetlo-{name}', eac(np.sqrt(dif), vis), n=len(dif), format='RG11')

    def karte(self) -> None:
        p = self.p
        g3 = half_size(half_size(self.ground))
        x = axis(1024)
        zz, xx = np.meshgrid(x, x, indexing='ij')
        sdf, ice, rock, forest = (bilinear(m.astype(np.float32), xx, zz) / 255 for m in p.masks)
        occ = np.clip((uniform_filter(g3, 11) - g3) * 0.045, -0.02, 0.22) + np.clip((uniform_filter(g3, 49) - g3) * 0.012, 0, 0.28)
        ao = np.clip(1 - occ, 0.45, 1) * (1 - 0.42 * uniform_filter(forest, 5))
        self.out.write('maske', rgba(np.stack([sdf, np.clip(0.5 + 0.5 * rock - 0.5 * ice, 0, 1), forest, ao], 2)), n=1024, format='RGBA8')

        flood = np.zeros((1024, 1024))
        gx, gz = np.gradient(g3, 3.0, axis=1), np.gradient(g3, 3.0, axis=0)
        inv = 1 / np.sqrt(gx * gx + gz * gz + 1)
        for q in p.data['props']:
            if q['kind'] != 'floodlight':
                continue
            dx, dz, dy = q['x'] - xx, q['z'] - zz, q['y'] + 9.6 * q['scale'] - g3
            r2 = dx * dx + dz * dz + dy * dy
            r, flat = np.sqrt(r2), np.hypot(dx, dz) + 1e-3
            fx, fz = -math.sin(q['heading']), -math.cos(q['heading'])
            aim = np.clip((-dx * fx - dz * fz) / flat * 0.75 + 0.55, 0.12, 1)
            w = np.clip(1 - (r / 62) ** 2, 0, 1)
            ndl = np.clip(((-gx * dx + dy - gz * dz) * inv / r + 0.25) / 1.25, 0, 1)
            flood += 175 / (r2 + 120) * w * w * aim * (0.45 + 0.55 * ndl)
        self.out.write('reflektori', eac(np.sqrt(1 - np.exp(-flood * 1.25))), n=1024, format='R11')

        # Ploča detalja: valoviti reljef, sitno zrno i nagib starih tragova.
        n, tile = 512, 14.0
        h = value_noise(n, [3, 6, 12, 24, 48], 7741)
        fine = value_noise(n, [40, 80, 160], 7742, 0.8)
        m = h * 0.55 + fine * 0.05
        k = 4.2
        gx = (np.roll(m, 1, 1) - np.roll(m, -1, 1)) * k * 4
        gy = (np.roll(m, 1, 0) - np.roll(m, -1, 0)) * k * 4
        tr = np.zeros((n, n), np.float32)
        old_tracks(tr, n / tile, 90210)
        slope = (np.roll(tr, 1, 1) - np.roll(tr, -1, 1)) * 0.75
        self.out.write('detalj', rgba(np.stack([gx + 0.5, gy + 0.5, slope + 0.5, h], 2)), n=n, format='RGBA8', tile=tile)

    def raslinje(self) -> None:
        p, block = self.p, self.blockers()
        meshes = [self.models[f'{t}_lod0'] for t in TREE_NAMES] + [self.models[f'{r}_lod0'] for r in ROCK_NAMES]
        meshes += [self.models['spruceLargeA_lod1'], self.models['larchA_lod1'], self.models['spruceLargeA_lod2'], self.models['larchA_lod2'], far_tree(), self.models['rockLarge_lod2']]
        blob, info = [], []
        for m in meshes:
            data, i = pack_mesh(m)
            blob.append(data)
            info.append(i)
        self.out.write('raslinje', b''.join(blob), meshes=info)

        def records(items, heights):
            x, z, k, s, a, tint = items.astype(np.float64).T
            k = k.astype(int)
            y = p.teren(x, z)
            pts = np.stack([x, y + heights[k] * s * 0.6 + 0.4, z], 1)
            vis = []
            for name in CONDITIONS:
                d = sun(self.cond[name])
                vis.append(march(pts + d * (2.2 if heights is TREE_H else 1.0), block, 1.5, HALF, d))
            return x, y, z, k, s, a, tint, np.stack(vis, 1)

        def buffer(r, sel, sx, sy):
            x, y, z, k, s, a, _, vis = (q[sel] for q in r)
            c, sn, w, h = np.cos(a), np.sin(a), s * sx[k], s * sy[k]
            nil = np.zeros_like(x)
            c, sn, w, h = (np.round(q * 2048) / 2048 for q in (c, sn, w, h))
            x, y, z, vis = (np.round(q * f) / f for q, f in ((x, 32), (y, 64), (z, 32), (vis, 15)))
            return np.column_stack([c * w, nil, sn * w, x, nil, h, nil, y, -sn * w, nil, c * w, z, vis]).astype('<f4')

        t, r = records(p.trees, TREE_H), records(p.rocks, ROCK_R)
        one8, one4 = np.ones(8), np.ones(4)
        blocks, data, at = [], [], 0

        def add(mesh, rec, sel, sx, sy, size, near, far):
            nonlocal at
            cell = np.floor((rec[2] + HALF) / size).astype(int) * 1000 + np.floor((rec[0] + HALF) / size).astype(int)
            for c in np.unique(cell[sel]):
                q = np.nonzero(sel & (cell == c))[0]
                b = buffer(rec, q, sx, sy)
                lo = [rec[0][q].min() - 3, rec[1][q].min() - 1, rec[2][q].min() - 3]
                hi = [rec[0][q].max() + 3, rec[1][q].max() + 17, rec[2][q].max() + 3]
                blocks.append([mesh, at, len(b), near, far, *np.round(lo, 1).tolist(), *np.round(hi, 1).tolist()])
                data.append(b)
                at += len(b)

        larch = t[3] >= 6
        w1 = np.array([5.2, 5.4, 3.45, 2.95, 2.5, 2.1, 5.5, 4.6])
        sx, sy = np.where(np.arange(8) < 6, w1 / 4.85, w1 / 5.4), np.where(np.arange(8) < 6, TREE_H / 13, TREE_H / 11)
        for sel, l1, l2 in ((~larch, 12, 14), (larch, 13, 15)):
            add(l1, t, sel, sx, sy, 96, 0, 1)
            add(l2, t, sel, sx, sy, 192, 1, 2)
        add(16, t, np.ones(len(larch), bool), sx, sy * np.where(np.arange(8) < 6, 1, 11 / 13), 384, 2, 3)
        dims = np.array([0.22, 0.5, 1.0, 1.75])
        add(17, r, np.ones(len(r[0]), bool), dims, dims * 0.95, 384, 4, 5)
        # Najbliži primjerci: poredani po ćelijama od 24 m, igra ih bira pri kretanju.
        start, near, kinds = [], [], []
        for rec, base, ones in ((t, 0, one8), (r, 8, one4)):
            cell = np.floor((rec[2] + HALF) / 24).astype(int) * 128 + np.floor((rec[0] + HALF) / 24).astype(int)
            order = np.argsort(cell, kind='stable')
            near.append(buffer(rec, order, ones, ones))
            kinds.append((rec[3][order] + base).astype(np.uint8).tobytes())
            start.append(np.searchsorted(cell[order], np.arange(128 * 128 + 1)) + (len(p.trees) if base else 0))
        self.out.write('primjerci', b''.join(b.tobytes() for b in data), blocks=blocks, count=at)
        self.out.write('bliski', np.concatenate(start).astype('<i4').tobytes() + b''.join(b.tobytes() for b in near) + b''.join(kinds), count=len(p.trees) + len(p.rocks))

    def predmeti(self) -> None:
        block = self.blockers()
        groups: dict = {}
        for o in self.placed():
            q = o['q']
            for l, m in enumerate(o['lods'][:2]):
                size = 128 if l == 0 else 512
                key = (l, int((q['z'] + HALF) // size), int((q['x'] + HALF) // size))
                w = self.world(m, q)
                info = np.tile(np.array([q['x'], q['y'] + 1.5, q['z'], round(o['d']) + (0 if l == 0 else round(o['reach']) / 10000)]), (len(w[0]), 1))
                groups.setdefault(key, []).append((w, info, o))
        blob, info = [], []
        for (l, _, _), items in sorted(groups.items()):
            mesh = join([w for w, _, _ in items])
            c1 = np.concatenate([i for _, i, _ in items])
            pts = mesh[0] + mesh[1] * 1.6
            pts[:, 1] += 0.3
            vis = np.stack([march(pts, block, 1.5, HALF, sun(self.cond[n])) for n in CONDITIONS], 1)
            data, i = pack_mesh(mesh, vis, c1)
            reach = max(o['d'] if l == 0 else o['reach'] for _, _, o in items)
            blob.append(data)
            info.append({**i, 'lod': l, 'reach': reach})
        self.out.write('predmeti', b''.join(blob), meshes=info)
        # Mreže: jedna traka po mreži, oka crta shader.
        parts, uvs = [], []
        for net in self.p.data['nets']:
            pts = np.array(net['points'], np.float64)
            h = 4.0 if net['kind'] == 'A' else 2.0
            d = np.gradient(pts[:, [0, 2]], axis=0)
            d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
            along = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts[:, [0, 2]], axis=0).T))])
            v = np.repeat(pts, 2, axis=0)
            v[1::2, 1] += h
            n = np.repeat(np.column_stack([-d[:, 1], np.zeros(len(d)), d[:, 0]]), 2, axis=0)
            i = np.array([q for k in range(len(pts) - 1) for q in (2 * k, 2 * k + 2, 2 * k + 3, 2 * k, 2 * k + 3, 2 * k + 1)])
            parts.append((v, n, np.tile([*srgb(NET_COLORS[net['kind']]), 1.0], (len(v), 1)), i))
            uvs.append(np.column_stack([np.repeat(along, 2), np.tile([0, h], len(pts))]))
        mesh = join(parts)
        vis = np.stack([march(mesh[0] + [0, 0.5, 0], block, 1.5, HALF, sun(self.cond[n])) for n in CONDITIONS], 1)
        data, i = pack_mesh(mesh, vis, None, np.concatenate(uvs))
        self.out.write('ograde', data, meshes=[i])
        data, i = pack_mesh(self.kickers())
        self.out.write('skakaonice', data, meshes=[i])
        blob, info = [], []
        for name in ('gateSlalomRed', 'gateSlalomBlue', 'gatePanelRed', 'gatePanelBlue'):
            data, i = pack_mesh(self.models[name])
            blob.append(data)
            info.append(i)
        self.out.write('vrata', b''.join(blob), meshes=info)
        lamps = [[q['x'], q['y'] + 9.7 * q['scale'], q['z']] for q in self.p.data['props'] if q['kind'] == 'floodlight']
        self.out.info['lamps'] = np.round(lamps, 2).tolist()

    def kickers(self):
        parts = []
        for k in self.p.data['kickers']:
            f = np.array([-math.sin(k['heading']), -math.cos(k['heading'])])
            r = np.array([-f[1], f[0]])
            nu, nv = math.ceil(k['length'] / 0.4), math.ceil(k['width'] / 0.35)
            u = np.linspace(-k['length'], 0, nu + 1)
            w = np.linspace(-0.5, 0.5, nv + 1) * k['width']
            uu, ww = np.meshgrid(u, w, indexing='ij')
            x, z = k['x'] + f[0] * uu + r[0] * ww, k['z'] + f[1] * uu + r[1] * ww
            base = self.p.teren(x, z)
            t = 1 + uu / k['length']
            top = base + k['height'] * t * t * np.clip((k['width'] / 2 - np.abs(ww)) / 0.4, 0, 1) + 0.006
            v = np.stack([x, top, z], 2).reshape(-1, 3)
            i = [q for a in range(nu) for b in range(nv) for o in [a * (nv + 1) + b] for q in (o, o + nv + 1, o + nv + 2, o, o + nv + 2, o + 1)]
            skirt = []
            edge = [a * (nv + 1) for a in range(nu)] + [nu * (nv + 1) + b for b in range(nv + 1)]
            for o in edge + [a * (nv + 1) + nv for a in range(nu, -1, -1)]:
                skirt.append(o)
            low = v[skirt].copy()
            low[:, 1] = base.reshape(-1)[skirt] - 0.3
            v2 = np.concatenate([v, v[skirt], low])
            m, s0 = len(skirt), len(v)
            i += [q for a in range(m - 1) for q in (s0 + a, s0 + a + 1, s0 + m + a + 1, s0 + a, s0 + m + a + 1, s0 + m + a)]
            i = np.array(i)
            n = np.zeros_like(v2)
            fn = np.cross(v2[i[1::3]] - v2[i[0::3]], v2[i[2::3]] - v2[i[0::3]])
            for c in range(3):
                np.add.at(n, i[c::3], fn)
            # Godotovo prednje lice je u smjeru kazaljke, pa normalu okrećemo prema gore i prema van.
            n[:s0] *= np.sign(n[:s0, 1:2] + 1e-9)
            mid = v.mean(0)
            out = ((v2[s0:] - mid) * n[s0:]).sum(1, keepdims=True)
            n[s0:] *= np.sign(out + 1e-9)
            n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
            parts.append((v2, n, np.ones((len(v2), 4)), i))
        return join(parts)

    def daljina(self) -> None:
        far, size = self.p.far.astype(np.float64), self.p.data['farSize']
        n, cell = 1024, size / 1024
        q = (np.arange(n) + 0.5) / n * 256
        zz, xx = np.meshgrid(q, q, indexing='ij')
        h = map_coordinates(far, [zz, xx], order=3, mode='nearest')
        g0x, g0z = np.gradient(h, cell, axis=1), np.gradient(h, cell, axis=0)
        steep = 1 - 1 / np.sqrt(g0x ** 2 + g0z ** 2 + 1)
        a, b, c = (value_noise(n, cs, s, 0.6) for cs, s in (([4, 8, 16], 11), ([24, 48, 96], 12), ([96, 192, 384], 13)))
        ridge = 1 - np.abs(value_noise(n, [40, 80, 160, 320], 14, 0.6) * 2 - 1)
        # Mreža daljine ima ćelije od 96 m; grebene i žljebove dodaje šum, jače na strmini.
        h2 = h + (b - 0.5) * 60 * smooth(0.01, 0.2, steep) + ridge * 95 * smooth(0.02, 0.25, steep) + (c - 0.5) * 26 * smooth(0, 0.15, steep)
        gx, gz = np.gradient(h2, cell, axis=1), np.gradient(h2, cell, axis=0)
        inv = 1 / np.sqrt(gx ** 2 + gz ** 2 + 1)
        rock = smooth(0.13, 0.27, 1 - inv + (c - 0.5) * 0.16 - (ridge - 0.7) * 0.05)
        line = 1600 + (a - 0.5) * 620 + (b - 0.5) * 320
        wood = (1 - smooth(line - 110, line + 70, h)) * smooth(0.36, 0.52, a * 0.4 + b * 0.35 + c * 0.25 + np.minimum(steep, 0.2) * 0.7)
        # 0 šuma, 0,5 stijena, 1 snijeg: susjedne vrste miješaju se bez treće boje između njih.
        kind = np.clip(1 - rock * 0.5, 0, 1) * (1 - wood) + wood * 0.08 * (0.4 + c)
        for name in CONDITIONS[:3]:
            d = sun(self.cond[name])
            rel = sweep(h.astype(np.float32), h2.astype(np.float32), cell, d)
            lit = 1 - smooth(-15, 15, rel)
            dif = np.clip(((-gx * d[0] + d[1] - gz * d[2]) * inv + 0.08) / 1.08, 0, 1) * lit
            self.out.write(f'daljina-{name}', eac(np.sqrt(dif), kind), n=n, format='RG11')
        mesh = far_mesh(far, size)
        data, i = pack_mesh(mesh)
        self.out.write('daljina', data, meshes=[i])
        print('  trokuta daljine', len(mesh[3]) // 3)

    def nebo(self) -> None:
        """Oblaci u projekciji azimut x visina; ispod 512 redaka nalazi se samo gornja polukugla."""
        w, hgt = 2048, 512
        az = (np.arange(w) + 0.5) / w * math.tau
        el = ((np.arange(hgt) + 0.5) / hgt) ** 1.5 * math.pi / 2
        ee, aa = np.meshgrid(el, az, indexing='ij')
        dirs = np.stack([np.sin(aa) * np.cos(ee), np.sin(ee), -np.cos(aa) * np.cos(ee)])
        tex = value_noise(1024, [4, 8, 16, 32, 64, 128], 303, 0.55)
        detail = value_noise(1024, [8, 16, 32, 64, 128, 256], 304, 0.62)

        def sample(t, u, v):
            return map_coordinates(t, [(v % 1) * 1024, (u % 1) * 1024], order=1, mode='grid-wrap')
        px, pz = dirs[0] / (dirs[1] + 0.13), dirs[2] / (dirs[1] + 0.13)

        def field(x, z):
            return sample(tex, x * 0.062, z * 0.062) * 0.6 + sample(detail, x * 0.12 + 0.3, z * 0.12) * 0.4
        f = field(px, pz)
        s = sun(self.cond['day'])
        thick = sum(field(px + s[0] * k, pz + s[2] * k) for k in (0.18, 0.4)) / 2
        light = np.clip(0.62 + (f - thick) * 3.4 - (f - 0.5) * 0.9, 0, 1)
        self.out.write('nebo', eac(f, light), w=w, h=hgt, format='RG11')


@njit(cache=True)
def raster(g, v, f, cell, half):
    n = g.shape[0]
    for t in range(f.shape[0]):
        a, b, c = v[f[t, 0]], v[f[t, 1]], v[f[t, 2]]
        den = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
        if abs(den) < 1e-6:
            continue
        x0, x1 = min(a[0], b[0], c[0]), max(a[0], b[0], c[0])
        z0, z1 = min(a[2], b[2], c[2]), max(a[2], b[2], c[2])
        for j in range(max(0, int((z0 + half) / cell)), min(n - 1, int((z1 + half) / cell)) + 1):
            for i in range(max(0, int((x0 + half) / cell)), min(n - 1, int((x1 + half) / cell)) + 1):
                x, z = (i + 0.5) * cell - half, (j + 0.5) * cell - half
                u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / den
                w = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / den
                if u >= -0.02 and w >= -0.02 and u + w <= 1.02:
                    y = u * a[1] + w * b[1] + (1 - u - w) * c[1]
                    if y > g[j, i]:
                        g[j, i] = y


@njit(cache=True)
def stamp(g, ground, trees, heights, radii, cell, half):
    n = g.shape[0]
    for t in range(trees.shape[0]):
        x, z, k, s = trees[t, 0], trees[t, 1], int(trees[t, 2]), trees[t, 3]
        h, r = heights[k] * s, max(radii[k] * s, cell)
        gx, gz = (x + half) / cell - 0.5, (z + half) / cell - 0.5
        q = r / cell
        for j in range(max(0, int(gz - q)), min(n - 1, int(gz + q) + 1) + 1):
            for i in range(max(0, int(gx - q)), min(n - 1, int(gx + q) + 1) + 1):
                e = math.hypot(i - gx, j - gz) / q
                if e < 1:
                    g[j, i] = max(g[j, i], ground[j, i] + h * (1 - e * 0.85))


@njit(cache=True)
def old_tracks(h, px, seed):
    n = h.shape[0]
    np.random.seed(seed)
    for _ in range(22):
        x, y = np.random.random() * n, np.random.random() * n
        a, bend = (np.random.random() - 0.5) * 1.3, (np.random.random() - 0.5) * 0.02
        length, gap = (6 + np.random.random() * 9) * px, (0.14 + np.random.random() * 0.14) * px
        skid, depth = np.random.random() < 0.25, 0.4 + np.random.random() * 0.6
        radius = 3.6 if skid else 1.7
        for s in range(int(length)):
            fade = min(1.0, s / 50, (length - s) / 50)
            for side in (-1, 1):
                cx, cy = x + math.cos(a) * gap * side, y - math.sin(a) * gap * side
                for j in range(-4, 5):
                    for i in range(-4, 5):
                        e = math.hypot(math.floor(cx) + i - cx, math.floor(cy) + j - cy) / radius
                        if e < 1:
                            v = -depth * fade * (0.5 if skid else 1.0) * (1 - e * e)
                            jj, ii = (int(math.floor(cy)) + j) % n, (int(math.floor(cx)) + i) % n
                            h[jj, ii] = min(h[jj, ii], v)
            x += math.sin(a)
            y += math.cos(a)
            a += bend * 0.35


def far_tree():
    """Smreka od 11 trokuta za daljinu: dva kata, tamna podnožja i zasnježeni vrhovi."""
    parts = []
    for y0, y1, r, dark, light, sides in ((0.8, 8.2, 2.25, 0.03, 0.26, 4), (5.2, 13.0, 1.4, 0.05, 0.62, 3)):
        a = (np.arange(sides) + (0.3 if sides == 3 else 0)) / sides * math.tau
        ring = np.stack([np.cos(a) * r, np.full(sides, y0), np.sin(a) * r], 1)
        v = np.concatenate([ring, [[0, y1, 0]]])
        n = np.concatenate([np.stack([np.cos(a), np.full(sides, 0.35), np.sin(a)], 1), [[0, 1, 0]]])
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        c = np.array([[dark, dark * 1.35, dark * 1.05, 1]] * sides + [[light, light * 1.05, light * 1.1, 1]])
        i = np.array([q for k in range(sides) for q in (k, sides, (k + 1) % sides)])
        parts.append((v, n, c, i))
    return join(parts)


def far_mesh(h: np.ndarray, size: float):
    """Prilagodljiva triangulacija 257x257 (raspolavljanje pravokutnih trokuta) bez pukotina; unutrašnjost pokriva teren."""
    n = h.shape[0]
    cell, half = size / (n - 1), size / 2
    err = np.zeros((n, n))
    lo, hi = round((half - HALF) / cell), round((half + HALF) / cell)
    # Rub skijališta mora ostati u punoj gustoći da se poklopi s terenom.
    zz, xx = np.mgrid[0:n, 0:n]
    ring = np.maximum(np.maximum(lo - xx, xx - hi), np.maximum(lo - zz, zz - hi))
    err[(ring >= -1) & (ring <= 1)] = 1e9
    dist = np.maximum(np.hypot(xx - (n - 1) / 2, zz - (n - 1) / 2) * cell, 1500)
    tris = [((0, 0), (n - 1, n - 1), (n - 1, 0)), ((n - 1, n - 1), (0, 0), (0, n - 1))]
    levels = [tris]
    while abs(levels[-1][0][0][0] - levels[-1][0][1][0]) + abs(levels[-1][0][0][1] - levels[-1][0][1][1]) > 1:
        nxt = []
        for a, b, c in levels[-1]:
            m = ((a[0] + b[0]) // 2, (a[1] + b[1]) // 2)
            nxt += [(c, a, m), (b, c, m)]
        levels.append(nxt)
    for level in reversed(levels[:-1]):
        for a, b, c in level:
            m = ((a[0] + b[0]) // 2, (a[1] + b[1]) // 2)
            e = abs((h[a[1], a[0]] + h[b[1], b[0]]) / 2 - h[m[1], m[0]]) / dist[m[1], m[0]]
            l, r = ((a[0] + c[0]) // 2, (a[1] + c[1]) // 2), ((b[0] + c[0]) // 2, (b[1] + c[1]) // 2)
            if abs(a[0] - c[0]) + abs(a[1] - c[1]) > 1:
                e = max(e, err[l[1], l[0]], err[r[1], r[0]])
            err[m[1], m[0]] = max(err[m[1], m[0]], e)
    keep, stack, out = {}, list(tris), []
    while stack:
        a, b, c = stack.pop()
        m = ((a[0] + b[0]) // 2, (a[1] + b[1]) // 2)
        if abs(a[0] - c[0]) + abs(a[1] - c[1]) > 1 and err[m[1], m[0]] > 0.0065:
            stack += [(c, a, m), (b, c, m)]
            continue
        cx, cz = (a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3
        if lo + 1 < cx < hi - 1 and lo + 1 < cz < hi - 1:
            continue
        out += [keep.setdefault(q, len(keep)) for q in (a, b, c)]
    q = np.array(list(keep))
    x, z = q[:, 0] * cell - half, q[:, 1] * cell - half
    r = np.maximum(np.abs(x), np.abs(z))
    y = h[q[:, 1], q[:, 0]] - np.where(r < HALF - 1, 14, np.where(r < HALF + 1, 0.4, 0))
    v = np.stack([x, y, z], 1)
    i = np.array(out).reshape(-1, 3)
    # Sve se plohe vide odozgo: redoslijed vrhova u smjeru kazaljke gledano s neba.
    e1, e2 = v[i[:, 1]] - v[i[:, 0]], v[i[:, 2]] - v[i[:, 0]]
    flip = e1[:, 2] * e2[:, 0] - e1[:, 0] * e2[:, 2] > 0
    i[flip] = i[flip][:, ::-1]
    gz, gx = np.gradient(h, cell)
    nrm = np.stack([-gx[q[:, 1], q[:, 0]], np.ones(len(q)), -gz[q[:, 1], q[:, 0]]], 1)
    return v, nrm / np.linalg.norm(nrm, axis=1, keepdims=True), np.ones((len(v), 4)), i.ravel()


STEPS = ['svjetlo', 'karte', 'raslinje', 'predmeti', 'daljina', 'nebo']


def izradi(p, out: Path, steps=STEPS) -> None:
    b = Pecnica(p, out)
    for s in steps:
        print(s)
        getattr(b, s)()
    b.out.save()


if __name__ == '__main__':
    from vr_podaci import OUT, Planina
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('--samo', default=','.join(STEPS))
    izradi(Planina.ucitaj(), OUT, args.parse_args().samo.split(','))
