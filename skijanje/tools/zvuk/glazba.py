"""Izvorna glazba: četiri skladbe i kratka fraza za medalju. Note su zapisane ručno; ovdje je i sinteza glazbala.

Zapis melodije: "D5:1.5 E5:.5 -:2" = ton:trajanje u dobama, "-" je stanka.
Skladba je kružni spremnik točno zadanog broja taktova pa se repovi i jeka prelijevaju s kraja na početak.
"""

from functools import lru_cache

import numpy as np

from sinteza import SR, dodaj, eq, jeka, jeka_odziv, ogranici, sum_

TONOVI = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def midi(ton: str) -> int:
    v = TONOVI[ton[0]]
    r = ton[1:]
    while r and r[0] in "#b":
        v += 1 if r[0] == "#" else -1
        r = r[1:]
    return v + 12 * (int(r) + 1)


def hz(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


def niz(zapis: str) -> list[tuple[float, float, int]]:
    """Pretvara zapis u (početak, trajanje, midi)."""
    out = []
    for takt, dio in enumerate(zapis.split("|")):
        p = 0.0
        for z in dio.split():
            ton, tr = z.split(":")
            if ton != "-":
                out.append((takt * 4 + p, float(tr), midi(ton)))
            p += float(tr)
        if p != 4:
            raise ValueError(f"Takt {takt + 1} traje {p} umjesto 4 dobe: {dio}")
    return out


def _t(s: float) -> np.ndarray:
    return np.arange(int(s * SR)) / SR


def _pusti(t: np.ndarray, traje: float, rep: float) -> np.ndarray:
    """Stišavanje nakon puštanja tipke."""
    return np.where(t < traje, 1.0, np.exp(-np.maximum(0, t - traje) / rep))


# ---------------------------------------------------------------- glazbala


@lru_cache(maxsize=48)
def el_klavir(m: int, traje: float, jac: float) -> np.ndarray:
    f = hz(m)
    t = _t(traje + 0.9)
    a = 2 * np.pi * f * t
    ind = (0.25 + 1.15 * jac * np.exp(-t * 3.0)) * min(1.0, (420 / f) ** 0.5)
    y = np.sin(a + ind * np.sin(a)) + 0.25 * np.sin(a * 1.0012 + 0.3 * np.sin(2 * a))
    tine = 0.10 * jac * np.exp(-t * 16) * np.sin(a * 7.02) * min(1.0, 330 / f)
    env = (0.72 * np.exp(-t * (0.55 + f / 700)) + 0.28 * np.exp(-t * 5)) * np.minimum(1, t / 0.004)
    return (y + tine) * env * _pusti(t, traje, 0.16) * jac


@lru_cache(maxsize=48)
def filc_klavir(m: int, traje: float, jac: float) -> np.ndarray:
    f = hz(m)
    t = _t(traje + 1.4)
    y = np.zeros(t.size)
    for n in range(1, 13):
        fn = n * f * np.sqrt(1 + 0.00035 * n * n)
        if fn > 7000:
            break
        amp = n ** -1.15 * np.exp(-(n - 1) * (0.46 - 0.30 * jac)) * np.exp(-fn / 5200)
        if n % 7 == 0:
            amp *= 0.3
        brz = (0.45 + f / 900) * (1 + 0.32 * (n - 1))
        pad = 0.8 * np.exp(-t * brz * 1.9) + 0.2 * np.exp(-t * brz * 0.45)
        y += amp * pad * (np.sin(2 * np.pi * fn * t) + 0.7 * np.sin(2 * np.pi * fn * 1.0006 * t + 0.7))
    udar = np.exp(-t / 0.018) * np.sin(2 * np.pi * 118 * t) * 0.10 + np.exp(-t / 0.03) * np.sin(2 * np.pi * 73 * t) * 0.08
    return (y * np.minimum(1, t / 0.005) + udar) * _pusti(t, traje, 0.38) * jac * 0.7


@lru_cache(maxsize=48)
def gitara(m: int, traje: float, jac: float) -> np.ndarray:
    """Tiha trzana najlonska žica: prazne harmonike određuje mjesto trzaja."""
    f = hz(m)
    t = _t(traje + 0.5)
    y = np.zeros(t.size)
    for n in range(1, 16):
        fn = n * f
        if fn > 6000:
            break
        amp = abs(np.sin(np.pi * n * 0.21)) * n ** -1.25 * np.exp(-n * (0.16 - 0.08 * jac))
        y += amp * np.exp(-t * (1.1 + f / 330) * (1 + 0.28 * n)) * np.sin(2 * np.pi * fn * t + n)
    return y * np.minimum(1, t / 0.002) * _pusti(t, traje, 0.12) * jac


@lru_cache(maxsize=48)
def kalimba(m: int, traje: float, jac: float) -> np.ndarray:
    f = hz(m)
    t = _t(max(traje, 1.6) + 0.6)
    y = np.sin(2 * np.pi * f * t) * np.exp(-t * (1.6 + f / 900)) + 0.22 * np.sin(2 * np.pi * 2.0 * f * t) * np.exp(-t * 6)
    y += 0.14 * jac * np.sin(2 * np.pi * 5.42 * f * t) * np.exp(-t * 30) * (f < 1500)
    return y * np.minimum(1, t / 0.003) * jac


@lru_cache(maxsize=48)
def zvoncic(m: int, traje: float, jac: float) -> np.ndarray:
    f = hz(m)
    t = _t(max(traje, 2.0) + 0.8)
    y = np.sin(2 * np.pi * f * t) * np.exp(-t * 1.7) + 0.20 * np.sin(2 * np.pi * 2.76 * f * t) * np.exp(-t * 6) + 0.25 * np.sin(2 * np.pi * 1.002 * f * t) * np.exp(-t * 1.4)
    return y * np.minimum(1, t / 0.004) * jac


@lru_cache(maxsize=48)
def solo(m: int, traje: float, jac: float) -> np.ndarray:
    """Mekan vodeći glas nalik okarini, s vibratom koji se razvije tek u duljim tonovima."""
    f = hz(m)
    t = _t(traje + 0.35)
    vib = 0.0045 * np.sin(2 * np.pi * 5.1 * t) * np.clip((t - 0.28) / 0.35, 0, 1)
    a = 2 * np.pi * np.cumsum(f * (1 + vib - 0.008 * np.exp(-t / 0.025))) / SR
    y = np.sin(a) + 0.26 * np.sin(2 * a) + 0.13 * np.sin(3 * a) + 0.04 * np.sin(4 * a)
    env = (1 - np.exp(-t / 0.022)) * (0.78 + 0.22 * np.exp(-t / 0.18))
    return y * env * _pusti(t, max(0.05, traje - 0.03), 0.07) * jac


@lru_cache(maxsize=48)
def trzaj(m: int, traje: float, jac: float) -> np.ndarray:
    """Kratak sintetski trzaj za arpeđa; svjetlina brzo zgasne pa niz ne zamara."""
    f = hz(m)
    t = _t(traje + 0.35)
    y = np.zeros(t.size)
    for n in range(1, 11):
        if n * f > 6000:
            break
        y += n ** -1.35 * np.exp(-t * (3.2 + 3.6 * (n - 1) * (1.2 - 0.6 * jac))) * np.sin(2 * np.pi * n * f * t + 0.4 * n)
    return y * np.minimum(1, t / 0.003) * _pusti(t, traje, 0.1) * jac


@lru_cache(maxsize=48)
def bas(m: int, traje: float, jac: float) -> np.ndarray:
    f = hz(m)
    t = _t(traje + 0.25)
    a = 2 * np.pi * f * t
    y = np.sin(a) + (0.42 * np.sin(2 * a) + 0.16 * np.sin(3 * a) + 0.05 * np.sin(4 * a)) * (0.45 + 0.55 * np.exp(-t * 6))
    env = np.minimum(1, t / 0.008) * (0.62 + 0.38 * np.exp(-t * 4)) * np.exp(-t * 0.35)
    return np.tanh(y * 0.9) * env * _pusti(t, max(0.05, traje - 0.02), 0.05) * jac


@lru_cache(maxsize=48)
def podloga(m: int, traje: float, jac: float, svjetlo: float = 1.0) -> np.ndarray:
    """Stereo podloga od šest blago razgođenih, zaobljenih glasova."""
    f = hz(m)
    t = _t(traje + 1.6)
    rng = np.random.default_rng(m * 131 + 7)
    out = np.zeros((t.size, 2))
    otv = 1 + 0.35 * np.sin(np.pi * np.clip(t / traje, 0, 1))
    for v, cents in enumerate((-7, -4, -1.5, 1.5, 4, 7)):
        fv = f * 2 ** (cents / 1200)
        g = np.zeros(t.size)
        for n in range(1, 15):
            if n * fv > 4500:
                break
            g += n ** -1.25 * np.exp(-n * fv / (900 * svjetlo * otv)) * np.sin(2 * np.pi * n * fv * t + rng.uniform(0, 6.28))
        pan = (v % 2 * 2 - 1) * (0.3 + 0.12 * v)
        out[:, 0] += g * np.cos((pan + 1) * np.pi / 4)
        out[:, 1] += g * np.sin((pan + 1) * np.pi / 4)
    nap = min(0.9, traje * 0.35)
    env = np.sin(0.5 * np.pi * np.minimum(1, t / nap)) ** 2 * np.where(t < traje, 1, np.cos(0.5 * np.pi * np.clip((t - traje) / 1.5, 0, 1)) ** 2)
    return out * env[:, None] * jac / 6


# ---------------------------------------------------------------- udaraljke


@lru_cache(maxsize=48)
def bubanj(jac: float) -> np.ndarray:
    t = _t(0.35)
    a = 2 * np.pi * np.cumsum(47 + 75 * np.exp(-t / 0.022)) / SR
    return (np.sin(a) * np.exp(-t / 0.095) + 0.10 * np.exp(-t / 0.004) * np.sin(2 * np.pi * 900 * t)) * np.minimum(1, t / 0.0015) * jac


def _sumna(sjeme: int, s: float, boja: list[tuple[float, float]], napad: float, pad: float) -> np.ndarray:
    t = _t(s)
    return sum_(np.random.default_rng(sjeme), t.size, boja) * np.minimum(1, t / napad) * np.exp(-t / pad)


@lru_cache(maxsize=48)
def dobos(v: int) -> np.ndarray:
    """Metlicom po dobošu."""
    t = _t(0.32)
    s = _sumna(100 + v, 0.32, [(180, -20), (700, -4), (2200, 0), (5000, -7), (9000, -18), (16000, -40)], 0.004, 0.055)
    return 0.30 * s + 0.5 * np.sin(2 * np.pi * 186 * t) * np.exp(-t / 0.045) * np.minimum(1, t / 0.002)


@lru_cache(maxsize=48)
def pljesak(v: int) -> np.ndarray:
    out = np.zeros(int(0.35 * SR))
    for d, a in [(0, 0.6), (0.011, 0.7), (0.023, 1)]:
        x = _sumna(200 + v, 0.3, [(300, -26), (900, -2), (1500, 0), (3500, -9), (8000, -24), (15000, -46)], 0.001, 0.045 if a == 1 else 0.007)
        i = int(d * SR)
        out[i:i + x.size] += x[: out.size - i] * a
    return out * 0.3


@lru_cache(maxsize=48)
def zvecka(v: int) -> np.ndarray:
    return 0.16 * _sumna(300 + v, 0.14, [(1500, -34), (3800, -6), (6500, 0), (9500, -7), (15000, -30)], 0.018, 0.026)


@lru_cache(maxsize=48)
def cinela(v: int, otvorena: bool) -> np.ndarray:
    return 0.13 * _sumna(400 + v, 0.4 if otvorena else 0.12, [(2500, -40), (6000, -6), (8500, 0), (12000, -8), (18000, -34)], 0.0015, 0.085 if otvorena else 0.022)


@lru_cache(maxsize=48)
def drvce() -> np.ndarray:
    t = _t(0.12)
    return (np.sin(2 * np.pi * 820 * t) + 0.5 * np.sin(2 * np.pi * 1330 * t)) * np.exp(-t / 0.014) * np.minimum(1, t / 0.001) * 0.4


# ---------------------------------------------------------------- slaganje


class Skladba:
    """Kružna traka s grupama, slanjem u jeku i „ljudskim“ odstupanjima u vremenu i jačini."""

    def __init__(self, tempo: float, taktova: int, sjeme: int) -> None:
        self.doba = 60 / tempo
        self.taktova = taktova
        self.n = round(taktova * 4 * self.doba * SR)
        self.rng = np.random.default_rng(sjeme)
        self.suho = np.zeros((self.n, 2))
        self.pumpa = np.zeros((self.n, 2))
        self.mokro = np.zeros((self.n, 2))
        self.odjek = np.zeros((self.n, 2))
        self.udarci: list[int] = []

    def poz(self, takt: float, doba: float, ljudski: float = 0.004) -> int:
        return int((takt * 4 + doba) * self.doba * SR + self.rng.normal(0, ljudski) * SR)

    def nota(self, x: np.ndarray, poz: int, a: float, pan: float = 0.0, mokro: float = 0.25, odjek: float = 0.0, pumpa: bool = False) -> None:
        dodaj(self.pumpa if pumpa else self.suho, x, poz, a, pan)
        if mokro:
            dodaj(self.mokro, x, poz, a * mokro, pan * 0.6)
        if odjek:
            dodaj(self.odjek, x, poz, a * odjek, pan)

    def melodija(self, glazbalo, zapis: str, takt: float, a: float, pan: float = 0.0, mokro: float = 0.35, odjek: float = 0.0,
                 oktava: int = 0, jac: float = 0.7, vezano: float = 1.0) -> None:
        for p, tr, m in niz(zapis):
            v = jac * (1.06 if p % 2 == 0 else 0.94 if p % 1 == 0 else 0.86)
            v = round(min(1.0, v * self.rng.uniform(0.93, 1.05)), 2)
            self.nota(glazbalo(m + 12 * oktava, round(tr * self.doba * vezano, 3), v), self.poz(takt, p, 0.006), a, pan, mokro, odjek)

    def akord(self, glazbalo, tonovi: str, takt: float, doba: float, tr: float, a: float, jac: float, raspon: float = 0.35,
              mokro: float = 0.25, razmak: float = 0.0, pumpa: bool = False, odjek: float = 0.0) -> None:
        ms = [midi(x) for x in tonovi.split()]
        poc = self.poz(takt, doba)
        for i, m in enumerate(ms):
            pan = 0.0 if len(ms) < 2 else raspon * (2 * i / (len(ms) - 1) - 1)
            self.nota(glazbalo(m, round(tr * self.doba, 3), jac), poc + int(i * razmak * SR), a, pan, mokro, odjek, pumpa)

    def podloga(self, tonovi: str, takt: float, taktova: float, a: float, svjetlo: float = 1.0) -> None:
        ms = [midi(x) for x in tonovi.split()]
        # Gornja oktava dvaju najviših glasova daje podlozi zraka bez pojačavanja gustih srednjih tonova.
        for m, g in [*((m, 1.0) for m in ms), *((m + 12, 0.30) for m in ms[-2:])]:
            self.nota(podloga(m, round(taktova * 4 * self.doba, 3), 1.0, svjetlo * (1.8 if g < 1 else 1.0)), self.poz(takt, 0, 0) - int(0.12 * SR), a * g, 0, 0.45, 0, True)

    def bubanj(self, takt: float, doba: float, a: float) -> None:
        p = self.poz(takt, doba, 0.0015)
        self.udarci.append(p)
        self.nota(bubanj(1.0), p, a, 0, 0.03)

    def zavrsi(self, rt: float, jeka_a: float, odjek_doba: float, dubina: float, tocke: list[tuple[float, float]], cilj: float) -> np.ndarray:
        # Podloga se blago povuče pod svakim udarcem bubnja (sidechain).
        g = np.zeros(self.n)
        t = _t(0.42)
        oblik = np.exp(-t / 0.11) * np.minimum(1, t / 0.012)
        for p in self.udarci:
            dodaj(g, oblik, p)
        pump = self.pumpa * (1 - dubina * np.clip(g, 0, 1))[:, None]
        od = np.zeros_like(self.suho)
        k = int(odjek_doba * self.doba * SR)
        izvor = eq(self.odjek, [(80, -30), (300, -4), (900, 0), (2500, -6), (7000, -26)])
        for i in range(1, 6):
            pomak = np.roll(izvor, k * i, axis=0)
            od += 0.46 ** i * (pomak if i % 2 else pomak[:, ::-1])
        mokro = eq(self.mokro + 0.3 * od, [(60, -40), (180, -12), (400, 0), (4000, -2), (9000, -12)])
        ir = jeka_odziv(np.random.default_rng(9), rt, 0.022, 0.35)
        mix = self.suho + pump + od + jeka_a * jeka(mokro, ir)
        mix = eq(mix, tocke)
        return ogranici(mix / np.sqrt(np.mean(mix**2)) * cilj, 0.80)


# ---------------------------------------------------------------- 1. izbornik: „Jutro u dolini“


def izbornik() -> np.ndarray:
    s = Skladba(72, 24, 11)
    # bas, lijeva ruka (arpeđo), podloga
    hod = [
        ("D2", "D3 A3 D4 E4 F#4", "F#3 A3 D4 E4"), ("B1", "B2 F#3 A3 D4 F#4", "F#3 A3 D4"),
        ("G1", "G2 D3 F#3 A3 B3", "F#3 A3 B3 D4"), ("A1", "A2 E3 G3 A3 D4", "G3 A3 D4 E4"),
        ("F#1", "F#2 D3 A3 D4 E4", "F#3 A3 D4 E4"), ("B1", "B2 F#3 A3 C#4 D4", "F#3 A3 C#4 D4"),
        ("G1", "G2 D3 F#3 B3 D4", "F#3 G3 B3 D4"), ("A1", "A2 E3 A3 B3 E4", "E3 A3 B3 E4"),
        ("G1", "G2 D3 G3 B3 D4", "G3 B3 D4"), ("G1", "G2 E3 A3 C#4 E4", "E3 A3 C#4"),
        ("F#1", "F#2 C#3 E3 A3 C#4", "E3 A3 C#4"), ("B1", "B2 F#3 A3 D4 F#4", "F#3 A3 D4"),
        ("E1", "E2 B2 G3 D4 F#4", "G3 B3 D4 F#4"), ("F#1", "F#2 C#3 A3 C#4 E4", "E3 A3 C#4"),
        ("G1", "G2 D3 A3 B3 D4", "F#3 A3 B3 D4"), ("A1", "A2 E3 G3 B3 D4", "G3 B3 D4"),
        ("D2", "D3 A3 D4 E4 F#4", "F#3 A3 D4 E4"), ("B1", "B2 F#3 A3 D4 E4", "F#3 A3 D4"),
        ("G1", "G2 D3 F#3 A3 B3", "F#3 A3 B3 D4"), ("G1", "G2 D3 G3 Bb3 E4", "G3 Bb3 D4 E4"),
        ("F#1", "F#2 D3 A3 D4 F#4", "F#3 A3 D4"), ("E1", "E2 B2 G3 D4 F#4", "G3 B3 D4 F#4"),
        ("A1", "A2 E3 G3 B3 D4", "G3 B3 D4"), ("D2", "D3 A3 D4 E4 A4", "F#3 A3 D4 E4"),
    ]
    uzorci = [[0, 1, 2, 3, 4, 3, 2, 1], [0, 1, 2, 4, 3, 2, 1, 2], [0, 1, 3, 2, 4, 2, 3, 1]]
    for b, (bs, arp, pod) in enumerate(hod):
        ton = arp.split()
        uz = uzorci[(b // 2) % 3]
        for i, k in enumerate(uz):
            if (b % 8 == 7 and i > 4) or (b < 8 and i in (3, 7)):
                continue
            v = [0.55, 0.36, 0.42, 0.38, 0.47, 0.36, 0.42, 0.34][i]
            s.nota(filc_klavir(midi(ton[k]), round((2.6 if i == 0 else 1.6) * s.doba, 3), round(v * s.rng.uniform(0.92, 1.08), 2)), s.poz(b, i / 2, 0.007), 0.42, -0.35 + 0.15 * k, 0.4)
        s.nota(bas(midi(bs) + 12, round(3.6 * s.doba, 3), 0.5), s.poz(b, 0), 0.30, 0, 0.05)
        s.podloga(pod, b, 1, 0.50 if b < 8 else 0.62, 0.8)
        if b >= 8:
            for i in range(8):
                s.nota(zvecka(i % 4), s.poz(b, i / 2, 0.005), 0.16 if i % 2 else 0.09, 0.45, 0.2)
            if b < 16:
                s.nota(dobos(b % 3), s.poz(b, 2, 0.006), 0.12, -0.1, 0.5)
            s.bubanj(b, 0, 0.16)
    a = "F#5:1.5 E5:.5 D5:1 A4:1 | B4:1 D5:1 F#5:1.5 E5:.5 | D5:2 B4:1 A4:1 | E5:3 -:1 | F#5:1.5 A5:.5 F#5:1 E5:1 | D5:1.5 C#5:.5 D5:1 F#5:1 | B4:1.5 D5:.5 G5:1 F#5:1 | E5:3 -:1"
    b_ = "B5:1.5 A5:.5 G5:1 D5:1 | C#5:1 E5:1 A5:2 | A5:1.5 G5:.5 F#5:1 C#5:1 | D5:3 -:1 | G5:1.5 F#5:.5 E5:1 B4:1 | E5:1 C#5:1 A4:1 C#5:1 | D5:1.5 E5:.5 F#5:1 A5:1 | B5:1 A5:1 E5:2"
    a2 = "F#5:1.5 E5:.5 D5:1 A4:1 | B4:1 D5:1 A5:1.5 F#5:.5 | D5:1 F#5:1 B5:1 A5:1 | Bb5:1.5 A5:.5 G5:1 E5:1 | F#5:2 D5:1 A4:1 | G5:1.5 F#5:.5 E5:1 D5:1 | E5:1.5 F#5:.5 E5:1 B4:1 | D5:3 -:1"
    s.melodija(filc_klavir, a, 0, 0.85, 0.1, 0.45, 0.10, jac=0.62)
    s.melodija(el_klavir, b_, 8, 0.42, 0.12, 0.45, 0.16, jac=0.55)
    s.melodija(filc_klavir, b_, 8, 0.45, 0.1, 0.4, 0.0, -1, 0.45)
    s.melodija(filc_klavir, a2, 16, 0.85, 0.1, 0.45, 0.12, jac=0.66)
    s.melodija(solo, "F#5:4 | F#5:4 | -:4 | -:4 | A5:4 | G5:2 F#5:2 | E5:4 | D5:3 -:1", 16, 0.055, -0.3, 0.9, 0.2, jac=0.5)
    for t, z in [(3, "-:1.5 A5:.5 B5:.5 E6:1.5"), (7, "-:1.5 E6:.5 D6:.5 A5:1.5"), (11, "-:1 F#6:.5 D6:.5 A5:2"), (15, "-:2 G5:.5 B5:.5 D6:1"), (23, "-:1 A5:.5 D6:.5 E6:.5 A6:1.5")]:
        s.melodija(zvoncic, z, t, 0.10, 0.4, 0.9, 0.35, jac=0.5)
    return s.zavrsi(2.6, 0.55, 0.75, 0.18, [(30, -14), (55, -1), (150, 0), (300, -2.5), (900, 0), (2500, 4), (6000, 5), (10000, 3), (16000, -14)], 0.13)


# ---------------------------------------------------------------- 2. slobodna vožnja: „Bijeli rub“


def slobodno() -> np.ndarray:
    s = Skladba(96, 40, 22)
    a = [("G1", "B3 D4 G4 A4"), ("F#1", "A3 D4 F#4 A4"), ("E1", "G3 B3 D4 F#4"), ("C2", "G3 B3 D4 E4"),
         ("B1", "G3 B3 D4 G4"), ("C2", "G3 C4 D4 E4"), ("A1", "G3 B3 C4 E4"), ("D2", "G3 A3 D4 E4")]
    a_kraj = a[:7] + [("D2", "F#3 A3 C4 E4")]
    b = [("E1", "G3 B3 D4 F#4"), ("C2", "G3 B3 D4 E4"), ("G1", "G3 B3 D4 A4"), ("D2", "F#3 A3 D4 E4"),
         ("E1", "G3 B3 D4 F#4"), ("C2", "G3 B3 D4 E4"), ("A1", "G3 B3 C4 E4"), ("D2", "G3 A3 C4 E4")]
    c = [("C2", "E3 G3 B3 D4"), ("C2", "G3 B3 D4 E4"), ("B1", "F#3 A3 B3 D4"), ("B1", "A3 B3 D4 F#4"),
         ("A1", "G3 B3 C4 E4"), ("A1", "G3 A3 C4 E4"), ("D2", "G3 A3 D4 E4"), ("D2", "F#3 A3 D4 E4")]
    hod = a + a_kraj + b + c + a_kraj
    for t, (bs, ak) in enumerate(hod):
        dio = t // 8
        s.podloga(ak, t, 1, 0.34 if dio in (0, 1) else 0.46, 0.75 if dio != 3 else 0.6)
        # Sinkopirana pratnja električnog klavira; svaki drugi takt drukčiji.
        uz = [(0, 1.4), (1.5, 0.9), (2.75, 1.0)] if t % 2 == 0 else [(0, 0.9), (1.5, 0.45), (2.5, 1.3)]
        if dio == 3:
            uz = [(0, 3.6)]
        for i, (p, tr) in enumerate(uz):
            s.akord(el_klavir, ak, t, p, tr, 0.20, round(0.55 - 0.08 * i + s.rng.uniform(-0.03, 0.03), 2), 0.5, 0.3, 0.006 if dio != 3 else 0.03)
        # Bas: osnovni ton, kvinta i mali prijelaz prema sljedećem taktu.
        m = midi(bs) + (12 if midi(bs) < 32 else 0)
        slj = midi(hod[(t + 1) % len(hod)][0])
        slj += 12 if slj < 32 else 0
        if dio == 3:
            linija = [(0, 3.7, m)]
        else:
            linija = [(0, 1.3, m), (1.5, 0.45, m), (2, 0.7, m + 7 if m + 7 < 48 else m - 5), (2.75, 0.6, m), (3.5, 0.45, slj + (2 if slj < m else -2 if slj > m else 7))]
        for p, tr, mm in linija:
            s.nota(bas(mm, round(tr * s.doba, 3), 0.72 if p == 0 else 0.58), s.poz(t, p, 0.003), 0.36, 0, 0.02)
        if dio != 3:
            for p, g in [(0, 0.55), (1.75, 0.3), (2.5, 0.46)] if t % 4 != 3 else [(0, 0.55), (1.5, 0.35), (2.5, 0.46), (3.25, 0.25)]:
                s.bubanj(t, p, g * (0.8 if dio == 0 else 1))
            for p in (1, 3):
                s.nota(dobos((t + p) % 5), s.poz(t, p, 0.003), 0.40 if dio else 0.26, 0.05, 0.3)
        elif t % 8 >= 4:
            s.bubanj(t, 0, 0.35)
        for i in range(16):
            zamah = 0.04 if i % 2 else 0
            g = [0.55, 0.22, 0.38, 0.25][i % 4] * (0.55 if dio in (0, 3) else 0.85) * s.rng.uniform(0.85, 1.1)
            s.nota(zvecka(i % 7), s.poz(t, i / 4 + zamah, 0.002), g, 0.4, 0.12)
        if dio in (1, 2, 4):
            for p in (0.5, 1.5, 2.5, 3.5):
                s.nota(cinela(t % 3, p == 3.5 and t % 2 == 1), s.poz(t, p, 0.002), 0.36, -0.35, 0.08)
        if dio in (1, 2, 4) or (dio == 3 and t % 8 >= 4):
            ton = [midi(x) for x in ak.split()]
            for i, k in enumerate([0, 2, 1, 3, 2, 1, 3, 2] if t % 2 == 0 else [1, 3, 2, 0, 3, 2, 1, 3]):
                s.nota(gitara(ton[k] + 12, round(0.55 * s.doba, 3), [0.62, 0.45, 0.52, 0.45][i % 4]), s.poz(t, i / 2 + 0.02, 0.005), 0.20, -0.5, 0.3, 0.10)
    m1 = ("-:.5 D5:.5 G5:1 A5:.5 B5:1 A5:.5 | F#5:1 D5:1.5 -:1.5 | -:.5 B4:.5 E5:1 F#5:.5 G5:1 F#5:.5 | E5:1.5 D5:.5 B4:1 -:1 | "
          "-:.5 D5:.5 G5:1 A5:.5 B5:1 D6:.5 | C6:.5 B5:.5 A5:1 G5:1 E5:1 | C5:.5 E5:.5 G5:1 A5:.5 G5:1 E5:.5 | A5:2.5 G5:.5 E5:.5 D5:.5")
    m2 = ("-:.5 D5:.5 G5:1 A5:.5 B5:1 A5:.5 | F#5:.5 A5:.5 D5:2 -:1 | -:.5 B4:.5 E5:1 F#5:.5 G5:1 B5:.5 | G5:.5 E5:1 D5:.5 B4:1 -:1 | "
          "-:.5 G5:.5 B5:1 D6:.5 B5:1 A5:.5 | G5:.5 A5:.5 G5:1 E5:1 D5:1 | E5:.5 G5:.5 C6:1 B5:.5 A5:1 G5:.5 | F#5:1.5 G5:.5 A5:2")
    m3 = ("B5:1.5 A5:.5 G5:1 E5:1 | G5:1.5 F#5:.5 E5:1 B4:1 | D5:1 G5:1 B5:1.5 A5:.5 | A5:2 F#5:1 D5:1 | "
          "B5:1.5 A5:.5 G5:1 B5:1 | E6:1.5 D6:.5 B5:1 G5:1 | C6:1 B5:.5 A5:1.5 G5:1 | A5:3 -:1")
    m4 = "E5:2 G5:2 | B5:3 -:1 | A5:2 F#5:2 | D5:3 -:1 | C5:1 E5:1 G5:2 | B5:2 A5:2 | G5:2 E5:2 | F#5:1 E5:1 A5:2"
    s.melodija(el_klavir, m1, 0, 0.42, 0.15, 0.4, 0.22, jac=0.66)
    s.melodija(solo, m2, 8, 0.25, 0.1, 0.5, 0.22, jac=0.62)
    s.melodija(el_klavir, m2, 8, 0.16, 0.2, 0.3, 0.0, jac=0.5)
    s.melodija(solo, m3, 16, 0.27, 0.05, 0.5, 0.20, jac=0.66)
    s.melodija(el_klavir, m3, 16, 0.20, -0.2, 0.4, 0.10, -1, 0.5)
    s.melodija(kalimba, m4, 24, 0.42, 0.2, 0.7, 0.35, jac=0.6)
    s.melodija(filc_klavir, m4, 24, 0.24, -0.1, 0.6, 0.0, -1, 0.5)
    s.melodija(solo, m2, 32, 0.26, 0.1, 0.5, 0.22, jac=0.62)
    s.melodija(kalimba, m2, 32, 0.15, 0.35, 0.5, 0.18, jac=0.5)
    for t, z in [(15, "-:2 A5:.5 D6:.5 E6:.5 A6:.5"), (23, "-:1 A5:.5 C6:.5 E6:.5 G6:1.5"), (39, "-:2 D6:.5 A5:.5 G5:.5 E5:.5")]:
        s.melodija(zvoncic, z, t, 0.09, 0.45, 0.8, 0.3, jac=0.5)
    return s.zavrsi(1.9, 0.42, 0.75, 0.30, [(30, -14), (55, -1.5), (120, 0), (280, -3), (900, 0), (2800, 2.5), (6000, 2), (10000, 0), (16000, -14)], 0.14)


# ---------------------------------------------------------------- 3. utrka: „Na rub“


def utrka() -> np.ndarray:
    s = Skladba(126, 48, 33)
    a = [("E1", "G3 B3 D4 F#4"), ("C2", "G3 B3 C4 E4"), ("G1", "G3 B3 D4 G4"), ("D2", "F#3 A3 D4 E4")] * 2
    b = [("A1", "G3 A3 C4 E4"), ("E1", "G3 B3 D4 E4"), ("C2", "G3 B3 D4 E4"), ("D2", "F#3 A3 D4 E4"),
         ("A1", "G3 A3 C4 E4"), ("E1", "G3 B3 D4 E4"), ("C2", "G3 B3 D4 E4"), ("D2", "G3 A3 D4 E4")]
    c = [("C2", "E3 G3 B3 D4"), ("C2", "E3 G3 B3 D4"), ("G1", "D3 G3 B3 D4"), ("G1", "D3 G3 A3 B3"),
         ("A1", "E3 G3 C4 E4"), ("A1", "E3 G3 C4 E4"), ("D2", "D3 G3 A3 D4"), ("D2", "F#3 A3 D4 E4")]
    hod = a + a + a + b + c + a
    arp_a = [0, 1, 2, 3, 1, 2, 3, 2, 0, 2, 1, 3, 2, 3, 1, 2]
    arp_b = [0, 2, 3, 1, 2, 3, 0, 2, 3, 1, 2, 3, 1, 3, 2, 1]
    for t, (bs, ak) in enumerate(hod):
        dio = t // 8
        tih = dio in (0, 4)
        s.podloga(ak, t, 1, 0.42 if tih else 0.36, 0.95 if not tih else 0.7)
        ton = [midi(x) for x in ak.split()]
        for i, k in enumerate(arp_a if t % 2 == 0 else arp_b):
            if dio == 4 and t % 8 < 4 and i % 2:
                continue
            v = [0.75, 0.42, 0.55, 0.45][i % 4]
            s.nota(trzaj(ton[k] + 12, round(0.24 * s.doba, 3), v), s.poz(t, i / 4, 0.0015), 0.19 if tih else 0.16, 0.5 * (1 if i % 2 else -1), 0.25, 0.10, True)
        m = midi(bs) + (12 if midi(bs) < 31 else 0)
        if dio == 4 and t % 8 < 4:
            s.nota(bas(m, round(3.8 * s.doba, 3), 0.6), s.poz(t, 0, 0.002), 0.36, 0, 0.02)
        else:
            for i in range(8):
                mm = m + (12 if i in (3, 6) and dio in (2, 3, 5) else 0)
                s.nota(bas(mm, round(0.42 * s.doba, 3), 0.72 if i % 2 == 0 else 0.55), s.poz(t, i / 2, 0.0015), 0.33, 0, 0.0, 0, True)
        if dio == 0:
            udarci = [0, 2] if t >= 4 else [0]
        elif dio == 4:
            udarci = [0] if t % 8 < 4 else [0, 2] if t % 8 < 6 else [0, 1, 2, 3]
        else:
            udarci = [0, 1, 2, 3]
        for p in udarci:
            s.bubanj(t, p, 0.55 if p % 2 == 0 else 0.48)
        if not tih:
            for p in (1, 3):
                s.nota(pljesak(t % 4), s.poz(t, p, 0.002), 0.30, 0.05, 0.35)
                s.nota(dobos(t % 4), s.poz(t, p, 0.002), 0.22, 0.0, 0.2)
            for i in range(4):
                s.nota(cinela(i, i == 3 and t % 2 == 1), s.poz(t, i + 0.5, 0.001), 0.44, -0.3, 0.06)
            s.akord(el_klavir, ak, t, 0, 0.9, 0.12, 0.62, 0.5, 0.25)
            s.akord(el_klavir, ak, t, 1.5, 0.45, 0.11, 0.55, 0.5, 0.25, odjek=0.1)
            s.akord(el_klavir, ak, t, 2.75, 0.9, 0.11, 0.55, 0.5, 0.25)
        for i in range(16):
            s.nota(zvecka(i % 7), s.poz(t, i / 4, 0.0015), [0.42, 0.18, 0.34, 0.2][i % 4] * (0.5 if tih else 0.9), 0.4, 0.08)
        if t % 8 == 7 and dio != 0:
            for i, p in enumerate((3, 3.25, 3.5, 3.75)):
                s.nota(dobos(i), s.poz(t, p, 0.001), 0.14 + 0.05 * i, -0.2 + 0.15 * i, 0.3)
    m1 = ("E5:.75 G5:.75 B5:1 A5:.5 G5:1 | G5:.75 E5:.75 D5:.5 E5:2 | D5:.75 G5:.75 B5:1 D6:.5 B5:1 | A5:2.5 F#5:.5 G5:.5 A5:.5 | "
          "B5:.75 B5:.75 A5:.5 G5:1 E5:1 | G5:.75 A5:.75 G5:.5 E5:2 | B5:.75 A5:.75 G5:.5 A5:1 B5:1 | A5:3 -:1")
    m1b = ("E5:.75 G5:.75 B5:1 A5:.5 G5:1 | G5:.75 E5:.75 D5:.5 E5:1 G5:1 | D5:.75 G5:.75 B5:1 D6:.5 B5:1 | A5:1.5 B5:.5 A5:1 F#5:1 | "
           "B5:.75 B5:.75 D6:.5 B5:1 G5:1 | E5:.75 G5:.75 A5:.5 B5:2 | D6:.75 B5:.75 G5:.5 A5:1 B5:1 | A5:1.5 G5:.5 F#5:1 D5:1")
    m2 = ("C6:1.5 B5:.5 A5:1 E5:1 | B5:1.5 A5:.5 G5:1 E5:1 | G5:1 A5:.5 B5:1.5 G5:1 | A5:1.5 B5:.5 A5:1 F#5:1 | "
          "C6:1.5 D6:.5 E6:1 C6:1 | B5:1.5 A5:.5 G5:1 B5:1 | E6:1.5 D6:.5 B5:1 G5:1 | A5:2 G5:2")
    m3 = "G5:3 E5:1 | B5:3 A5:1 | G5:2 D5:2 | B4:3 -:1 | C5:2 E5:2 | G5:3 A5:1 | D5:2 G5:2 | A5:3 -:1"
    s.melodija(kalimba, "E5:1.5 B4:.5 G5:2 | -:4 | D5:1.5 B4:.5 G5:2 | -:4 | E5:1.5 G5:.5 B5:2 | -:4 | D5:1.5 G5:.5 B5:2 | A5:3 -:1", 0, 0.34, 0.15, 0.6, 0.35, jac=0.6)
    s.melodija(el_klavir, m1, 8, 0.32, 0.1, 0.35, 0.16, jac=0.75)
    s.melodija(solo, m1b, 16, 0.225, 0.08, 0.4, 0.18, jac=0.68)
    s.melodija(el_klavir, m1b, 16, 0.15, -0.15, 0.3, 0.0, jac=0.6)
    s.melodija(solo, m2, 24, 0.23, 0.05, 0.45, 0.18, jac=0.7)
    s.melodija(gitara, m2, 24, 0.22, 0.3, 0.3, 0.12, -1, 0.65)
    s.melodija(filc_klavir, m3, 32, 0.46, 0.1, 0.6, 0.18, jac=0.6)
    s.melodija(solo, m1b, 40, 0.225, 0.08, 0.4, 0.18, jac=0.68)
    s.melodija(kalimba, m1b, 40, 0.16, 0.3, 0.4, 0.15, jac=0.55)
    for t, z in [(23, "-:2 A5:.5 D6:.5 E6:.5 A6:.5"), (39, "D6:.5 E6:.5 A6:.5 E6:.5 D6:.5 A5:.5 G5:.5 F#5:.5")]:
        s.melodija(zvoncic, z, t, 0.08, 0.4, 0.6, 0.25, jac=0.5)
    return s.zavrsi(1.4, 0.34, 0.75, 0.42, [(30, -12), (55, -1), (120, 0), (280, -3), (900, 0), (2800, 2), (6000, 1.5), (10000, 0), (16000, -14)], 0.15)


# ---------------------------------------------------------------- 4. noć i žičara: „Svjetla iznad užeta“


def noc() -> np.ndarray:
    s = Skladba(60, 20, 44)
    hod = [
        ("F1", "A3 C4 E4 G4"), ("A1", "G3 C4 E4 A4"), ("Bb1", "A3 C4 D4 F4"), ("C2", "Bb3 D4 F4 G4"),
        ("D2", "A3 C4 E4 F4"), ("A1", "G3 C4 E4 G4"), ("Bb1", "A3 C4 D4 F4"), ("C2", "Bb3 D4 E4 A4"),
        ("Bb1", "A3 C4 D4 F4"), ("A1", "G3 C4 E4 G4"), ("G1", "F3 A3 Bb3 D4"), ("F1", "A3 C4 E4 G4"),
        ("Bb1", "A3 C4 D4 F4"), ("A1", "G3 C#4 E4 G4"), ("D2", "F3 A3 C4 E4"), ("C2", "Bb3 D4 F4 A4"),
        ("F1", "A3 C4 E4 G4"), ("F1", "A3 Bb3 D4 F4"), ("F1", "A3 C4 E4 G4"), ("C2", "Bb3 D4 F4 G4"),
    ]
    for t, (bs, ak) in enumerate(hod):
        s.podloga(ak, t, 1, 0.55, 0.55)
        s.akord(el_klavir, ak, t, 0, 3.4, 0.26, 0.42, 0.45, 0.5, 0.045)
        ton = [midi(x) for x in ak.split()]
        if t % 2 == 1 or t >= 8:
            for p, k in [(1.5, 1), (2, 2), (2.5, 3), (3, 2)] if t % 4 != 3 else [(1.5, 3), (2.5, 1), (3.5, 2)]:
                s.nota(el_klavir(ton[k], round(1.2 * s.doba, 3), 0.3), s.poz(t, p, 0.01), 0.22, -0.3 + 0.2 * k, 0.55, 0.12)
        m = midi(bs) + (12 if midi(bs) < 32 else 0)
        s.nota(bas(m, round(2.8 * s.doba, 3), 0.5), s.poz(t, 0), 0.30, 0, 0.03)
        s.nota(bas(m, round(0.8 * s.doba, 3), 0.36), s.poz(t, 3), 0.26, 0, 0.03)
        if 4 <= t < 16:
            s.bubanj(t, 0, 0.20)
            s.bubanj(t, 2.5, 0.10)
            s.nota(dobos(t % 4), s.poz(t, 2, 0.006), 0.10, 0.1, 0.6)
            for i in range(8):
                s.nota(zvecka(i % 5), s.poz(t, i / 2, 0.004), 0.17 if i % 2 else 0.09, 0.4, 0.3)
    m1 = ("C5:1.5 E5:.5 G5:2 | -:1 E5:1 C5:2 | D5:1.5 F5:.5 A5:1 F5:1 | G5:3 -:1 | "
          "A5:1.5 G5:.5 E5:1 C5:1 | E5:1 G5:1 C5:2 | D5:1 F5:1 C6:1 A5:1 | G5:3 -:1")
    m2 = ("F5:1.5 A5:.5 C6:1 A5:1 | G5:2 E5:1 C5:1 | D5:1.5 F5:.5 Bb5:1 A5:1 | G5:1 E5:1 C5:2 | "
          "D5:1 F5:1 A5:1 C6:1 | C#5:1 E5:1 A5:1 G5:1 | F5:1.5 E5:.5 C5:1 E5:1 | D5:3 -:1")
    s.melodija(kalimba, m1, 0, 0.54, 0.12, 0.8, 0.30, jac=0.55)
    s.melodija(filc_klavir, m2, 8, 0.62, 0.08, 0.6, 0.16, jac=0.55)
    s.melodija(kalimba, "C5:1.5 E5:.5 G5:2 | -:1 F5:1 D5:2 | C5:1 E5:1 G5:1 C6:1 | A5:2 G5:1 -:1", 16, 0.56, 0.12, 0.8, 0.30, jac=0.52)
    for t, z in [(1, "-:2.5 G5:.5 C6:1"), (3, "-:2 D6:.5 A5:.5 F5:1"), (7, "-:1.5 A5:.5 E6:2"), (11, "-:2 G5:.5 C6:.5 E6:1"), (15, "-:1 F6:.5 D6:.5 A5:2"), (19, "-:2 D6:.5 C6:.5 G5:1")]:
        s.melodija(zvoncic, z, t, 0.10, 0.45, 1.0, 0.4, jac=0.42)
    return s.zavrsi(3.0, 0.62, 0.75, 0.15, [(30, -14), (55, -1), (150, 0), (300, -2.5), (900, 0), (2500, 4), (6000, 5), (10000, 2), (16000, -14)], 0.12)


# ---------------------------------------------------------------- medalja


def medalja() -> np.ndarray:
    """Kratka fraza u D-duru: uzlazni motiv naslovne skladbe i širok završni akord."""
    s = Skladba(112, 3, 55)
    s.melodija(el_klavir, "A4:.5 D5:.5 F#5:.5 A5:1 B5:.5 A5:1", 0, 0.42, 0.05, 0.4, jac=0.75)
    s.melodija(zvoncic, "-:1.5 A5:1 B5:.5 D6:1", 0, 0.16, 0.25, 0.6, jac=0.6)
    s.akord(filc_klavir, "D3 A3 D4", 0, 0, 1.5, 0.45, 0.6)
    s.akord(filc_klavir, "G2 D3 B3 F#4", 0, 1.5, 1.5, 0.45, 0.6)
    s.akord(filc_klavir, "D2 A2 F#3 A3 E4", 0, 3, 3, 0.5, 0.7, razmak=0.015)
    s.akord(el_klavir, "D4 F#4 A4 E5", 0, 3, 3, 0.2, 0.6, razmak=0.02)
    s.nota(bas(midi("D2"), 1.4, 0.6), s.poz(0, 3), 0.3)
    x = s.zavrsi(1.3, 0.4, 0.75, 0.0, [(30, -14), (60, 0), (300, -2), (2500, 4), (6000, 5), (12000, 0), (16000, -14)], 0.16)
    n = int(4.2 * SR)
    x = x[:n].copy()
    x[-int(1.2 * SR):] *= (np.linspace(1, 0, int(1.2 * SR)) ** 1.6)[:, None]
    return x


# naziv: (izrada, naslov, namjena)
GLAZBA = {
    "glazba-izbornik": (izbornik, "Jutro u dolini", "Izbornik; 72 otkucaja, D-dur"),
    "glazba-voznja": (slobodno, "Bijeli rub", "Slobodna vožnja; 96 otkucaja, G-dur"),
    "glazba-utrka": (utrka, "Na rub", "Utrke; 126 otkucaja, e-mol"),
    "glazba-noc": (noc, "Svjetla iznad užeta", "Noć i vožnja žičarom; 60 otkucaja, F-dur"),
}
