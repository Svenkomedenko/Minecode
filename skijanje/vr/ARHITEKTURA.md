# Arhitektura VR izvedbe (Godot 4.7, GDScript, OpenXR, Meta Quest)

Vrijede sva pravila iz `../ARHITEKTURA.md` (koordinate, podaci, commit, izvornost, poštenje). Dodatno:

- GDScript s navedenim tipovima posvuda (`untyped_declaration` tretira se kao greška). Klase `class_name` s prefiksom prema tablici.
- Svaki okvir: bez novih polja, rječnika, `Callable` vezanja i čvorova. Fizika se računa u `PackedFloat32Array`/članovima klase.
- Proračun za Quest 2 pri 72 Hz: CPU igre < 4 ms, najviše 120 poziva crtanja i 350 tisuća trokuta (pojedinačno, prije dva oka; multiview crta oba oka odjednom).
- Bez naknadne obrade, bez dinamičnih sjena, bez providnosti preko cijelog zaslona. Boje, magla i tonsko preslikavanje računaju se u materijalu.
- Kameru pomiče samo `XROrigin3D` i uvijek je uspravan. Ništa ne smije nagnuti ni zatresti obzor.
- Ništa se ne učitava ni stvara u jednom okviru dulje od 5 ms nakon prve slike: učitavanje ide preko `ResourceLoader.load_threaded_request` i `WorkerThreadPool`.

## Podaci

`python3 tools/vr_podaci.py` pretvara `shared/` u oblik koji Godot čita bez računanja i zapisuje u `vr/podaci/`:

| Datoteka | Sadržaj |
|---|---|
| `visine.bin` | 1025x1025 `float32` LE, kontrolne točke B-splinea u metrima (`FileAccess.open_compressed`, ZSTD, ili sirovo) |
| `maske.bin` | 4 x 1025x1025 `uint8`: sdf, ice, rock, forest |
| `bocno.bin` | 1025x1025 `int16` |
| `teksture/*.png` ili `.res` | normale (1,5 m), maske, sjene i zaklonjenost po uvjetima, izračunate unaprijed |
| `drvece.bin`, `stijene.bin` | `float32` zapisi po blokovima, spremni za `MultiMesh.buffer` |
| `planina.json`, `fizika.json`, `uvjeti.json`, `tekstovi.json`, `medalje.json` | preslike |
| `modeli/*.glb`, `zvuk/*.ogg` | preslike |

`vr/podaci/` je u gitu samo ako ukupno ima manje od 40 MB; inače ga izrađuje skripta prije izrade APK-a.

## Moduli

| Mapa | Klase | Zadatak |
|---|---|---|
| `scripts/world` | `Mountain` | visina, normala, podloga, prepreke, najbliža staza: isti rezultati kao `web/src/world` (`shared/planina/provjera.json`) |
| `scripts/physics` | `SkierSim`, `SkierState`, `SkiInput` | doslovan prijenos `web/src/physics` (`shared/provjera-fizike.json`) |
| `scripts/race` | `RaceSession`, `AiDriver`, `FreeDriver`, `Ghost` | prijenos `web/src/race` |
| `scripts/render` | `WorldView` | teren (visina iz teksture u vertex shaderu), nebo, drveće, objekti, tragovi, čestice, uvjeti |
| `scripts/actors` | `SkierActor`, `Crowd` | drugi skijaši; prijenos `web/src/actors/pose.ts` |
| `scripts/lifts` | `LiftSystem` | prijenos `web/src/lifts/kinematics.ts` i prikaz |
| `scripts/xr` | `XrRig`, `BodyControl`, `Comfort`, `Haptics`, `HandsView` | praćenje, upravljanje tijelom, udobnost, skije i rukavice igrača |
| `scripts/ui` | `VrMenu`, `VrHud`, `Texts` | izbornici u prostoru, zapešće, natpisi |
| `scripts/audio` | `GameAudio` | prijenos `web/src/audio/mix.ts` |
| `scripts/game` | `Game`, `Storage`, `Tutorial` | voditelj |
| `tests` | `TestRunner`, scenariji | pokretanje igre sa snimljenim pokretima, mjerenja i snimke zaslona |

## Ulaz tijela

`BodyControl.update(dt, head: Transform3D, left: Transform3D, right: Transform3D, buttons: XrButtons) -> SkiInput`.
Prima položaje u prostoru igranja, bez obzira dolaze li iz naočala ili iz snimke, pa su testovi i igra isti kod.
