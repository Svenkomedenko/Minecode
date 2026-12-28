# Istraživanje: kako rade skijaški liftovi

Oznake: **[I]** iz izvora, **[R]** izračun, **[F]** viđeno na fotografiji, **[P]** projektna procjena bez izvora. Stranice su dostupne samo kroz izvatke tražilice, pa brojke prije službene uporabe treba provjeriti u izvorniku. Fotografije: `jd_0203171051e`, `jd_IMG_20160123_143850`, `jd_0306161206a`, `jd_IMG_20170203_133102_901`; gondola i vučnica nisu fotografski dokumentirane.

## 1. Glavne brojke

| Veličina | Sjedežnica, fiksna | Sjedežnica, odvojiva | Gondola (10 osoba) | Vučnica sidro / tanjur |
|---|---|---|---|---|
| Brzina užeta | [2,2 m/s](https://uvp-verbund.de/documents-ige-ng/igc_by/54ff0224-bd99-42bb-9890-b74051002c6e/01b_TR_CF4%20Kleiner%20Almberglift_rev0.pdf); s trakom [do 2,8](https://www.doppelmayr.com/wp-content/uploads/2022/09/SesselFix2013_DEU-Doppelmayr.pdf) [I] | [5 m/s](https://en.wikipedia.org/wiki/Detachable_chairlift), [Zermatt 6](https://old.matterhornparadise.ch/fr/%C3%80-propos-de-nous/Remontees-de-Zermatt-Bergbahnen-AG) [I] | [6 m/s](https://doppelmayr.com/pt/produtos/referencias/10-mgd-kirchenkarbahn), [do 7](https://newsroom.doppelmayr.com/download/file/4850) [I] | [2,0 do 2,5](https://skiresort.info/ski-resort/perisher/ski-lifts/l90082), [najviše 3,5](https://bartholet.swiss/en/ropeway-systems/ski-lifts/) [I] |
| Brzina u postaji | ista kao uže | [1,0 m/s](https://www.leitner.com/fileadmin/userdaten/00-home/Ordner-Facelift/PDF_s_Logo_neu/Station_sheets/Die_LEITNER_Station_kurze_Station.pdf) [I] | 0,3 m/s [P] | ista kao uže |
| Razmak vozila | [23 m](https://lift-world.info/fr/lifts/26028/datas.htm) [I] | [36 m](https://www.remontees-mecaniques.net/bdd/reportage-3968.html) do 64,8 m, [Grizzly 45 m](https://remontees-mecaniques.net/bdd/reportage-tsd6-du-grizzly-leitner-105.html) [I] | [52 m, Giggijochbahn](https://www.lift-world.info/en/lifts/18185/datas.htm) [I] | 10 do 25 m [P] |
| Razmak u vremenu | 10,5 s [R] | 7,2 do 10,8 s [I] | 8 s [I] | [najmanje 5 s](https://www.wko.at/oe/transport-verkehr/seilbahnen/befoerderungsbedingungen-schlepplift-beiblatt.pdf) [I] |
| Kapacitet | [1400 os./h](https://uvp-verbund.de/documents-ige-ng/igc_by/54ff0224-bd99-42bb-9890-b74051002c6e/01b_TR_CF4%20Kleiner%20Almberglift_rev0.pdf) (4 osobe) [I] | [1800 do 3600](https://www.skiresort.info/ski-lifts/lift-types/alps/lift-type/6-pers-chairlifts) [I] | [2400](https://doppelmayr.com/pt/produtos/referencias/10-mgd-kirchenkarbahn) do [4500](https://doppelmayr.com/cz/produkty/reference/10-mgd-giggijochbahn) [I] | [do 1200](https://bartholet.swiss/en/ropeway-systems/ski-lifts/) [I] |
| Promjer užeta | 36 do 40 mm [P] | [42,5](https://remontees-mecaniques.net/bdd/reportage-tsd6-marmottes-garaventa-1907.html) do 46 mm [I] | [58 mm](https://skisport.com/Hinterstoder/Blog%20Bilder/Baufortschritt%2010er%20H%C3%B6ssbahn/Datenblatt%20Neue%20Ho%CC%88ss%20Bahn.pdf) [I] | 14 do 20 mm [P] |
| Razmak užadi | 4,5 m [P] | 5,2 m [P] | [6,1 m](https://skisport.com/Hinterstoder/Blog%20Bilder/Baufortschritt%2010er%20H%C3%B6ssbahn/Datenblatt%20Neue%20Ho%CC%88ss%20Bahn.pdf) do [6,4 m](https://newsroom.doppelmayr.com/download/file/4850) [I] | 2,5 m [P] |

Primjeri cijelih instalacija [I]: [fiksni četverosjed](https://www.leitner.com/en/company/references/detail/cf4-kleiner-almberglift/) 475 m, 105 m visinske razlike, 44 sjedala, 6 stupova, 90 kW; [Grizzly](https://remontees-mecaniques.net/bdd/reportage-tsd6-du-grizzly-leitner-105.html) 18 stupova, 110 sjedala, razmak 45 m; [Kirchenkarbahn](https://doppelmayr.com/pt/produtos/referencias/10-mgd-kirchenkarbahn) 1511 m, 456 m visinske razlike, 6 m/s; [Giggijochbahn](https://doppelmayr.com/cz/produkty/reference/10-mgd-giggijochbahn) 2648 m, 921 m visinske razlike, 6,5 m/s, 134 kabine.

Provjera dosljednosti [R]: razmak = brzina x interval; kapacitet = 3600 / interval x broj mjesta. Šesterosjed pri 5 m/s i 45 m ima interval 9 s i 2400 osoba na sat. Fiksni četverosjed pri 2,2 m/s i 23 m ima 10,5 s i 1377 osoba na sat, što odgovara navedenima 1400. Giggijochbahn pri 6,5 m/s i 52 m ima 8 s i 4500 osoba na sat, kako i navodi proizvođač. [Interval, a ne brzina užeta, određuje kapacitet](https://www.saminfo.com/archives/2010-2017/2018/july-2018/know-your-capacity) [I].

## 2. Mjere za modeliranje

| Dio | Mjera |
|---|---|
| Širina mjesta na sjedalu | [520 mm](https://newsroom.doppelmayr.com/download/file/4851) [I]; šesterosjed ukupno oko 3,4 m, četverosjed oko 2,3 m [R] |
| Visina sjedala iznad snijega pri ulazu | [16 do 22 inča](https://www.saminfo.com/archives/2020-2029/2023/january-2023/b77-update-january-2023), tj. 41 do 56 cm [I]; za igru 48 cm |
| Dubina sjedala / visina naslona | 50 / 50 cm [P] |
| Vješalica od užeta do sjedala | 2,8 do 3,2 m [P] |
| Zaštitna poluga | zakret 100 do 110 stupnjeva u 1,2 s, oslonac za skije 45 cm ispod sjedala [P] |
| Kabina za 10 osoba | 2,0 x 2,2 x 2,2 m, vrata 0,85 m, [širina sjedišta 460 mm](https://newsroom.doppelmayr.com/download/file/4850) [I za sjedište, ostalo P] |
| Sidro (dvoje) | drvena ili plastična prečka 1,2 m, okomita šipka 0,9 m, uže se izvlači do 8 m [P] |
| Tanjur | promjer 30 cm, šipka 2 m s oprugom [P] |
| Pogonski kolut | promjer jednak razmaku užadi ako nema skretnih kolutova: 4,5 do 6,1 m [R] |
| Stup | cijev promjera 0,6 do 1,0 m, ljestve sa strane, poprečna greda širine 6 do 7,5 m, 4 do 12 kotačića po strani [oblik F, mjere P] |
| Visina stupa | sjedežnica 8 do 15 m, gondola 10 do 25 m, vučnica 6 do 8 m [P] |
| Razmak stupova | sjedežnica: Almberg 475 m / 6 stupova daje oko 70 do 95 m [R]; za igru 60 do 100 m, gondola 100 do 200 m [P] |
| Visina sjedala iznad snijega na trasi | 4 do 10 m [P] |

Na fotografijama [F]: prvi stupovi stoje u paru odmah iza postaje, uže ulazi vodoravno i tek se iza njih obara; podnožje stupa uz stazu omotano je žutim jastukom; sjena stupa i sjedala na snijegu vrlo je uočljiva.

## 3. Provjes užeta

Za svaki raspon L dovoljna je parabola [R]: `y(t) = lerp(yA, yB, t) - 4 f t (1 - t)`, uz `f = q L^2 / (8 H)`.

- `q` je težina po metru (uže 46 mm oko 80 N/m, prazna sjedala pri 45 m oko 110 N/m, puna oko 220 N/m), `H` napetost 150 do 250 kN [P].
- Raspon 80 m, q = 190 N/m (prazna grana), H = 200 kN: f = 0,76 m, oko 1 %. Puna grana q = 300 N/m: f = 1,2 m, oko 1,5 % [R].
- Za uvjerljiv izgled: 1 do 2 % raspona kod sjedežnice, 2 do 3 % kod gondole; penjuća puna grana visi niže od povratne [P].
- Vozilo pri prolasku stupa: lagani okomiti trzaj 3 do 5 cm i niz udaraca kotačića tijekom 0,5 do 1 s [P]. Njihanje: matematičko njihalo duljine 3 m ima period 3,5 s [R]; amplituda 2 do 4 stupnja, brzo prigušena.

## 4. Vremenski tijek: odvojiva sjedežnica [redoslijed I, trajanja P]

Pravila: [štapovi u jednu ruku, pogled prema sjedalu koje dolazi, poluga se spušta čim svi sjednu](https://planetoutdoor.de/wissen/winterwissen/mit-dem-skilift-sicher-auf-die-skipiste); [poluga ostaje zatvorena do znaka pred izlazom](https://www.wko.at/oe/transport-verkehr/seilbahnen/befoerderungsbedingungen-sesselbahnen.pdf); skijaš potom odmah napušta izlaz (isti savjetnik).

| t (s) | Događaj |
|---|---|
| -8 | Skijaš staje pred rampicu (zaprega), svjetlo crveno |
| -5 | Rampica se otvara nakon prolaska prethodnog sjedala; skijaš klizi 3 m do crte ili stane na traku |
| -1,5 | Sjedalo ulazi iza leđa brzinom 1,0 m/s; pogled preko ramena |
| 0 | Dodir ispod koljena, sjedanje (0,4 s), sjedalo se blago zaljulja |
| 1,5 do 3 | Poluga se spušta, skije na oslonac |
| 5 do 8 | Ubrzanje kotačićima s 1 na 5 m/s; na 8 do 10 m to je oko 1,2 do 1,5 m/s2 [R]; hvataljka se zatvara uz metalni zvuk |
| vožnja | 1000 m traje 200 s [R] |
| kraj -20 | Znak "otvoriti polugu" oko 30 do 50 m pred postajom |
| kraj -8 | Usporenje na 1 m/s, vrhovi skija gore |
| 0 | Skije dodiruju ravninu izlaza; ustajanje |
| +1 do +3 | Klizanje niz rampu od sjedala, zatim obvezno u stranu |

- Izlaz: [prilaz, ravni dio, pa rampa koja odvodi od sjedala; prijelom treba biti jasan kut kako bi svi ustali istodobno](https://www.saminfo.com/archives/2020-2029/2021/november-2021/load-em-up) [I]; ravnina 3 do 4 m, rampa 10 do 15 m, nagib 10 do 15 % [P]. Na dvjema fotografijama rampa se zaobljeno obara odmah pokraj postaje [F].
- Fiksna: isti redoslijed, no sjedalo dolazi na 2,2 m/s; udar ublažava traka za ukrcaj koja kreće skijaša u istom smjeru.
- Ako igrač ne ustane: sjedalo ide oko koluta, sigurnosna sklopka zaustavlja lift; u igri nakon 2 s slijedi automatsko ustajanje.

## 5. Gondola i vučnica

- Gondola [P]: skije u vanjski nosač ili u ruku, vrata otvorena oko 25 s, ulaz na 0,3 m/s pri [ravnom podu](https://skisport.com/Hinterstoder/Blog%20Bilder/Baufortschritt%2010er%20H%C3%B6ssbahn/Datenblatt%20Neue%20Ho%CC%88ss%20Bahn.pdf) [I], zatvaranje 2 s, ubrzanje na 6 m/s oko 6 do 8 s, a na izlazu obrnuto.
- Vučnica [P za trajanja]: 0 s sidro iza bedara (ne sjedati), 0 do 2 s uže se izvlači, 2 do 3 s blagi trzaj do 2,2 m/s, vožnja u tragu, na kraju otpustiti pred ravnim dijelom i skrenuti. Štapovi u vanjskoj ruci [P], [pri padu odmah pustiti sidro i maknuti se iz traga](https://planetoutdoor.de/wissen/winterwissen/mit-dem-skilift-sicher-auf-die-skipiste), [ne odbacivati ga](https://www.stol.it/artikel/panorama/panorama/unfaelle-am-sessellift-diese-5-fehler-sollten-sie-vermeiden) [I].
- Trasa vučnice: [širina najmanje 2,0 m za jednu i 2,5 m za dvije osobe](https://mobilitaet.bayern.de/assets/stmi/vum/fussundradverkehr/vorschriften_f%C3%BCr_den_bau_und_betrieb_von_schleppliften.pdf) (Bavarska); [2,5 m/s i 35 % nagiba kao granica za jednu austrijsku vrstu rada bez stalnog nadzora](https://www.wko.at/oe/transport-verkehr/seilbahnen/befoerderungsbedingungen-schlepplift-beiblatt.pdf) [I].

## Zaključci za igru

1. Glavni lift: odvojivi šesterosjed, 5 m/s na trasi, 1 m/s u postaji, razmak 45 m, interval 9 s. Trasa 800 m znači oko 18 sjedala po strani i 160 s stvarne vožnje.
2. Vožnju ponuditi u cijelosti (odmor i pogled) te s preskakanjem nakon 10 s; preskakanje u VR-u ide preko zatamnjenja.
3. Uže je analitička krivulja: vozila se pomiču po parametru duljine, bez fizike. Brzina užeta je stalna, a samo profil u postaji (duljina oko 20 m) usporava vozila.
4. U postaji je razmak vozila 45 m x 1/5 = 9 m [R]; to određuje duljinu zavoja i broj istodobno vidljivih sjedala.
5. Sva sjedala jedan su instancirani poziv crtanja; po dva za stupove i uže. Njihanje se računa u sjenčalu iz faze.
6. VR: ubrzanje 1 na 5 m/s raspodijeliti na 4 s ili više (najviše 1 m/s2), njihanje prenijeti na sjedalo, a kameru stabilizirati prema obzoru.
7. Ulaz bez kazne: igrač samo stane na crtu; sjedalo ga pokupi. Poluga se spušta povlačenjem ruke, uz automatsko spuštanje nakon 3 s.
8. Zvukovi prodaju stvarnost: hvataljka, niz kotačića na stupu, tišina na rasponu, zujanje postaje.
