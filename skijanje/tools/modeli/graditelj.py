"""Građa modela od jednostavnih, zaobljenih oblika: bez Blendera, samo numpy, embree i vlastiti zapis GLB-a.

Dio (`Part`) je skup trokuta s normalom i bojom po kutu; tek se pri izvozu spajaju jednaki vrhovi.
"""
from __future__ import annotations

import json
import math
import struct
from dataclasses import dataclass

import numpy as np

TAU = math.tau


# ---------------------------------------------------------------- boje

def srgb(hex_or_rgb, a: float = 1.0) -> np.ndarray:
    """Boja zadana u sRGB-u pretvorena u linearnu, kakvu glTF traži u COLOR_0."""
    if isinstance(hex_or_rgb, str):
        h = hex_or_rgb.lstrip('#')
        c = np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255
    else:
        c = np.asarray(hex_or_rgb, float)
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return np.append(lin, a)


SNOW = srgb('f1f5fb')
SNOW_SHADE = srgb('c9d8ec')
# Vrh ove boje igra zamjenjuje bojom oznake (staza, vrata); zato je izuzet iz okluzije.
TAG = np.array([1.0, 0.0, 1.0, 1.0])


# ---------------------------------------------------------------- dio

@dataclass
class Part:
    T: np.ndarray  # (m,3,3)
    N: np.ndarray  # (m,3,3)
    C: np.ndarray  # (m,3,4)
    J: np.ndarray | None = None
    W: np.ndarray | None = None

    def move(self, x=0.0, y=0.0, z=0.0) -> 'Part':
        return Part(self.T + np.array([x, y, z]), self.N, self.C)

    def xf(self, m: np.ndarray) -> 'Part':
        a = m[:3, :3]
        t = self.T @ a.T + m[:3, 3]
        n = self.N @ np.linalg.inv(a)
        n = n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-12)
        c = self.C
        if np.linalg.det(a) < 0:
            t, n, c = t[:, ::-1], n[:, ::-1], c[:, ::-1]
        return Part(t, n, c)

    def rot(self, x=0.0, y=0.0, z=0.0) -> 'Part':
        return self.xf(rot4(x, y, z))

    def scale(self, x=1.0, y=None, z=None) -> 'Part':
        y = x if y is None else y
        z = x if z is None else z
        return self.xf(np.diag([x, y, z, 1.0]))

    def mirror_x(self) -> 'Part':
        return self.scale(-1, 1, 1)

    def tint(self, fn) -> 'Part':
        """fn(P (k,3), N (k,3), C (k,4)) -> C: naknadno bojanje po položaju."""
        s = self.C.shape
        c = fn(self.T.reshape(-1, 3), self.N.reshape(-1, 3), self.C.reshape(-1, 4).copy())
        return Part(self.T, self.N, np.asarray(c).reshape(s))

    @property
    def tris(self) -> int:
        return len(self.T)


def join(*parts) -> Part:
    flat: list[Part] = []
    for p in parts:
        flat.extend(p) if isinstance(p, (list, tuple)) else flat.append(p)
    return Part(np.concatenate([p.T for p in flat]), np.concatenate([p.N for p in flat]), np.concatenate([p.C for p in flat]))


def rot4(x=0.0, y=0.0, z=0.0) -> np.ndarray:
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    m = np.eye(4)
    m[:3, :3] = ry @ rx @ rz
    return m


def trans4(x=0.0, y=0.0, z=0.0) -> np.ndarray:
    m = np.eye(4)
    m[:3, 3] = (x, y, z)
    return m


