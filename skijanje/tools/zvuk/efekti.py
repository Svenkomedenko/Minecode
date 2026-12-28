"""Zvukovi skijanja, vjetra, žičara i sučelja. Svaka funkcija vraća mono (n,) ili stereo (n, 2) signal."""

from collections.abc import Callable

import numpy as np

from sinteza import SR, dodaj, eq, eq_kratko, jeka, jeka_odziv, rezonanca, rms1, rub, spora, sum_, zrna

Rng = np.random.Generator


def _t(s: float) -> np.ndarray:
    return np.arange(int(s * SR)) / SR


# ---------------------------------------------------------------- petlje: podloga


def klizanje(rng: Rng) -> np.ndarray:
    n = 6 * SR
    tijelo = sum_(rng, n, [(60, -26), (150, -12), (400, -7), (1200, -6), (3000, -5), (6000, -10), (10000, -20), (16000, -44)])
    tijelo *= 1 + 0.10 * spora(rng, n, 0.4, 3) + 0.10 * spora(rng, n, 8, 30)
    sitno = zrna(rng, n, 1100, (2400, 6800), (0.0006, 0.0016), 0.9)
    krupno = zrna(rng, n, 45, (900, 2600), (0.0015, 0.004), 0.7)
    return tijelo + 0.42 * sitno + 0.22 * krupno


def rezanje(rng: Rng) -> np.ndarray:
    n = 6 * SR
    s = sum_(rng, n, [(80, -24), (250, -8), (600, 0), (1800, -1), (3200, -4), (5200, -10), (9000, -20), (15000, -42)])
    tijelo = s + 1.1 * rezonanca(s, 780, 3.5) + 0.9 * rezonanca(s, 1650, 5) + 0.5 * rezonanca(s, 2900, 6)
    # Trganje kore: nepravilna hrapavost brža od titranja koje uho čuje kao ritam.
    hrapavo = np.clip(1 + 0.45 * spora(rng, n, 24, 95), 0.15, 2.6)
    tijelo = np.tanh(rms1(tijelo) * hrapavo * 0.7)
    grumen = zrna(rng, n, 700, (1200, 3800), (0.001, 0.003), 0.8, gustoca=np.clip(1 + 0.6 * spora(rng, n, 2, 12), 0, 3))
    return rms1(tijelo) + 0.38 * grumen


def struganje(rng: Rng) -> np.ndarray:
    n = 6 * SR
    s = sum_(rng, n, [(70, -18), (180, -5), (450, 0), (1100, -1), (2400, -5), (4500, -11), (8000, -20), (15000, -42)])
    drhtaj = np.clip(1 + 0.28 * spora(rng, n, 9, 26) + 0.14 * spora(rng, n, 1, 4), 0.2, 2.4)
    komadi = zrna(rng, n, 260, (420, 2200), (0.002, 0.007), 0.9)
    return s * drhtaj + 0.45 * komadi


def struganje_led(rng: Rng) -> np.ndarray:
    n = 6 * SR
    s = sum_(rng, n, [(120, -22), (400, -9), (1200, -3), (2600, 0), (4500, -6), (8000, -15), (15000, -40)])
    # Rubnici po ledu poskakuju: niz nejednakih udaraca oko 36 u sekundi koji pobuđuje metal skije.
    udari = np.zeros(n)
    p = 0.0
    while p < n:
        udari[int(p) % n] += np.exp(rng.standard_normal() * 0.35)
        p += SR / 36 * np.exp(rng.standard_normal() * 0.22)
    env_t = _t(0.03)
    env = np.fft.irfft(np.fft.rfft(udari) * np.fft.rfft(np.exp(-env_t / 0.007), n), n)
    env = np.clip(env, 0, 2)
    pob = s * (0.35 + 0.9 * env)
    ton = sum(a * rms1(rezonanca(pob, f, q)) for f, q, a in [(1380, 14, 0.5), (2230, 18, 0.42), (3180, 16, 0.26), (4650, 14, 0.12)])
    return 0.8 * rms1(pob) + ton + 0.2 * zrna(rng, n, 300, (2600, 6000), (0.0005, 0.0015), 0.8)


def prsic(rng: Rng) -> np.ndarray:
    n = 6 * SR
    s = sum_(rng, n, [(40, -14), (110, -4), (260, 0), (600, -5), (1400, -14), (3500, -26), (8000, -38), (15000, -56)])
    val = np.clip(1 + 0.28 * spora(rng, n, 0.8, 5), 0.3, 2)
    dah = sum_(rng, n, [(300, -30), (1200, -6), (2600, 0), (5000, -8), (12000, -36)]) * np.clip(1 + 0.4 * spora(rng, n, 1, 7), 0, 2.4)
    return s * val + 0.13 * dah + 0.10 * zrna(rng, n, 60, (300, 900), (0.004, 0.012), 0.6)


