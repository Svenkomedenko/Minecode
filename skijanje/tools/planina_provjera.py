"""Provjera gotove planine: nagibi, uzbrdice, vrata, uže, drveće i početna mjesta."""
import numpy as np
from scipy.ndimage import gaussian_filter1d
from planina_format import HALF, bilinear


def run(d, snow, sdf, lines, pistes, trees, rocks, infos, rock):
    bad = []

    def need(ok, msg):
        if not ok:
            bad.append(msg)

    print('\nSTAZE')
    for p, q in zip(pistes, d['pistes']):
        y = snow.h(p.x, p.z)
        g = np.degrees(np.arctan(-np.gradient(y, p.s)))
        up = g < 0
        longest = run_len = 0
        for v in up:
            run_len = run_len + 1 if v else 0
            longest = max(longest, run_len)
        # Bočni nagib na rubovima i visina ruba iznad staze.
        e = 0.42 * p.w
        xl, zl = p.point(p.s, -e)
        xr, zr = p.point(p.s, e)
        cross = np.degrees(np.arctan(np.abs(snow.h(xl, zl) - snow.h(xr, zr)) / (2 * e)))
        lump = 0.0
        for f in (-0.45, -0.25, 0.25, 0.45):
            a, b = p.point(p.s, f * p.w)
            yy = snow.h(a, b)
            gg = np.degrees(np.arctan(-np.gradient(gaussian_filter1d(yy, 1), p.s)))
            lump = max(lump, -gg[8:-8].min())
        print(f"  {p.spec['hr']:16s} {q['color']:5s} {q['length']} m, pad {q['drop']} m, prosjek {q['avgSlope']}, najviše {q['maxSlope']}, najmanje {g[6:-3].min():.1f} st.;"
              f" uzbrdo najdulje {longest * 3} m; bočni nagib do {cross.max():.1f}; širina {p.w.min():.0f}-{p.w.max():.0f} m; uzbrdo uz rub {max(0, lump):.1f} st.")
        need(longest * 3 <= 9 and g.min() > -3, f'{p.id}: uzbrdica')
        n = np.hypot(*snow.grad(p.x, p.z))
        need(np.degrees(np.arctan(n.max())) < 42, f'{p.id}: prestrmo')
        need(bilinear(sdf, p.x, p.z).min() > 5, f'{p.id}: os nije na stazi')
        need(bilinear(rock, p.x, p.z).max() < 0.02, f'{p.id}: stijena na stazi')
    print('LIFTOVI')
    for l, i in zip(d['lifts'], infos):
        L = np.array(l['loop'])
        seg = np.linalg.norm(np.diff(np.vstack([L, L[:1]]), axis=0), axis=1)
        k = l['loopLength'] / l['spacing']
        print(f"  {l['name']['hr']:20s} uspon {l['unloadAt']:.0f} m, visinski {i['drop']:.0f} m, petlja {l['loopLength']:.1f} m = {k:.3f} x {l['spacing']:.2f}; stupova {i['towers']}"
              f" ({i['hmin']:.1f}-{i['hmax']:.1f} m), rasponi {i['spans'][0]:.0f}-{i['spans'][1]:.0f} m, najmanji razmak užeta do snijega {i['clear']:.1f} m; {len(L)} točaka; vožnja {l['unloadAt'] / l['lineSpeed'] / 60:.1f} min")
        need(abs(k - round(k)) < 1e-6 and abs(seg.sum() - l['loopLength']) < 0.01, f"{l['id']}: petlja")
        need(seg.max() <= 3.6, f"{l['id']}: prerijetka petlja")
        lim = 2.6 if l['kind'] == 'tbar' else 7.3
        need(i['clear'] > lim, f"{l['id']}: prenisko uže ({i['clear']:.1f})")
        for t in l['towers']:
            e = bilinear(lines, t['x'], t['z'])
            need(e < -1.5 or l['kind'] == 'tbar', f"{l['id']}: stup na stazi {t['x']:.0f},{t['z']:.0f}")
        for name in ('queue', 'board', 'exit'):
            q = l[name]
            gx, gz = snow.grad(q['x'], q['z'])
            sl = np.degrees(np.arctan(np.hypot(gx, gz)))
            fall = np.degrees(np.arctan(-(gx * -np.sin(q['heading']) + gz * -np.cos(q['heading']))))
            print(f"      {name:6s} y {q['y']:.1f}, nagib {sl:.1f} st. (u smjeru {fall:.1f}), sdf {bilinear(sdf, q['x'], q['z']):.1f}")
            need(sl < 12, f"{l['id']}: {name} prestrm")
    print('UTRKE')
    for r in d['races']:
        P = np.array([(r['start']['x'], r['start']['z'])] + [(g['x'], g['z']) for g in r['gates']] + [(r['finish']['x'], r['finish']['z'])])
        gap = np.hypot(*np.diff(P[1:-1], axis=0).T)
        m = []
        for g in r['gates']:
            rx, rz = np.cos(g['heading']), -np.sin(g['heading'])
            for q in (-0.5, 0.5):
                m.append(float(bilinear(sdf, g['x'] + rx * g['width'] * q, g['z'] + rz * g['width'] * q)))
        print(f"  {r['name']['hr']:30s} {len(r['gates'])} vrata, {np.hypot(*np.diff(P, axis=0).T).sum():.0f} m, pad {r['start']['y'] - r['finish']['y']:.0f} m,"
              f" razmak {gap.min():.1f}-{gap.max():.1f} m, najmanje do ruba {min(m):.1f} m, zlato {r['medals']['gold']} s")
        need(min(m) > 1.5, f"{r['id']}: vrata uz rub")
        # Izletna zona: 80 m iza cilja mora biti na uređenom.
        x, z = r['finish']['x'], r['finish']['z']
        fx, fz = -np.sin(r['finish']['heading']), -np.cos(r['finish']['heading'])
        out = [float(bilinear(sdf, x + fx * q, z + fz * q)) for q in range(0, 81, 5)]
        need(min(out) > 3, f"{r['id']}: izletna zona {min(out):.1f}")
    print('RASTINJE I PREDMETI')
    for name, a, lim in (('stabla', trees, 3.0), ('stijene', rocks, 6.0)):
        x, z = a['x'] / 65535 * 3072 - HALF, a['z'] / 65535 * 3072 - HALF
        e = bilinear(sdf, x, z)
        print(f"  {name}: {len(a)}, vrste {np.bincount(a['k']).tolist()}, najbliže stazi {-e.max():.1f} m")
        need(e.max() < -lim, f'{name} na stazi')
    kinds = {}
    for p in d['props']:
        kinds[p['kind']] = kinds.get(p['kind'], 0) + 1
        i = bilinear(sdf, p['x'], p['z'])
        if p['kind'] in ('pisteMarker', 'floodlight', 'snowGun', 'hut', 'restaurant', 'startHouse', 'groomer'):
            need(i < 0.2 or p['kind'] in ('groomer', 'startHouse') and i < 3, f"{p['kind']} na stazi ({p['x']:.0f}, {p['z']:.0f}) {i:.1f}")
        need(abs(p['y'] - snow.h(p['x'], p['z'])) < 3.2, f"{p['kind']} odskače od terena ({p['x']:.0f}, {p['z']:.0f}) {p['y'] - snow.h(p['x'], p['z']):.1f}")
    print('  ' + ', '.join(f'{k} {v}' for k, v in sorted(kinds.items())))
    print(f"  mreže: A {sum(n['kind'] == 'A' for n in d['nets'])}, B {sum(n['kind'] == 'B' for n in d['nets'])}")
    for s in d['spawns']:
        gx, gz = snow.grad(s['x'], s['z'])
        fall = np.degrees(np.arctan(-(gx * -np.sin(s['heading']) + gz * -np.cos(s['heading']))))
        print(f"  početak {s['id']:9s} ({s['x']:.0f}, {s['z']:.0f}) nagib niz smjer {fall:.1f} st.")
        need(fall > 2, f"početak {s['id']}: preblago")
        need(bilinear(sdf, s['x'], s['z']) > 3, f"početak {s['id']}: izvan staze")
    print('\nPROVJERA: ' + ('sve u redu' if not bad else f'{len(bad)} primjedbi'))
    for b in bad[:40]:
        print('  ! ' + b)
    return not bad