def crease_normals(V: np.ndarray, F: np.ndarray, crease: float) -> np.ndarray:
    """Normale po kutu: prosjek susjednih ploha unutar kuta pregiba, težina je površina.

    Zbog težine po površini velike plohe ostaju ravne, a skošeni rubovi hvataju svjetlo kao zaobljeni."""
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    fn = np.cross(b - a, c - a)
    area = np.linalg.norm(fn, axis=1, keepdims=True)
    un = fn / np.maximum(area, 1e-12)
    # Isti položaj u različitim vrhovima mora dijeliti normalu.
    _, key = np.unique(np.round(V, 5), axis=0, return_inverse=True)
    key = key.reshape(-1)
    corner_v = key[F].reshape(-1)
    corner_f = np.repeat(np.arange(len(F)), 3)
    order = np.argsort(corner_v, kind='stable')
    out = np.zeros((len(corner_v), 3))
    cosc = math.cos(crease)
    starts = np.flatnonzero(np.r_[True, np.diff(corner_v[order]) != 0])
    ends = np.r_[starts[1:], len(order)]
    for s, e in zip(starts, ends):
        ids = order[s:e]
        f = corner_f[ids]
        w = (un[f] @ un[f].T) > cosc - 1e-6
        out[ids] = w @ fn[f]
    ln = np.linalg.norm(out, axis=1, keepdims=True)
    out = np.where(ln > 1e-12, out / np.maximum(ln, 1e-12), np.repeat(un, 3, axis=0))
    return out.reshape(-1, 3, 3)


def make(V, F, color, crease_deg=40.0) -> Part:
    """Mreža s indeksima u dio. Boja: jedna, po vrhu ili funkcija položaja."""
    V = np.asarray(V, float)
    F = np.asarray(F, int)
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    keep = np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-10
    F = F[keep]
    N = crease_normals(V, F, math.radians(crease_deg))
    if callable(color):
        col = np.asarray(color(V))
    else:
        col = np.asarray(color, float)
    C = np.broadcast_to(col, (len(F), 3, 4)).copy() if col.ndim == 1 else col[F]
    return Part(V[F], N, C)


# ---------------------------------------------------------------- oblici

def box(sx, sy, sz, color, bevel=0.0, at=(0, 0, 0), crease=50.0) -> Part:
    """Kvadar sa skošenim rubovima (44 trokuta; bez skošenja 12). `at` je središte."""
    h = np.array([sx, sy, sz]) / 2
    b = min(bevel, *(h * 0.98))
    if b <= 0:
        V = [[x, y, z] for x in (-h[0], h[0]) for y in (-h[1], h[1]) for z in (-h[2], h[2])]
        F = [[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]]
        return make(np.array(V) + at, F, color, 10)
    V, idx = [], {}
    corners = [(i, j, k) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
    for s in corners:
        for ax in range(3):
            p = h * s - b * np.array(s)
            p[ax] = h[ax] * s[ax]
            idx[(s, ax)] = len(V)
            V.append(p)
    F = []

    def quad(q, out):
        P = [V[i] for i in q]
        n = np.cross(P[1] - P[0], P[2] - P[0])
        if n @ out < 0:
            q = q[::-1]
        F.extend([[q[0], q[1], q[2]], [q[0], q[2], q[3]]])

    for ax in range(3):
        o = [a for a in range(3) if a != ax]
        for s in (-1, 1):
            q = []
            for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                t = [0, 0, 0]
                t[ax], t[o[0]], t[o[1]] = s, u, v
                q.append(idx[(tuple(t), ax)])
            out = np.zeros(3)
            out[ax] = s
            quad(q, out)
        for u in (-1, 1):
            for v in (-1, 1):
                a, c = [0, 0, 0], [0, 0, 0]
                a[ax], c[ax] = -1, 1
                a[o[0]] = c[o[0]] = u
                a[o[1]] = c[o[1]] = v
                a, c = tuple(a), tuple(c)
                out = np.zeros(3)
                out[o[0]], out[o[1]] = u, v
                quad([idx[(a, o[0])], idx[(c, o[0])], idx[(c, o[1])], idx[(a, o[1])]], out)
    for s in corners:
        t = [idx[(s, 0)], idx[(s, 1)], idx[(s, 2)]]
        n = np.cross(V[t[1]] - V[t[0]], V[t[2]] - V[t[0]])
        F.append(t if n @ np.array(s) > 0 else t[::-1])
    return make(np.array(V) + at, F, color, crease)


def _frames(P: np.ndarray, up) -> tuple[np.ndarray, np.ndarray]:
    d = np.gradient(P, axis=0)
    # Na lomovima cijev ostaje jednake debljine jer se smjer uzima kao simetrala.
    if len(P) > 2:
        a = P[1:-1] - P[:-2]
        b = P[2:] - P[1:-1]
        a = a / np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-9)
        b = b / np.maximum(np.linalg.norm(b, axis=1, keepdims=True), 1e-9)
        d[1:-1] = a + b
    d = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    u = np.asarray(up, float)
    if abs(d[0] @ u) > 0.95:
        u = np.array([1.0, 0, 0]) if abs(d[0][0]) < 0.9 else np.array([0, 0, 1.0])
    X, Y = [], []
    for k in range(len(P)):
        x = np.cross(u, d[k])
        x /= np.linalg.norm(x)
        y = np.cross(d[k], x)
        X.append(x)
        Y.append(y)
        u = y
    return np.array(X), np.array(Y)