def plug(rng: Rng) -> np.ndarray:
    n = 6 * SR
    s = sum_(rng, n, [(80, -20), (240, -5), (650, 0), (1500, -3), (3000, -8), (6000, -18), (14000, -44)])
    drhtaj = np.clip(1 + 0.20 * spora(rng, n, 11, 19) + 0.12 * spora(rng, n, 1, 5), 0.3, 2)
    return s * drhtaj + 0.35 * zrna(rng, n, 500, (900, 3000), (0.001, 0.003), 0.7)


# ---------------------------------------------------------------- petlje: zrak


def _vjetar(rng: Rng, n: int, pojasi: list[tuple[float, float, float, float]], udari: float) -> np.ndarray:
    """Zbroj pojaseva (Hz, Q, jačina, dubina) od kojih svaki diše zasebno; kanali su djelomično neovisni."""
    out = np.zeros((n, 2))
    zapuh = spora(rng, n, 0.05, 0.45)
    for f0, q, a, dub in pojasi:
        env = np.exp(np.clip(0.55 * dub * (udari * zapuh + 0.7 * spora(rng, n, 0.1, 1.6)), -1.6, 1.25))
        boja: list[tuple[float, float]] = [(max(16, f0 / 8), -34 * q), (f0 / 1.6, -3), (f0, 0), (f0 * 1.6, -3), (f0 * 8, -30 * q)]
        sred, bok = sum_(rng, n, boja), sum_(rng, n, boja)
        razlika = 0.12 if f0 < 150 else 0.55
        out[:, 0] += a * env * (sred + razlika * bok)
        out[:, 1] += a * env * (sred - razlika * bok)
    return out


def vjetar_blag(rng: Rng) -> np.ndarray:
    return _vjetar(rng, 9 * SR, [(110, 1, 0.55, 0.5), (240, 1, 0.8, 0.8), (480, 1.2, 0.6, 1.0), (900, 1.4, 0.26, 1.2), (2200, 1.3, 0.05, 1.0)], 0.7)


def vjetar_jak(rng: Rng) -> np.ndarray:
    return _vjetar(rng, 10 * SR, [(75, 1, 0.9, 0.6), (170, 1, 1.0, 0.9), (380, 1.1, 0.8, 1.1), (820, 1.4, 0.42, 1.4), (1500, 1.6, 0.16, 1.5), (3600, 1.2, 0.05, 1.2)], 1.1)


def brzina(rng: Rng) -> np.ndarray:
    n = 6 * SR
    huk = sum_(rng, n, [(35, -12), (80, 0), (200, -2), (500, -8), (1200, -13), (3000, -17), (7000, -24), (15000, -46)])
    lepet = np.clip(1 + 0.32 * spora(rng, n, 6, 22) + 0.15 * spora(rng, n, 0.5, 2), 0.2, 2.2)
    a = huk * lepet
    b = sum_(rng, n, [(200, -30), (600, -3), (1500, 0), (4000, -8), (10000, -24), (16000, -48)])
    out = np.zeros((n, 2))
    for c, znak in ((0, 1.0), (1, -1.0)):
        zrak = b + znak * 0.5 * sum_(rng, n, [(300, -30), (900, 0), (4000, -6), (12000, -36)])
        out[:, c] = a + 0.30 * zrak * np.clip(1 + 0.25 * spora(rng, n, 3, 12), 0, 2)
    return out


def oluja(rng: Rng) -> np.ndarray:
    n = 9 * SR
    w = _vjetar(rng, n, [(90, 1, 0.8, 0.6), (210, 1, 1.0, 0.9), (460, 1.2, 0.85, 1.2), (980, 1.8, 0.45, 1.6), (2600, 1.2, 0.09, 1.2)], 1.0)
    # Zavijanje: uzak pojas kojem visina klizi; zbroj faza mora biti cijeli broj titraja da petlja ostane zatvorena.
    visina = 430 + 70 * spora(rng, n, 0.08, 0.5)
    faza = np.cumsum(visina) / SR
    faza *= np.round(faza[-1]) / faza[-1]
    jac = np.clip(spora(rng, n, 0.1, 0.6), 0, 2) ** 1.5
    zavij = np.sin(2 * np.pi * faza + 0.8 * spora(rng, n, 5, 40)) * jac
    zavij = rms1(zavij)
    snijeg = zrna(rng, n, 220, (2500, 6000), (0.0004, 0.0012), 0.7, gustoca=np.clip(1 + 0.7 * spora(rng, n, 0.2, 2), 0, 3))
    w = rms1(w)
    w[:, 0] += 0.10 * zavij + 0.07 * snijeg
    w[:, 1] += 0.08 * np.roll(zavij, 700) + 0.07 * np.roll(snijeg, 40000)
    return w


