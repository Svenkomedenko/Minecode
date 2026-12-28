# Popis modela

Datoteku izrađuje `uv run tools/modeli/izradi.py`; ne uređivati ručno. Strojno čitljiv popis je `modeli.json`.
Pregled: `node tools/modeli/pregled.mjs izlaz.jpg "glb=zgrade.glb&cols=4&views=35,14"` (`&night` za noćna svjetla, `&only=regex`).

## Pravila

- Metri, Y gore, naprijed je **-Z**, ishodište na tlu u sredini. Sve što visi ima ishodište u stezaljci na užetu (y = 0).
- `<ime>_lod0/_lod1/_lod2` su razine detalja, `<ime>_hi` najfinija inačica za preglednik; bez nastavka postoji samo jedna.
- `COLOR_0` je linearna boja pomnožena s okluzijom. **Alfa = 0**: prozor ili žarulja koja noću svijetli; inače 1.
  Točno **(1, 0, 1)**: boja oznake, igra je zamjenjuje (boja staze na `pisteMarker`, `signBoard`).
- Normale su zapisane kao 8-bitne (`KHR_mesh_quantization`, naveden samo u `extensionsUsed`): provjereno u three.js i Godotu 4.7.
- Temelji zgrada idu 1,6 m ispod tla da se mogu spustiti na padinu.

## Žičare

| Što | Mjera |
|---|---|
| Uže iznad tla u postaji | sjedežnica 4,1 m; gondola 4,1 m; vučnica 3,6 m |
| Poluširina između užadi | 2,6 m; 3,0 m; 1,2 m (za nju su građene glave stupova i postaje) |
| `chair` | sjedalo na y = -3,60; `chairBar` ide na (0, -2,95, 0,27), nacrtan zatvoren, otvara se `rotation.x` od 0 do +1,9; oslonac za skije na y = -4,05 |
| `cabin` | pod na y = -3,80, klupe na -3,34 uz ±Z; vrata na **+X** strani: `cabinDoorL` klizi prema -Z, `cabinDoorR` prema +Z po 0,55 m, stakla vrata prate vrata; materijal `glass` je proziran |
| `tbar`, `tbarBar` | kućište s oprugom; izlaz užeta na y = -0,93; `tbarBar` ima ishodište na vrhu motke, poprečna drška na y = -1,12 |
| `towerTube` | visina 1 m, mjeri se samo Y; `towerBase` je temelj na tlu; glave imaju ishodište u razini užeta |
| `bullwheel` | polumjer 1 m, os Y; mjeri se XZ |
| Postaje | ishodište u osi kotača na tlu, -Z = uz planinu; kotač se crta zasebno u visini užeta |

## Skijaš i prvo lice

- `skier_lod0/1/2` (`skijas.glb`): jedna koža, jedan poziv crtanja; skije i štapovi su kosti u istoj mreži. Kosti:
  `pelvis, spine, chest, neck, head, upperArmL/R, foreArmL/R, handL/R, thighL/R, shinL/R, footL/R, skiL/R, poleL/R`.
  U mirnom položaju nijedna kost nema zakret; položaji su u `modeli.json` (`skier.bones`). x > 0 je desna strana.
- Mirni položaj: uspravan, stopala na 0,21 m, ruke 40° od tijela, palčevi naprijed, štapovi vodoravno prema natrag (+Z od šake).
- **Alfa `COLOR_0` kod materijala `skier` označava područje**: 1,0 vlastita boja; 0,8 jakna; 0,6 naglasak; 0,4 hlače; 0,2 kaciga.
  Boja područja množi se s RGB (bijelo x okluzija): `područje = round((1 - alfa) * 5)`. Materijal se crta neproziran.
- `prvo-lice.glb` (isti materijal i područja): `gloveL/R` ishodište u sredini šake na osi drške, drška je os Y (palac gore), podlaktica dolazi od +Z, uključuje rukav;
  `poleFine` ishodište u sredini drške, vrh na y = -1,13; `skiFineL/R` i `bootFineL/R` ishodište na snijegu ispod sredine cipele (cipela s nogavicom do visine 0,53).
- `riderSeated` (`liftovi.glb`): ishodište na sjedalu ispod zdjelice, gleda prema -Z, skije vise; jakna i skije su boja oznake (1, 0, 1).

## Drveće i stijene: `priroda.glb` (436 KB)

