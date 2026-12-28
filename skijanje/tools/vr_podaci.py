#!/usr/bin/env python3
"""Pretvara `shared/` u oblik koji VR igra (Godot) čita bez računanja: `vr/podaci/`.

    python3 tools/vr_podaci.py              sve
    python3 tools/vr_podaci.py --jezgra     samo podaci za visinu, podlogu, prepreke i staze

Slike za prikaz (normale, sjene, raslinje za MultiMesh) stvara `tools/vr_teksture.py`: ako postoji, poziva se
`izradi(p: Planina, out: Path)`, a `Planina` mu daje već raspakirane mreže.
"""
import argparse
import gzip
import importlib.util
import json
import math
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from planina_format import Spline  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SHARED = ROOT / 'shared'
OUT = ROOT / 'vr' / 'podaci'

OBSTACLE_CELL = 24
NET_CELL = 24
#: Najveći polumjer upita za mreže; jednak je `Mountain.NET_REACH` u GDScriptu.
NET_REACH = 6.0
PISTE_CELL = 48

# Iste tablice kao u web/src/world/obstacles.ts.
TREE_RADIUS = [0.42, 0.4, 0.32, 0.3, 0.25, 0.25, 0.32, 0.28]
TREE_HEIGHT = [13, 12, 11, 10, 4.5, 3.2, 11, 9]
ROCK_RADIUS = [0.45, 0.9, 1.8, 3.2]
_CHAIR = ([(0, -5, 0.8), (0, 5, 0.8)], 6)
_GONDOLA = ([(-6, -7, 1), (6, -7, 1), (-6, 0, 1), (6, 0, 1), (-6, 7, 1), (6, 7, 1)], 8)
_TBAR = ([(0, 0, 0.6)], 4)
PROPS = {
    'hut': ([(-2.2, 0, 3.4), (2.2, 0, 3.4)], 6),
    'restaurant': ([(-5.5, 0, 5.4), (0, 0, 5.4), (5.5, 0, 5.4), (-4, -8, 4), (4, -8, 4)], 9),
    'patrolHut': ([(0, 0, 2.8)], 4),
    'startHouse': ([(0, 0, 2.7)], 4),
    'groomer': ([(0, -2.2, 2.3), (0, 2.2, 2.3)], 3),
    'snowGun': ([(0, 0, 0.7)], 3),
    'floodlight': ([(0, 0, 0.25)], 12),
    'signBoard': ([(0, 0, 0.8)], 2.5),
    'bench': ([(0, 0, 0.9)], 1),
    'skiRack': ([(0, 0, 1.1)], 1.2),
    'summitCross': ([(0, 0, 0.7)], 6),
    'finishArch': ([(-6.3, 0, 0.35), (6.3, 0, 0.35)], 5),
    'fence': ([(-1, 0, 0.55), (0, 0, 0.55), (1, 0, 0.55)], 1.2),
    'liftBottomChair': _CHAIR, 'liftTopChair': _CHAIR,
    'liftBottomGondola': _GONDOLA, 'liftTopGondola': _GONDOLA,
    'liftBottomTbar': _TBAR, 'liftTopTbar': _TBAR,
}
HOUSE = ([(-4.5, 0, 5.6), (0, 0, 6), (4.5, 0, 5.6)], 12)


def unpredict(a: np.ndarray, n: int) -> np.ndarray:
    """Obrat predikcije; dvostruki zbroj uz prelijevanje širine tipa."""
    a = a.reshape(n, n)
    return np.cumsum(np.cumsum(a, axis=0, dtype=a.dtype), axis=1, dtype=a.dtype)


def raw(name: str) -> bytes:
    return gzip.decompress((SHARED / 'planina' / f'{name}.bin').read_bytes())


def items(name: str, size: float) -> np.ndarray:
    """Zapisi u stupce x, z, vrsta, mjerilo, zakret, nijansa."""
    r = np.frombuffer(raw(name), dtype=np.dtype([('x', '<u2'), ('z', '<u2'), ('k', 'u1'), ('s', 'u1'), ('a', 'u1'), ('t', 'u1')]))
    return np.stack([r['x'] / 65535 * size - size / 2, r['z'] / 65535 * size - size / 2, r['k'],
                     0.5 + r['s'] / 255 * 1.5, r['a'] / 256 * math.tau, r['t'] / 255], axis=1).astype(np.float32)