# ---------------------------------------------------------------- petlje: žičare i selo


def _cijeli(f: float, n: int) -> float:
    """Najbliža frekvencija s cijelim brojem titraja u petlji."""
    return round(f * n / SR) * SR / n


def postaja(rng: Rng) -> np.ndarray:
    n = 6 * SR
    t = np.arange(n) / SR
    y = np.zeros(n)
    for f, a in [(49, 0.5), (98, 0.8), (147, 0.4), (196, 0.34), (294, 0.18), (392, 0.10), (588, 0.05)]:
        y += a * np.sin(2 * np.pi * _cijeli(f, n) * t + 0.25 * spora(rng, n, 0.3, 3) + rng.uniform(0, 6))
    zuj = sum(a * np.sin(2 * np.pi * _cijeli(f, n) * t + 0.6 * spora(rng, n, 1, 8)) for f, a in [(612, 0.05), (1224, 0.02)])
    kotrlj = sum_(rng, n, [(50, -10), (120, 0), (350, -4), (900, -12), (2500, -24), (8000, -44)]) * (1 + 0.2 * spora(rng, n, 2, 9))
    lupa = np.zeros(n)
    for k in range(24):
        p = int((k + rng.uniform(-0.06, 0.06)) * n / 24)
        d = _t(0.09)
        udar = np.exp(-d / 0.012) * (np.sin(2 * np.pi * rng.uniform(300, 360) * d) + 0.5 * rng.standard_normal(d.size) * np.exp(-d / 0.004))
        dodaj(lupa, udar, p, rng.uniform(0.6, 1))
    return rms1(y + zuj) * 0.8 + 0.7 * kotrlj + 0.45 * eq(lupa, [(60, -20), (200, 0), (1500, -3), (5000, -20), (15000, -50)])


def gondola(rng: Rng) -> np.ndarray:
    n = 7 * SR
    t = np.arange(n) / SR
    hum = sum(a * np.sin(2 * np.pi * _cijeli(f, n) * t + 0.4 * spora(rng, n, 0.2, 2)) for f, a in [(62, 0.7), (93, 0.4), (124, 0.35), (186, 0.12), (248, 0.06)])
    zrak = sum_(rng, n, [(40, -8), (100, 0), (260, -4), (700, -14), (2000, -24), (6000, -40), (15000, -60)]) * (1 + 0.18 * spora(rng, n, 0.3, 2.5))
    out = np.zeros((n, 2))
    for c in range(2):
        out[:, c] = 0.55 * rms1(hum) + zrak + 0.35 * sum_(rng, n, [(150, -12), (400, 0), (900, -8), (4000, -34)])
    return out


def selo(rng: Rng) -> np.ndarray:
    n = 10 * SR
    zamor = np.zeros((n, 2))
    for _ in range(16):
        f1, f2 = rng.uniform(380, 640), rng.uniform(1000, 1700)
        izvor = sum_(rng, n, [(90, -18), (180, 0), (600, -4), (2000, -14), (6000, -40)])
        slog = np.clip(spora(rng, n, 2.2, 5.5), 0, 3) * np.clip(spora(rng, n, 0.15, 0.6) + 0.3, 0, 2)
        glas = (rezonanca(izvor, f1, 5) + 0.35 * rezonanca(izvor, f2, 7)) * slog
        dodaj(zamor, glas, 0, 1.0, rng.uniform(-0.8, 0.8))
    zamor = jeka(zamor, jeka_odziv(rng, 1.1))
    koraci = np.zeros((n, 2))
    for k in range(22):
        d = _t(0.16)
        skrip = rng.standard_normal(d.size) * np.sin(np.pi * np.minimum(1, d / 0.16)) ** 2 * (1 + 0.8 * np.sin(2 * np.pi * 70 * d))
        dodaj(koraci, eq_kratko(skrip, [(200, -30), (700, 0), (1800, -2), (5000, -16), (12000, -44)]), int(rng.uniform(0, n)), rng.uniform(0.2, 1), rng.uniform(-0.9, 0.9))
    zrak = _vjetar(rng, n, [(160, 1, 0.8, 0.4), (420, 1.2, 0.4, 0.5)], 0.4)
    return 0.8 * rms1(zamor) + 0.07 * rms1(koraci) + 0.55 * rms1(zrak)


