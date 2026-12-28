# VR alat: od Godota do APK-a za Meta Quest

Stanje: 28. 12. 2026. Oznaka **[mjereno]** znači da je tvrdnja provjerena na ovom stroju, **[izvor]** da je preuzeta iz dokumentacije ili izvornog koda, a **[neprovjereno]** da je tek treba potvrditi. APK nije pokrenut ni na jednim pravim naočalama.

## Odluke ukratko

| Pitanje | Odluka |
|---|---|
| Iscrtavanje | **Mobile (Vulkan)**; pričuva je Compatibility |
| Zaglađivanje | MSAA 4x (`msaa_3d=2`), bez FXAA, SMAA i TAA |
| Foveacija | razina 3, dinamička |
| Razlučivost | mijenja se s `OpenXRInterface.render_target_size_multiplier`, nikada sa `scaling_3d` |
| Osvježavanje | cilj 72 Hz; fizika radi istim korakom |
| Application SpaceWarp | ne računati na njega |
| Fizika skijanja | GDScript; C++ je izvediv ako mjerenje na naočalama pokaže potrebu |

## Naredbe

Sve se pokreće kao root iz mape `skijanje/`.

```bash
tools/setup-toolchain.sh                  # jednom; build-apk.sh ga poziva sam ako alat nedostaje
tools/build-apk.sh --release              # builds/bijeli-rub-<verzija>.apk
tools/build-apk.sh --debug                # builds/bijeli-rub-<verzija>-debug.apk
tools/check-apk.sh builds/bijeli-rub-0.1.0.apk
tools/run-desktop.sh [scenarij] [izlaz]   # bez OpenXR-a
tools/run-xr-sim.sh  [scenarij] [izlaz]   # kroz OpenXR i simulirane naočale
tools/godot.sh --path vr --import         # bilo koja naredba Godota
adb install -r builds/bijeli-rub-0.1.0.apk
```

`sid-run.sh` priključuje chroot pri svakom pozivu, u vlastitom prostoru priključaka i procesa. Nakon ponovnog pokretanja stroja ne treba ništa ručno priključivati, a nakon prekida ne ostaju zaostali procesi. Usporedna pokretanja simulatora su moguća jer svako dobiva svoj priključak.

APK-ovi se ne spremaju u git. Verzija se mijenja u `vr/export_presets.cfg` (`version/name`, `version/code`).

### Što izgradnja radi

1. `vr_podaci.py` prepisuje `shared/` u `vr/podaci/`, a sam poziva `vr_teksture.py` ako postoji.
2. Slaže čisti predložak za Android i uvozi resurse.
3. Izvozi kroz Xvfb i lavapipe, jer „shader baker“ ne radi uz `--headless`.
4. `check-apk.sh` provjerava potpis, poravnanje, manifest, dozvole, knjižnice i prisutnost podataka planine.

Izgradnja s popunjenom pohranom traje oko 1 do 1,5 minuta **[mjereno]**.

U APK ulaze resursi koje Godot prepoznaje te `podaci/*.bin` i `podaci/*.json`. U Godotovu filtru `*` obuhvaća i kosu crtu, pa ti uzorci vrijede i za podmape; to je potvrđeno datotekom `podaci/zvuk/zvukovi.json` **[mjereno]**. Drugi vlastiti nastavak treba dodati u `include_filter`. Mapa `tests/` isključena je iz oba načina izgradnje jer dijele isti predložak izvoza.

### Ključ za potpisivanje

Ključ je u `~/.keys/bijelirub.keystore`, a lozinka u `~/.keys/bijelirub.keystore.pass`. **Postoji samo u ovom privremenom spremniku i treba ga pohraniti na sigurno mjesto.** Bez istog ključa nova se inačica ne može instalirati preko stare, nego se igra mora najprije ukloniti, zajedno sa spremljenim napretkom.

## Inačice

