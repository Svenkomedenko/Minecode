#!/usr/bin/env python3
"""Izrađuje sve zvukove i glazbu igre od nule i zapisuje ih u shared/zvuk.

    python3 tools/zvuk/izradi.py               sve
    python3 tools/zvuk/izradi.py klizanje pad  samo navedeno (popis se dopunjuje)

Potrebno: numpy, scipy, ffmpeg s libvorbis i libmp3lame. Rezultat je određen sjemenom izvedenim iz naziva datoteke.
"""

import json
import subprocess
import sys
import zlib
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))

from efekti import JEDNOKRATNI, PETLJE  # noqa: E402
from glazba import GLAZBA, medalja  # noqa: E402
from mjerenje import glasnoca, pravi_vrh  # noqa: E402
from sinteza import SR, db, eq, ogranici, rub  # noqa: E402

IZLAZ = Path(__file__).resolve().parents[2] / "shared" / "zvuk"
PRICUVA = IZLAZ / "pricuva"
OPIS = IZLAZ / "zvukovi.json"

# MP3 dodaje tišinu na rubovima; petlja je zato na obje strane produljena vlastitim nastavkom, a svira se samo sredina.
RUB_PRICUVE = 0.1
GLASNOCA_PETLJE = -22.0
GLASNOCA_GLAZBE = -18.0


def ffmpeg(x: np.ndarray, izlaz: Path, *opcije: str) -> None:
    kan = 1 if x.ndim == 1 else 2
    subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", str(kan), "-i", "-",
         "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", *opcije, str(izlaz)],
        input=x.astype("<f4").tobytes(), check=True)


def zapisi(naziv: str, x: np.ndarray, petlja: bool, kakvoca: float, granica: int, mp3: str) -> None:
    # serial_offset drži redni broj Ogg toka stalnim, inače se datoteka mijenja pri svakoj izradi.
    ffmpeg(x, IZLAZ / f"{naziv}.ogg", "-c:a", "libvorbis", "-q:a", str(kakvoca), "-cutoff", str(granica), "-serial_offset", "1")
    if petlja:
        r = int(RUB_PRICUVE * SR)
        x = np.concatenate([x[-r:], x, x[:r]])
    ffmpeg(x, PRICUVA / f"{naziv}.mp3", "-c:a", "libmp3lame", "-b:a", mp3, "-compression_level", "0")


def pojacaj_na(x: np.ndarray, cilj: float, vrh: float) -> np.ndarray:
    for _ in range(3):
        x = x * db(cilj - glasnoca(x))
        x = ogranici(x, db(vrh))
    return x


def zapisi_popis(zvukovi: dict[str, dict[str, object]]) -> None:
    naslovi = {"petlja": "Petlje", "jednokratno": "Jednokratni zvukovi", "glazba": "Glazba"}
    red = [
        "# Popis zvukova i glazbe",
        "",
        "Nastaje naredbom `python3 tools/zvuk/izradi.py`; ne uređivati ručno. Sve je sintetizirano u kodu, bez uzoraka i tuđih snimaka.",
        "",
        "- `*.ogg` (Ogg Vorbis, 48 kHz) koriste obje igre. Godot: petlje i glazbu uvesti s `loop = true`; duljina datoteke točno je jedna petlja.",
        "- `pricuva/*.mp3` učitava samo preglednik koji ne zna Vorbis (Safari prije 18.4). Godot mapu preskače zbog datoteke `.gdignore`.",
        f"  Petlje su ondje s obje strane produljene za {RUB_PRICUVE} s vlastitoga nastavka pa se svira samo sredina.",
        "- `zvukovi.json`: isti podaci za program. Jačina je predložena osnovna vrijednost, a množi se vrijednošću iz miksa (`web/src/audio/mix.ts`).",
        f"  Petlje su snimljene na {GLASNOCA_PETLJE:.0f} LUFS i u pregledniku se zajednički pojačavaju 2,5 puta (+8 dB); glazba je na {GLASNOCA_GLAZBE:.0f} LUFS i pojačava se 1,6 puta.",
        "- Provjera: `python3 tools/zvuk/provjera.py` (trajanje, glasnoća, pravi vrh, šav petlje, boja).",
    ]
    for vrsta, naslov in naslovi.items():
        red += ["", f"## {naslov}", "", "| Datoteka | Namjena | Trajanje | Kanali | Petlja | Jačina |", "|---|---|---:|---:|---|---:|"]
        for k, z in zvukovi.items():
            if z["vrsta"] == vrsta:
                broj = f"{z['trajanje']:.2f}".replace(".", ",")
                red.append(f"| `{k}.ogg` | {z['opis']} | {broj} s | {z['kanala']} | {'ne' if vrsta == 'jednokratno' else 'da'} | {str(z['jacina']).replace('.', ',')} |")
    (IZLAZ / "POPIS.md").write_text("\n".join(red) + "\n")


def main() -> None:
    PRICUVA.mkdir(parents=True, exist_ok=True)
    (PRICUVA / ".gdignore").touch()
    trazeno = set(sys.argv[1:])
    sve = [*PETLJE, *JEDNOKRATNI, "medalja", *GLAZBA]
    if nepoznato := trazeno - set(sve):
        sys.exit(f"Nepoznato: {', '.join(sorted(nepoznato))}")
    popis: dict[str, dict[str, object]] = json.loads(OPIS.read_text())["zvukovi"] if trazeno and OPIS.exists() else {}
    for naziv in sve:
        if trazeno and naziv not in trazeno:
            continue
        rng = np.random.default_rng(zlib.crc32(naziv.encode()))
        if naziv in PETLJE:
            izrada, q, granica, jacina, opis = PETLJE[naziv]
            x = pojacaj_na(eq(izrada(rng), [(25, -30), (45, 0), (24000, 0)]), GLASNOCA_PETLJE, -4)
            vrsta, mp3 = "petlja", "48k" if x.ndim == 1 else "56k"
        elif naziv in GLAZBA:
            izrada, naslov, namjena = GLAZBA[naziv]
            x = pojacaj_na(izrada(), GLASNOCA_GLAZBE, -2.6)
            q, granica, jacina, opis, vrsta, mp3 = 0.0, 15000, 0.9, f"„{naslov}“. {namjena}", "glazba", "56k"
        else:
            granica = 15000
            if naziv == "medalja":
                x, q, jacina, opis = medalja(), 1.0, 0.5, "Kratka fraza uz osvojenu medalju"
            else:
                izrada, q, jacina, opis = JEDNOKRATNI[naziv]
                x = izrada(rng)
            x = rub(x)
            x = x / np.max(np.abs(x)) * db(-3)
            vrsta, mp3 = "jednokratno", "48k" if x.ndim == 1 else "64k"
        zapisi(naziv, x, vrsta != "jednokratno", q, granica, mp3)
        popis[naziv] = {"vrsta": vrsta, "trajanje": round(x.shape[0] / SR, 6), "kanala": x.ndim, "jacina": jacina, "opis": opis}
        kb = (IZLAZ / f"{naziv}.ogg").stat().st_size / 1024
        print(f"{naziv:18s} {x.shape[0] / SR:6.2f} s {kb:7.1f} KB  {glasnoca(x):6.1f} LUFS  vrh {pravi_vrh(x):5.1f} dBTP", flush=True)
    uredno = {k: popis[k] for k in sve if k in popis}
    OPIS.write_text(json.dumps({"uzorkovanje": SR, "rubPricuve": RUB_PRICUVE, "zvukovi": uredno}, ensure_ascii=False, indent=1) + "\n")
    zapisi_popis(uredno)


if __name__ == "__main__":
    main()