# ---------------------------------------------------------------- jednokratni zvukovi


def _prasak(rng: Rng, s: float, boja: list[tuple[float, float]], napad: float, pad: float, potencija: float = 1.0) -> np.ndarray:
    """Oblikovani prasak šuma."""
    d = _t(s)
    env = np.minimum(1, d / napad) ** 1.5 * np.exp(-np.maximum(0, d - napad) / pad) ** potencija
    return sum_(rng, d.size, boja) * env


def _udar(f0: float, f1: float, s: float, pad: float, brz: float = 0.02) -> np.ndarray:
    """Mukli udar kojem visina padne s f0 na f1."""
    d = _t(s)
    faza = 2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-d / brz)) / SR
    return np.sin(faza) * np.exp(-d / pad) * np.minimum(1, d / 0.0015)


def _u(n: int, *dijelovi: tuple[np.ndarray, float, float]) -> np.ndarray:
    """Slaže dijelove (zvuk, početak u s, jačina) na jednu traku."""
    out = np.zeros(n)
    for x, poc, a in dijelovi:
        i = int(poc * SR)
        m = min(x.size, n - i)
        y = x[:m] * a
        # Dio koji je odsječen prije nego što je utihnuo inače pukne na kraju.
        r = min(m, int(0.05 * SR))
        y[m - r:] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, r))
        out[i:i + m] += y
    return out


def stap(rng: Rng) -> np.ndarray:
    f = rng.uniform(0.9, 1.12)
    zabod = _prasak(rng, 0.2, [(250, -24), (900 * f, 0), (2600 * f, -2), (6000, -12), (14000, -36)], 0.002, 0.014)
    skrip = _prasak(rng, 0.24, [(400, -30), (1300 * f, 0), (3600, -8), (9000, -28)], 0.03, 0.035)
    d = _t(0.24)
    metal = np.exp(-d / 0.02) * np.sin(2 * np.pi * 1750 * f * d) + 0.5 * np.exp(-d / 0.012) * np.sin(2 * np.pi * 3130 * f * d)
    return _u(int(0.26 * SR), (zabod, 0, 1), (skrip, 0.012, 0.4), (metal, 0, 0.22), (_udar(240, 130, 0.12, 0.022), 0, 0.8))


def vrata(rng: Rng) -> np.ndarray:
    """Dodir savitljivog kolca: tup udarac plastike i lepet zastavice."""
    n = int(0.55 * SR)
    f = rng.uniform(0.92, 1.1)
    d = _t(0.4)
    kolac = sum(a * np.exp(-d / p) * np.sin(2 * np.pi * fr * f * d) for fr, a, p in [(310, 1, 0.045), (742, 0.55, 0.028), (1290, 0.3, 0.016), (2140, 0.14, 0.01)])
    pljes = _prasak(rng, 0.12, [(300, -16), (900, 0), (2600, -3), (6000, -16), (14000, -40)], 0.001, 0.012)
    d2 = _t(0.36)
    lep = sum_(rng, d2.size, [(200, -24), (600, 0), (1800, -5), (5000, -20), (12000, -44)])
    lep *= np.exp(-d2 / 0.09) * (0.5 + 0.5 * np.sin(2 * np.pi * rng.uniform(17, 23) * d2)) ** 2
    return _u(n, (kolac, 0, 0.9), (pljes, 0, 0.4), (lep, 0.05, 0.35))


def promasaj(rng: Rng) -> np.ndarray:
    """Kratka silazna dvotonska poruka: jasno „ne“, ali bez zujalice."""
    n = int(0.6 * SR)
    out = np.zeros(n)
    for k, f in enumerate((392.0, 311.13)):
        d = _t(0.4)
        ton = (np.sin(2 * np.pi * f * d) + 0.35 * np.sin(4 * np.pi * f * d) + 0.12 * np.sin(6 * np.pi * f * d)) * np.exp(-d / 0.12) * np.minimum(1, d / 0.006)
        out += _u(n, (ton, 0.14 * k, 0.8))
    return out + 0.02 * _prasak(rng, 0.6, [(300, -20), (900, 0), (4000, -20)], 0.004, 0.02)