def tube(points, radius, color, sides=8, caps=True, up=(0, 1, 0), flat=1.0, crease=60.0, phase=0.0) -> Part:
    """Cijev po putanji; polumjer može biti po točki, `flat` spljošćuje presjek."""
    P = np.asarray(points, float)
    r = np.broadcast_to(np.asarray(radius, float), (len(P),))
    X, Y = _frames(P, up)
    a = np.arange(sides) / sides * TAU + phase
    V = np.concatenate([P[k] + r[k] * (np.cos(a)[:, None] * X[k] + flat * np.sin(a)[:, None] * Y[k]) for k in range(len(P))])
    F = []
    n = len(P)
    for k in range(n - 1):
        for i in range(sides):
            j = (i + 1) % sides
            p, q, s, t = k * sides + i, k * sides + j, (k + 1) * sides + i, (k + 1) * sides + j
            F += [[p, q, t], [p, t, s]]
    if caps:
        for k, rev in ((0, True), (n - 1, False)):
            if r[k] < 1e-6:
                continue
            base = k * sides
            for i in range(1, sides - 1):
                F.append([base, base + i + 1, base + i] if rev else [base, base + i, base + i + 1])
    col = color
    if isinstance(color, np.ndarray) and color.ndim == 2:
        col = np.repeat(color, sides, axis=0)
    return make(V, F, col, crease)


def cyl(r, h, color, sides=12, at=(0, 0, 0), r2=None, axis='y', bevel=0.0, crease=40.0) -> Part:
    """Valjak ili krnji stožac, `at` je središte donje baze (uz os)."""
    r2 = r if r2 is None else r2
    if bevel > 0:
        prof = [(0, 0), (r - bevel, 0), (r, bevel), (r2, h - bevel), (r2 - bevel, h), (0, h)]
    else:
        prof = [(0, 0), (r, 0), (r2, h), (0, h)]
    p = lathe(prof, color, sides, crease)
    if axis == 'x':
        p = p.rot(z=-math.pi / 2)
    elif axis == 'z':
        p = p.rot(x=math.pi / 2)
    return p.move(*at)


def lathe(profile, color, sides=12, crease=40.0, arc=TAU) -> Part:
    """Rotacijsko tijelo oko osi Y; profil (r, y) ide odozdo prema gore izvana."""
    prof = np.asarray(profile, float)
    closed = abs(arc - TAU) < 1e-6
    m = sides if closed else sides + 1
    a = np.arange(m) / sides * arc
    V = np.concatenate([np.stack([r * np.cos(a), np.full(m, y), -r * np.sin(a)], 1) for r, y in prof])
    F = []
    for k in range(len(prof) - 1):
        for i in range(sides):
            j = (i + 1) % m
            p, q, s, t = k * m + i, k * m + j, (k + 1) * m + i, (k + 1) * m + j
            if prof[k][0] > 1e-9:
                F.append([p, q, t])
            if prof[k + 1][0] > 1e-9:
                F.append([p, t, s])
    if callable(color) or np.asarray(color).ndim == 1:
        col = color
    else:
        col = np.repeat(np.asarray(color), m, axis=0)
    return make(V, F, col, crease)


