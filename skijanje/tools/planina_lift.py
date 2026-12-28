"""Liftovi: raspored stupova, visina i progib užeta, zatvorena petlja."""
import numpy as np


def _towers(sp, ground, blocked, D):
    lo, best, hi = sp['spans']
    first, last = sp['flat'] + (12 if sp['kind'] != 'tbar' else 14), D - sp['flat'] - (12 if sp['kind'] != 'tbar' else 14)
    a = np.arange(first, last + 0.1, 3.0)
    g = ground(a)
    ga = lambda q: np.interp(q, a, g)
    convex = np.clip((g - (ga(a - best / 2) + ga(a + best / 2)) / 2) / 8, -1, 1)
    own = 4000.0 * blocked(a) - 0.25 * convex
    cost = np.full(len(a), np.inf)
    prev = np.full(len(a), -1)
    cost[a <= first + 24] = own[a <= first + 24]
    for i in range(len(a)):
        j = np.nonzero((a[i] - a >= lo) & (a[i] - a <= hi))[0]
        if len(j):
            c = cost[j] + ((a[i] - a[j]) / best - 1) ** 2 * 3
            k = np.argmin(c)
            if c[k] + own[i] < cost[i]:
                cost[i], prev[i] = c[k] + own[i], j[k]
    cost[a < last - 24] = np.inf
    i = int(np.argmin(cost))
    out = []
    while i >= 0:
        out.append(a[i])
        i = prev[i]
    return np.array(out[::-1])


def build(sp, h, blocked):
    """h(x, z): visina snijega; blocked(x, z): 1 gdje stup ne smije stajati."""
    A, B = np.array(sp['a'], float), np.array(sp['b'], float)
    D = float(np.hypot(*(B - A)))
    u = (B - A) / D
    r = np.array([-u[1], u[0]])
    R, side = sp['R'], sp.get('side', 1)
    P = lambda a, lat: (A[0] + u[0] * a + r[0] * lat, A[1] + u[1] * a + r[1] * lat)
    # Teren pod oba užeta: mjerodavna je viša strana.
    ground = lambda a: np.maximum(h(*P(a, R)), h(*P(a, -R)))
    ta = _towers(sp, lambda a: h(*P(a, 0)), lambda a: np.maximum(blocked(*P(a, 0)), 0), D)
    off = D - sp['off']
    y0 = float(h(*P(sp['board'], side * R))) + sp['rope']
    y1 = float(h(*P(off, side * R))) + sp['rope']
    ty = h(*P(ta, 0))
    hh = np.full(len(ta), sp['hmin'], float)
    sup = np.concatenate([[0, sp['flat']], ta, [D - sp['flat'], D]])
    fine = np.arange(sp['flat'], D - sp['flat'] + 0.01, 2.0)

    def rope(a):
        y = np.concatenate([[y0, y0], ty + hh, [y1, y1]])
        i = np.clip(np.searchsorted(sup, a, side='right') - 1, 0, len(sup) - 2)
        L = sup[i + 1] - sup[i]
        t = (a - sup[i]) / L
        sag = np.where((i == 0) | (i == len(sup) - 2), 0, L * L / (8 * sp['c']))
        return y[i] * (1 - t) + y[i + 1] * t - 4 * sag * t * (1 - t)

    if sp['kind'] != 'tbar':
        for _ in range(400):
            lack = sp['clear'] - (rope(fine) - ground(fine))
            lack[(fine < sp['flat'] + 34) | (fine > D - sp['flat'] - 34)] = 0
            i = int(np.argmax(lack))
            moved = False
            if lack[i] > 0.02:
                k = int(np.argmin(np.abs(ta - fine[i])))
                if hh[k] < sp['cap']:
                    hh[k] += max(0.1, lack[i] * 0.6)
                    moved = True
            y = np.concatenate([[y0], ty + hh, [y1]])
            x = np.concatenate([[sp['flat']], ta, [D - sp['flat']]])
            sl = np.diff(y) / np.diff(x)
            up = np.diff(sl)  # + znači da bi uže podiglo stup
            k = int(np.argmax(up - 0.05))
            if up[k] > 0.05 and hh[k] < sp['cap']:
                hh[k] += 0.25
                moved = True
            if not moved:
                break
    # Petlja: ukrcaj -> gore -> gornji kotač -> dolje -> donji kotač -> ukrcaj.
    def samples(a0, a1):
        n = max(1, int(np.ceil((a1 - a0) / 2.7)))
        q = np.unique(np.concatenate([np.linspace(a0, a1, n + 1), sup[(sup > a0) & (sup < a1)]]))
        return q[np.concatenate([[True], np.diff(q) > 0.4])]

    pts = []
    up_a = samples(sp['board'], D)
    if off not in up_a:
        up_a = np.unique(np.append(up_a[np.abs(up_a - off) > 0.5], off))
    for a in up_a:
        pts.append((*P(a, side * R), float(rope(a))))
    n = int(np.ceil(np.pi * R / 0.7))
    for k in range(1, n):
        th = np.pi * k / n
        pts.append((*P(D + R * np.sin(th), side * R * np.cos(th)), y1))
    for a in samples(0, D)[::-1]:
        pts.append((*P(a, -side * R), float(rope(a))))
    for k in range(1, n):
        th = np.pi * k / n
        pts.append((*P(-R * np.sin(th), -side * R * np.cos(th)), y0))
    pts += [(*P(a, side * R), y0) for a in np.linspace(0, sp['board'], int(np.ceil(sp['board'] / 2.5)) + 1)[:-1]]
    pts = np.array(pts)[:, [0, 2, 1]]
    seg = np.linalg.norm(np.diff(np.vstack([pts, pts[:1]]), axis=0), axis=1)
    cum = np.concatenate([[0], np.cumsum(seg)])
    unload = float(cum[int(np.argmin(np.abs(up_a - off)))])
    total = float(cum[-1])
    head = float(np.arctan2(-u[0], -u[1]))
    pose = lambda a, lat, hd: dict(x=P(a, lat)[0], y=float(h(*P(a, lat))), z=P(a, lat)[1], heading=float(hd))
    ex = {'gondola': (D - 1.8, 13.0), 'chair': (D - 1, R + 7), 'tbar': (D - 3, R + 6)}[sp['kind']]
    down = sp['exitHeading']
    qa, ql, qh = sp.get('queue', (-10.0, R, 0.0))
    clear = rope(fine) - ground(fine)
    mid = (fine > sp['flat'] + 34) & (fine < D - sp['flat'] - 34)
    data = dict(id=sp['id'], kind=sp['kind'], name=dict(hr=sp['hr'], en=sp['en']), loop=pts, unloadAt=unload, loopLength=total,
                lineSpeed=sp['line'], stationSpeed=sp['station'], spacing=total / round(total / sp['spacing']), seats=sp['seats'],
                bullwheelRadius=R,
                towers=[dict(x=P(a, 0)[0], y=float(y), z=P(a, 0)[1], height=float(q), heading=head) for a, y, q in zip(ta, ty, hh)],
                bottomStation=pose(1.0, 0, head), topStation=pose(D - 1.0, 0, head),
                queue=pose(qa, side * ql, head + qh), board=pose(sp['board'], side * R, head),
                exit=pose(ex[0], side * ex[1], down))
    info = dict(D=D, drop=y1 - y0, towers=len(ta), hmin=hh.min(), hmax=hh.max(), spans=(np.diff(ta).min(), np.diff(ta).max()),
                clear=clear[mid].min(), length=unload)
    return data, info