def prskanje(rng: Rng) -> np.ndarray:
    s = 0.95
    naval = _prasak(rng, s, [(120, -20), (420, -3), (1100, 0), (3000, -4), (6500, -13), (14000, -38)], 0.09, 0.15)
    n = naval.size
    d = _t(s)
    kisa = zrna(rng, n, 1400, (1500, 5200), (0.0006, 0.002), 1.0) * np.exp(-d / 0.24) * np.minimum(1, d / 0.12)
    return naval + 0.35 * kisa


def pad(rng: Rng) -> np.ndarray:
    n = int(2.1 * SR)
    out = np.zeros(n)
    for poc, a in [(0, 1.0), (0.30, 0.7), (0.62, 0.8), (1.0, 0.4), (1.28, 0.22)]:
        poc += rng.uniform(-0.03, 0.03) if poc else 0
        out += _u(n, (_udar(150, 58, 0.4, 0.07), poc, 1.1 * a),
                  (_prasak(rng, 0.7, [(60, -10), (220, 0), (700, -4), (2000, -12), (6000, -26), (14000, -48)], 0.02, 0.11), poc, 0.75 * a),
                  (prskanje(rng), poc + 0.04, 0.22 * a))
    d = _t(0.3)
    lupa = np.exp(-d / 0.03) * (np.sin(2 * np.pi * 460 * d) + 0.6 * np.sin(2 * np.pi * 1130 * d) + 0.25 * np.sin(2 * np.pi * 2210 * d))
    return out + _u(n, (lupa, 0.05, 0.25), (lupa, 0.7, 0.18))


def doskok(rng: Rng, tvrd: bool) -> np.ndarray:
    n = int((0.75 if tvrd else 0.55) * SR)
    if not tvrd:
        return _u(n, (_udar(120, 62, 0.35, 0.06), 0, 0.9),
                  (_prasak(rng, 0.5, [(80, -10), (260, 0), (800, -5), (2500, -15), (7000, -30), (14000, -50)], 0.012, 0.085), 0, 0.6))
    d = _t(0.2)
    skije = np.exp(-d / 0.016) * (np.sin(2 * np.pi * 390 * d) + 0.7 * np.sin(2 * np.pi * 910 * d) + 0.3 * np.sin(2 * np.pi * 1870 * d))
    return _u(n, (_udar(170, 55, 0.5, 0.085), 0, 1.3),
              (_prasak(rng, 0.7, [(70, -8), (240, 0), (900, -2), (2600, -8), (6000, -20), (14000, -44)], 0.004, 0.10), 0, 0.7),
              (skije, 0.003, 0.4), (skije, 0.034, 0.22))


def skok(rng: Rng) -> np.ndarray:
    n = int(0.5 * SR)
    d = _t(0.45)
    zamah = np.zeros(d.size)
    for f, poc in [(420, 0.06), (800, 0.11), (1400, 0.17)]:
        zamah += rms1(rezonanca(sum_(rng, d.size, [(100, -20), (300, 0), (2500, -6), (9000, -34)]), f, 2.5)) * np.exp(-(((d - poc) / 0.055) ** 2))
    return _u(n, (_prasak(rng, 0.25, [(150, -14), (500, 0), (1800, -5), (6000, -20), (14000, -46)], 0.006, 0.035), 0, 0.8), (zamah, 0.02, 0.42), (_udar(110, 75, 0.2, 0.04), 0, 0.6))


def _metal(rng: Rng, s: float, f: float, omjeri: list[tuple[float, float, float]], suma: float) -> np.ndarray:
    d = _t(s)
    y = sum(a * np.exp(-d / p) * np.sin(2 * np.pi * f * o * d + rng.uniform(0, 1)) for o, a, p in omjeri)
    return y * np.minimum(1, d / 0.0008) + suma * _prasak(rng, s, [(200, -18), (900, 0), (3000, -6), (9000, -26)], 0.001, 0.008)


def sjedalo(rng: Rng) -> np.ndarray:
    n = int(0.9 * SR)
    k = _metal(rng, 0.6, 172, [(1, 1, 0.09), (2.31, 0.6, 0.07), (3.87, 0.3, 0.045), (6.2, 0.13, 0.03)], 0.4)
    k2 = _metal(rng, 0.4, 215, [(1, 0.8, 0.05), (2.6, 0.5, 0.04), (4.4, 0.2, 0.02)], 0.3)
    return _u(n, (_udar(115, 66, 0.4, 0.07), 0, 1.1), (k, 0, 0.6), (k2, 0.17, 0.35), (_prasak(rng, 0.5, [(100, -12), (300, 0), (900, -8), (4000, -28)], 0.05, 0.1), 0.05, 0.3))


