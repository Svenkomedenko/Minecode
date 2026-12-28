# Bijeli rub

Skijaška igra u dvije inačice: za **web-preglednik** i za **naočale Meta Quest** (2, 3, 3S). Obje koriste istu planinu, iste staze, liftove, utrke i istu fiziku.

Što možete raditi: slobodno skijati po pet staza i izvan njih, voziti se gondolom, sjedežnicom i vučnicom, natjecati se u slalomu, veleslalomu i spustu protiv protivnika ili vlastitog duha te proći kratku obuku. Vrijeme može biti sunčano, sa zalaskom, noćno pod reflektorima ili sa snježnim oborinama. Sučelje je na hrvatskom i engleskom.

## Igra u pregledniku

Gotova se igra nalazi u mapi `web/dist`. Preglednici iz sigurnosnih razloga ne pokreću takvu igru dvoklikom na datoteku, nego preko malog poslužitelja:

1. Instalirajte [Node.js](https://nodejs.org) (inačica 20 ili novija).
2. Otvorite naredbeni redak u ovoj mapi (`skijanje`) i upišite: `npx serve web/dist`
3. Otvorite adresu koju naredba ispiše (obično `http://localhost:3000`).

Umjesto Nodea može poslužiti i Python: `python3 -m http.server 8080 --directory web/dist`, zatim otvorite `http://localhost:8080`.

Za objavu na internetu cijeli sadržaj mape `web/dist` prenesite na bilo koji poslužitelj za statične stranice. Poseban program na poslužitelju nije potreban.

### Upravljanje

| Radnja | Tipkovnica | Kontroler | Dodir |
|---|---|---|---|
| Skretanje | A i D ili strelice | lijeva palica | povlačenje po lijevoj polovici zaslona |
| Jaje, a na ravnom odguravanje | W ili strelica gore | RT | gumb za jaje |
| Plug (kočenje) | S ili strelica dolje | LT | gumb za plug |
| Jači rubnik | Shift | RB | povlačenje do kraja |
| Bočno zaustavljanje | Q ili X | B | gumb za plug povučen prema dolje |
| Skok (držite pa otpustite) | razmak | A | gumb za skok |
| Ukrcaj na lift | E | X | gumb na zaslonu |
| Kamera, pauza, ispočetka | C, P, R | Y, Start, Back | gumb za pauzu |

Potpun popis za sva tri načina nalazi se u izborniku pod „Upravljanje i tehnika“.

## Igra na Meta Questu

Instalacijska datoteka je u mapi `builds`: `bijeli-rub-<inačica>.apk`. Budući da igra nije iz službene trgovine, instalira se u tri koraka.

### 1. Uključite način za razvojne programere (samo jednom)

1. U mobilnoj aplikaciji **Meta Horizon** odaberite svoje naočale, zatim postavke naočala i **Developer mode** (Način za razvojne programere) te ga uključite.
2. Ako aplikacija zatraži, najprije na [developers.meta.com](https://developers.meta.com) potvrdite račun i stvorite „organizaciju“ (besplatno; naziv može biti bilo koji).
3. Ponovno pokrenite naočale.

### 2. Instalirajte igru

**Najjednostavnije:** instalirajte besplatan program [SideQuest](https://sidequestvr.com) ili Metin **Meta Quest Developer Hub**, spojite naočale USB kabelom, u naočalama dopustite „USB debugging“ i u program povucite APK datoteku.

**Naredbom:** ako imate [Android platform-tools](https://developer.android.com/tools/releases/platform-tools), upišite:

```
adb install -r builds/bijeli-rub-<inačica>.apk
```

Naredba s oznakom `-r` ujedno nadograđuje postojeću instalaciju i čuva rekorde.

### 3. Pokrenite igru

U naočalama otvorite **Aplikacije**, u padajućem izborniku odaberite **Nepoznati izvori** (Unknown sources) i zatim **Bijeli rub**. Pri prvom pokretanju stanite uspravno (ili sjednite, ako skijate sjedeći) i potvrdite visinu.

Osigurajte slobodan prostor od barem 2 × 2 m: igra traži naginjanje, čučanje i zamahe rukama.

### Upravljanje tijelom

| Želite | Učinite |
|---|---|
| Skrenuti | nagnite se u stranu zavoja; jači nagib daje oštriji zavoj |
| Usporiti plugom | raširite ruke nisko u stranu ili držite obje bočne tipke |
| Naglo stati | držite obje bočne tipke i odlučno se nagnite |
| Ubrzati (jaje) | čučnite i ispružite ruke ispred sebe |
| Odgurnuti se | zamahnite rukama kao da ubadate štapove i gurnete unatrag |
| Skočiti | čučnite i naglo se uspravite |
| Ukrcati se na lift, ustati nakon pada | desni okidač |
| Preskočiti vožnju liftom | držite desni okidač |
| Otvoriti pauzu | tipka izbornika na lijevoj ručici |
| Ponovno se centrirati | držite tipku izbornika ili odaberite centriranje u pauzi |

U postavkama možete odabrati upravljanje palicom bez pokreta tijela, sjedeći način, jačinu suženja vidnog polja, skokovito okretanje i najveću brzinu za početnike.

**Ako osjetite mučninu, odmah prekinite igru.** Za početak preporučujemo Livadu ili Medvjeđu stazu, jaku vinjetu i ograničenje od 30 km/h.

## Za razvoj

| Naredba | Učinak |
|---|---|
| `cd web && npm ci && npm run dev` | razvojni poslužitelj igre za preglednik |
| `cd web && npm run build` | provjera tipova i izrada `web/dist` |
| `cd web && npm test` i `npm run test:e2e` | testovi modula i testovi prave igre |
| `tools/build-apk.sh --release` | izrada potpisanog APK-a |
| `tools/run-vr-tests.py V01 V02` | testovi VR igre u simulatoru |

Građa je opisana u `ARHITEKTURA.md` i `vr/ARHITEKTURA.md`, a VR alat u `docs/VR-ALAT.md`. Rezultati testova su u `TESTS.md`, izvori i licencije u `CREDITS.md`, istraživanje u `RESEARCH.md`, a tijek rada u `PROGRESS.md`.
