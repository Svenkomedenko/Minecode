"""Zapis i čitanje datoteka planine: predikcija, gzip i kubni B-spline (isti račun kao u web/src/world)."""
import gzip
import numpy as np
from scipy.ndimage import correlate1d

SIZE = 3072.0
N = 1025
CELL = 3.0
HALF = SIZE / 2


def predict(a: np.ndarray) -> np.ndarray:
    """r = v - lijevo - gore + gore-lijevo, uz prelijevanje širine tipa."""
    v = a.astype(np.int64)
    r = v.copy()
    r[:, 1:] -= v[:, :-1]
    r[1:, :] -= v[:-1, :]
    r[1:, 1:] += v[:-1, :-1]
    bits = a.dtype.itemsize * 8
    return (r & ((1 << bits) - 1)).astype(np.uint16 if bits == 16 else np.uint8)


def pack(raw: bytes) -> bytes:
    # mtime=0: ista planina uvijek daje istu datoteku.
    return gzip.compress(raw, compresslevel=9, mtime=0)


def grid_axis() -> np.ndarray:
    return -HALF + np.arange(N) * CELL


class Spline:
    """Visina i nagib kubnog B-splinea nad mrežom kontrolnih točaka."""

    def __init__(self, ctrl: np.ndarray):
        self.c = ctrl.astype(np.float64)

    def nodes(self) -> np.ndarray:
        k = np.array([1, 4, 1]) / 6.0
        return correlate1d(correlate1d(self.c, k, axis=0, mode='nearest'), k, axis=1, mode='nearest')

    def _w(self, x, z):
        u = np.clip((np.asarray(x, float) + HALF) / CELL, 0, N - 1.000001)
        v = np.clip((np.asarray(z, float) + HALF) / CELL, 0, N - 1.000001)
        i, j = np.floor(u).astype(int), np.floor(v).astype(int)
        return i, j, u - i, v - j

    @staticmethod
    def _b(t):
        return ((1 - t) ** 3 / 6, (3 * t**3 - 6 * t**2 + 4) / 6, (-3 * t**3 + 3 * t**2 + 3 * t + 1) / 6, t**3 / 6)

    @staticmethod
    def _d(t):
        return (-(1 - t) ** 2 / 2, (3 * t**2 - 4 * t) / 2, (-3 * t**2 + 2 * t + 1) / 2, t**2 / 2)

    def _sum(self, i, j, a, b):
        s = 0.0
        for q in range(4):
            jj = np.clip(j + q - 1, 0, N - 1)
            for p in range(4):
                s = s + a[p] * b[q] * self.c[jj, np.clip(i + p - 1, 0, N - 1)]
        return s

    def h(self, x, z):
        i, j, u, v = self._w(x, z)
        return self._sum(i, j, self._b(u), self._b(v))

    def grad(self, x, z):
        i, j, u, v = self._w(x, z)
        return self._sum(i, j, self._d(u), self._b(v)) / CELL, self._sum(i, j, self._b(u), self._d(v)) / CELL


def bilinear(a: np.ndarray, x, z):
    u = np.clip((np.asarray(x, float) + HALF) / CELL, 0, N - 1.000001)
    v = np.clip((np.asarray(z, float) + HALF) / CELL, 0, N - 1.000001)
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = u - i, v - j
    return ((a[j, i] * (1 - fu) + a[j, i + 1] * fu) * (1 - fv)
            + (a[j + 1, i] * (1 - fu) + a[j + 1, i + 1] * fu) * fv)