def sipka(rng: Rng) -> np.ndarray:
    n = int(0.85 * SR)
    d = _t(0.42)
    f = 300 + 130 * (d / 0.42)
    skripa = np.sin(2 * np.pi * np.cumsum(f) / SR + 1.2 * np.sin(2 * np.pi * 31 * d)) * np.sin(np.pi * d / 0.42) ** 2
    k = _metal(rng, 0.4, 246, [(1, 1, 0.06), (2.42, 0.6, 0.05), (4.1, 0.28, 0.03), (6.7, 0.1, 0.02)], 0.5)
    return _u(n, (skripa, 0, 0.10), (k, 0.42, 0.8), (_udar(150, 90, 0.2, 0.035), 0.42, 0.8), (k, 0.50, 0.2))


def vrata_gondole(rng: Rng) -> np.ndarray:
    n = int(1.5 * SR)
    d = _t(0.95)
    klizi = sum_(rng, d.size, [(80, -8), (250, 0), (800, -6), (2500, -18), (8000, -40)]) * np.sin(np.pi * d / 0.95) ** 1.2 * (1 + 0.25 * np.sin(2 * np.pi * 27 * d))
    zrak = _prasak(rng, 0.4, [(500, -30), (1800, 0), (4500, -4), (10000, -24)], 0.02, 0.07)
    guma = _prasak(rng, 0.3, [(60, -6), (180, 0), (600, -9), (2500, -28)], 0.006, 0.04)
    return _u(n, (zrak, 0, 0.18), (klizi, 0.06, 0.45), (_udar(130, 72, 0.4, 0.06), 1.0, 1.0), (guma, 1.0, 0.7), (_metal(rng, 0.3, 320, [(1, 1, 0.03), (2.7, 0.4, 0.02)], 0.3), 1.03, 0.22))


def valjci(rng: Rng) -> np.ndarray:
    """Sjedalo prelazi preko baterije valjaka na stupu: niz mekih udaraca koji se ubrza i stiša."""
    n = int(1.5 * SR)
    out = np.zeros(n)
    p = 0.05
    br = 8
    for k in range(br):
        a = np.sin(np.pi * (k + 0.8) / (br + 0.6)) * rng.uniform(0.75, 1)
        f = rng.uniform(150, 178)
        out += _u(n, (_udar(130, 82, 0.25, 0.035), p, 0.8 * a),
                  (_metal(rng, 0.3, f, [(1, 0.8, 0.05), (2.2, 0.45, 0.04), (3.7, 0.22, 0.03), (5.9, 0.08, 0.018)], 0.35), p, 0.45 * a))
        p += rng.uniform(0.115, 0.145)
    d = _t(1.45)
    zuj = sum_(rng, d.size, [(80, -10), (200, 0), (500, -8), (2000, -26)]) * np.sin(np.pi * d / 1.45) ** 2
    return out + _u(n, (zuj, 0, 0.22))


def klik(rng: Rng) -> np.ndarray:
    d = _t(0.09)
    return np.exp(-d / 0.012) * np.sin(2 * np.pi * 880 * d) * np.minimum(1, d / 0.001) + 0.4 * np.exp(-d / 0.006) * np.sin(2 * np.pi * 1760 * d) \
        + 0.05 * _prasak(rng, 0.09, [(500, -20), (2000, 0), (8000, -20)], 0.001, 0.004)


def potvrda() -> np.ndarray:
    n = int(0.42 * SR)
    out = np.zeros(n)
    for k, f in enumerate((587.33, 880.0)):
        d = _t(0.3)
        out += _u(n, (np.sin(2 * np.pi * f * d + 0.5 * np.exp(-d / 0.03) * np.sin(2 * np.pi * f * d)) * np.exp(-d / 0.07) * np.minimum(1, d / 0.002), 0.075 * k, 0.8))
    return out


def odbroj(f: float, s: float) -> np.ndarray:
    d = _t(s)
    env = np.minimum(1, d / 0.004) * np.minimum(1, np.maximum(0, (s - d) / 0.05))
    return (np.sin(2 * np.pi * f * d) + 0.22 * np.sin(4 * np.pi * f * d) + 0.10 * np.sin(6 * np.pi * f * d)) * env