def ball(rx, ry, rz, color, sides=12, rings=8, at=(0, 0, 0)) -> Part:
    t = np.linspace(-math.pi / 2, math.pi / 2, rings + 1)
    prof = [(max(math.cos(x), 0) if 0 < i < rings else 0.0, math.sin(x)) for i, x in enumerate(t)]
    return lathe(prof, color, sides, 180).scale(rx, ry, rz).move(*at)


def loft(rings, color, closed=True, caps=True, crease=60.0) -> Part:
    """Oplošje između uzastopnih prstena s jednakim brojem točaka."""
    R = np.asarray(rings, float)
    k, m, _ = R.shape
    V = R.reshape(-1, 3)
    F = []
    for a in range(k - 1):
        for i in range(m if closed else m - 1):
            j = (i + 1) % m
            p, q, s, t = a * m + i, a * m + j, (a + 1) * m + i, (a + 1) * m + j
            F += [[p, q, t], [p, t, s]]
    if caps:
        for a, rev in ((0, True), (k - 1, False)):
            tri = ear_clip(_project(R[a]))
            F += [[a * m + x for x in (t[::-1] if rev else t)] for t in tri]
    col = np.asarray(color) if not callable(color) else color
    if not callable(color) and col.ndim == 2:
        col = np.repeat(col, m, axis=0)
    p = make(V, F, col, crease)
    # Usmjerenje prstena nije propisano: volumen odlučuje je li mreža izvrnuta.
    vol = np.einsum('ij,ij->i', p.T[:, 0], np.cross(p.T[:, 1], p.T[:, 2])).sum()
    return p if vol >= 0 or not caps else flip(p)


def flip(p: Part) -> Part:
    return Part(p.T[:, ::-1], -p.N[:, ::-1], p.C[:, ::-1])


def _project(P: np.ndarray) -> np.ndarray:
    c = P - P.mean(0)
    n = np.zeros(3)
    for i in range(len(c)):
        n += np.cross(c[i], c[(i + 1) % len(c)])
    n /= max(np.linalg.norm(n), 1e-12)
    x = c[0] / max(np.linalg.norm(c[0]), 1e-12)
    x = x - n * (x @ n)
    x /= max(np.linalg.norm(x), 1e-12)
    return np.stack([c @ x, c @ np.cross(n, x)], 1)


def ear_clip(poly) -> list[list[int]]:
    """Trokutanje jednostavnog mnogokuta (suprotno od kazaljke na satu)."""
    P = np.asarray(poly, float)
    idx = list(range(len(P)))
    area = sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))
    if area < 0:
        idx.reverse()

    def cr(a, b, c):
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

    out = []
    while len(idx) > 3:
        best = None
        for k in range(len(idx)):
            i, j, l = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            if cr(P[i], P[j], P[l]) <= 1e-12:
                continue
            if any(cr(P[i], P[j], P[q]) >= -1e-12 and cr(P[j], P[l], P[q]) >= -1e-12 and cr(P[l], P[i], P[q]) >= -1e-12
                   for q in idx if q not in (i, j, l)):
                continue
            best = k
            break
        if best is None:
            best = 0
        out.append([idx[best - 1], idx[best], idx[(best + 1) % len(idx)]])
        idx.pop(best)
    out.append(idx)
    return [t[::-1] for t in out] if area < 0 else out