@dataclass
class Planina:
    data: dict
    #: Kontrolne točke B-splinea u metrima, [z, x], float32.
    heights: np.ndarray
    #: sdf, ice, rock, forest: [4, z, x], uint8.
    masks: np.ndarray
    #: Bočni pomak od osi staze u cm, int16.
    lateral: np.ndarray
    far: np.ndarray
    trees: np.ndarray
    rocks: np.ndarray

    @classmethod
    def ucitaj(cls) -> 'Planina':
        d = json.loads((SHARED / 'planina' / 'planina.json').read_text('utf8'))
        n, f = d['cells'] + 1, d['farCells'] + 1
        heights = (d['minHeight'] + unpredict(np.frombuffer(raw('visine'), '<u2'), n) * d['heightScale']).astype(np.float32)
        far = (d['farMinHeight'] + unpredict(np.frombuffer(raw('daljina'), '<u2'), f) * d['farHeightScale']).astype(np.float32)
        m = np.frombuffer(raw('maske'), np.uint8).reshape(4, n * n)
        return cls(d, heights, np.stack([unpredict(p, n) for p in m]), unpredict(np.frombuffer(raw('bocno'), '<i2'), n), far,
                   items('drvece', d['size']), items('stijene', d['size']))

    def teren(self, x: np.ndarray, z: np.ndarray) -> np.ndarray:
        """Visina snijega bez skakaonica: B-spline i grbe (kao `terrainHeight` u web/src/world)."""
        h = Spline(self.heights).h(x, z)
        for m in self.data['moguls']:
            dx, dz, c, s = x - m['x'], z - m['z'], math.cos(m['rot']), math.sin(m['rot'])
            u, v = dx * c - dz * s, dx * s + dz * c
            t = np.clip(2.5 * (1 - (u / m['rx']) ** 2 - (v / m['rz']) ** 2), 0, 1)
            w = math.tau / m['wavelength']
            h = h + m['amp'] * t * t * (3 - 2 * t) * np.sin(u * w) * np.sin(v * w)
        return h


def obstacles(p: Planina) -> np.ndarray:
    """Redak: x, y, z, polumjer, visina, vrsta (0 stablo, 1 stijena, 2 predmet, 3 stup)."""
    t, r = p.trees.astype(np.float64), p.rocks.astype(np.float64)
    tk, rk = t[:, 2].astype(int), r[:, 2].astype(int)
    rr = np.array(ROCK_RADIUS)[rk] * r[:, 3]
    parts = [
        np.stack([t[:, 0], p.teren(t[:, 0], t[:, 1]), t[:, 1], np.clip(np.array(TREE_RADIUS)[tk] * t[:, 3], 0.2, 0.45),
                  np.array(TREE_HEIGHT)[tk] * t[:, 3], np.zeros(len(t))], axis=1),
        np.stack([r[:, 0], p.teren(r[:, 0], r[:, 1]), r[:, 1], rr, rr * 0.9, np.ones(len(r))], axis=1),
    ]
    rest = []
    for q in p.data['props']:
        shape = PROPS.get(q['kind'])
        if not shape:
            continue
        if q['kind'] == 'hut' and str(q.get('tag', '')).startswith('house'):
            shape = HOUSE
        c, s, k = math.cos(q['heading']), math.sin(q['heading']), q['scale']
        for u, v, rad in shape[0]:
            rest.append((q['x'] + (u * c + v * s) * k, q['y'], q['z'] + (-u * s + v * c) * k, rad * k, shape[1] * k, 2))
    for lift in p.data['lifts']:
        for w in lift['towers']:
            rest.append((w['x'], w['y'], w['z'], 0.35 if lift['kind'] == 'tbar' else 0.7, w['height'], 3))
    return np.concatenate(parts + [np.array(rest, dtype=np.float64)])


def write_table(path: Path, head: list[int], *arrays: np.ndarray) -> None:
    """Zaglavlje od 4 int32, zatim ravna polja jedno za drugim; GDScript ih reže bez petlje."""
    assert len(head) == 4
    with path.open('wb') as f:
        f.write(np.array(head, '<i4').tobytes())
        for a in arrays:
            f.write(a.astype('<i4' if a.dtype.kind in 'iu' else '<f4').tobytes())


def grid(lists: list[list[int]]) -> tuple[np.ndarray, np.ndarray]:
    start = np.concatenate([[0], np.cumsum([len(q) for q in lists])]).astype(np.int32)
    return start, np.array([k for q in lists for k in q], np.int32)


def write_obstacles(p: Planina, out: Path) -> int:
    o = obstacles(p)
    cells = math.ceil(p.data['size'] / OBSTACLE_CELL)
    axis = np.clip(np.floor((o[:, [0, 2]] + p.data['size'] / 2) / OBSTACLE_CELL), 0, cells - 1).astype(int)
    cell = axis[:, 1] * cells + axis[:, 0]
    order = np.argsort(cell, kind='stable')
    start = np.searchsorted(cell[order], np.arange(cells * cells + 1)).astype(np.int32)
    write_table(out / 'prepreke.bin', [cells, OBSTACLE_CELL, len(o), 6], np.array([o[:, 3].max()]), start, o[order])
    return len(o)


