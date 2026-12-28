#!/usr/bin/env python3
"""Izrađuje pisma i referentne vrijednosti miksa za VR sučelje iz izvora preglednika.

Pisma: promjenjiva Sofia Sans svodi se na stalne debljine i spaja s hrvatskim slovima, jer Godot ne bira pismo
prema rasponu znakova. Slike (natpis, planina, ikone) izrađuje izrada.mjs, koji ova skripta poziva na kraju.
"""
import pathlib, subprocess, tempfile
from fontTools import merge, subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = pathlib.Path(__file__).resolve().parents[3]
SRC, OUT = ROOT / 'web/src/ui/fonts', ROOT / 'vr/ui'
FONTS = {'uska': ('sofia-uska', 780), 'tekst': ('sofia', 520), 'tekst-jaka': ('sofia', 680)}


def build(name: str, family: str, weight: int) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        parts = []
        for i, piece in enumerate(('lat', 'hr')):
            font = instantiateVariableFont(TTFont(SRC / f'{family}-{piece}.woff2'), {'wght': weight})
            for tag in ('STAT', 'GDEF', 'MVAR'):
                if tag in font:
                    del font[tag]
            font.flavor = None
            path = f'{tmp}/{i}.ttf'
            font.save(path)
            parts.append(path)
        merged = merge.Merger().merge(parts)
        merged.save(OUT / f'sofia-{name}.ttf')


for key, (family, weight) in FONTS.items():
    build(key, family, weight)
(OUT / 'OFL.txt').write_text((SRC / 'OFL.txt').read_text())
subprocess.run(['/opt/node24/bin/node', '--experimental-transform-types', '--no-warnings', str(pathlib.Path(__file__).with_suffix('.mjs'))], check=True)


def piste_map() -> None:
    """Podloga karte: slojnice na 25 m, šuma i stijene, iz istih mreža koje koristi teren."""
    import json
    import numpy as np
    from PIL import Image

    data = ROOT / 'vr/podaci'
    n = 1025
    heights = np.fromfile(data / 'visine.bin', '<f4')[: n * n].reshape(n, n)
    masks = np.fromfile(data / 'maske.bin', np.uint8)[: 4 * n * n].reshape(4, n, n) / 255.0
    size = json.loads((data / 'planina.json').read_text())['size']
    x0, z0, x1, z1 = MAP
    width, height = 880, round(880 * (z1 - z0) / (x1 - x0))
    gx = ((np.linspace(x0, x1, width) + size / 2) / size * (n - 1))[None, :].repeat(height, 0)
    gz = ((np.linspace(z0, z1, height) + size / 2) / size * (n - 1))[:, None].repeat(width, 1)

    def sample(grid: np.ndarray) -> np.ndarray:
        i, j = np.clip(gx.astype(int), 0, n - 2), np.clip(gz.astype(int), 0, n - 2)
        u, v = gx - i, gz - j
        return (grid[j, i] * (1 - u) + grid[j, i + 1] * u) * (1 - v) + (grid[j + 1, i] * (1 - u) + grid[j + 1, i + 1] * u) * v

    h = sample(heights)
    dz, dx = np.gradient(h)
    slope = np.hypot(dx, dz) + 1e-4
    image = np.ones((height, width, 3)) * np.array([1.0, 1.0, 1.0])

    def blend(alpha: np.ndarray, colour: tuple[int, int, int]) -> None:
        image[:] = image * (1 - alpha[..., None]) + np.array(colour) / 255 * alpha[..., None]

    blend(np.clip(sample(masks[3]) * 1.4 - 0.2, 0, 1) * 0.75, (214, 228, 226))
    blend(np.clip(sample(masks[2]) * 1.4 - 0.2, 0, 1) * 0.8, (205, 212, 221))
    for step, line, alpha in ((25, 0.55, 0.55), (100, 0.9, 0.8)):
        distance = np.abs((h + step / 2) % step - step / 2) / slope
        blend(np.clip(line + 0.5 - distance, 0, 1) * alpha, (170, 190, 207))
    Image.fromarray((image * 255).round().astype(np.uint8)).save(OUT / 'karta.jpg', quality=88)


MAP = (-1115, -1250, 485, 1050)
piste_map()
