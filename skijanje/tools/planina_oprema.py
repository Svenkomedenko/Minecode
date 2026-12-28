"""Sve što stoji na planini: utrke, skakaonice, grbe, zgrade, oznake, mreže, šuma i stijene. Visine su uvijek iz konačnog terena."""
import numpy as np
from numba import njit
from scipy.ndimage import distance_transform_edt, gaussian_filter
from planina_format import CELL, HALF, N, bilinear
from planina_teren import fbm, smoothstep

SEED = 20260127
# Zaravni za zgrade izvan staza (x, z, polumjer)
PADS = [(-62, -222, 17), (-642, -566, 10), (-838, -292, 10), (-752, 288, 10), (300, 300, 9)]
KICKERS = [dict(piste='smrekova', s=1085, lat=14.5, height=0.6, length=8, width=5, gap=4, down=15, mound=1.2),
           dict(piste='smrekova', s=1150, lat=15.0, height=1.1, length=10, width=5.5, gap=5, down=18, mound=2.0),
           dict(piste='smrekova', s=1222, lat=14.5, height=1.6, length=12, width=6, gap=7, down=22, mound=2.8)]
FOOT = dict(hut=6, restaurant=12, patrolHut=4, startHouse=4, groomer=5, snowGun=1.2, floodlight=0.6, pisteMarker=0.3, signBoard=1, bench=1.2,
            skiRack=1.5, summitCross=1.5, finishArch=0, fence=1.6, hayMat=1.2, liftBottomChair=7, liftTopChair=7, liftBottomGondola=11,
            liftTopGondola=11, liftBottomTbar=3.5, liftTopTbar=3.5)
# Bez zadanih `medals` vremena su gruba procjena iz srednje brzine `speed`.
RACES = [
    dict(id='slalom', kind='slalom', hr='Slalom na Smrekovoj', en='Spruce Run Slalom', piste='smrekova', s0=1452, n=50, gap=9.6, inner=0.9, width=4.8,
         speed=11.2, run=18, out=30),
    dict(id='veleslalom', kind='giant', hr='Veleslalom na Orlovu grebenu', en='Eagle Ridge Giant Slalom', piste='orlov', s0=95, n=40, gap=26.5, inner=2.6,
         width=6.5, speed=16.5, run=30, out=34),
    dict(id='spust', kind='downhill', hr='Spust Bijeli rub', en='White Edge Downhill', piste='orlov', s0=20, n=31, gap=54.0, inner=0, width=11.0,
         speed=23.5, run=55, out=50),
]


@njit(cache=True)
def _darts(px, pz, prob, gap, u):
    """Slučajno bacanje točaka uz razmak koji ovisi o mjestu."""
    G = 6.0
    n = int(3072 / G) + 1
    head = np.full((n, n), -1)
    nxt = np.full(len(px), -1)
    keep = np.zeros(len(px), np.bool_)
    for k in range(len(px)):
        if u[k] > prob[k]:
            continue
        i, j = int((px[k] + 1536) / G), int((pz[k] + 1536) / G)
        ok = True
        for b in range(max(0, j - 1), min(n, j + 2)):
            for a in range(max(0, i - 1), min(n, i + 2)):
                q = head[b, a]
                while q >= 0 and ok:
                    if (px[q] - px[k]) ** 2 + (pz[q] - pz[k]) ** 2 < min(gap[q], gap[k]) ** 2:
                        ok = False
                    q = nxt[q]
        if ok:
            keep[k] = True
            nxt[k] = head[j, i]
            head[j, i] = k
    return keep


