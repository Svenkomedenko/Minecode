"""Prirodni oblik planine: glatka ploha kroz grebene i staze, razlomljeni šum, erozija tekućicama i osipanje."""
import numpy as np
from numba import njit, prange
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.sparse import coo_matrix, diags, identity, kron
from scipy.sparse.linalg import spsolve


@njit(cache=True)
def _hash(ix, iz, seed):
    h = (ix * 374761393 + iz * 668265263 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 16)) * 2246822519) & 0xFFFFFFFF
    return (h ^ (h >> 13)) & 0xFFFFFFFF


@njit(cache=True)
def _grad(ix, iz, fx, fz, seed):
    a = _hash(ix, iz, seed) / 4294967296.0 * 2 * np.pi
    return np.cos(a) * fx + np.sin(a) * fz


@njit(cache=True)
def gnoise(x, z, seed):
    ix, iz = int(np.floor(x)), int(np.floor(z))
    fx, fz = x - ix, z - iz
    u = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
    v = fz * fz * fz * (fz * (fz * 6 - 15) + 10)
    a = _grad(ix, iz, fx, fz, seed)
    b = _grad(ix + 1, iz, fx - 1, fz, seed)
    c = _grad(ix, iz + 1, fx, fz - 1, seed)
    d = _grad(ix + 1, iz + 1, fx - 1, fz - 1, seed)
    return 1.45 * ((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v)


@njit(cache=True, parallel=True)
def fbm(X, Z, scale, octaves, seed, gain=0.5):
    out = np.empty(X.shape)
    for j in prange(X.shape[0]):
        for i in range(X.shape[1]):
            f, a, s, t = 1.0 / scale, 1.0, 0.0, 0.0
            for o in range(octaves):
                s += a * gnoise(X[j, i] * f + o * 17.3, Z[j, i] * f - o * 9.1, seed + o)
                t += a
                a *= gain
                f *= 2.03
            out[j, i] = s / t
    return out


@njit(cache=True, parallel=True)
def ridged(X, Z, scale, octaves, seed, gain=0.55, sharp=2.0):
    """Hrptasti multifraktal 0..1: grebeni su oštri, a sitnije oktave jačaju samo uz grebene."""
    out = np.empty(X.shape)
    for j in prange(X.shape[0]):
        for i in range(X.shape[1]):
            f, a, s, t, w = 1.0 / scale, 1.0, 0.0, 0.0, 1.0
            for o in range(octaves):
                n = max(0.0, 1.0 - abs(gnoise(X[j, i] * f + o * 31.7, Z[j, i] * f + o * 11.9, seed + o)))
                n = n**sharp * w
                s += a * n
                t += a
                w = min(1.0, max(0.0, n * 1.8))
                a *= gain
                f *= 2.07
            out[j, i] = s / t
    return out


def solve_macro(n, cell, half, pts, plate=1.0, membrane=0.002):
    """Tanka ploča kroz zadane točke (x, z, y, težina): najmanja savijenost uz meke uvjete."""
    p = np.asarray(pts, float)
    u = np.clip((p[:, 0] + half) / cell, 0, n - 1.0001)
    v = np.clip((p[:, 1] + half) / cell, 0, n - 1.0001)
    i, j = u.astype(int), v.astype(int)
    fu, fv = u - i, v - j
    rows = np.repeat(np.arange(len(p)), 4)
    cols = np.stack([j * n + i, j * n + i + 1, (j + 1) * n + i, (j + 1) * n + i + 1], 1).ravel()
    vals = np.stack([(1 - fu) * (1 - fv), fu * (1 - fv), (1 - fu) * fv, fu * fv], 1).ravel()
    C = coo_matrix((vals, (rows, cols)), shape=(len(p), n * n)).tocsr()
    d = diags([1.0, -2.0, 1.0], [-1, 0, 1], shape=(n, n)).tolil()
    d[0, :] = 0
    d[n - 1, :] = 0
    d = d.tocsr()
    g = diags([-1.0, 1.0], [0, 1], shape=(n - 1, n)).tocsr()
    e = identity(n, format='csr')
    dxx, dzz = kron(e, d), kron(d, e)
    dxz = kron(g, g)
    gx, gz = kron(e, g), kron(g, e)
    W = diags(p[:, 3])
    A = C.T @ W @ C + plate * (dxx.T @ dxx + dzz.T @ dzz + 2 * dxz.T @ dxz) + membrane * (gx.T @ gx + gz.T @ gz)
    y0 = p[:, 2].mean()
    h = spsolve((A + 1e-9 * identity(n * n)).tocsc(), C.T @ (p[:, 3] * (p[:, 2] - y0))) + y0
    return h.reshape(n, n)


def upsample(a, n):
    q = np.linspace(0, a.shape[0] - 1, n)
    Z, X = np.meshgrid(q, q, indexing='ij')
    return map_coordinates(a, [Z, X], order=3, mode='nearest')


@njit(cache=True)
def _stream(h, order, K, cell, dt, m):
    n = h.shape[0]
    N = n * n
    rec = np.empty(N, np.int64)
    dist = np.ones(N)
    area = np.full(N, cell * cell)
    H = h.copy().reshape(N)
    k = K.copy().reshape(N)
    for a in range(N):
        j, i = a // n, a % n
        best, r, dd = 0.0, a, 1.0
        for dj in range(-1, 2):
            for di in range(-1, 2):
                if (dj == 0 and di == 0) or not (0 <= j + dj < n and 0 <= i + di < n):
                    continue
                L = cell * (1.41421356 if dj != 0 and di != 0 else 1.0)
                s = (H[a] - H[(j + dj) * n + i + di]) / L
                if s > best:
                    best, r, dd = s, (j + dj) * n + i + di, L
        rec[a], dist[a] = r, dd
    for q in range(N - 1, -1, -1):
        a = order[q]
        if rec[a] != a:
            area[rec[a]] += area[a]
    for q in range(N):
        a = order[q]
        r = rec[a]
        if r != a:
            f = k[a] * dt * area[a] ** m / dist[a]
            H[a] = (H[a] + f * H[r]) / (1 + f)
    return H.reshape(n, n), area.reshape(n, n)


@njit(cache=True)
def _thermal(h, talus, cell, rate):
    n = h.shape[0]
    d = np.zeros_like(h)
    for j in range(1, n - 1):
        for i in range(1, n - 1):
            for dj, di in ((0, 1), (1, 0), (1, 1), (1, -1)):
                L = cell * (1.41421356 if dj != 0 and di != 0 else 1.0)
                e = h[j, i] - h[j + dj, i + di]
                lim = talus[j, i] * L
                if e > lim:
                    q = rate * (e - lim)
                    d[j, i] -= q
                    d[j + dj, i + di] += q
                elif e < -lim:
                    q = rate * (-e - lim)
                    d[j, i] += q
                    d[j + dj, i + di] -= q
    return h + d


def erode(h, K, cell, steps, talus, m=0.45, diffuse=0.0):
    """Zakon snage toka (implicitno) usijeca jaruge, osipanje ih otvara, a difuzija zaobljuje hrptove."""
    h = h.copy()
    area = None
    for _ in range(steps):
        h, area = _stream(h, np.argsort(h, axis=None, kind='stable'), K, cell, 1.0, m)
        for _ in range(3):
            h = _thermal(h, talus, cell, 0.12)
        if diffuse > 0:
            h += diffuse * (gaussian_filter(h, 1.0) - h)
    return h, area


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
