"""Zamisao skijališta: osi staza, širine, uzdužni profili, liftovi i grebeni. Sve što se crta rukom, stoji ovdje."""
from dataclasses import dataclass, field
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree

TOP_Y = 1711.0
APRON_Y = 1213.0

# x, z, širina
PISTES = [
    dict(id='medvjeda', number=1, hr='Medvjeđa staza', en='Bear Trail', color='green', floodlit=False,
         pts=[(-75, -1036, 38), (-230, -1018, 36), (-420, -985, 37), (-600, -925, 40), (-735, -835, 46), (-690, -725, 44),
              (-565, -668, 38), (-478, -590, 44), (-560, -492, 44), (-730, -450, 37), (-905, -405, 38), (-1008, -305, 46),
              (-915, -205, 45), (-760, -172, 37), (-600, -122, 38), (-492, -30, 46), (-560, 78, 45), (-720, 118, 38),
              (-868, 185, 42), (-905, 295, 46), (-790, 385, 42), (-620, 415, 38), (-450, 462, 38), (-335, 560, 42),
              (-250, 685, 42), (-130, 800, 46)],
         slopes=[(0, 5), (.03, 7), (.1, 8.5), (.17, 7), (.24, 9), (.31, 6.6), (.38, 8.8), (.46, 7), (.52, 10.5), (.57, 7),
                 (.66, 8.6), (.73, 6.8), (.8, 9.5), (.88, 7.4), (.95, 8), (1, 5)], y1=APRON_Y + 0.8, roll=0.25),
    dict(id='smrekova', number=2, hr='Smrekova', en='Spruce Run', color='blue', floodlit=True,
         pts=[(-38, -1020, 38), (-92, -915, 34), (-205, -785, 36), (-318, -640, 40), (-320, -490, 38), (-215, -345, 34),
              (-118, -210, 36), (-128, -60, 44), (-228, 80, 50), (-262, 215, 44), (-205, 345, 38), (-165, 470, 38),
              (-112, 640, 40), (-70, 818, 46)],
         slopes=[(0, 5), (.04, 12), (.12, 16), (.2, 11), (.28, 15), (.36, 10), (.43, 15.5), (.49, 10.5), (.55, 13), (.6, 14), (.66, 11),
                 (.70, 14), (.735, 19), (.83, 18.5), (.90, 17), (.95, 9), (1, 5)], y1=APRON_Y, roll=0.35),
    dict(id='orlov', number=3, hr='Orlov greben', en='Eagle Ridge', color='red', floodlit=False,
         pts=[(34, -1020, 38), (46, -925, 32), (84, -790, 32), (122, -640, 36), (92, -490, 31), (62, -350, 33),
              (98, -205, 38), (168, -75, 33), (204, 65, 36), (186, 205, 42), (128, 345, 34), (112, 490, 36), (68, 640, 40),
              (30, 818, 46)],
         slopes=[(0, 5), (.03, 12), (.08, 21), (.15, 27), (.2, 15), (.27, 22), (.33, 27.5), (.38, 16), (.45, 22), (.51, 14), (.57, 19),
                 (.63, 12), (.7, 16), (.76, 10), (.82, 15), (.9, 10), (.96, 7), (1, 5)], y1=APRON_Y, roll=0.8),
    dict(id='zlijeb', number=4, hr='Crni žlijeb', en='Black Couloir', color='black', floodlit=False,
         pts=[(82, -1012, 26), (165, -935, 24), (252, -825, 25), (322, -695, 24), (366, -555, 28), (378, -410, 32), (366, -265, 27),
              (328, -130, 25), (288, -5, 26), (250, 105, 30), (205, 205, 36)],
         slopes=[(0, 5), (.04, 16), (.08, 28), (.13, 35), (.17, 22), (.21, 17), (.26, 30), (.31, 37), (.36, 24), (.41, 20), (.45, 28), (.5, 17),
                 (.56, 10), (.7, 7.5), (1, 7.5)], fade=100, y1=None, roll=0.3),
    dict(id='livada', number=5, hr='Livada', en='Meadow', color='green', floodlit=True,
         pts=[(368, 492, 46), (352, 580, 50), (318, 680, 52), (278, 775, 52), (236, 852, 50)],
         slopes=[(0, 4), (.1, 7), (.5, 8), (.85, 7), (1, 3.5)], y1=APRON_Y + 4, y0=1262.5, roll=0.0),
]