class Context:
    def __init__(self, snow, sdf, own, rock, slope, dist, pistes, lifts, X, Z):
        self.snow, self.sdf, self.own, self.rock, self.slope, self.dist = snow, sdf, own, rock, slope, dist
        self.pistes, self.lifts, self.X, self.Z = pistes, lifts, X, Z
        self.by = {p.id: p for p in pistes}
        self.props = []
        self.busy = []
        self.rng = np.random.default_rng(SEED)
        self.rope = np.concatenate([d['loop'][:, [0, 2]] for d in lifts])

    # -- pomoć
    def y(self, x, z):
        return float(self.snow.h(x, z))

    def pose(self, x, z, heading):
        return dict(x=float(x), y=self.y(x, z), z=float(z), heading=float(np.arctan2(np.sin(heading), np.cos(heading))))

    def edge(self, x, z):
        return float(bilinear(self.sdf, x, z))

    def rope_dist(self, x, z):
        return float(np.min(np.hypot(self.rope[:, 0] - x, self.rope[:, 1] - z)))

    def add(self, kind, x, z, heading=0.0, scale=1.0, tag=None, sink=0.0):
        r = FOOT[kind]
        y = self.y(x, z)
        if r > 1.5:
            # Zgrada stoji na najnižoj točki tlocrta da joj ni jedan kut ne visi u zraku.
            a = np.linspace(0, 2 * np.pi, 12, endpoint=False)
            y = min(y, float(self.snow.h(x + r * 0.7 * np.cos(a), z + r * 0.7 * np.sin(a)).min()) + 0.12)
        p = dict(kind=kind, x=float(x), y=y - sink, z=float(z), heading=float(np.arctan2(np.sin(heading), np.cos(heading))), scale=float(scale))
        if tag is not None:
            p['tag'] = tag
        self.props.append(p)
        self.busy.append((x, z, r))

    def clear_of(self, x, z, r):
        return all(np.hypot(x - a, z - b) > r + c for a, b, c in self.busy)

    # -- utrke
    def race(self, sp):
        p = self.by[sp['piste']]
        s, gates, turn = sp['s0'] + sp['run'], [], 1
        curv = p.curvature()
        for k in range(sp['n']):
            if sp['kind'] == 'downhill':
                c = float(np.interp(s, p.s, curv))
                turn = int(np.sign(c)) if abs(c) > 1 / 1100 else -turn
                lat = turn * 2.6
            else:
                lat = -turn * (sp['inner'] + sp['width'] / 2)
            room = float(p.width(s)) / 2 - sp['width'] / 2 - 3.5
            lat = float(np.clip(lat, -room, room))
            x, z = p.point(s, lat)
            color = ('red' if sp['kind'] == 'downhill' or k % 2 == 0 else 'blue')
            gates.append(dict(**self.pose(x, z, p.heading(s)), width=sp['width'], color=color, turn=turn, s=float(s), lat=lat))
            gap = sp['gap'] * (1 + 0.10 * np.sin(k * 0.9) + 0.05 * np.sin(k * 2.3))
            if sp['kind'] == 'slalom' and k in (13, 29, 41):
                gap *= 0.78  # gušća skupina mijenja ritam
            s += gap
            turn = -turn
        end = gates[-1]['s'] + sp['out']
        x, z = p.point(end)
        finish = dict(**self.pose(x, z, p.heading(end)), width=11.5)
        x0, z0 = p.point(sp['s0'])
        start = self.pose(x0, z0, p.heading(sp['s0']))
        L = end - sp['s0']
        gold = L / sp['speed']
        self.add('finishArch', x, z, p.heading(end), tag=sp['id'])
        side = 1 if sp['kind'] != 'giant' else -1
        w = float(p.width(sp['s0'])) / 2 + 5
        hx, hz = p.point(sp['s0'], side * w)
        if self.edge(hx, hz) > -3.5:
            hx, hz = p.point(sp['s0'], -side * w)
        self.add('startHouse', hx, hz, p.heading(sp['s0']), tag=sp['id'])
        n = sp['n']
        self.course = getattr(self, 'course', {})
        self.course[sp['id']] = dict(s0=sp['s0'], s1=end, gates=[(g.pop('s'), g.pop('lat')) for g in gates])
        return dict(id=sp['id'], kind=sp['kind'], name=dict(hr=sp['hr'], en=sp['en']), pisteId=p.id, start=start, finish=finish, gates=gates,
                    splits=[n // 4, n // 2, 3 * n // 4], medals=sp.get('medals') or dict(gold=round(gold, 1), silver=round(gold * 1.1, 1), bronze=round(gold * 1.28, 1)),
                    missPenalty=dict(slalom=4, giant=5, downhill=6)[sp['kind']])

    # -- oprema uz staze
    def beside(self, p, s, lat, r, rope=2.0, gap=1.2):
        x, z = p.point(s, lat)
        x, z = float(x), float(z)
        ok = self.edge(x, z) < -gap and self.rope_dist(x, z) > rope and self.clear_of(x, z, r)
        return (x, z) if ok else None

    def furniture(self):
        for i, p in enumerate(self.pistes):
            for k, s in enumerate(np.arange(30, p.s[-1] - 15, 58)):
                for side in (-1, 1):
                    q = self.beside(p, s, side * (p.width(s) / 2 + 1.3), 0.4, 1.5, 0.6)
                    if q:
                        self.add('pisteMarker', *q, p.heading(s), tag=p.spec['color'])
            if p.spec['floodlit']:
                for k, s in enumerate(np.arange(22, p.s[-1] - 10, 50)):
                    for side in ((-1) ** k, -((-1) ** k)):
                        q = self.beside(p, s, side * (p.width(s) / 2 + 3.4), 0.8, 5, 2)
                        if q:
                            # Svjetiljka je okrenuta prema stazi i malo niz nju.
                            self.add('floodlight', *q, p.heading(s) + side * np.pi / 2, tag=p.id)
                            break
            for k, s in enumerate(np.arange(75 + 13 * i, p.s[-1] - 60, 104 if p.id != 'medvjeda' else 170)):
                side = -((-1) ** k)
                q = self.beside(p, s, side * (p.width(s) / 2 + 4.6), 1.5, 5, 3)
                if q:
                    self.add('snowGun', *q, p.heading(s) + side * np.pi / 2 + 0.35, tag=p.id)

    def nets(self):
        out = []
        for p, kind, thr in ((self.by['orlov'], 'A', 420), (self.by['zlijeb'], 'A', 620), (self.by['smrekova'], 'B', 190), (self.by['medvjeda'], 'B', 75)):
            c = p.curvature()
            for side in (-1, 1):
                run = []
                for s in np.append(np.arange(40, p.s[-1] - 40, 4), -1):
                    good = False
                    if s > 0:
                        cs = float(np.interp(s, p.s, c)) * side
                        off = float(p.width(s)) / 2
                        x, z = p.point(s, side * (off + (3.0 if kind == 'A' else 2.4)))
                        drop = self.y(*p.point(s, side * off)) - self.y(*p.point(s, side * (off + 16)))
                        good = (cs < -1 / thr or drop > 7.5) and -9 < self.edge(x, z) < -1.4 and self.rope_dist(x, z) > 2.5 and self.clear_of(x, z, 0.9)
                    if good:
                        run.append((float(x), self.y(x, z), float(z)))
                    else:
                        if len(run) >= 7:
                            out.append(dict(kind=kind, points=run))
                        run = []
        self.net_xy = np.array([(q[0], q[2]) for n in out for q in n['points']]) if out else np.zeros((0, 2))
        return out

    def village(self):
        for d in self.lifts:
            cap = {'gondola': 'Gondola', 'chair': 'Chair', 'tbar': 'Tbar'}[d['kind']]
            for a, b in (('Bottom', d['bottomStation']), ('Top', d['topStation'])):
                self.add('lift' + a + cap, b['x'], b['z'], b['heading'], tag=d['id'])
            for t in d['towers']:
                self.busy.append((t['x'], t['z'], 1.0))
        # Selo: hoteli i kuće oko trga, pročeljem prema planini ili prema trgu.
        for x, z, hd, sc, tag in ((-72, 1062, 0.15, 1.0, 'houseC'), (62, 1066, -0.1, 1.0, 'houseA'), (-128, 1040, -0.5, 1.0, 'houseB'), (118, 1046, 0.4, 1.0, 'houseB'),
                                  (-186, 1078, -0.25, 1.05, 'houseA'), (176, 1074, 0.3, 1.0, 'houseC'), (-28, 1112, 0.0, 1.1, 'houseC'), (28, 1118, 0.05, 1.0, 'houseB'),
                                  (-105, 1112, 0.2, 0.95, 'houseA'), (98, 1108, -0.2, 0.95, 'houseA'), (-240, 1042, -0.7, 1.0, 'houseC'), (236, 1040, 0.7, 1.0, 'houseA'),
                                  (-160, 1128, 0.1, 0.9, 'houseB'), (160, 1126, -0.1, 0.9, 'houseB')):
            self.add('hut', x, z, hd, sc, tag, sink=0.1)
        self.add('restaurant', -62, -222, np.pi, tag='smrekova')
        for x, z, hd in ((-642, -566, 2.4), (-838, -292, 3.6), (-752, 288, 2.9), (300, 300, 1.9)):
            self.add('hut', x, z, hd, tag='hut')
        self.add('hut', 142, 962, 0.25, tag='hut')
        self.add('patrolHut', 62, -1066, np.pi, tag='vrh')
        self.add('patrolHut', -112, 972, -0.35, tag='podnozje')
        self.add('summitCross', 60, -1125, np.pi, tag='vrh')
        for x, z, hd in ((-70, 985, 0.4), (-84, 992, 0.55), (205, 938, -0.8)):
            self.add('groomer', x, z, hd, tag='ratrak')
        for x, z, hd in ((24, 984, 0.0), (30, 984, 0.0), (36, 985, 0.0), (-36, 986, 0.0), (-42, 987, 0.1), (-52, -207, np.pi), (-58, -207, np.pi), (-78, -208, np.pi)):
            self.add('skiRack', x, z, hd)
        for x, z, hd in ((48, 988, 0.0), (-52, 988, 0.1), (56, 988, 0.0), (-44, -1070, np.pi), (30, -1070, np.pi), (90, -1066, np.pi), (-86, -212, 2.4), (226, 930, 0.5),
                         (-642, -553, 2.4), (-752, 300, 2.9)):
            self.add('bench', x, z, hd)
        for x, z, hd, tag in ((-104, -1022, 2.2, 'medvjeda'), (-3, -1012, np.pi, 'orlov'), (66, -978, np.pi, 'zlijeb'), (-70, -1000, np.pi, 'smrekova'),
                              (228, 178, 2.7, 'orlov'), (226, 96, 0.4, 'sjedeznica'), (330, 492, 2.6, 'livada'), (-6, 838, np.pi, 'gondola'), (150, 850, 1.9, 'vucnica'),
                              (-200, 760, 2.4, 'podnozje'), (232, 22, np.pi, 'sjedeznica')):
            if self.clear_of(x, z, 1.0) and self.rope_dist(x, z) > 2:
                self.add('signBoard', x, z, hd, tag=tag)
        # Ograde: rub platoa na vrhu i red uz bočni ulaz donje postaji gondole.
        for k in range(24):
            x = -100 + k * 3.0
            if self.clear_of(x, -1079, 1.6) and self.rope_dist(x, -1079) > 9:
                self.add('fence', x, -1079, 0.0)
        for k in range(24):
            x = 34 + k * 3.0
            if self.clear_of(x, -1079 + 0.12 * k, 1.6):
                self.add('fence', x, -1079 + 0.12 * k, 0.0)
        for k in range(5):
            for z in (996.4, 1003.2):
                self.add('fence', 12.5 + 3.0 * k, z, 0.0)

    def mats(self):
        for d in self.lifts:
            for t in d['towers']:
                e = self.edge(t['x'], t['z'])
                if e > -14:
                    x, z = t['x'], t['z'] - 1.6
                    if self.edge(x, z) < 0:
                        self.add('hayMat', x, z, 0.0, tag=d['id'])

    def build(self):
        self.village()
        races = [self.race(sp) for sp in RACES]
        kickers = []
        for k in KICKERS:
            p = self.by[k['piste']]
            x, z = p.point(k['s'], k['lat'])
            kickers.append(dict(**self.pose(x, z, p.heading(k['s'])), length=k['length'], width=k['width'], height=k['height']))
        b = self.by['zlijeb']
        moguls = []
        for s, rx, rz, amp, wl in ((520, 9.5, 88, 0.34, 8.4), (735, 9.0, 48, 0.27, 7.6)):
            x, z = b.point(s)
            moguls.append(dict(x=float(x), z=float(z), rx=rx, rz=rz, rot=float(b.heading(s)), amp=amp, wavelength=wl))
        self.furniture()
        self.mats()
        nets = self.nets()
        spawns = []
        names = dict(medvjeda=('Vrh, Medvjeđa staza', 'Summit, Bear Trail'), smrekova=('Vrh, Smrekova', 'Summit, Spruce Run'),
                     orlov=('Vrh, Orlov greben', 'Summit, Eagle Ridge'), zlijeb=('Vrh, Crni žlijeb', 'Summit, Black Couloir'), livada=('Livada', 'Meadow'))
        for p in self.pistes:
            s = dict(livada=20.0, medvjeda=34.0).get(p.id, 16.0)
            x, z = p.point(s)
            hr, en = names[p.id]
            spawns.append(dict(id=p.id, name=dict(hr=hr, en=en), pisteId=p.id, **self.pose(x, z, p.heading(s))))
        for i, name, pid, s in (('park', ('Zabavni park', 'Fun park'), 'smrekova', 1010.0), ('restoran', ('Restoran', 'Restaurant'), 'smrekova', 900.0)):
            x, z = self.by[pid].point(s, 6.0)
            spawns.append(dict(id=i, name=dict(hr=name[0], en=name[1]), pisteId=pid, **self.pose(x, z, self.by[pid].heading(s))))
        L = self.by['livada']
        a, c = L.point(24.0), L.point(L.s[-1] - 25)
        return dict(races=races, kickers=kickers, moguls=moguls, props=self.props, nets=nets, spawns=spawns,
                    tutorial=dict(start=self.pose(*a, L.heading(24.0)), end=self.pose(*c, L.heading(L.s[-1] - 25))),
                    bounds=dict(minX=-1380, maxX=1380, minZ=-1230, maxZ=1190))

    # -- šuma i stijene
    def scatter(self):
        X, Z = self.X, self.Z
        h = self.snow.nodes()
        busy = np.zeros((N, N), bool)
        for x, z, r in self.busy:
            i, j = int((x + HALF) / CELL), int((z + HALF) / CELL)
            k = int(r / CELL) + 3
            sl = (slice(max(0, j - k), j + k + 1), slice(max(0, i - k), i + k + 1))
            busy[sl] |= np.hypot(X[sl] - x, Z[sl] - z) < r + 3.0
        line = np.ones((N, N), bool)
        for d in self.lifts:
            q = d['loop']
            t = np.concatenate([[0], np.cumsum(np.hypot(np.diff(q[:, 0]), np.diff(q[:, 2])))])
            s = np.arange(0, t[-1], 1.5)
            i = np.round((np.interp(s, t, q[:, 0]) + HALF) / CELL).astype(int)
            j = np.round((np.interp(s, t, q[:, 2]) + HALF) / CELL).astype(int)
            line[j, i] = False
        rope = distance_transform_edt(line) * CELL
        net = np.ones((N, N), bool)
        if len(self.net_xy):
            net[np.round((self.net_xy[:, 1] + HALF) / CELL).astype(int), np.round((self.net_xy[:, 0] + HALF) / CELL).astype(int)] = False
        net = distance_transform_edt(net) * CELL
        wild = fbm(X, Z, 58, 3, 91)
        big = fbm(X, Z, 240, 3, 92)
        glade = smoothstep(0.18, 0.42, fbm(X, Z, 150, 2, 93) + 0.25 * wild)
        height = 1 - smoothstep(1475, 1590, h + 55 * big + 30 * wild)
        near = np.exp(-np.maximum(0, self.dist - 12) / 75)
        ragged = self.sdf < -4.2 - 5.5 * np.clip(wild + 0.35, 0, 1)
        clump = smoothstep(-0.35, 0.30, wild)
        dens = height * (0.10 + 0.9 * near) * (0.25 + 0.75 * clump) * (1 - 0.92 * glade) + 0.02 * height
        valley = smoothstep(950, 1010, Z) * smoothstep(1330, 1240, Z)
        dens *= 1 - 0.75 * valley
        dens *= smoothstep(43, 34, self.slope) * (1 - smoothstep(0.1, 0.35, self.rock))
        dens *= ragged & (rope > 8.5) & ~busy & (net > 4)
        # Preko granice skijališta šuma ide dalje, rjeđe.
        dens *= smoothstep(1536, 1440, np.maximum(np.abs(X), np.abs(Z)))
        self.dens = dens
        rng = self.rng
        M = 900000
        px, pz = rng.uniform(-1530, 1530, M), rng.uniform(-1530, 1530, M)
        d = bilinear(dens, px, pz)
        gap = 3.6 + 2.6 * rng.random(M) + 2.5 * (1 - d)
        u = rng.random(M)
        lo, hi = 0.01, 2.0
        for _ in range(12):
            mid = (lo + hi) / 2
            keep = _darts(px, pz, d * mid, gap, u)
            lo, hi = (mid, hi) if keep.sum() < 24000 else (lo, mid)
        x, z = px[keep], pz[keep]
        ok = (bilinear(self.sdf, x, z) < -3.6)
        x, z = x[ok], z[ok]
        n = len(x)
        top = smoothstep(1430, 1570, self.snow.h(x, z) + 40 * bilinear(big, x, z))
        edge = smoothstep(-22, -5, bilinear(self.sdf, x, z))
        r = rng.random(n)
        # Vrste prema shared/modeli/modeli.json: 0,1 velike smreke, 2,3 vitke, 4,5 male, 6,7 ariši.
        small = 0.10 + 0.45 * top + 0.14 * edge
        larch = 0.05 + 0.16 * smoothstep(0.05, 0.5, bilinear(big, x, z))
        slim = 0.27 + 0.2 * top
        group = np.where(r < small, 2, np.where(r < small + larch, 3, np.where(r < small + larch + slim * (1 - small - larch), 1, 0)))
        kind = group * 2 + (rng.random(n) < 0.5)
        size = np.clip(rng.normal(1.05, 0.17, n) * (1 - 0.32 * top), 0.55, 1.6)
        trees = self.pack(x, z, kind, size, rng)
        forest = gaussian_filter(np.histogram2d(z, x, bins=N, range=[[-HALF - 1.5, HALF + 1.5]] * 2)[0], 3.2)
        forest = np.clip(forest / 0.16, 0, 1)

        M = 160000
        px, pz = rng.uniform(-1500, 1500, M), rng.uniform(-1500, 1500, M)
        rk = gaussian_filter(self.rock, 4)
        ridge = smoothstep(1560, 1720, h) * smoothstep(0.1, 0.5, fbm(X, Z, 90, 3, 95)) * 0.35
        foot = rk * (1 - smoothstep(0.75, 1, self.rock))
        dens = np.clip(foot * 1.4 + ridge + 0.004, 0, 1) * (self.sdf < -7) * (rope > 7) * ~busy * (net > 5)
        d = bilinear(dens, px, pz)
        gap = 4 + 7 * rng.random(M)
        u = rng.random(M)
        lo, hi = 0.001, 2.0
        for _ in range(12):
            mid = (lo + hi) / 2
            keep = _darts(px, pz, d * mid, gap, u)
            lo, hi = (mid, hi) if keep.sum() < 2700 else (lo, mid)
        x, z = px[keep], pz[keep]
        ok = bilinear(self.sdf, x, z) < -7
        x, z = x[ok], z[ok]
        r = rng.random(len(x))
        kind = np.where(r < 0.45, 0, np.where(r < 0.77, 1, np.where(r < 0.94, 2, 3)))
        kind = np.where((kind == 3) & (bilinear(self.sdf, x, z) > -14), 1, kind)
        rocks = self.pack(x, z, kind, np.clip(rng.normal(1.05, 0.25, len(x)), 0.55, 1.9), rng)
        return trees, rocks, forest

    def pack(self, x, z, kind, size, rng):
        rec = np.zeros(len(x), dtype=[('x', '<u2'), ('z', '<u2'), ('k', 'u1'), ('s', 'u1'), ('r', 'u1'), ('t', 'u1')])
        rec['x'] = np.round((x + HALF) / 3072 * 65535)
        rec['z'] = np.round((z + HALF) / 3072 * 65535)
        rec['k'] = kind
        rec['s'] = np.round((size - 0.5) / 1.5 * 255 / 8).clip(0, 31) * 8
        rec['r'] = rng.integers(0, 32, len(x)) * 8
        rec['t'] = rng.integers(0, 16, len(x)) * 17
        tile = np.floor((z + HALF) / 96).astype(int) * 32 + np.floor((x + HALF) / 96).astype(int)
        return rec[np.lexsort((rec['z'], rec['k'], tile))]
