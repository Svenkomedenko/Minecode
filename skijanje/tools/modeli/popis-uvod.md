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
| `riderSeated` | putnik na sjedalu: ishodište na sjedalu ispod zdjelice |

## Skijaš i prvo lice

- `skier_lod0/1/2`: koža s kosturom `pelvis, spine, chest, neck, head, upperArmL/R, foreArmL/R, handL/R, thighL/R, shinL/R, footL/R`.
  Mirni položaj je uspravan, ruke 40° od tijela, dlanovi dolje; x > 0 je desna strana. Položaji kostiju su u `modeli.json` (`skier.bones`).
  Primitivi (materijali) `jacket`, `accent`, `trousers`, `helmet` nose bijelu boju pomnoženu okluzijom i množe se bojom odijela; `fixed` nosi vlastite boje.
- `skiL/R` ishodište na snijegu ispod sredine cipele; `poleL/R` ishodište u sredini drške, vrh štapa prema -Y (duljina od drške do vrha 1,13 m).
- `gloveL/R`, `bootL/R`, `skiFineL/R` za prvo lice i VR: rukavica ima ishodište u sredini šake koja drži dršku, drška je na osi Y.