| Čvor | Mjere X x Y x Z (m) | Y od–do | Trokuta |
|---|---|---|---|
| `spruceLargeA_hi` | 5.12 x 13.60 x 5.50 | -0.60 – 13.00 | 2007 |
| `spruceLargeA_lod0` | 5.53 x 13.66 x 5.02 | -0.66 – 13.00 | 525 |
| `spruceLargeA_lod1` | 4.63 x 13.40 x 5.09 | -0.40 – 13.00 | 122 |
| `spruceLargeA_lod2` | 4.30 x 13.40 x 4.42 | -0.40 – 13.00 | 48 |
| `spruceLargeB_lod0` | 5.52 x 13.48 x 5.67 | -1.48 – 12.00 | 495 |
| `spruceLargeB_lod1` | 5.33 x 12.40 x 5.48 | -0.40 – 12.00 | 122 |
| `spruceLargeB_lod2` | 4.69 x 12.40 x 4.52 | -0.40 – 12.00 | 48 |
| `spruceSlimA_hi` | 3.54 x 11.81 x 3.39 | -0.81 – 11.00 | 1863 |
| `spruceSlimA_lod0` | 3.36 x 11.74 x 3.32 | -0.74 – 11.00 | 537 |
| `spruceSlimA_lod1` | 3.51 x 11.40 x 3.23 | -0.40 – 11.00 | 122 |
| `spruceSlimA_lod2` | 3.20 x 11.40 x 3.22 | -0.40 – 11.00 | 48 |
| `spruceSlimB_lod0` | 2.75 x 10.72 x 3.03 | -0.72 – 10.00 | 513 |
| `spruceSlimB_lod1` | 2.85 x 10.40 x 2.79 | -0.40 – 10.00 | 122 |
| `spruceSlimB_lod2` | 2.66 x 10.40 x 2.83 | -0.40 – 10.00 | 48 |
| `spruceSmallA_hi` | 2.58 x 5.09 x 2.48 | -0.59 – 4.50 | 1287 |
| `spruceSmallA_lod0` | 2.48 x 5.08 x 2.38 | -0.58 – 4.50 | 381 |
| `spruceSmallA_lod1` | 2.49 x 4.90 x 2.39 | -0.40 – 4.50 | 122 |
| `spruceSmallA_lod2` | 2.48 x 4.90 x 2.33 | -0.40 – 4.50 | 48 |
| `spruceSmallB_lod0` | 2.03 x 3.74 x 2.16 | -0.51 – 3.23 | 321 |
| `spruceSmallB_lod1` | 2.16 x 3.60 x 1.97 | -0.40 – 3.20 | 122 |
| `spruceSmallB_lod2` | 2.19 x 3.60 x 2.21 | -0.40 – 3.20 | 48 |
| `larchA_lod0` | 5.68 x 11.41 x 5.48 | -0.41 – 11.00 | 560 |
| `larchA_lod1` | 5.43 x 11.41 x 4.15 | -0.41 – 11.00 | 69 |
| `larchA_lod2` | 5.29 x 11.40 x 3.37 | -0.40 – 11.00 | 33 |
| `larchB_lod0` | 4.77 x 9.41 x 4.26 | -0.41 – 9.00 | 560 |
| `larchB_lod1` | 4.71 x 9.41 x 3.66 | -0.41 – 9.00 | 69 |
| `larchB_lod2` | 4.00 x 9.41 x 2.71 | -0.41 – 9.00 | 33 |
| `rockSmall_lod0` | 0.73 x 0.75 x 0.80 | -0.15 – 0.60 | 99 |
| `rockSmall_lod1` | 0.72 x 0.75 x 0.79 | -0.14 – 0.61 | 38 |
| `rockSmall_lod2` | 0.74 x 0.80 x 0.83 | -0.17 – 0.63 | 15 |
| `rockMedium_lod0` | 1.89 x 1.40 x 1.37 | -0.18 – 1.22 | 156 |
| `rockMedium_lod1` | 1.88 x 1.52 x 1.37 | -0.32 – 1.20 | 53 |
| `rockMedium_lod2` | 2.05 x 1.56 x 1.33 | -0.37 – 1.19 | 17 |
| `rockLarge_lod0` | 3.51 x 3.04 x 3.10 | -0.50 – 2.54 | 268 |
| `rockLarge_lod1` | 3.51 x 3.21 x 3.11 | -0.68 – 2.53 | 86 |
| `rockLarge_lod2` | 3.34 x 3.38 x 3.05 | -0.90 – 2.48 | 24 |
| `rockHuge_lod0` | 5.79 x 5.20 x 6.02 | -0.65 – 4.55 | 368 |
| `rockHuge_lod1` | 5.83 x 5.34 x 5.96 | -0.78 – 4.56 | 106 |
| `rockHuge_lod2` | 5.86 x 5.05 x 6.35 | -0.66 – 4.39 | 27 |

