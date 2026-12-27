# Arhitektura igre „Bijeli rub“ (engl. „White Edge“)

Jedna planina, jedan skup podataka i jedan model fizike za dvije igre:
`web/` (TypeScript, Three.js, Vite) i `vr/` (Godot 4.7, OpenXR, Quest 2/3/3S).

## Pravila rada za sve suradnike

- Sve je unutar `skijanje/`. Ostatak repozitorija druga je igra i ne dira se.
- Svatko mijenja samo svoje mape (tablica dolje). `web/src/shared`, `web/src/game`, `package.json` i konfiguraciju mijenja voditelj;
  ako Vam nešto ondje treba, napišite to u završnom izvješću ili poruci voditelju.
- TypeScript strict, bez `any` i `@ts-ignore`, bez TODO oznaka, lažnih funkcija i mrtvog koda. Identifikatori engleski,
  komentari hrvatski i samo kad objašnjavaju *zašto*. Tekst za igrača: hrvatski (formalno, "Vi") i engleski.
- U petljama koje se izvode svaki okvir ne alocirati objekte. Sve što se pretplati ili zauzme GPU mora imati `dispose()`.
- Moduli međusobno uvoze samo iz `../shared`; povezuje ih `web/src/game`. `three` smiju uvoziti samo `render`, `actors`, `lifts`, `game`.
- Bez naziva, logotipa, modela i zvukova iz drugih igara. Preuzeti sadržaj samo CC0 ili CC BY, uz zapis u `CREDITS.md`.
- Privremene datoteke idu u `skijanje/playground/` ili `/tmp`, nikada u git. Stroj ima 4 jezgre i nema GPU: ne pokretati
  teške poslove usporedno i ugasiti svaki proces koji ste pokrenuli (samo svoj).
- Commit: samo vlastite putanje, `git add <putanje>` pa `git commit -m "..." -- <putanje>`; bez `push`, bez `git add -A`,
  bez mijenjanja grane, bez `stash`/`reset`. Ako postoji `index.lock`, pričekati i ponoviti. Poruka na hrvatskom, a na kraju:

      Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
      Claude-Session: https://claude.ai/code/session_011QuhJQpQNv7EfQnqzcMW7R

- Ništa ne tvrditi bez pokretanja. Što nije provjereno, to se izričito kaže.

## Koordinate i mjere

- Metri, sekunde, radijani, kilogrami. Y je gore, +X istok, +Z jug (niz planinu). Karta: x, z ∈ [-1536, 1536].
- `heading` (yaw) ψ: smjer `(-sin ψ, 0, -cos ψ)` kao Three.js/Godot `rotation.y`; ψ = π gleda niz planinu (+Z). Pozitivan prirast = ulijevo.
- `steer`, `lean` > 0 znači udesno.
- Vrh oko z = -1050, y ≈ 1720; dolina oko z = +1050, y ≈ 1200.

## Zajednički podaci (`shared/`)

Sve nastaje naredbom `python3 tools/planina.py` (deterministički). Obje igre čitaju iste datoteke.

- `planina/planina.json`: tip `MountainData` iz `web/src/shared/mountain-types.ts` (izvor istine za oblik).
- `planina/visine.bin`: gzip; 1025x1025 `uint16` LE nakon predikcije (`r = v - left - up + upleft` mod 65536; izvan ruba 0), po recima z pa x.
  `h = minHeight + v * heightScale`. To su **kontrolne točke** uniformnog kubnog B-splinea razmaka 3 m; visina i normala uvijek se računaju
  iz B-splinea (C2 glatko), nikad linearno.
- `planina/maske.bin`: gzip; 4 ravnine 1025x1025 `uint8`, svaka s istom predikcijom mod 256:
  0 `sdf` udaljenost do ruba staze (`(v-128)/4` m, pozitivno = na stazi), 1 `ice`, 2 `rock`, 3 `forest`.
- `planina/bocno.bin`: gzip; 1025x1025 `int16` (predikcija mod 65536), bočni pomak od osi najbliže staze u cm (za brazde ratraka), 0 daleko od staza.
- `planina/drvece.bin`, `planina/stijene.bin`: gzip; zapisi od 8 bajtova: `uint16 x`, `uint16 z` ((c+1536)/3072*65535), `uint8 vrsta`,
  `uint8 mjerilo` (0,5 + v/255*1,5), `uint8 zakret` (v/256*2π), `uint8 nijansa`. Sortirano po pločicama 96x96 m (red z, pa x).
- `planina/daljina.bin`: gzip; 257x257 `uint16` (ista predikcija), udaljene planine na 24576x24576 m oko ishodišta; visina iz `farMinHeight`, `farHeightScale`.
- Grbe (moguli) i valovi nisu u mreži nego se zbrajaju analitički (`mogulHeight` u `web/src/world`), prema `moguls` u JSON-u.
  Skakaonice su zasebna tijela (`kickers`): fizika uzima višu od visine terena i skakaonice.
- `uvjeti.json`: boje, svjetlo i magla za `day`, `sunset`, `night`, `snow` (jednako za obje igre).
- `fizika.json`: sve konstante modela skijanja (tip `PhysicsConfig`).
- `tekstovi.json`: `{ "kljuc": { "hr": "...", "en": "..." } }`.
- `modeli/*.glb`: modeli s bojama po vrhu i ugrađenom ambijentalnom okluzijom; `zvuk/*.ogg`.

## Teren (obje igre)

32x32 pločice po 96 m, razine 1,5 / 3 / 6 / 12 / 24 m po segmentu, sa „suknjama“. Brazde, sjaj i sitni reljef nastaju u shaderu.

## Moduli preglednika

| Mapa | Sadržaj | Ulazna točka (`index.ts`) |
|---|---|---|
| `src/shared` | tipovi, matematika, i18n, postavke | voditelj |
| `src/world` | dekodiranje, visina, podloga, prepreke, najbliža staza | `loadMountain(base, onProgress): Promise<IMountain>` |
| `src/physics` | model skijaša (isti u GDScriptu) | `createSkier(m, cfg): ISkierSim` |
| `src/race` | utrke, vrata, vremena, medalje, duh, računalni protivnici | `createRaceSession(...)`, `createAiDriver(...)` |
| `src/render` | teren, nebo, svjetlo, drveće, čestice, tragovi, oprema staza | `createSceneRenderer(...)` |
| `src/actors` | model skijaša, IK animacija, ostali skijaši | `createSkierActor(...)`, `createCrowd(...)` |
| `src/lifts` | sjedežnica, gondola, vučnica: kinematika, ukrcaj, prikaz | `createLifts(...)` |
| `src/ui` | izbornici, HUD, dodir, tipkovnica, gamepad | `createUI(...)`, `createInput(...)` |
| `src/audio` | zvuk i glazba | `createAudio(...)` |
| `src/game` | petlja i spajanje | voditelj |

Točni potpisi su u `web/src/shared/contracts.ts`.