def prism(poly, depth, color, bevel=0.0, axis='z', at=(0, 0, 0), crease=40.0, center=True) -> Part:
    """Istisnuti mnogokut (x, y) po osi z, uz skošenje čela."""
    P = np.asarray(poly, float)
    if sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P))) < 0:
        P = P[::-1]
    z0, z1 = (-depth / 2, depth / 2) if center else (0, depth)

    def ring(q, z):
        return np.column_stack([q, np.full(len(q), z)])

    if bevel > 0:
        a = P - np.roll(P, 1, 0)
        b = np.roll(P, -1, 0) - P
        a /= np.linalg.norm(a, axis=1, keepdims=True)
        b /= np.linalg.norm(b, axis=1, keepdims=True)
        na, nb = np.stack([-a[:, 1], a[:, 0]], 1), np.stack([-b[:, 1], b[:, 0]], 1)
        m = na + nb
        m /= np.maximum((m * na).sum(1, keepdims=True), 0.3)
        Q = P + m * bevel
        rings = [ring(Q, z0), ring(P, z0 + bevel), ring(P, z1 - bevel), ring(Q, z1)]
    else:
        rings = [ring(P, z0), ring(P, z1)]
    p = loft(rings, color, True, True, crease)
    if axis == 'x':
        p = p.rot(y=math.pi / 2)
    elif axis == 'y':
        p = p.rot(x=-math.pi / 2)
    return p.move(*at)


def noise3(P, scale=1.0, seed=0) -> np.ndarray:
    """Glatki šum -1..1 od nekoliko sinusa: dovoljan za nepravilnosti snijega i stijena."""
    r = np.random.default_rng(seed)
    P = np.asarray(P, float) * scale
    out = np.zeros(len(P))
    for k in range(6):
        d = r.normal(size=3)
        d /= np.linalg.norm(d)
        f = 1.0 + 0.55 * k
        out += np.sin(P @ d * f * 2.1 + r.uniform(0, TAU)) / (1 + 0.6 * k)
    return out / 2.4


def pillow(w, d, h, nx=6, nz=6, color=SNOW, edge=0.25, bumps=0.15, seed=0, sag=0.0) -> Part:
    """Snježni jastuk: zaobljena naslaga nad pravokutnikom w x d, dno u y = 0. Rub se lagano prelijeva preko podloge."""
    def spaced(n, size):
        e = min(edge / size, 0.3)
        inner = np.linspace(e, 1 - e, max(n - 1, 2))
        return np.concatenate([[0, e * 0.25], inner, [1 - e * 0.25, 1]]) - 0.5
    U, W = spaced(nx, w), spaced(nz, d)
    X, Z = np.meshgrid(U * w, W * d, indexing='ij')
    dx = np.minimum(X + w / 2, w / 2 - X)
    dz = np.minimum(Z + d / 2, d / 2 - Z)
    q = np.clip(np.minimum(dx, dz) / edge, 0, 1)
    prof = np.sqrt(1 - (1 - q) ** 2)
    P = np.stack([X.ravel(), np.zeros(X.size), Z.ravel()], 1)
    nz_ = noise3(P + seed * 7.3, 1.3 / max(edge * 3, 0.4), seed).reshape(X.shape)
    Y = h * prof * (1 + bumps * nz_) - sag * (1 - prof)
    P[:, 1] = Y.ravel()
    m = len(W)
    F = []
    for i in range(len(U) - 1):
        for j in range(m - 1):
            a, b, c, e = i * m + j, i * m + j + 1, (i + 1) * m + j, (i + 1) * m + j + 1
            F += [[a, b, e], [a, e, c]]
    return make(P, F, color, 180)


# ---------------------------------------------------------------- okluzija i izvoz