## Žičare i postaje: `liftovi.glb` (683 KB)

| Čvor | Mjere X x Y x Z (m) | Y od–do | Trokuta |
|---|---|---|---|
| `chair` | 2.28 x 3.82 x 0.62 | -3.72 – 0.10 | 1412 |
| `chairBar` | 2.06 x 1.19 x 0.75 | -1.13 – 0.06 | 472 |
| `chairLod` | 2.28 x 3.69 x 0.56 | -3.69 – 0.00 | 54 |
| `cabin` | 2.08 x 4.04 x 2.16 | -3.94 – 0.10 | 1488 |
| `cabinGlass` | 1.94 x 1.20 x 2.12 | -2.92 – -1.72 | 168 |
| `cabinDoorL` | 0.14 x 2.05 x 0.54 | -3.79 – -1.74 | 80 |
| `cabinDoorGlassL` | 0.06 x 1.17 x 0.48 | -2.92 – -1.75 | 8 |
| `cabinDoorR` | 0.14 x 2.05 x 0.54 | -3.79 – -1.74 | 80 |
| `cabinDoorGlassR` | 0.06 x 1.17 x 0.48 | -2.92 – -1.75 | 8 |
| `cabinLod` | 1.90 x 4.03 x 2.10 | -3.94 – 0.09 | 52 |
| `tbar` | 0.25 x 0.98 x 0.46 | -0.88 – 0.10 | 408 |
| `tbarBar` | 1.02 x 1.17 x 0.08 | -1.17 – 0.00 | 296 |
| `towerTube` | 0.82 x 1.15 x 0.84 | -0.15 – 1.00 | 84 |
| `towerBase` | 1.96 x 1.22 x 1.96 | -0.75 – 0.47 | 390 |
| `towerHeadChair` | 6.74 x 1.88 x 2.92 | -0.94 – 0.94 | 1432 |
| `towerHeadGondola` | 7.54 x 1.88 x 4.16 | -0.94 – 0.94 | 1768 |
| `towerHeadChairLod` | 6.72 x 0.79 x 2.50 | -0.82 – -0.03 | 76 |
| `towerHeadGondolaLod` | 7.52 x 0.79 x 3.70 | -0.82 – -0.03 | 76 |
| `towerHeadTbar` | 2.80 x 0.60 x 0.84 | -0.62 – -0.02 | 540 |
| `bullwheel` | 2.12 x 0.30 x 2.12 | -0.15 – 0.15 | 552 |
| `operatorCabin` | 3.34 x 3.12 x 3.24 | -0.15 – 2.97 | 200 |
| `riderSeated` | 0.64 x 1.65 x 1.68 | -0.70 – 0.95 | 402 |
| `liftBottomChair_lod0` | 7.56 x 7.08 x 13.10 | -0.60 – 6.48 | 1347 |
| `liftBottomChair_lod1` | 7.54 x 7.08 x 13.10 | -0.60 – 6.48 | 520 |
| `liftTopChair_lod0` | 7.56 x 7.08 x 13.10 | -0.60 – 6.48 | 1348 |
| `liftTopChair_lod1` | 7.54 x 7.08 x 13.10 | -0.60 – 6.48 | 516 |
| `liftBottomGondola_lod0` | 15.46 x 8.66 x 20.20 | -0.47 – 8.19 | 1182 |
| `liftBottomGondola_lod1` | 15.46 x 8.66 x 20.20 | -0.47 – 8.19 | 886 |
| `liftTopGondola_lod0` | 15.46 x 8.66 x 20.20 | -0.47 – 8.19 | 1172 |
| `liftTopGondola_lod1` | 15.46 x 8.66 x 20.20 | -0.47 – 8.19 | 879 |
| `liftBottomTbar` | 5.82 x 5.02 x 3.50 | -0.40 – 4.62 | 642 |
| `liftTopTbar` | 3.74 x 4.71 x 2.13 | -0.44 – 4.27 | 421 |

## Zgrade: `zgrade.glb` (881 KB)

