"""Osnovni alati za sintezu zvuka.

Sve je kružno: šum nastaje u frekvencijskoj domeni, a repovi zrna, nota i jeke prelaze s kraja na početak.
Zato su petlje po konstrukciji bez šava i ne treba ih spajati pretapanjem.
"""

import numpy as np
from scipy import ndimage

SR = 48000
Tocke = list[tuple[float, float]]


def db(x: float) -> float:
    return 10 ** (x / 20)


def oblik(n: int, tocke: Tocke) -> np.ndarray:
    """Amplitudni odziv iz točaka (Hz, dB), linearno po logaritmu frekvencije."""
    f = np.fft.rfftfreq(n, 1 / SR)
    lf = np.log2(np.maximum(f, 1.0))
    if tocke[-1][0] < 20000:
        # Iznad zadnje točke šum mora dalje padati, inače široki gornji pojas nadglasa ostatak.
        tocke = [*tocke, (tocke[-1][0] * 2, tocke[-1][1] - 24)]
    g = np.interp(lf, [np.log2(p[0]) for p in tocke], [p[1] for p in tocke])
    out = 10 ** (g / 20)
    out[f < 15] = 0
    return out


def eq(x: np.ndarray, tocke: Tocke) -> np.ndarray:
    n = x.shape[0]
    h = oblik(n, tocke)
    if x.ndim == 2:
        h = h[:, None]
    return np.fft.irfft(np.fft.rfft(x, axis=0) * h, n, axis=0)


def eq_kratko(x: np.ndarray, tocke: Tocke) -> np.ndarray:
    """Isto za jednokratne zvukove: dopuna tišinom da se odziv ne prelije na početak."""
    pad = np.zeros((4096,) + x.shape[1:])
    return eq(np.concatenate([x, pad]), tocke)[: x.shape[0]]


def rms1(x: np.ndarray) -> np.ndarray:
    return x / (np.sqrt(np.mean(x**2)) + 1e-12)


def sum_(rng: np.random.Generator, n: int, tocke: Tocke) -> np.ndarray:
    m = n // 2 + 1
    s = (rng.standard_normal(m) + 1j * rng.standard_normal(m)) * oblik(n, tocke)
    return rms1(np.fft.irfft(s, n))


def spora(rng: np.random.Generator, n: int, lo: float, hi: float) -> np.ndarray:
    """Nasumična modulacija u pojasu lo..hi Hz, srednje kvadratno 1."""
    f = np.fft.rfftfreq(n, 1 / SR)
    m = f.size
    w = np.where((f >= lo) & (f <= hi), 1.0 / np.sqrt(np.maximum(f, lo)), 0.0)
    if not w.any():
        w[1] = 1.0
    return rms1(np.fft.irfft((rng.standard_normal(m) + 1j * rng.standard_normal(m)) * w, n))


def konv(x: np.ndarray, k: np.ndarray) -> np.ndarray:
    n = x.shape[0]
    kk = np.zeros(n)
    kk[: k.size] = k[:n]
    return np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(kk), n)


def zrno(f: float, traje: float, rng: np.random.Generator, sumno: float = 0.5) -> np.ndarray:
    """Jedno zrnce snijega: kratak prigušen titraj pomiješan sa šumom."""
    n = max(8, int(traje * 7 * SR))
    t = np.arange(n) / SR
    env = np.exp(-t / traje) * np.minimum(1, t / 0.0002)
    return env * ((1 - sumno) * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) + sumno * rng.standard_normal(n))


def zrna(rng: np.random.Generator, n: int, u_sekundi: float, f: tuple[float, float], traje: tuple[float, float],
         raspon: float = 0.8, vrsta: int = 10, gustoca: np.ndarray | None = None) -> np.ndarray:
    """Gusto pucketanje: nasumični impulsi (log-normalne jačine) kroz nekoliko različitih zrnaca."""
    out = np.zeros(n)
    for _ in range(vrsta):
        imp = np.zeros(n)
        k = rng.poisson(u_sekundi * n / SR / vrsta)
        idx = rng.integers(0, n, k)
        amp = np.exp(rng.standard_normal(k) * raspon) * rng.choice([-1.0, 1.0], k)
        if gustoca is not None:
            amp = amp * gustoca[idx]
        np.add.at(imp, idx, amp)
        out += konv(imp, zrno(np.exp(rng.uniform(np.log(f[0]), np.log(f[1]))), rng.uniform(*traje), rng))
    return rms1(out)


