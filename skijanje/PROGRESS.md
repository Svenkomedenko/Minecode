# Napredak: „Bijeli rub“ (skijaška igra za preglednik i Meta Quest)

Sva su vremena u UTC-u i očitana naredbom `date -u`.

| Oznaka | Vrijeme |
|---|---|
| Početak rada | 2026-12-27 23:52:17 |
| Predviđeni kraj 1. faze (preglednik, 4 h) | 2026-12-28 03:52 |
| Predviđeni kraj 2. faze (VR, 8 h) | 2026-12-28 11:52 |

## Odluke

| Odluka | Razlog |
|---|---|
| Igra je u mapi `skijanje/` postojećeg repozitorija | Nova mapa umjesto novog repozitorija: radi se na zadanoj grani, a postojeća igra ostaje netaknuta |
| Naziv „Bijeli rub“ (engl. „White Edge“) | Izvoran naziv; rub skije i bijeli snijeg |
| Jedan generator planine (`tools/planina.py`) i jedan skup podataka za obje igre | Iste staze, liftovi, utrke i konstante fizike |
| Godot 4.7.2 iz Debiana (sid, u `/opt/sid`), Android knjižnice s Mavena | GitHub izdanja i `downloads.godotengine.org` nisu dostupni iz ove okoline |
| Monado (simulirane naočale) kao OpenXR simulator | Naočale nisu spojene; Meta XR Simulator nema verziju za Linux |
| VR lanac alata gradi se već tijekom 1. faze | To je najveći rizik projekta; rad ide usporedno |

## Plan

1. Istraživanje (tehnika, skijališta, liftovi, igre, VR smjernice): u tijeku.
2. Zajednički podaci: planina, modeli, zvuk, tekstovi, fizika: u tijeku.
3. Preglednik: fizika, utrke, prikaz, liftovi, sučelje, zvuk, zatim spajanje i 20+ testova.
4. VR: najjednostavniji APK, prijenos podataka i fizike, upravljanje tijelom, liftovi, utrke, udobnost, 60+ testova.
5. Kritički pregledi i popravci na kraju svake faze; završna izrada, provjera i izvješće.

## Dnevnik

- 23:52 Provjera alata: Node 22, Python 3.13, JDK 21, Gradle i ffmpeg postoje; Godot, Blender, Android SDK i adb ne postoje. Nema GPU-a, 4 jezgre, 15 GB memorije.
- 23:57 Ugovor arhitekture i tipovi zapisani (`ARHITEKTURA.md`, `web/src/shared`).
- 23:58 Pokrenuto deset usporednih agenata: tri za istraživanje i VR alat, sedam za sadržaj i module preglednika.
- 00:03 Izrađen prvi potpisani APK (najjednostavniji prizor) naredbom `tools/build-apk.sh`.
- 00:09 Jezgra fizike u TypeScriptu gotova; pokrenuti i agenti za prijenos na GDScript i upravljanje tijelom.
- 00:13 **Prekid**: svi su agenti stali jer je dosegnuto petosatno ograničenje uporabe računa (poništenje u 03:50). Rad se nije sam nastavio.
- 10:51 Nastavak. Do prekida je stvarno rađeno 21 minutu; prekid od 10 h 38 min ne ubraja se u 12 sati rada.
  Rokovi se zato pomiču: 1. faza do 14:30, 2. faza do 22:30. Zakazana je automatska provjera u 16:02 za slučaj novog prekida.
- 16:02: nastavak nakon druge stanke zbog ograničenja uporabe (11:08 do 16:02, bez rada). Dovršeno do tada: planina, fizika, utrke, liftovi, sučelje, zvuk, VR alat, upravljanje tijelom, VR jezgra. Prva cijela igra u pregledniku radi s privremenim likom skijaša. Rokovi se pomiču za trajanje stanke.
