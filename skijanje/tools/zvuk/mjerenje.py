"""Mjere glasnoće: ITU-R BS.1770-4 (integrirana glasnoća s pragovima) i pravi vrh uz četverostruko uzorkovanje."""

import numpy as np
from scipy import signal

SR = 48000
_K1 = ([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585])
_K2 = ([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621])


def glasnoca(x: np.ndarray) -> float:
    y = x[:, None] if x.ndim == 1 else x
    if y.shape[0] < int(0.4 * SR):
        y = np.concatenate([y, np.zeros((int(0.4 * SR) - y.shape[0], y.shape[1]))])
    y = signal.lfilter(*_K2, signal.lfilter(*_K1, y, axis=0), axis=0)
    s = np.concatenate([[0.0], np.cumsum(np.sum(y**2, axis=1))])
    w, h = int(0.4 * SR), int(0.1 * SR)
    poc = np.arange(0, y.shape[0] - w + 1, h)
    p = (s[poc + w] - s[poc]) / w
    gl = -0.691 + 10 * np.log10(np.maximum(p, 1e-12))
    m = gl > -70
    if not m.any():
        return -70.0
    prag = -0.691 + 10 * np.log10(np.mean(p[m])) - 10
    return float(-0.691 + 10 * np.log10(np.mean(p[m & (gl > prag)])))


def pravi_vrh(x: np.ndarray) -> float:
    y = signal.resample_poly(x, 4, 1, axis=0)
    return float(20 * np.log10(np.max(np.abs(y)) + 1e-12))