def rezonanca(x: np.ndarray, f0: float, q: float) -> np.ndarray:
    n = x.shape[0]
    f = np.maximum(np.fft.rfftfreq(n, 1 / SR), 1.0)
    h = 1 / (1 + 1j * q * (f / f0 - f0 / f))
    return np.fft.irfft(np.fft.rfft(x) * h, n)


def jeka_odziv(rng: np.random.Generator, rt: float, predkasnjenje: float = 0.012, svjetlo: float = 0.45) -> np.ndarray:
    """Stereo impulsni odziv prostora; visoki tonovi trnu brže pa jeka ostaje topla."""
    n = int(SR * rt * 1.3)
    t = np.arange(n) / SR
    pojasi = [(60, 250, 1.1), (250, 900, 1.0), (900, 3000, 0.75), (3000, 9000, svjetlo)]
    out = np.zeros((n, 2))
    for c in range(2):
        for lo, hi, k in pojasi:
            s = sum_(rng, n, [(lo / 2, -40), (lo, 0), (hi, 0), (hi * 2, -40)])
            out[:, c] += s * np.exp(-6.9 * t / (rt * k)) * (0.6 if lo >= 3000 else 1.0)
    d = int(predkasnjenje * SR)
    rast = np.minimum(1, t / 0.02)[:, None]
    out = np.concatenate([np.zeros((d, 2)), out * rast])
    return out / np.sqrt(np.sum(out**2, axis=0))


def jeka(x: np.ndarray, ir: np.ndarray) -> np.ndarray:
    """Kružna konvolucija mono ili stereo signala sa stereo odzivom."""
    src = x if x.ndim == 2 else np.stack([x, x], 1)
    n = src.shape[0]
    out = np.zeros((n, 2))
    # Odziv dulji od petlje preklapa se sam sa sobom, kao da petlja svira oduvijek.
    k = np.zeros((n, 2))
    for i in range(0, ir.shape[0], n):
        d = ir[i:i + n]
        k[: d.shape[0]] += d
    for c in range(2):
        out[:, c] = np.fft.irfft(np.fft.rfft(src[:, c]) * np.fft.rfft(k[:, c]), n)
    return out


def dodaj(cilj: np.ndarray, x: np.ndarray, poc: int, jacina: float = 1.0, pan: float = 0.0) -> None:
    """Zbraja zvuk u kružni spremnik; pan -1..1 uz stalnu snagu."""
    n = cilj.shape[0]
    if cilj.ndim == 2 and x.ndim == 1:
        kut = (pan + 1) * np.pi / 4
        x = np.stack([x * np.cos(kut), x * np.sin(kut)], 1) * 1.2
    poc %= n
    i = 0
    while i < x.shape[0]:
        m = min(n - poc, x.shape[0] - i)
        cilj[poc:poc + m] += x[i:i + m] * jacina
        i += m
        poc = 0


def ogranici(x: np.ndarray, prag: float, prozor: float = 0.006) -> np.ndarray:
    """Kružni limiter s pogledom unaprijed."""
    vrh = np.abs(x) if x.ndim == 1 else np.max(np.abs(x), axis=1)
    w = int(prozor * SR) | 1
    need = np.minimum(1.0, prag / np.maximum(vrh, 1e-9))
    g = ndimage.minimum_filter1d(need, w * 2 + 1, mode="wrap")
    g = ndimage.uniform_filter1d(ndimage.uniform_filter1d(g, w, mode="wrap"), w, mode="wrap")
    return x * (g if x.ndim == 1 else g[:, None])


def rub(x: np.ndarray, ulaz: float = 0.001, izlaz: float = 0.02) -> np.ndarray:
    """Kratko stišavanje rubova jednokratnog zvuka."""
    n = x.shape[0]
    a, b = max(1, int(ulaz * SR)), max(1, int(izlaz * SR))
    e = np.ones(n)
    e[:a] = np.linspace(0, 1, a)
    e[-b:] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, b))
    return x * (e if x.ndim == 1 else e[:, None])