# Uvjeti za prirodnu plohu: grebeni, dna i vrhovi (x, z, y)
RIDGES = [
    [(-1536, -1010, 1600), (-1290, -1070, 1668), (-1150, -1090, 1722), (-960, -1140, 1700), (-800, -1185, 1802), (-640, -1160, 1722), (-430, -1130, 1712),
     (-160, -1100, 1722), (60, -1128, 1752), (230, -1122, 1735), (400, -1112, 1785), (560, -1120, 1884), (690, -1050, 1800), (830, -985, 1716),
     (1090, -975, 1772), (1300, -1025, 1690), (1536, -1060, 1600)],
    [(560, -1120, 1884), (628, -950, 1790), (672, -770, 1690), (728, -560, 1668), (752, -340, 1575), (782, -100, 1492), (752, 180, 1405),
     (702, 420, 1328), (672, 640, 1264), (680, 820, 1222)],
    [(1090, -975, 1772), (1185, -720, 1650), (1255, -420, 1560), (1290, -60, 1455), (1260, 320, 1355), (1225, 640, 1272), (1210, 900, 1216)],
    [(-1150, -1090, 1722), (-1235, -820, 1632), (-1268, -520, 1560), (-1300, -120, 1462), (-1290, 260, 1376), (-1230, 600, 1285), (-1180, 880, 1220)],
]
HOLLOWS = [
    [(905, -780, 1545), (960, -560, 1470), (985, -300, 1402), (1000, 0, 1336), (985, 330, 1276), (965, 640, 1228), (950, 900, 1202)],
    [(520, -640, 1478), (545, -480, 1412), (530, -300, 1364), (500, -120, 1330), (482, 60, 1298), (492, 260, 1268), (520, 460, 1242), (560, 680, 1219), (610, 900, 1202), (640, 1120, 1194)],
    [(-1110, -40, 1400), (-1120, 260, 1326), (-1050, 540, 1262), (-980, 820, 1212)],
    [(-1536, 1262, 1203), (-900, 1240, 1199), (-300, 1262, 1196), (300, 1245, 1194), (640, 1225, 1192), (1100, 1260, 1189), (1536, 1250, 1186)],
]
SPOTS = [(x, 1536, 1290 + 26 * np.sin(x * 0.0041 + 1)) for x in range(-1536, 1537, 256)] \
    + [(x, 1400, 1226 + 10 * np.sin(x * 0.0061)) for x in range(-1536, 1537, 256)] \
    + [(x, -1536, 1395 + 45 * np.sin(x * 0.0037)) for x in range(-1536, 1537, 256)] \
    + [(-250, 1060, 1201), (-120, 1060, 1201), (0, 1070, 1200.5), (140, 1060, 1200.5), (280, 1050, 1201), (-420, 1040, 1202), (430, 1030, 1201),
       (0, 1150, 1199), (-250, 1150, 1199), (250, 1150, 1198)] \
    + [(-1000, 1020, 1204), (-700, 1010, 1204), (850, 1040, 1200), (1200, 1050, 1200)]

# Gondola: ulaz i izlaz vode kroz bočni otvor zgrade, zato red čeka sa strane.
# Mjere usklađene s modelima i kinematikom liftova: `rope` je visina osi užeta nad snijegom u postaji.
LIFTS = [
    dict(id='gondola', kind='gondola', hr='Gondola Bijeli rub', en='White Edge Gondola', a=(-6, 1002), b=(-6, -1062), R=3.0, line=7.0, station=0.35,
         spacing=90, seats=8, rope=4.1, flat=20, spans=(90, 135, 185), hmin=10.0, clear=7.6, c=1500, exitHeading=3.0, board=2.5, off=2.5, queue=(2.0, 12.0, np.pi / 2), cap=30),
    dict(id='sjedeznica', kind='chair', hr='Sjedežnica Greben', en='Ridge Chair', a=(256, 66), b=(101, -978), R=2.6, line=5.0, station=1.0,
         spacing=22, seats=4, rope=4.1, flat=17, spans=(48, 70, 92), hmin=9.0, clear=7.6, c=1100, exitHeading=-2.9, board=5.0, off=4.5, cap=20),
    dict(id='vucnica', kind='tbar', hr='Vučnica Livada', en='Meadow T-bar', a=(280, 872), b=(413, 498), R=1.2, line=2.6, station=2.6,
         spacing=14, seats=2, rope=3.6, flat=5, spans=(42, 52, 62), hmin=3.6, clear=2.9, c=1600, side=-1, exitHeading=2.2, board=4.0, off=4.0, cap=3.6),
]


