# Minecode

Izvorna 3D voxel igra preživljavanja na plutajućim otocima, za preglednik na mobitelu i računalu.
Velika oluja razlomila je zemlju. Skupljajte materijale, gradite sklonište, kujte Srce svjetionika i
upalite pet svjetionika kako biste otocima vratili život.

Igra radi potpuno u pregledniku, bez poslužitelja i računa. Svjetovi se spremaju na uređaj (IndexedDB),
stoga brisanje podataka preglednika briše i svjetove.

## Pokretanje

Potreban je Node.js 22.12 ili noviji i preglednik s podrškom za WebGL 2.

```bash
npm ci
npm run dev        # razvoj: http://localhost:5173
npm run build      # provjera tipova i izgradnja u dist/
npm run preview    # pregled izgrađene igre: http://localhost:4173
```

`npm run dev` ispisuje i mrežnu adresu, pa igru možete otvoriti mobitelom spojenim na istu mrežu.

## Upravljanje dodirom

Držite uređaj vodoravno.

| Radnja | Kako |
| --- | --- |
| Kretanje | palica: dodirnite i povucite lijevu stranu zaslona; puni otklon je trčanje |
| Pogled | povucite prstom preko ostatka zaslona |
| Skok | gumb Skok; prepreke visine jednog bloka prelazite automatski |
| Kopanje i udarac | držite gumb Kopaj; istim prstom možete i gledati |
| Gradnja i uporaba | gumb Gradi |
| Let (kreativni način) | dvaput dodirnite Skok; Skok diže, gumb za spuštanje spušta |
| Predmet u ruci | dodirnite mjesto u traci |
| Ranac i pauza | gumbi pri vrhu zaslona |

Na iPhoneu za puni zaslon odaberite Podijeli, zatim Dodaj na početni zaslon.

## Upravljanje tipkovnicom i mišem

| Radnja | Tipka |
| --- | --- |
| Kretanje | W A S D ili strelice |
| Pogled | miš |
| Skok, plivanje prema gore | Space |
| Trčanje | Shift ili dvaput W |
| Oprezan hod, spuštanje u letu | C (uz postaju omogućuje gradnju umjesto uporabe) |
| Kopanje i udarac / gradnja i uporaba | lijeva / desna tipka miša |
| Traka | 1 do 8 ili kotačić |
| Ranac i izrada | E |
| Let (kreativni način) | F |
| Pauza | Esc ili P |

## Prvi koraci

1. Držite kopanje na deblu i u rancu izradite daske, omotane drške i Majstorski panj.
2. Uz panj izradite kljunac od plutnice, iskopajte olujnik i žarnik te izradite kljunac od olujnika.
3. Prije sumraka zatvorite se u sklonište. Vratna zavjesa propušta Vas, ali ne i bića, a svjetiljka ih odbija.
4. Na Olujnom ognjištu kujte tutnjit i Srce svjetionika. Kompas pokazuje najbliži ugašeni svjetionik.

## Provjere

```bash
npm test                          # jedinični testovi (Vitest)
npm run test:e2e -- --trace off   # cijela igra u pregledniku (Playwright)
```

Playwright pri prvoj uporabi na vlastitom računalu treba preglednik: `npx playwright install chromium`.

## Izmjerene performanse

Mjereno 26. 12. 2026. u Chromiumu na poslužitelju s 4 jezgre **bez grafičke kartice** (softversko crtanje).
Zato prvi stupac nije FPS prijenosnika ni mobitela; drugi pokazuje koliko vremena treba sama igra.

| Postavka (hod) | FPS uz softversko crtanje | FPS bez troška crtanja piksela | Rad igre po okviru, sredina / p95 |
| --- | --- | --- | --- |
| računalo, 1280x720, 8 chunkova, visoka kvaliteta | 12,1 | 60 | 0,8 / 1,0 ms |
| isto, procesor usporen 4 puta | nije mjereno | 58,5 | 2,9 / 4,0 ms |
| mobitel, 863x360, 4 chunka, niska kvaliteta | 46,4 | 60 | 0,6 / 0,8 ms |
| isto, procesor usporen 4 puta | nije mjereno | 60 | 2,0 / 2,8 ms |

Cilj od 60 FPS na prijenosniku i 30 FPS na mobitelu time nije potvrđen na stvarnom uređaju. Provjerite ga
uključivanjem mogućnosti Postavke, Prikaz statistike.

## Objava

Svaki push na granu `main` pokreće `.github/workflows/pages.yml`: testove, izgradnju i objavu na GitHub
Pages. U postavkama repozitorija jednom je potrebno odabrati Settings, Pages, Source: GitHub Actions.

Građa projekta opisana je u [ARCHITECTURE.md](ARCHITECTURE.md), a odluke u [DECISIONS.md](DECISIONS.md).
