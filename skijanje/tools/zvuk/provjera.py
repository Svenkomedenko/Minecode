#!/usr/bin/env python3
"""Provjerava gotove datoteke (nakon dekodiranja): trajanje, glasnoću, pravi vrh, šav petlje i boju zvuka.

    python3 tools/zvuk/provjera.py [--slike mapa]

Šav: energija visokih tonova u 3 ms oko spoja podijeljena s 99. percentilom iste mjere duž cijele petlje;
do 1 se spoj ne razlikuje od ostatka zvuka, a klik daje mnogo više.
Uz --slike crta spektrograme (vodoravno vrijeme, okomito 40 Hz – 20 kHz logaritamski). Izlazni kod 1 ako nešto ne valja.
"""

import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))

from mjerenje import glasnoca, pravi_vrh  # noqa: E402

SR = 48000
ZVUK = Path(__file__).resolve().parents[2] / "shared" / "zvuk"
POJASI = [(20, 120), (120, 400), (400, 1500), (1500, 4000), (4000, 9000), (9000, 20000)]


def dekodiraj(p: Path) -> np.ndarray:
    kan = int(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=channels", "-of", "csv=p=0", str(p)], capture_output=True, text=True, check=True).stdout.strip().strip(","))
    b = subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-f", "f32le", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(b, "<f4").astype(float)
    return x if kan == 1 else x.reshape(-1, kan)


def sav(x: np.ndarray) -> float:
    m = x if x.ndim == 1 else x[:, 0]
    d = np.diff(m, 2, prepend=m[-2:])
    d[0] = m[0] - 2 * m[-1] + m[-2]
    d[1] = m[1] - 2 * m[0] + m[-1]
    w = 144
    d = np.roll(d, w // 2)
    e = np.add.reduceat(d**2, np.arange(0, d.size - w, w))
    return float(e[0] / np.percentile(e, 99))


def boja(x: np.ndarray) -> list[float]:
    m = x if x.ndim == 1 else x.mean(1)
    s = np.abs(np.fft.rfft(m)) ** 2
    f = np.fft.rfftfreq(m.size, 1 / SR)
    u = s.sum() + 1e-20
    return [float(10 * np.log10(s[(f >= a) & (f < b)].sum() / u + 1e-9)) for a, b in POJASI]


def spektrogram(x: np.ndarray, sirina: int = 900, visina: int = 260) -> Image.Image:
    m = x if x.ndim == 1 else x.mean(1)
    nf = 4096 if m.size > SR else 1024
    m = np.concatenate([np.zeros(nf // 2), m, np.zeros(nf)])
    poc = np.linspace(0, m.size - nf - 1, sirina).astype(int)
    pr = np.hanning(nf)
    s = np.stack([np.abs(np.fft.rfft(m[p:p + nf] * pr)) for p in poc], 1) / nf * 4
    f = np.geomspace(40, 20000, visina)[::-1]
    red = np.clip(f / (SR / nf), 0, nf // 2 - 1)
    i = red.astype(int)
    v = s[i] * (1 - (red - i))[:, None] + s[i + 1] * (red - i)[:, None]
    g = np.clip((20 * np.log10(v + 1e-9) + 100) / 85, 0, 1)
    return Image.fromarray(np.stack([255 * g**0.8, 255 * g**1.6, 255 * (0.25 * np.sin(np.pi * g) + g**4 * 0.75)], 2).astype(np.uint8))


def main() -> None:
    slike = Path(sys.argv[sys.argv.index("--slike") + 1]) if "--slike" in sys.argv else None
    if slike:
        slike.mkdir(parents=True, exist_ok=True)
    opis = json.loads((ZVUK / "zvukovi.json").read_text())
    r = opis["rubPricuve"]
    lose = 0
    zbroj = {("ogg", "glazba"): 0, ("ogg", "ostalo"): 0, ("mp3", "glazba"): 0, ("mp3", "ostalo"): 0}
    print(f"{'naziv':17s} {'s':>7s} {'LUFS':>6s} {'dBTP':>6s} {'šav':>5s} {'mp3':>5s}  pojasi dB {POJASI}")
    for naziv, z in opis["zvukovi"].items():
        ogg, mp3 = ZVUK / f"{naziv}.ogg", ZVUK / "pricuva" / f"{naziv}.mp3"
        vrsta = "glazba" if z["vrsta"] == "glazba" else "ostalo"
        zbroj["ogg", vrsta] += ogg.stat().st_size
        zbroj["mp3", vrsta] += mp3.stat().st_size
        x, y = dekodiraj(ogg), dekodiraj(mp3)
        petlja = z["vrsta"] != "jednokratno"
        n = round(z["trajanje"] * SR)
        s1 = s2 = 0.0
        if petlja:
            s1 = sav(x)
            s2 = sav(y[int(r * SR):int(r * SR) + n])
        tp = pravi_vrh(x)
        # ffmpeg vrlo kratkim Vorbis datotekama odreže zadnjih 128 uzoraka (već stišani kraj); petlje moraju biti točne.
        ok = abs(x.shape[0] - n) <= (0 if petlja else 128) and tp < -1.5 and s1 < 2 and s2 < 2
        lose += not ok
        print(f"{naziv:17s} {x.shape[0] / SR:7.3f} {glasnoca(x):6.1f} {tp:6.1f} {s1:5.2f} {s2:5.2f}  " + " ".join(f"{b:6.1f}" for b in boja(x)) + ("" if ok else "  <-- NE VALJA"))
        if slike:
            spektrogram(x).save(slike / f"{naziv}.png")
    for k, v in zbroj.items():
        print(k[0], k[1], f"{v / 1024:.0f} KB")
    sys.exit(1 if lose else 0)


if __name__ == "__main__":
    main()