| Čvor | Mjere X x Y x Z (m) | Y od–do | Trokuta |
|---|---|---|---|
| `hut_lod0` | 10.42 x 8.54 x 10.09 | -1.60 – 6.94 | 2136 |
| `hut_lod1` | 10.62 x 8.20 x 9.34 | -1.60 – 6.60 | 107 |
| `restaurant_lod0` | 19.48 x 11.75 x 20.58 | -1.60 – 10.15 | 4298 |
| `restaurant_lod1` | 19.48 x 11.40 x 20.68 | -1.60 – 9.80 | 355 |
| `patrolHut` | 5.97 x 6.04 x 4.88 | -1.60 – 4.44 | 700 |
| `startHouse` | 5.38 x 5.82 x 7.00 | -1.00 – 4.82 | 490 |
| `finishArch` | 16.42 x 5.88 x 3.82 | -0.21 – 5.67 | 1484 |
| `houseA_lod0` | 13.41 x 12.79 x 12.68 | -1.60 – 11.19 | 2226 |
| `houseA_lod1` | 13.62 x 12.45 x 12.68 | -1.60 – 10.85 | 176 |
| `houseB_lod0` | 11.91 x 14.99 x 14.18 | -1.60 – 13.39 | 3003 |
| `houseB_lod1` | 12.12 x 14.65 x 14.18 | -1.60 – 13.05 | 248 |
| `houseC_lod0` | 15.08 x 16.24 x 18.18 | -1.60 – 14.64 | 4284 |
| `houseC_lod1` | 15.12 x 15.90 x 18.18 | -1.60 – 14.30 | 284 |

## Oprema i vrata: `oprema.glb` (248 KB)

| Čvor | Mjere X x Y x Z (m) | Y od–do | Trokuta |
|---|---|---|---|
| `groomer` | 5.00 x 2.70 x 7.90 | 0.01 – 2.71 | 1446 |
| `snowGun` | 2.43 x 2.52 x 2.10 | -0.05 – 2.47 | 1039 |
| `floodlight` | 2.10 x 10.47 x 0.72 | -0.40 – 10.07 | 416 |
| `pisteMarker` | 0.50 x 2.38 x 0.09 | -0.30 – 2.08 | 190 |
| `signBoard` | 2.08 x 2.87 x 0.36 | -0.35 – 2.52 | 373 |
| `bench` | 1.80 x 1.02 x 0.61 | -0.10 – 0.92 | 420 |
| `skiRack` | 2.40 x 1.63 x 1.12 | 0.00 – 1.63 | 886 |
| `summitCross` | 4.02 x 6.48 x 2.19 | -0.30 – 6.18 | 489 |
| `fence` | 3.12 x 1.63 x 0.19 | -0.40 – 1.23 | 326 |
| `hayMat` | 2.00 x 1.98 x 0.45 | -0.12 – 1.86 | 172 |
| `gateSlalomRed` | 0.08 x 2.05 x 0.08 | -0.25 – 1.80 | 82 |
| `gateSlalomBlue` | 0.08 x 2.05 x 0.08 | -0.25 – 1.80 | 82 |
| `gatePanelRed` | 0.86 x 2.15 x 0.08 | -0.25 – 1.90 | 200 |
| `gatePanelBlue` | 0.86 x 2.15 x 0.08 | -0.25 – 1.90 | 200 |

## Skijaš: `skijas.glb` (248 KB)

| Čvor | Mjere X x Y x Z (m) | Y od–do | Trokuta |
|---|---|---|---|
| `skier_lod0` | 1.26 x 1.86 x 2.08 | 0.00 – 1.86 | 4897 |
| `skier_lod1` | 1.24 x 1.86 x 2.08 | 0.00 – 1.86 | 1030 |
| `skier_lod2` | 1.24 x 1.86 x 2.08 | 0.00 – 1.86 | 442 |

## Prvo lice i VR: `prvo-lice.glb` (225 KB)

| Čvor | Mjere X x Y x Z (m) | Y od–do | Trokuta |
|---|---|---|---|
| `gloveL` | 0.14 x 0.17 x 0.41 | -0.10 – 0.07 | 1342 |
| `skiFineL` | 0.12 x 0.12 x 1.70 | 0.00 – 0.12 | 1658 |
| `bootFineL` | 0.18 x 0.49 x 0.31 | 0.04 – 0.53 | 802 |
| `gloveR` | 0.14 x 0.17 x 0.41 | -0.10 – 0.07 | 1342 |
| `skiFineR` | 0.12 x 0.12 x 1.70 | 0.00 – 0.12 | 1658 |
| `bootFineR` | 0.18 x 0.49 x 0.31 | 0.04 – 0.53 | 802 |
| `poleFine` | 0.08 x 1.23 x 0.13 | -1.13 – 0.10 | 588 |

Ukupno 2724 KB.
