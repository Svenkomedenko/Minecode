# /// script
# requires-python = ">=3.13"
# dependencies = ["numpy>=2", "scikit-image>=0.26", "fast-simplification>=0.2", "embreex>=4"]
# ///
"""Izrađuje sve modele, popis za igru (modeli.json) i popis za ljude (POPIS.md).

    uv run tools/modeli/izradi.py            sve skupine
    uv run tools/modeli/izradi.py zgrade     samo navedene skupine
"""
from __future__ import annotations

import gzip
import importlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / 'shared' / 'modeli'
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))

GROUPS = [('priroda', 'priroda', 'Drveće i stijene'), ('liftovi', 'liftovi', 'Žičare i postaje'), ('zgrade', 'zgrade', 'Zgrade'),
          ('oprema', 'oprema', 'Oprema i vrata'), ('skijas', 'skijas', 'Skijaš'), ('prvo_lice', 'prvo-lice', 'Prvo lice i VR')]


def main() -> None:
    only = sys.argv[1:]
    OUT.mkdir(parents=True, exist_ok=True)
    state = OUT / 'modeli.json'
    index = json.loads(state.read_text()) if state.exists() else {}
    stats = index.pop('_mjere', {})
    for module, file, _ in GROUPS:
        if (only and module not in only) or not (HERE / f'{module}.py').exists():
            continue
        path = OUT / f'{file}.glb'
        glb, refs = importlib.import_module(module).build(path)
        for k, v in refs.items():
            index.setdefault(k, {}).update(v) if isinstance(v, dict) else index.__setitem__(k, v)
        stats[file] = [{'name': s['name'], 'tris': s['tris'], 'lo': [round(float(x), 2) for x in s['lo']], 'hi': [round(float(x), 2) for x in s['hi']]} for s in glb.stats]
        print(f'{file}.glb  {path.stat().st_size // 1024} KB  (gzip {len(gzip.compress(path.read_bytes(), 9)) // 1024} KB)  {sum(s["tris"] for s in glb.stats)} trokuta')
    state.write_text(json.dumps({**index, '_mjere': stats}, ensure_ascii=False, separators=(',', ':')))
    rows = [(HERE / 'popis-uvod.md').read_text().rstrip(), '']
    total = 0
    for _, file, title in GROUPS:
        if file not in stats:
            continue
        size = (OUT / f'{file}.glb').stat().st_size
        total += size
        rows += [f'## {title}: `{file}.glb` ({size // 1024} KB)', '', '| Čvor | Mjere X x Y x Z (m) | Y od–do | Trokuta |', '|---|---|---|---|']
        for s in stats[file]:
            d = [b - a for a, b in zip(s['lo'], s['hi'])]
            rows.append(f"| `{s['name']}` | {d[0]:.2f} x {d[1]:.2f} x {d[2]:.2f} | {s['lo'][1]:.2f} – {s['hi'][1]:.2f} | {s['tris']} |")
        rows.append('')
    rows.append(f'Ukupno {total // 1024} KB.')
    (OUT / 'POPIS.md').write_text('\n'.join(rows) + '\n')


if __name__ == '__main__':
    main()