def bake_ao(part: Part, dist: float, strength=1.0, ground=True, rays=96, blockers: Part | None = None) -> Part:
    """Ambijentalna okluzija zrakama po polukugli, množi boje. Snijeg u sjeni postaje plavkast, ne siv."""
    from embreex import rtcore_scene as rs
    from embreex.mesh_construction import TriangleMesh
    tri = part.T if blockers is None else np.concatenate([part.T, blockers.T])
    if ground:
        s = 200.0
        g = np.array([[[-s, 0, -s], [-s, 0, s], [s, 0, s]], [[-s, 0, -s], [s, 0, s], [s, 0, -s]]])
        tri = np.concatenate([tri, g])
    scene = rs.EmbreeScene()
    TriangleMesh(scene, tri.astype(np.float32))
    P = part.T.reshape(-1, 3)
    N = part.N.reshape(-1, 3)
    # Točke se uvlače prema sredini trokuta da kut ne gleda točno u susjednu plohu.
    cen = np.repeat(part.T.mean(1), 3, axis=0)
    P = P * 0.97 + cen * 0.03
    key = np.round(np.concatenate([P, N], 1), 4)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    P, N = P[first], N[first]
    k = np.arange(rays) + 0.5
    r = np.sqrt(k / rays)
    ph = k * math.pi * (3 - math.sqrt(5))
    loc = np.stack([r * np.cos(ph), r * np.sin(ph), np.sqrt(1 - r * r)], 1)
    a = np.where(np.abs(N[:, 1:2]) < 0.9, [[0, 1, 0]], [[1, 0, 0]])
    X = np.cross(a, N)
    X /= np.maximum(np.linalg.norm(X, axis=1, keepdims=True), 1e-9)
    Y = np.cross(N, X)
    D = loc[None, :, 0:1] * X[:, None] + loc[None, :, 1:2] * Y[:, None] + loc[None, :, 2:3] * N[:, None]
    O = np.repeat(P + N * dist * 0.004, rays, axis=0).astype(np.float32)
    D = D.reshape(-1, 3).astype(np.float32)
    hit = scene.run(np.ascontiguousarray(O), np.ascontiguousarray(D), dists=np.full(len(O), dist, np.float32), query='DISTANCE')
    occ = np.where((hit >= 0) & (hit < dist * 0.999), 1 - hit / dist, 0.0).reshape(-1, rays).mean(1)
    ao = np.clip(1 - occ * 1.25 * strength, 0.12, 1)[inv.reshape(-1)]
    C = part.C.reshape(-1, 4).copy()
    tag = (C[:, 0] > 0.99) & (C[:, 1] < 0.01) & (C[:, 2] > 0.99)
    lum = C[:, :3].min(1)
    snowy = np.clip((lum - 0.45) / 0.3, 0, 1)[:, None]
    tint = snowy * np.array([0.30, 0.42, 0.66]) + (1 - snowy) * np.array([0.10, 0.11, 0.14])
    C[:, :3] *= np.where(tag[:, None], 1.0, tint + (1 - tint) * ao[:, None])
    return Part(part.T, part.N, C.reshape(part.C.shape))


def cull_hidden(part: Part, ground_y: float | None = 0.0, dirs=72) -> Part:
    """Uklanja trokute koje nijedna zraka izvana ne može vidjeti: poleđine greda, unutrašnjost spojeva, dno pod snijegom."""
    from embreex import rtcore_scene as rs
    from embreex.mesh_construction import TriangleMesh
    tri = part.T
    if ground_y is not None:
        s = 300.0
        g = np.array([[[-s, ground_y, -s], [-s, ground_y, s], [s, ground_y, s]], [[-s, ground_y, -s], [s, ground_y, s], [s, ground_y, -s]]])
        tri = np.concatenate([tri, g])
    scene = rs.EmbreeScene()
    TriangleMesh(scene, tri.astype(np.float32))
    fn = np.cross(part.T[:, 1] - part.T[:, 0], part.T[:, 2] - part.T[:, 0])
    fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    k = np.arange(dirs) + 0.5
    y = 1 - 2 * k / dirs
    ph = k * math.pi * (3 - math.sqrt(5))
    D = np.stack([np.sqrt(1 - y * y) * np.cos(ph), y, np.sqrt(1 - y * y) * np.sin(ph)], 1)
    keep = np.zeros(len(part.T), bool)
    for w in ((1 / 3, 1 / 3, 1 / 3), (.86, .07, .07), (.07, .86, .07), (.07, .07, .86), (.46, .46, .08), (.08, .46, .46), (.46, .08, .46)):
        o = part.T[:, 0] * w[0] + part.T[:, 1] * w[1] + part.T[:, 2] * w[2] + fn * 0.002
        O = np.repeat(o, dirs, 0).astype(np.float32)
        d = np.tile(D, (len(o), 1)).astype(np.float32)
        front = np.einsum('ij,kj->ik', fn, D) > 0.02
        occ = scene.run(np.ascontiguousarray(O), np.ascontiguousarray(d), dists=np.full(len(O), 400, np.float32), query='OCCLUDED').reshape(-1, dirs)
        # embreex u upitu OCCLUDED vraća 0 za pogodak, a -1 za slobodnu zraku.
        keep |= ((occ != 0) & front).any(1)
    return Part(part.T[keep], part.N[keep], part.C[keep])