@dataclass
class Piste:
    spec: dict
    x: np.ndarray
    z: np.ndarray
    s: np.ndarray
    w: np.ndarray
    y: np.ndarray
    tilt: np.ndarray = field(default=None)

    @property
    def id(self):
        return self.spec['id']

    def tangent(self, s):
        e = 4.0
        dx = np.interp(s + e, self.s, self.x) - np.interp(s - e, self.s, self.x)
        dz = np.interp(s + e, self.s, self.z) - np.interp(s - e, self.s, self.z)
        L = np.hypot(dx, dz)
        return dx / L, dz / L

    def point(self, s, lat=0.0):
        """Točka na udaljenosti s i bočnom pomaku lat (+ udesno gledano niz stazu)."""
        tx, tz = self.tangent(s)
        return np.interp(s, self.s, self.x) - tz * lat, np.interp(s, self.s, self.z) + tx * lat

    def heading(self, s):
        tx, tz = self.tangent(s)
        return np.arctan2(-tx, -tz)

    def width(self, s):
        return np.interp(s, self.s, self.w)

    def curvature(self):
        """1/m, + skretanje udesno."""
        dx, dz = np.gradient(self.x, self.s), np.gradient(self.z, self.s)
        return gaussian_filter1d(dx * np.gradient(dz, self.s) - dz * np.gradient(dx, self.s), 5)


def build_pistes():
    out = []
    for sp in PISTES:
        p = np.array(sp['pts'], float)
        t = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T) ** 0.75)])
        tt = np.linspace(0, t[-1], 6000)
        f = CubicSpline(t, p[:, :2])(tt)
        L = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(f, axis=0).T))])
        s = np.linspace(0, L[-1], int(round(L[-1] / 3)) + 1)
        x, z = np.interp(s, L, f[:, 0]), np.interp(s, L, f[:, 1])
        w = np.interp(s, L, PchipInterpolator(t, p[:, 2])(tt))
        # Sitno mijenjanje širine: ruba ravnog kao po ravnalu u prirodi nema.
        w += 1.4 * np.sin(s / 47 + sp['number']) + 0.9 * np.sin(s / 21 + 2 * sp['number'])
        y0 = sp.get('y0', TOP_Y)
        y1 = sp['y1']
        if y1 is None:
            red = next(q for q in out if q.id == 'orlov')
            y1 = red.y[np.argmin(np.hypot(red.x - x[-1], red.z - z[-1]))] + 0.2
        fr = np.array(sp['slopes'], float)
        sl = np.tan(np.radians(PchipInterpolator(fr[:, 0], fr[:, 1])(s / s[-1])))
        sl = gaussian_filter1d(sl, 6, mode='nearest')
        cum = np.concatenate([[0], np.cumsum((sl[1:] + sl[:-1]) / 2 * np.diff(s))])
        k = (y0 - y1) / cum[-1]
        y = y0 - cum * k
        if sp['roll']:
            # Valovi rastu s nagibom, pa ni na blažem dijelu nema uzbrdice.
            amp = sp['roll'] * np.clip((np.degrees(np.arctan(sl * k)) - 6) / 8, 0, 1)
            ph = np.cumsum(np.concatenate([[0], np.diff(s) / (8.5 + 2.6 * np.sin(s[1:] / 90))]))
            y += gaussian_filter1d(amp, 10) * np.sin(ph) * np.clip(np.minimum(s, s[-1] - s) / 120, 0, 1)
        out.append(Piste(sp, x, z, s, w, y))
        print(f"  {sp['hr']:16s} L={s[-1]:.0f} m  y {y0:.0f}->{y1:.0f}  faktor nagiba {k:.3f}")
    return out


def project(p: Piste, X, Z, reach):
    """Za točke unutar dosega: (indeksi, s, bočno, udaljenost)."""
    s = np.linspace(0, p.s[-1], len(p.s) * 3)
    xs, zs = np.interp(s, p.s, p.x), np.interp(s, p.s, p.z)
    d, k = cKDTree(np.c_[xs, zs]).query(np.c_[X.ravel(), Z.ravel()], distance_upper_bound=reach)
    idx = np.nonzero(np.isfinite(d))[0]
    k = k[idx]
    px, pz = X.ravel()[idx], Z.ravel()[idx]
    tx, tz = p.tangent(s[k])
    ex, ez = px - xs[k], pz - zs[k]
    al = ex * tx + ez * tz
    ss = np.clip(s[k] + al, 0, s[-1])
    lat = -ex * tz + ez * tx
    # Izvan krajeva staze udaljenost raste i uzduž osi.
    over = np.where(k == 0, np.maximum(0, -al), np.where(k == len(s) - 1, np.maximum(0, al), 0))
    return idx, ss, lat, np.hypot(lat, over)