| Sastavnica | Inačica | Odakle |
|---|---|---|
| Godot | 4.7.2.stable (Debian `4.7.2+ds-1`) | Debian sid, `/opt/sid` |
| Predložak za Android | `org.godotengine:godot` 4.7.2 | Maven Central, izvori preko jsDelivra |
| Android SDK | platforma 36, build-tools 36.1.0, platform-tools 37.0.4 | dl.google.com, `/opt/android-sdk` |
| Monado | 25.0.1 | Debian sid |
| Mesa lavapipe | 26.3.3 | Debian sid |
| NDK i godot-cpp (samo proba) | r29 (29.0.14206865), 10.0.1-stable | dl.google.com, jsDelivr |

Debian sid se mijenja. Nova instalacija može donijeti noviji Godot; skripta tada uzima predložak iste inačice, ali cijeli postupak treba ponovno provjeriti.

## APK

`hr.bijelirub.vr`, samo arm64-v8a, `minSdk` 32, `targetSdk` 34, potpis v2, oko 40 MB. Podržani uređaji su Quest 2, Pro, 3 i 3S. Jedine dozvole su `org.khronos.openxr.permission.OPENXR` i `OPENXR_SYSTEM`. **[mjereno]**

- Meta traži cilj API 34 za aplikacije stvorene od 15. 1. 2027. ([Meta](https://developers.meta.com/horizon/blog/meta-quest-apps-android-14-march-1), [manifest](https://developers.meta.com/horizon/resources/publish-mobile-manifest/)).
- Dodatak Godot OpenXR Vendors nije uključen: njegov uređivački dio nije dostupan iz ovog okruženja. Jezgra Godota od inačice 4.6 sama donosi učitavač OpenXR-a, osvježavanje i foveaciju **[izvor]**. Kategoriju `com.oculus.intent.category.VR` dodaje `vr/addons/quest_export`.

## Simulator i snimke

`run-xr-sim.sh` pokreće Monado s pogonom „remote“. Igra prolazi kroz pravi OpenXR: sesiju, akcije, dvije slike i kompozitor. `run-desktop.sh` isti scenarij vodi bez OpenXR-a, objavom praćenih uređaja u `XRServeru`; brži je i prikladan za provjeru izgleda i logike.

Snimke su zadano u `/tmp/bijeli-rub-snimke/{xr,desktop}`:

- `<ime>.png`: mono pogled iz položaja glave, 1280x720
- `<ime>-oci.png`: oba oka iz kompozitora (samo simulator uz `KOMPOZITOR=xcb`)

Uz svaku snimku ispisuju se položaji koje igra doista vidi. Izlaz `SIM: OpenXR stanje sesije 5` znači da je sesija u žarištu.

| Varijabla | Zadano | Značenje |
|---|---|---|
| `XR_SCALE` | 60 | postotak od 960x1080 po oku |
| `FPS` | 72 | okvira po sekundi igre, ne stvarnog vremena |
| `MSAA` | iz projekta | `0`, `2` ili `4` |
| `KOMPOZITOR` | `xcb` | `null` je bez prozora i bez slike očiju |
| `KOMPOZITOR_HZ` | 20 | ritam kompozitora |
| `MONADO_PORT` | prvi slobodan | priključak pogona „remote“ |
| `VANJSKO` | prazno | `1` prepušta upravljanje programu `xr-remote.py` |
| `SCENE`, `RENDERER` | iz projekta, `mobile` | scena i način iscrtavanja |

### Scenarij

```json
{
  "duration": 4.0,
  "keys": [
    { "t": 0, "head": { "pos": [0, 1.7, 0], "rot": [0, 0, 0] } },
    { "t": 2, "head": { "rot": [-10, 25, 0] },
      "left": { "pos": [-0.4, 1.2, -0.5], "trigger": 1, "stick": [0, 1] },
      "right": { "squeeze": 1, "a": 1 } }
  ],
  "shots": [ { "t": 1.5, "name": "okret" } ]
}
```

Vrijeme je u sekundama igre, položaji u metrima, a `rot` u stupnjevima po osima x, y, z. Ručice još imaju `b`, `menu` i `stick_click`. Prijelazi su linearni. Dio izostavljen u sljedećem ključu zadržava vrijednost prethodnog, ali samo do tog ključa: **trajni položaj ponovite u svakom ključu**, inače se vraća na zadani (glava 0, 1.7, 0; ruke ±0.25, 1.1, −0.35).

### Upravljanje izvana: `xr-remote.py`

```bash
VANJSKO=1 MONADO_PORT=4242 tools/run-xr-sim.sh scenarij.json &
tools/xr-remote.py play scenarij.json [--speed 1] [--rate 90] [--loop]
tools/xr-remote.py hold '{"head":{"pos":[0,1.5,0]},"right":{"trigger":0.8}}' --seconds 20
```

Kao knjižnica nudi `Remote`, `Timeline`, `State` i `Controller`; primjer je na vrhu datoteke. Obje su naredbe provjerene uz Monado; uz `hold` su položaji, kutovi i okidač u igri bili jednaki poslanima **[mjereno]**. Kad se simulator ugasi, program javlja prekid veze i završava s kodom 1.

`xr-remote.py` radi u stvarnom vremenu, a simulirana igra sporije od njega. Za ponovljive provjere koristite scenarij koji vodi sam simulator. Monado prima samo jednu vezu.

### Brzina programskog iscrtavanja **[mjereno]**

Najmanja probna scena, 4 s igre, 4 jezgre, uz opterećenje drugih poslova. Brojke su okvirne; prava planina bit će sporija.

| Način | Veličina oka | MSAA | FPS | Medijan okvira | Trajanje |
|---|---|---|---|---|---|
| simulator | 576x648 | 4x | 72 | 191 ms | 57 s |
| simulator | 384x432 | 4x | 72 | 148 ms | 44 s |
| simulator | 384x432 | bez | 72 | 106 ms | 44 s |
| simulator | 240x270 | bez | 72 | 51 ms | 24 s |
| simulator | 384x432 | bez | 24 | 59 do 151 ms | 14 do 21 s |
| radna površina | 1280x720 | 4x | 24 | 43 ms | 8,6 s |

Stvarno vrijeme nije postignuto ni u jednoj postavi. Najbliže je 384x432 bez MSAA uz 24 okvira po sekundi igre, oko 3,5 do 5 puta sporije od stvarnog vremena:

```bash
XR_SCALE=40 MSAA=0 FPS=24 tools/run-xr-sim.sh scenarij.json
```

Na snimci te razlučivosti prizor je jasno prepoznatljiv. Slika od 240x270 nije vizualno ocijenjena, pa je koristite samo za provjeru tijeka. Zbog `--fixed-fps` vrijeme igre ne ovisi o brzini stroja. **Ove brojke ne govore ništa o brzini na Questu.**

## Iscrtavanje: zašto Mobile

- Dokumentacija Godota 4.7 preporučuje Mobile za samostalne naočale poput Questa 3 ([Setting up XR](https://docs.godotengine.org/en/4.7/tutorials/xr/setting_up_xr.html)). Dodatak Vendors 5.2.0 to isto predlaže od Godota 4.7 (popis promjena, #523).
- Stranica [Deploying to Android](https://docs.godotengine.org/en/4.7/tutorials/xr/deploying_to_android.html) još sadrži staro upozorenje u korist Compatibilityja. Do 4.7 je to i bila uobičajena preporuka; [W4 Games](https://www.w4games.com/blog/w4-games-news-1/where-every-millisecond-counts-optimizing-godot-for-standalone-xr-159) opisuje rad na izjednačavanju brzine i namjeru Mete i Googlea da napuste OpenGL.
- Samo Vulkan ima prethodno prevođenje cjevovoda, „ubershadere“ i „shader baker“, dakle obranu od zastoja usred spusta.

Prije konačne odluke treba izmjeriti obje inačice na Questu 2. Usporedba brzine na uređaju ovdje nije napravljena.

### Brzi put koji se lako izgubi

Mobile je brz dok cijeli prizor ostaje u jednom prolazu s podprolazima. Prema izvornom kodu (`render_forward_mobile.cpp`) taj put prekidaju:

- sjaj (glow), dubinska oštrina i automatska ekspozicija
- FXAA i SMAA
- `scaling_3d` različit od 1
- shaderi koji čitaju `screen_texture` ili `depth_texture`
- učinci kompozitora prije ili nakon prozirnih tijela
- pozadina vrste Canvas

Iste stvari isključuju i podslike uz foveaciju. Zato svjetlucanje snijega, maglu i zamračenje rubova treba raditi u samim materijalima ili mrežom ispred kamere.

## Postavke

| Postavka | Vrijednost | Napomena |
|---|---|---|
| `rendering/renderer/rendering_method.mobile` | `mobile` | |
| `rendering/anti_aliasing/quality/msaa_3d` | 2 (4x) | ne mijenjati tijekom igre: ponovno se prevode cjevovodi |
| `rendering/textures/vram_compression/import_etc2_astc` | `true` | bez toga izvoz za Android nema teksture |
| `xr/openxr/foveation_level` | 3 | 0 do 3; svojstvo `foveation_level` radi i tijekom igre |
| `xr/openxr/foveation_dynamic` | `true` | |
| `xr/openxr/foveation_with_subsampled_images` | `true` | zadano; samo Vulkan |
| `xr/openxr/foveation_eye_tracked` | zadano `true` | na Questu Pro traži dozvolu za praćenje očiju; razmotriti `false` |
| `rendering/rendering_device/pipeline_cache/enable` | `true` | zadano; sprema cjevovode na uređaj |
| `rendering/driver/threads/thread_model` | 1 | zasebna dretva (2) označena je pokusnom i može srušiti igru |
| `shader_baker/enabled` (izvoz) | `true` | unaprijed prevodi u SPIR-V |

Na tableti i računalu foveacija se uz MSAA ne primjenjuje, pa se njezin izgled u simulatoru ne vidi **[izvor]**.

**Osvježavanje.** `get_available_display_refresh_rates()` vraća popis, a `display_refresh_rate` postavlja vrijednost. `xr_start.gd` bira cilj i prema njemu postavlja `Engine.physics_ticks_per_second`. Ne zapisujte 72 na drugim mjestima.

**Procesor i grafika.** `OpenXRInterface.set_cpu_level()` i `set_gpu_level()` traže višu ili nižu razinu rada.

**Teksture.** Uvoz u ASTC radi i uz `--headless`: probna slika dala je `.astc.ctex` **[mjereno]**. Teksture u 3D prizoru trebaju `compress/mode=2`; za ASTC umjesto ETC2 uključite i `compress/high_quality=true`.

### Zastoji i učitavanje

1. Nevidljive primjerke svih učinaka (prskanje snijega, tragovi, zastavice) stavite u prizor tijekom učitavanja, da se cjevovodi prevedu unaprijed ([Pipeline compilations](https://docs.godotengine.org/en/4.7/tutorials/performance/pipeline_compilations.html)).
2. Tijekom spusta ne uključujte nove vrste svjetla, sjena ni MSAA.
3. Do prvog okvira sustav prikazuje `vr_splash.png` (`com.oculus.ossplash`, [Meta](https://developers.meta.com/horizon/documentation/native/android/mobile-splash/)).
4. Početna scena treba biti mala. Planinu učitavajte s `ResourceLoader.load_threaded_request()`, a mreže slažite u dijelovima, kako bi naočale stalno dobivale okvire. Dug posao u `_ready()` zamrzava sliku ispred očiju.

### Application SpaceWarp

Ne računajte na njega. Jezgra ima `xr/openxr/extensions/frame_synthesis` (XR_EXT_frame_synthesis), ali nije potvrđeno da ga Quest podržava. Drugi put, XR_FB_space_warp, traži dodatak Vendors, koji ovdje nije dostupan ([Vendors 4.0](https://godotengine.org/article/godot-openxr-vendors-plugin-400/)). Tehnika uz to crta upola rjeđe, što se kod bliskih štapova i brzog snijega može vidjeti kao izobličenje ([Meta](https://developers.meta.com/horizon/documentation/native/android/mobile-asw/)).

## GDScript ili C++

GDScript je dovoljan za jednog skijaša i nekoliko protivnika. Milijun koraka jednostavne integracije spusta trajao je 117 do 148 ms u GDScriptu i 39 ms u C++-u, dakle oko 3 do 4 puta sporije **[mjereno, na ovom procesoru, ne na Questu]**.

GDExtension je izvediv: godot-cpp 10.0.1 i NDK r29 izgradili su probnu knjižnicu za x86_64 za 18 s i za arm64 za 12 s, uz ograničen popis razreda. Inačica za x86_64 učitana je i izvršena u Godotu; arm64 je ispravno poravnat na 16 kB, ali nije stavljen u APK ni pokrenut **[mjereno]**. Proba je u `/opt/src/proba-ext`, izvan repozitorija.

Prije prelaska na C++ izmjerite na naočalama. Najprije uklonite stvaranje objekata u `_physics_process` i koristite tipizirane varijable i `Packed*Array`. Kandidati za C++ su uzorkovanje visina i slaganje mreža, ne pravila igre.

## Zamke

- Monado 25.0.1 uz prozor `xcb` ne gasi se uredno; skripta ga nakon 2 s prekida silom.
- `KOMPOZITOR=null` prijavljuje 20 Hz i oko od 320x240, te ne daje sliku očiju.
- Slika glavnog pogleda je crna ako se čita izravno, jer Godot crta u slike OpenXR-a. Zato simulator koristi zaseban pogled.
- Sesija može početi prije učitavanja scene, pa se `session_begun` propusti; `xr_start.gd` zato provjerava i stanje.
- Simulirane ručice prijavljuju se kao Valve Index, a ne Touch. Raspored gumba na Questu treba provjeriti na uređaju.
- Pri gašenju se ispisuju `XR_ERROR_SESSION_NOT_STOPPING` i dva zaostala RID-a; ne utječu na rezultat.
- Posrednik odbija previše usporednih preuzimanja (HTTP 429), pa Gradle radi s dva radnika.
- Izvor intencija u predlošku nije dovoljan: Godot pri spajanju manifesta zadržava samo atribute aktivnosti.

## Nije provjereno

- pokretanje, brzina, toplina i trajanje baterije na bilo kojem Questu
- vibracija, stvarni raspored gumba i granice prostora za igru
- učinak foveacije i podslika
- slika za učitavanje i prvo pokretanje na uređaju
- pregled u Metinoj trgovini

Android emulator ovdje ne može raditi jer nema `/dev/kvm`.

## Ostali izvori

- [OpenXR settings](https://docs.godotengine.org/en/4.7/tutorials/xr/openxr_settings.html), [A better XR start script](https://docs.godotengine.org/en/4.7/tutorials/xr/a_better_xr_start_script.html)
- [godot_openxr_vendors](https://github.com/GodotVR/godot_openxr_vendors), [godot-cpp](https://github.com/godotengine/godot-cpp), [Monado](https://monado.freedesktop.org/)
- izvorni kod Godota 4.7.2 i Monada 25.0.1 iz Debianovih izvornih paketa

Stranice dokumentacije Godota čitane su iz njihova izvornog teksta za 4.7, jer su same stranice iz ovog okruženja nedostupne. Članci W4 Gamesa i najava Vendors 4.0 poznati su samo iz sažetka pretraživanja.