def _zvono(rng: Rng, f: float) -> np.ndarray:
    return _metal(rng, 0.7, f, [(1, 1, 0.16), (1.48, 0.7, 0.13), (2.03, 0.35, 0.10), (2.71, 0.4, 0.08), (3.62, 0.18, 0.05), (4.9, 0.10, 0.03)], 0.16)


def zvona(rng: Rng) -> np.ndarray:
    """Navijačka zvona: dva ručna zvona različite veličine u nejednakom ritmu."""
    n = int(2.8 * SR)
    out = np.zeros((n + SR, 2))
    for f, korak, pan, a in [(412, 0.205, -0.35, 0.8), (566, 0.168, 0.4, 0.6)]:
        p, k = rng.uniform(0, 0.05), 0
        while p < 2.1:
            jac = a * (1.0 if k % 2 == 0 else 0.6) * rng.uniform(0.7, 1) * min(1, (2.5 - p) / 1.0)
            dodaj(out, _zvono(rng, f * rng.uniform(0.995, 1.005)), int(p * SR), jac, pan)
            p += korak * rng.uniform(0.9, 1.1)
            k += 1
    out = out + 0.25 * jeka(out, jeka_odziv(rng, 0.8))
    return out[:n]


def _povik(rng: Rng, f0: float, s: float, samoglasnik: str) -> np.ndarray:
    d = _t(s)
    x = d / s
    visina = f0 * (1 + 0.22 * np.sin(np.pi * np.minimum(1, x * 1.15)) + 0.006 * np.sin(2 * np.pi * rng.uniform(4.5, 6.5) * d))
    faza = 2 * np.pi * np.cumsum(visina) / SR
    f1, f2, f3 = {"e": (560, 1850, 2600), "o": (520, 950, 2500), "u": (360, 800, 2300), "a": (760, 1250, 2600)}[samoglasnik]
    skala = 1.12 if f0 > 230 else 1.0
    y = np.zeros(d.size)
    for h in range(1, 26):
        fh = f0 * 1.1 * h
        if fh > 5200:
            break
        g = sum(a / (1 + ((fh - f * skala) / b) ** 2) for f, a, b in [(f1, 1.0, 110), (f2, 0.45, 150), (f3, 0.18, 220)]) + 0.015
        y += g * h ** -0.35 * np.sin(h * faza + rng.uniform(0, 6))
    dah = sum_(rng, d.size, [(300, -24), (f1, -4), (f2, 0), (4000, -10), (9000, -34)])
    env = np.minimum(1, d / 0.09) * np.minimum(1, (s - d) / 0.35) ** 1.3
    return rms1(y + 0.15 * dah) * env


def navijanje(rng: Rng) -> np.ndarray:
    n = int(3.6 * SR)
    out = np.zeros((n + 2 * SR, 2))
    for _ in range(22):
        zensko = rng.random() < 0.5
        f0 = rng.uniform(250, 390) if zensko else rng.uniform(135, 215)
        s = rng.uniform(1.1, 2.3)
        poc = abs(rng.normal(0, 0.28))
        dodaj(out, _povik(rng, f0, s, rng.choice(["e", "o", "u", "a", "o"])), int(poc * SR), rng.uniform(0.3, 0.9), rng.uniform(-0.8, 0.8))
    pljesak = np.zeros_like(out)
    for _ in range(12):
        tempo, p = rng.uniform(0.17, 0.25), rng.uniform(0.2, 0.7)
        f, pan = rng.uniform(850, 1500), rng.uniform(-0.9, 0.9)
        while p < 3.0:
            x = _prasak(rng, 0.06, [(200, -26), (f, 0), (f * 2.2, -5), (6000, -22), (14000, -46)], 0.0015, 0.009)
            dodaj(pljesak, x, int(p * SR), rng.uniform(0.6, 1) * min(1, (3.3 - p) / 0.8), pan)
            p += tempo * rng.uniform(0.92, 1.08)
    mjes = rms1(out) + 0.55 * rms1(pljesak)
    mjes = eq(mjes, [(80, -30), (200, -5), (500, 0), (2000, -2), (4000, -9), (8000, -24), (15000, -48)])
    mjes = 0.7 * mjes + 0.6 * jeka(mjes, jeka_odziv(rng, 1.0))
    return rub(mjes[:n], 0.01, 0.8)


Petlja = Callable[[Rng], np.ndarray]