def weld(part: Part, grid=1024):
    # Mjere na 1/1024 m: oku nevidljivo, a kratke mantise se u prijenosu (gzip, APK) sažimaju na pola.
    P = (np.round(part.T.reshape(-1, 3) * grid) / grid).astype(np.float32)
    N = np.round(part.N.reshape(-1, 3) * 127).astype(np.int8)
    C = np.round(np.clip(part.C.reshape(-1, 4), 0, 1) * 255).astype(np.uint8)
    cols = [np.round(P, 5), N // 3, np.round(C / 3)]
    if part.J is not None:
        cols += [part.J.reshape(-1, 4), np.round(part.W.reshape(-1, 4) * 60)]
    _, first, inv = np.unique(np.concatenate(cols, 1), axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    # Redoslijed prvog pojavljivanja čuva lokalnost i bolje se sažima.
    order = np.argsort(first)
    rank = np.empty_like(order)
    rank[order] = np.arange(len(order))
    first = first[order]
    idx = rank[inv]
    t = idx.reshape(-1, 3)
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    extra = (part.J.reshape(-1, 4)[first], part.W.reshape(-1, 4)[first]) if part.J is not None else None
    return P[first], N[first], C[first], t.reshape(-1), extra


class Glb:
    """Najmanji zapisivač glTF-a: čvorovi, mreže s bojom po vrhu, materijali, kože."""

    def __init__(self, grid=1024):
        self.grid = grid
        self.bin = bytearray()
        self.g = {'asset': {'version': '2.0', 'generator': 'bijeli-rub tools/modeli'}, 'scene': 0, 'scenes': [{'nodes': []}],
                  'extensionsUsed': ['KHR_mesh_quantization'],
                  'nodes': [], 'meshes': [], 'materials': [], 'accessors': [], 'bufferViews': [], 'buffers': []}
        self.mats: dict[str, int] = {}
        self.stats: list[dict] = []

    def material(self, name: str, **kw) -> int:
        if name not in self.mats:
            m = {'name': name, 'pbrMetallicRoughness': {'baseColorFactor': kw.get('base', [1, 1, 1, 1]), 'metallicFactor': kw.get('metal', 0.0),
                                                        'roughnessFactor': kw.get('rough', 0.8)}}
            if kw.get('blend'):
                m['alphaMode'] = 'BLEND'
            if kw.get('double'):
                m['doubleSided'] = True
            self.mats[name] = len(self.g['materials'])
            self.g['materials'].append(m)
        return self.mats[name]

    def _acc(self, arr: np.ndarray, ctype: int, typ: str, target=None, norm=False, minmax=False, stride=None) -> int:
        while len(self.bin) % 4:
            self.bin.append(0)
        off = len(self.bin)
        self.bin += arr.tobytes()
        bv = {'buffer': 0, 'byteOffset': off, 'byteLength': arr.nbytes}
        if target:
            bv['target'] = target
        if stride:
            bv['byteStride'] = stride
        self.g['bufferViews'].append(bv)
        a = {'bufferView': len(self.g['bufferViews']) - 1, 'componentType': ctype, 'count': len(arr), 'type': typ}
        if norm:
            a['normalized'] = True
        if minmax:
            a['min'] = [float(x) for x in arr.min(0)]
            a['max'] = [float(x) for x in arr.max(0)]
        self.g['accessors'].append(a)
        return len(self.g['accessors']) - 1

    def primitive(self, part: Part, mat: int) -> tuple[dict, int, int]:
        P, N, C, I, extra = weld(part, self.grid)
        n4 = np.concatenate([N, np.zeros((len(N), 1), np.int8)], 1)
        at = {'POSITION': self._acc(P, 5126, 'VEC3', 34962, minmax=True), 'NORMAL': self._acc(n4, 5120, 'VEC3', 34962, norm=True, stride=4),
              'COLOR_0': self._acc(C, 5121, 'VEC4', 34962, norm=True)}
        if extra:
            J, W = extra
            w = np.round(W * 255).astype(int)
            w[np.arange(len(w)), w.argmax(1)] += 255 - w.sum(1)
            at['JOINTS_0'] = self._acc(J.astype(np.uint8), 5121, 'VEC4', 34962)
            at['WEIGHTS_0'] = self._acc(w.astype(np.uint8), 5121, 'VEC4', 34962, norm=True)
        ix = self._acc(I.astype(np.uint16 if len(P) < 65535 else np.uint32), 5123 if len(P) < 65535 else 5125, 'SCALAR', 34963)
        return {'attributes': at, 'indices': ix, 'material': mat}, len(I) // 3, len(P)

    def node(self, name: str, prims=None, parent=None, t=None, skin=None, extras=None) -> int:
        """prims: [(Part, materijal)]"""
        nd: dict = {'name': name}
        if t is not None:
            nd['translation'] = [float(x) for x in t]
        if prims:
            pr, tris, verts = [], 0, 0
            lo, hi = np.full(3, 1e9), np.full(3, -1e9)
            for part, mat in prims:
                d, a, b = self.primitive(part, mat)
                pr.append(d)
                tris += a
                verts += b
                lo, hi = np.minimum(lo, part.T.min((0, 1))), np.maximum(hi, part.T.max((0, 1)))
            nd['mesh'] = len(self.g['meshes'])
            self.g['meshes'].append({'name': name, 'primitives': pr})
            self.stats.append({'name': name, 'tris': tris, 'verts': verts, 'lo': lo, 'hi': hi})
        if skin is not None:
            nd['skin'] = skin
        if extras:
            nd['extras'] = extras
        i = len(self.g['nodes'])
        self.g['nodes'].append(nd)
        (self.g['scenes'][0]['nodes'] if parent is None else self.g['nodes'][parent].setdefault('children', [])).append(i)
        return i

    def skin(self, name: str, joints: list[int], rest: np.ndarray) -> int:
        """Kosti u mirnom položaju nemaju zakret, pa je inverzna matrica samo pomak."""
        m = np.tile(np.eye(4, dtype=np.float32), (len(joints), 1, 1))
        m[:, 3, :3] = -rest
        ibm = self._acc(m.reshape(-1, 16), 5126, 'MAT4')
        self.g.setdefault('skins', []).append({'name': name, 'joints': joints, 'inverseBindMatrices': ibm, 'skeleton': joints[0]})
        return len(self.g['skins']) - 1

    def save(self, path) -> int:
        while len(self.bin) % 4:
            self.bin.append(0)
        self.g['buffers'] = [{'byteLength': len(self.bin)}]
        js = json.dumps(self.g, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        data = struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(self.bin)) + struct.pack('<I4s', len(js), b'JSON') + js \
            + struct.pack('<I4s', len(self.bin), b'BIN\0') + bytes(self.bin)
        with open(path, 'wb') as f:
            f.write(data)
        return len(data)