def write_nets(p: Planina, out: Path) -> int:
    seg = np.array([(a[0], a[2], b[0], b[2]) for net in p.data['nets'] for a, b in zip(net['points'], net['points'][1:])], np.float64).reshape(-1, 4)
    size = p.data['size']
    cells = math.ceil(size / NET_CELL)
    c = (np.arange(cells) + 0.5) * NET_CELL - size / 2
    reach = NET_CELL * math.sqrt(0.5) + NET_REACH + 0.01
    ax, az, ex, ez = seg[:, 0], seg[:, 1], seg[:, 2] - seg[:, 0], seg[:, 3] - seg[:, 1]
    lists = []
    for z in c:
        for x in c:
            t = np.clip(((x - ax) * ex + (z - az) * ez) / np.maximum(1e-6, ex * ex + ez * ez), 0, 1)
            lists.append(np.nonzero(np.hypot(x - ax - t * ex, z - az - t * ez) < reach)[0].tolist())
    start, index = grid(lists)
    # Odsječci se umnažaju po ćelijama: upit čita jedan neprekinut raspon bez preskakanja po popisu.
    write_table(out / 'mreze.bin', [cells, NET_CELL, len(index), 4], start, seg[index])
    return len(seg)


def write_pistes(p: Planina, out: Path) -> int:
    """Dionice i popis kandidata po ćeliji od 48 m, kao u web/src/world/piste-index.ts."""
    rows = []
    for k, piste in enumerate(p.data['pistes']):
        q = np.array(piste['line'], np.float64)
        d = np.diff(q, axis=0)
        length = np.hypot(d[:, 0], d[:, 1])
        total = length.sum()
        at = np.concatenate([[0], np.cumsum(length)[:-1]])
        rows.append(np.column_stack([q[:-1], d, 1 / length ** 2, at / total, length / total, np.full(len(d), k)]))
    s = np.concatenate(rows)
    size = p.data['size']
    cells = math.ceil(size / PISTE_CELL)
    c = (np.arange(cells) + 0.5) * PISTE_CELL - size / 2
    lists = []
    for z in c:
        for x in c:
            t = np.clip(((x - s[:, 0]) * s[:, 3] + (z - s[:, 1]) * s[:, 4]) * s[:, 6], 0, 1)
            e = np.hypot(x - s[:, 0] - t * s[:, 3], z - s[:, 1] - t * s[:, 4]) - (s[:, 2] + t * s[:, 5]) / 2
            lists.append(np.nonzero(e <= e.min() + PISTE_CELL * math.sqrt(2) + 2)[0].tolist())
    start, index = grid(lists)
    write_table(out / 'staze.bin', [cells, PISTE_CELL, len(s), len(index)], start, index, s)
    return len(s)


def jezgra(p: Planina, out: Path) -> None:
    (out / 'visine.bin').write_bytes(p.heights.astype('<f4').tobytes())
    (out / 'maske.bin').write_bytes(p.masks.tobytes())
    (out / 'bocno.bin').write_bytes(p.lateral.astype('<i2').tobytes())
    print(f'prepreke {write_obstacles(p, out)}, odsječci mreža {write_nets(p, out)}, dionice staza {write_pistes(p, out)}')


def preslike(out: Path) -> None:
    """JSON bez razmaka; ostalo se preslikava samo ako postoji, jer zvuk i modele rade drugi alati."""
    for src in [SHARED / 'planina' / 'planina.json', *SHARED.glob('*.json')]:
        if src.name.startswith('provjera'):
            continue
        (out / src.name).write_text(json.dumps(json.loads(src.read_text('utf8')), ensure_ascii=False, separators=(',', ':')), 'utf8')
    for folder, patterns in (('modeli', ('*.glb',)), ('zvuk', ('*.ogg', '*.json'))):
        if not (SHARED / folder).is_dir():
            continue
        (out / folder).mkdir(exist_ok=True)
        for pattern in patterns:
            for src in (SHARED / folder).glob(pattern):
                shutil.copyfile(src, out / folder / src.name)


def putanje() -> None:
    """Trkaće putanje rješava isti GDScript kao u igri, da algoritam ne postoji dvaput."""
    godot = [str(ROOT / 'tools' / 'godot.sh'), '--path', str(ROOT / 'vr'), '--xr-mode', 'off']
    subprocess.run([*godot, '--import'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.run([*godot, '--script', 'res://scripts/race/bake_lines.gd'], check=True)


def main() -> None:
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('--jezgra', action='store_true')
    only_core = args.parse_args().jezgra
    OUT.mkdir(parents=True, exist_ok=True)
    p = Planina.ucitaj()
    jezgra(p, OUT)
    preslike(OUT)
    putanje()
    if not only_core and importlib.util.find_spec('vr_teksture'):
        importlib.import_module('vr_teksture').izradi(p, OUT)
    total = sum(f.stat().st_size for f in OUT.rglob('*') if f.is_file() and f.suffix != '.import')
    print(f'{OUT.relative_to(ROOT)}: {total / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