# naziv: (izrada, kakvoća Vorbisa, gornja granica u Hz, predložena jačina, opis)
# Granica štedi najviše prostora: šum je koderu najskuplji, a iznad nje ovi zvukovi ionako nemaju sadržaja.
PETLJE: dict[str, tuple[Petlja, float, int, float, str]] = {
    "klizanje": (klizanje, 0.0, 12500, 0.40, "Klizanje po uređenom snijegu; tiho šištanje sa sitnim pucketanjem"),
    "rezanje": (rezanje, 0.0, 11000, 0.55, "Zavoj na rubnicima (carving); gust, trgan šum s rezonancama"),
    "struganje": (struganje, 0.0, 10000, 0.60, "Bočno proklizavanje po uređenom snijegu"),
    "struganje-led": (struganje_led, 0.0, 12000, 0.45, "Bočno proklizavanje po ledu; tvrđe, s podrhtavanjem i metalnim tonom"),
    "prsic": (prsic, 0.0, 6000, 0.60, "Vožnja kroz dubok snijeg; prigušen šum"),
    "plug": (plug, 0.0, 9500, 0.45, "Kočenje plugom"),
    "vjetar-blag": (vjetar_blag, -1.0, 5500, 0.35, "Blag vjetar na planini"),
    "vjetar-jak": (vjetar_jak, -1.0, 6500, 0.55, "Jak vjetar sa zapusima"),
    "brzina": (brzina, 0.0, 9000, 0.70, "Huk zraka oko glave pri velikoj brzini"),
    "oluja": (oluja, -1.0, 8000, 0.60, "Snježna oluja: vjetar, blago zavijanje i udaranje snijega"),
    "postaja": (postaja, 0.0, 6000, 0.45, "Pogon i strojevi postaje žičare"),
    "gondola": (gondola, -1.0, 4000, 0.40, "Unutrašnjost gondole u vožnji"),
    "selo": (selo, -1.0, 5000, 0.14, "Vrlo tiho selo u dolini: udaljen žamor i koraci po snijegu"),
}

# naziv: (izrada, kakvoća, predložena jačina, opis)
JEDNOKRATNI: dict[str, tuple[Petlja, float, float, str]] = {
    "stap-1": (stap, 1, 0.35, "Ubod štapa, inačica 1"),
    "stap-2": (stap, 1, 0.35, "Ubod štapa, inačica 2"),
    "stap-3": (stap, 1, 0.35, "Ubod štapa, inačica 3"),
    "vrata-1": (vrata, 1, 0.50, "Prolaz kroz vrata uz dodir kolca, inačica 1"),
    "vrata-2": (vrata, 1, 0.50, "Prolaz kroz vrata uz dodir kolca, inačica 2"),
    "vrata-3": (vrata, 1, 0.50, "Prolaz kroz vrata uz dodir kolca, inačica 3"),
    "promasaj": (promasaj, 1, 0.45, "Promašena vrata"),
    "prskanje-1": (prskanje, 0.5, 0.40, "Mlaz snijega ispod skija, inačica 1"),
    "prskanje-2": (prskanje, 0.5, 0.40, "Mlaz snijega ispod skija, inačica 2"),
    "pad": (pad, 0.5, 0.80, "Pad i kotrljanje"),
    "doskok-mek": (lambda r: doskok(r, False), 1, 0.55, "Mek doskok"),
    "doskok-tvrd": (lambda r: doskok(r, True), 1, 0.80, "Tvrd doskok"),
    "skok": (skok, 1, 0.40, "Odraz"),
    "sjedalo": (sjedalo, 1, 0.55, "Sjedanje na sjedežnicu"),
    "sipka": (sipka, 1, 0.45, "Spuštanje zaštitne šipke"),
    "vrata-gondole": (vrata_gondole, 0.5, 0.50, "Zatvaranje i otvaranje vrata gondole"),
    "valjci-1": (valjci, 0.5, 0.45, "Prelazak preko valjaka na stupu, inačica 1"),
    "valjci-2": (valjci, 0.5, 0.45, "Prelazak preko valjaka na stupu, inačica 2"),
    "klik": (klik, 1, 0.30, "Dodir gumba u sučelju"),
    "potvrda": (lambda _: potvrda(), 1, 0.30, "Potvrda odabira"),
    "odbrojavanje": (lambda _: odbroj(660, 0.16), 1, 0.38, "Kratki ton odbrojavanja"),
    "start": (lambda _: odbroj(990, 0.62), 1, 0.42, "Dugi ton za start"),
    "zvona": (zvona, 1, 0.45, "Navijačka zvona u cilju"),
    "navijanje": (navijanje, 1, 0.45, "Mala skupina gledatelja navija i plješće"),
}
