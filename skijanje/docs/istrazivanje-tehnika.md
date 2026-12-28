# Istraživanje: kako ljudi doista skijaju

Stanje: 27. 12. 2026. Namjena: animacija IK-om i fizikalni model (web i Meta Quest).

## 0. Pouzdanost podataka

Svaka vrijednost nosi oznaku podrijetla:

- **I** izvor s poveznicom. Mrežna pravila okruženja blokiraju PMC, arXiv, MDPI, Springer i FIS, pa izvori **nisu čitani u cijelosti**; brojke potječu iz izvadaka tražilice. Prije objave treba ih provjeriti u izvorniku.
- **F** očitano s pregledane fotografije. Kut je projekcija na ravninu slike, pogreška oko ±10 do 15°.
- **R** izračunato iz formula u 3. poglavlju.
- **P** procjena za početno podešavanje igre, bez izravnog izvora.

U tablicama položaja vrijednosti su **P**, osim gdje je navedeno drukčije; usklađene su s fotografijama i formulama.

## 1. Dogovor o veličinama

- **Fleksija koljena/kuka**: 0° = ispruženo. Izvori često navode unutarnji kut; fleksija = 180° − unutarnji kut.
- **Gležanj**: nagib potkoljenice naprijed prema okomici na skiju. Cipela ga praktički drži između 8° i 25° (P).
- **Zdjelica (h)**: udaljenost kuk–gležanj / duljina ispružene noge L. Za jednake segmente **h = cos(fleksija koljena / 2)**: 30° → 0,97; 45° → 0,92; 60° → 0,87; 75° → 0,79; 90° → 0,71; 110° → 0,57 (R). Za visinu 1,78 m uzeti L ≈ 0,92 m.
- **Inklinacija φ**: nagib spojnice skije–težište od okomice na snijeg, prema središtu zavoja.
- **Angulacija ψ**: prijelom u kuku i koljenu; trup ostaje uspravniji od nogu. **Kut rubljenja θ ≈ φ + ψ**.
- **Šake** (x bočno, y gore, z naprijed) u metrima od središta zdjelice, u sustavu skijaša.
- **Razmak**: između središta skija. **V/U**: vanjska/unutarnja noga ili skija u zavoju.

## 2. Položaji po manevru

### 2.1 Osnovni stav i spust ravno
| Veličina | Osnovni stav | Početnik | Napomena |
|---|---|---|---|
| Gležanj | 14° | 8° | F 64462: početnica je gotovo ispružena |
| Koljeno | 35 do 50° | 15 do 25° | F 161781: oko 50° |
| Kuk | 40 do 55° | 20 do 30° | |
| Trup prema okomici | 20 do 30° naprijed | 5 do 15° | F 161781: oko 19°; F 785: oko 25° |
| h | 0,91 do 0,95 | 0,98 | R |
| Zdjelica prema gležnju | −0,05 do 0 m | −0,10 m | težište iznad sredine stopala |
| Šake (x, y, z) | ±0,32; +0,12; +0,35 | ±0,35; 0; +0,15 | F 5529, 785 |
| Razmak skija | 0,22 do 0,30 m | 0,35 do 0,45 m | širina kukova; F 64462 širi |
| Štapovi | vrh 40 do 55° unatrag, 0,1 do 0,3 m iznad snijega | vrh vuče po snijegu | F 314709, 94614 |

Sitno kretanje: koljeno ±5° pri 1,5 do 2,5 Hz, trup gotovo miran. Noge upijaju teren, glava ostaje stabilna.

### 2.2 Plug (klizni, kočni) i plužni zavoj
| Veličina | Klizni plug | Kočni plug | Plužni zavoj |
|---|---|---|---|
| Kut svake skije prema smjeru (β) | 10 do 14° | 20 do 28° | V 18 do 22°, U 10 do 14° |
| Ukupni kut klina (2β) | 20 do 28° | 40 do 56° | 28 do 36° |
| Razmak vrhova | 0,10 m | 0,10 m | 0,12 m |
| Razmak repova (skija 1,65 m), R | 0,67 do 0,90 m | 1,23 do 1,65 m | 0,9 do 1,1 m |
| Rubljenje, unutarnji rubovi | 5 do 10° | 20 do 35° | V 20 do 25°, U 5 do 10° |
| Gležanj / koljeno / kuk | 12 / 25 / 25° | 14 / 35 / 35° | V 14 / 30 / 35°, U 14 / 40 / 40° |
| Nagib noge prema van (abdukcija) | 8 do 12° | 18 do 25° | 12 do 18° |
| h | 0,97 | 0,95 | 0,95 |
| Raspodjela tereta | 50 : 50 | 50 : 50 | V 65 do 75 % |
| Šake (x, y, z) | ±0,35; +0,08; +0,30 | ±0,38; +0,10; +0,33 | trup blago prema vanjskoj skiji |

Jedan patentni dokument navodi da je polukut klina u pravilu do 30° (I: [US 6592150](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/6592150)). Širi klin jače koči jer raste i kut rubljenja. Klin nastaje rotacijom cijele noge iz kuka, ne samo stopala (F 384666: noge u obliku slova A, snijeg prska ispod obje cipele). Koljena se ne dodiruju.

### 2.3 Paralelni zavoj s proklizavanjem (rekreativac, 25 do 45 km/h)
| Veličina | Ulaz (0 do 25 %) | Sredina (25 do 70 %) | Izlaz (70 do 100 %) |
|---|---|---|---|
| Inklinacija φ | 0 → 15° | 20 do 30° (F 464144: 23°) | 25 → 0° |
| Angulacija ψ | 0 do 3° | 5 do 12° | 10 → 0° |
| Rubljenje V / U | 5 → 20° / isto | 25 do 40° / 22 do 36° | 35 → 0° |
| Koljeno V / U | 25 / 30° | 35 do 45° / 50 do 60° | 50 / 60 → 30° |
| Kuk V / U | 25 / 30° | 40 / 60° | 50 → 30° |
| h V / U | 0,97 / 0,96 | 0,94 / 0,89 | 0,90 → 0,97 |
| Razmak skija | 0,25 m | 0,28 m; U naprijed 0,08 do 0,12 m | 0,25 m |
| Kut skija prema brzini | 15 do 25° | 10 do 18° | 10 do 20° |
| Teret na V | 50 → 65 % | 70 do 80 % | 65 → 50 % |
| Trup | gleda niz padinu | zaostaje 10 do 20° za skijama | gleda niz padinu |

Pri promjeni zavoja tijelo se kratko podigne (zdjelica +0,04 do 0,08 m u oko 0,3 s), skije se rasterete i zakrenu. Ubod štapa: vrh dodiruje snijeg 0,5 do 0,7 m ispred i 0,4 m bočno od **unutarnje** cipele novog zavoja, 0,1 do 0,15 s, pokretom zapešća (P).

### 2.4 Karving
| Veličina | Rekreativni karving | Natjecateljski VSL / SL |
|---|---|---|
| Inklinacija φ | 25 do 45° (F 301563: 45°) | 50 do 65° (F 473121: 60 do 65°; F 90956: 60°) |
| Angulacija ψ | 5 do 15° (F 301563: oko 8°) | 10 do 25°; projekcija doseže 50° (F 90956) |
| Rubljenje V | 35 do 55° | do 65,7 ± 1,7° i 71,0 ± 1,9° u SL-u (I: [Reid i sur. 2020](https://www.frontiersin.org/articles/10.3389/fspor.2020.00025/full)) |
| Rubljenje U | V − 3 do 8° | V − 0 do 5° |
| Koljeno V | 30 do 45° | prosjek 58° (raspon 42 do 85°), VSL (I: [ISBS 2015](https://ojs.ub.uni-konstanz.de/cpa/article/view/6526), jedan skijaš) |
| Koljeno U | 60 do 85° | prosjek 92° (raspon 67 do 113°), VSL (isti izvor) |
| Kuk V / U | 35 / 70° | 40 do 55 / 90 do 115° |
| Gležanj V / U | 15 / 20° | 15 / 22° |
| h V / U | 0,94 / 0,82 | 0,87 / 0,69 (R) |
| Teret V : U | 65 : 35 | VSL 1,31 : 0,69 TT; SL 0,98 : 0,76 TT (I: isti izvor) |
| Ukupna sila podloge | 1,2 do 1,6 TT | prosjek VSL 1,95, SL 1,74; najviše oko 3,15 TT (I: isti izvor) |
| Razmak skija (duž nagiba nogu) | 0,30 do 0,35 m | 0,35 do 0,50 m |
| Unutarnja šaka | 0,2 do 0,3 m iznad snijega | dodiruje snijeg (F 473121) |
| Vanjska šaka | visina ramena, x +0,55; z +0,25 | visina ramena, ruka gotovo ispružena (F 473121) |
| Glava | oči vodoravno, pogled 1 do 2 zavoja naprijed | isto (F 473121, 90956) |

TT = tjelesna težina. Vrijednosti koljena iz ISBS-a potvrdio je samo jedan od dva upita, a tablica u izvatku djelomice je oštećena. Ključna slika: **vanjska noga duga, unutarnja jako savijena; potkoljenice usporedne; trup uspravniji od nogu**.

### 2.5 Čučanj („jaje”)
| Veličina | Visoki | Niski |
|---|---|---|
| Gležanj / koljeno / kuk | 18 / 70 / 95° | 22 / 105 / 130° |
| Trup prema vodoravnici | 25 do 40° (F 136334: oko 42°) | 0 do 10° |
| h | 0,82 | 0,61 |
| Zdjelica prema gležnju | −0,12 m | −0,20 m |
| Šake (x, y, z) | ±0,08; +0,05; +0,50 | ±0,06; +0,08; +0,55, ispred brade |
| Laktovi | ispred koljena, razmak 0,25 m | dodiruju koljena |
| Štapovi | pod pazuhom, vrh unatrag (F 173830, 136334) | uz tijelo |
| Razmak skija | 0,30 do 0,35 m | 0,35 do 0,40 m |

Prijelaz iz osnovnog stava traje 0,4 do 0,6 s. U čučnju su mogući samo blagi zavoji: φ do 15 do 20°.

### 2.6 Hokejsko zaustavljanje
| Faza | Trajanje | Položaj |
|---|---|---|
| Rasterećenje | 0,15 do 0,20 s | koljeno 50 → 20°, zdjelica +0,08 m |
| Zakret nogu | 0,20 do 0,30 s | skije na 80 do 90° prema smjeru; trup ostaje niz padinu, uvijanje u struku 50 do 70° |
| Rubljenje i kočenje | 0,6 do 2,5 s | koljeno V 60, U 75°, kuk 70°, rubljenje 15 → 45°, ψ 15 do 20°, h 0,87 / 0,79; tijelo nagnuto uzbrdo 20 do 35° |
| Smirivanje | 0,3 s | povratak u osnovni stav, gornja skija 0,1 m naprijed |

Skije su ispred težišta, a sila kočenja najveća je pri napadnom kutu od 90° (I: [Komissarov 2021](https://link.springer.com/article/10.1007/s12283-021-00357-y)). Donja skija nosi 65 do 75 %. Šake ±0,40; +0,20; +0,35. Snijeg prska u lepezi niz padinu. **Fotografija ovog manevra nije pronađena.**

### 2.7 Hod, odguravanje i klizački korak
| Veličina | Hod/klizanje | Dvostruki odguraj | Klizački korak |
|---|---|---|---|
| Učestalost | 0,8 do 1,0 Hz | 0,8 do 1,0 Hz | 0,7 do 1,0 Hz po paru koraka |
| Kut skija | 0° | 0° | 25 do 35° po skiji pri malim brzinama, 10 do 15° pri većim |
| Koljeno | 15 do 40° naizmjence | 20 → 45° | odrazna 50 → 10°; klizna 35 do 45° |
| Trup naprijed | 10 do 15° (F 445602) | 15 → 55° | 25 do 35° |
| Nagib odrazne noge | 0° | 0° | 25 do 30° (F 38210: 24°, 334767: 30°), utrka oko 50° (F 197388) |
| Ruke | suprotna ruka i noga | šake od visine lica (z +0,50) do iza kuka (z −0,35) | isto, svaki ili svaki drugi korak |
| Rubljenje odrazne | 0 | 0 | 20 do 35°, unutarnji rub |
| Dobitak brzine po ciklusu | 0,3 m/s | 0,5 do 0,8 m/s | 0,6 do 1,0 m/s, prestaje iznad 5 do 6 m/s |

### 2.8 Štapovi

- Duljina: lakat oko 90° kada se okrenuti štap drži odmah ispod krpljice (I: [REI](https://www.rei.com/learn/expert-advice/ski-poles.html), [evo](https://www.evo.com/guides/ski-pole-size-chart)). Za visinu 1,70 do 1,75 m jedna tablica navodi 120 cm (I), odnosno približno 0,69 visine (R).
- Držak u zatvorenoj šaci, palac preko prstiju, remen oko zapešća. U vožnji su šake vidljive na rubu vidnog polja, a vrhovi pokazuju unatrag.
- Štap ne prati podlakticu ukočeno: zapešće dopušta 60 do 70° njihanja u ravnini naprijed–natrag (P).

### 2.9 Skok i doskok
| Faza | Gležanj / koljeno / kuk | h | Trup naprijed | Ostalo |
|---|---|---|---|---|
| Nalet | 16 / 60 / 65° | 0,87 | 30° | šake ispred, skije plosnate |
| Odraz | 8 / 60 → 15 / 65 → 15° | 0,87 → 0,99 | 10° | ispružanje 0,20 do 0,25 s, završava na rubu |
| Let, mali skok | 10 / 20 do 35 / 25° | 0,95 do 0,98 | 10 do 15° | F 342397, 164885: noge gotovo ispružene, ruke niže |
| Let, skupljeno | 15 / 90 do 110 / 100° | 0,57 do 0,71 | 30° | F 32735: koljena uz prsa, ruke u visini ramena |
| Priprema doskoka | 5 / 25 / 35° | 0,98 | 15° | počinje 0,4 do 0,5 s prije dodira (I) |
| Doskok | 20 / 30 → 85 / 40 → 85° | 0,97 → 0,74 | 30 → 40° | upijanje 0,20 do 0,35 s, hod zdjelice 0,20 do 0,30 m |
| Oporavak | 14 / 45 / 50° | 0,92 | 25° | 0,4 do 0,6 s |

Sila udara: starije procjene 1,5 do 3,0 TT, novija mjerenja 1,1 do 5,3 TT **po stopalu**; to su skijaški skokovi (I: [pregled 2021](https://link.springer.com/article/10.1007/s42978-020-00096-9)). Skije se u zraku usporede s nagibom doskočišta. Ruke šire u stranu znače ravnotežu (F 2473: potpuno raširene).

### 2.10 Pad i ustajanje
| Vrsta | Okidač u igri | Slijed |
|---|---|---|
| Bočni klizni | rub popusti ili φ prevelik | kuk i podlaktica prema padini, klizanje na boku, noge niz padinu |
| Unatrag | težište > 0,25 m iza peta (F 329827 je granični položaj) | sjed, ruke unatrag, skije se dignu (F 43314: skije ukrižene pred tijelom) |
| Preko ruba | zahvat donjeg ruba | naglo bočno bacanje niz padinu, 0,3 s |
| Prema naprijed | vrh zapne ili tvrdi doskok | trup preko vrhova, ruke naprijed, vezovi otpuštaju |

Usporavanje tijela koje klizi: μ 0,25 do 0,40 (P). Nakon pada: sjed s jednom rukom u snijegu i savijenim koljenima (F 176901, 142790).

Ustajanje, 2,5 do 4 s: (1) skije okomito na padnu liniju i niže od tijela; (2) koljena uz prsa, kukovi iznad cipela; (3) uzbrdna ruka gura, drugom se može osloniti na štap; (4) čučanj, uspravljanje, otresanje. Alternativa je skidanje jedne skije (I: [REI](https://www.rei.com/learn/expert-advice/how-to-get-up-after-falling-on-skis.html), [Special Olympics](https://specialolympicswisconsin.org/wp-content/uploads/2024/10/Cross-Country-Skiing-Getting-Up.pdf)).

### 2.11 Pršić

Razmak skija 0,10 do 0,18 m, teret 50 : 50, rubljenje 15 do 35°, koljeno se ritmično mijenja 30 ↔ 80° (F 378244: vrlo duboko savijeno), trup 15 do 25° naprijed, šake više i šire (±0,45; +0,25; +0,35; F 493442). Skije su većinom ispod površine, vide se samo vrhovi (F 151051, 544444, 94614).

## 3. Formule

1. **Polumjer rezanog zavoja**: R = R_sc · cos θ (I: [Physics of Skiing](https://arxiv.org/abs/physics/0310086)). Kod velikih kutova skija tone i savija se više; cos θ ograničiti odozdo na 0,3.
2. **Ravnoteža**: tan φ = (v²/R ± g sin α sin γ) / (g cos α). α je nagib padine, γ kut smjera prema padnoj liniji; plus u drugoj polovici zavoja (središte je uzbrdo), minus u prvoj.
3. **Opterećenje**: N = m g cos α / cos φ. Za 45° je 1,41 TT, za 60° 2,0 TT, za 70° 2,9 TT (na ravnom).
4. **Granica čistog karvinga**, bez angulacije i na ravnom: sin φ = v² / (g R_sc), dakle v_max = √(g R_sc). Iznad toga skija mora proklizavati ili zavoj biti kraći od ravnoteže. Za R_sc 13 m to je 41 km/h, za 17 m 46 km/h, za 30 m 62 km/h (R). Komissarov također nalazi gornju granicu, ali upozorava da je za natjecatelje **prestroga** (I: [2020](https://eprints.whiterose.ac.uk/168379)).
5. **Držanje ruba**: skija drži dok je θ ≥ kut rezultante sile (otprilike φ). Angulacija je zato rezerva protiv proklizavanja.
6. **Proklizavanje**: od napadnog kuta oko 11° cijela skija proklizava (I: Lieu i Mote, prema [Reidu 2020](https://www.frontiersin.org/articles/10.3389/fspor.2020.00025/full)). Prijelaz postupno, 3 do 11°.
7. **Otpor zraka**: F = ½ ρ C_dA v², ρ = 1,1 kg/m³ na oko 1500 m.

Inklinacija φ (°) iz tan φ = v²/(gR) na ravnom (R):

| km/h \ R | 8 m | 12 m | 18 m | 25 m | 40 m | 60 m | 100 m |
|---|---|---|---|---|---|---|---|
| 20 | 21 | 15 | 10 | 7 | 4 | 3 | 2 |
| 30 | 42 | 31 | 21 | 16 | 10 | 7 | 4 |
| 40 | 58 | 46 | 35 | 27 | 17 | 12 | 7 |
| 50 | 68 | 59 | 48 | 38 | 26 | 18 | 11 |
| 60 | 74 | 67 | 58 | 49 | 35 | 25 | 16 |
| 80 | 81 | 77 | 70 | 64 | 52 | 40 | 27 |
| 100 | 84 | 81 | 77 | 72 | 63 | 53 | 38 |

Izvedivo: početnik do 15°, rekreativac do 40°, vrhunski natjecatelj do oko 65°.

Završna brzina ravno niz padinu (80 kg, μ 0,05), km/h (R):

| C_dA \ nagib | 6° | 10° | 14° | 18° | 22° | 27° |
|---|---|---|---|---|---|---|
| 0,23 m² (čučanj) | 66 | 100 | 125 | 145 | 162 | 181 |
| 0,45 m² (srednji) | 47 | 72 | 89 | 104 | 116 | 130 |
| 0,66 m² (uspravno) | 39 | 59 | 74 | 86 | 96 | 107 |

## 4. Konstante za fizikalni model
| Veličina | Preporuka | Raspon | Podrijetlo |
|---|---|---|---|
| μ klizanja, uređena staza | 0,04 | ≤ 0,04 za pripremljene skije | I: [Komissarov](https://link.springer.com/article/10.1007/s12283-021-00340-7) |
| μ, tvrdo/ledeno | 0,02 | od 0,005 | I: [tribometar 2023](https://link.springer.com/article/10.1007/s11249-023-01781-w) |
| μ, hladan svjež snijeg, plitko | 0,05 | 0,03 do 0,035 izmjereno (skijaško trčanje) | I: isti; povećano za širu skiju (P) |
| μ efektivno, pršić 30 cm | 0,10 | 0,08 do 0,15 | P |
| μ efektivno, mokar snijeg | 0,08 | 0,06 do 0,10 | P |
| Dodatni otpor ruba pri 45° | μ_eff 0,18 do 0,36 | raste s rubljenjem | I: [Komissarov](https://link.springer.com/article/10.1007/s12283-021-00340-7) |
| Kočni koeficijent, plug 2β = 24° / 50° | 0,08 / 0,30 | | P |
| Usporenje hokejskog zaustavljanja | 5 m/s² uređeno; 2,5 led; 6 mekano | 2 do 7 | P; s 40 km/h na 5 m/s²: 12 m i 2,2 s (R) |
| Najveće bočno ubrzanje ruba | 1,2 g uređeno; 0,5 g led; 0,7 g pršić; natjecatelj 2 g | | P |
| Tvrdoća uređene staze (A; B) | 15 MPa/m; 100 kPa | 5 do 40; 0 do 400 | I: rad o rezanom zavoju iz izvatka, bez potvrđene poveznice; usp. [Mössner i sur., mjerenje snijega](https://cambridge.org/core/journals/journal-of-glaciology/article/measurement-of-mechanical-properties-of-snow-for-simulation-of-skiing/00DD7880EF30BFB651D61146B3EFC3FA); izbor vrijednosti P |
| C_dA čučanj / srednji / uspravno | 0,23 / 0,45 / 0,66 m² | 0,23 ± 0,03 do 0,66 ± 0,09 | I: [Majerič i sur. 2022](https://www.mdpi.com/2076-3417/12/2/902); srednja vrijednost P |
| C_dA rekreativac u širokoj jakni | 0,75 m² | 0,3 do 0,95 | I: [empirijski model 2018](https://www.mdpi.com/2504-3900/2/6/310), drugi upit nije potvrdio raspon |
| Promjena C_dA po stupnju trupa / natkoljenice | +0,8 % / +1,2 % | | I: [Elfmark i sur. 2022](https://link.springer.com/article/10.1007/s12283-022-00385-2), pripisivanje po izvatku |
| R_sc rekreativni SL / svestrana / VSL / širi freeride | 13 / 16 / 19 / 22 m | | P |
| Dimenzije: SL, svestrana (duljina × struk) | 1,65 × 0,068; 1,72 × 0,078 m | | P, osim duljine SL |
| Čisti karving moguć do nagiba | 17° SL, 19° VSL, 21° spust (μ 0,04) | 8 do 20° | I: [Komissarov](https://eprints.whiterose.ac.uk/168379) |
| Masa skijaša s opremom | 85 kg | 60 do 110 | P |

**FIS-ove najmanje mjere**, najviša razina 2025/26, duljina/polumjer (I: [FIS](https://assets.fis-ski.com/f/252177/x/e997ac168d/specifications_for_alpine_competition_equipment_14-07-2025.pdf)): SL 165 cm (žene 155 cm), polumjer u izvatku nije naveden; VSL 193 cm/30 m (188/30); SG 210 cm/45 m (205/40); spust 218 cm/50 m (210/50).

**Tipične brzine:**
- Početnik 19,9 ± 7,2, srednji 32,4 ± 9,9, napredni 44,5 ± 11,7 km/h (I: [4164 mjerenja, SAD](https://doaj.org/article/2b935686ece744eca0efec1d27afabe2)).
- Radarska mjerenja rekreativaca: prosjeci 43,4 ± 15,2 i 48,2 ± 14,3 km/h (I: izvadak tražilice, bez pouzdano pridružene poveznice).
- Svjetski kup, prosjek/najviše: SL 54; VSL 65/85; SG 86/110; spust 94/150 km/h (I: [PMC6308179](https://pmc.ncbi.nlm.nih.gov/articles/PMC6308179/)); drugi pregledi navode niže vrijednosti.

## 5. Pregledane fotografije

Pregledano je 36 fotografija, svaka u uvećanom izrezu skijaša. Datoteke su u `skijanje/reference/tehnika/` (izvan gita), samo za proučavanje. Potječu iz javnog skupa COCO val2017, preuzetog kao [izdanje na GitHubu](https://github.com/ultralytics/yolov5/releases/tag/v1.0). Metapodaci navode Flickrovu adresu i licenciju, ali ne i autora; licencije su verzije 2.0. Flickrove stranice nisu bile dostupne.

Broj u nazivu datoteke odgovara oznaci F u tekstu.

| Datoteka | Izvor i licencija | Opaženo |
|---|---|---|
| spust-173830 | [Flickr](http://farm6.staticflickr.com/5178/5486149069_ef317e598c_z.jpg), CC BY | Čučanj sprijeda: trup blizu vodoravnice, šake spojene ispod brade, štapovi pod pazuhom, skije u širini kukova. |
| cucanj-vrata-136334 | [Flickr](http://farm8.staticflickr.com/7036/6906299371_1c11749e35_z.jpg), CC BY-ND | Visoki čučanj sa strane: koljeno oko 80°, trup oko 42° od vodoravnice, šake ispred koljena. |
| vsl-wengen-473121 | [Flickr](http://farm3.staticflickr.com/2744/4279149681_0880b820d0_z.jpg), CC BY-SA | Vrhunski natjecateljski zavoj: noge 60 do 65° od okomice, U koljeno jako savijeno, U šaka na snijegu, V ruka ispružena u visini ramena. |
| vsl-vrata-90956 | [Flickr](http://farm3.staticflickr.com/2716/4457068478_eb3cb0952c_z.jpg), CC BY | Zavoj kod vrata: noge oko 60°, trup gotovo uspravan u projekciji, izrazita angulacija; obje potkoljenice usporedne. |
| karving-301563 | [Flickr](http://farm4.staticflickr.com/3423/3983648748_94a0b36ddd_z.jpg), CC BY-NC-SA | Rekreativni karving: noge oko 45°, trup oko 37°, glava ravna, snijeg prska ispod V skije. |
| zavoj-kratki-544444 | [Flickr](http://farm4.staticflickr.com/3328/4631838153_4c3e8a0dbd_z.jpg), CC BY | Zavoj u rahlom snijegu: vrhovi skija izvan snijega, U šaka nisko, V u visini ramena. |
| paralelni-464144 | [Flickr](http://farm5.staticflickr.com/4027/4345480774_2c1d8836f6_z.jpg), CC BY-NC-SA | Početak zavoja: tijelo i noge zajedno nagnuti oko 23°, angulacije gotovo nema, razmak skija širi od kukova. |
| paralelni-blagi-785 | [Flickr](http://farm8.staticflickr.com/7015/6795644157_f019453ae7_z.jpg), CC BY | Blagi zavoj: prednje koljeno oko 60°, trup oko 25° naprijed, šake raširene u visini struka, štapovi vise. |
| stav-sprijeda-64462 | [Flickr](http://farm3.staticflickr.com/2177/2148145180_e33f49f162_z.jpg), CC BY-NC-ND | Početnički stav: gotovo ispružene noge, skije šire od kukova, štapovi okomito u snijegu. |
| prsic-paralelni-94614 | [Flickr](http://farm4.staticflickr.com/3313/3408137435_46bdc105c4_z.jpg), CC BY-NC-SA | Pršić: noge spojene, trup uspravan, šake nisko, vrh štapa daleko unatrag. |
| prsic-493442 | [Flickr](http://farm8.staticflickr.com/7165/6716738577_16dcee22a9_z.jpg), CC BY-ND | Pršić: oblak snijega do prsa, šake visoko i široko, vide se samo vrhovi skija. |
| prsic-cucanj-378244 | [Flickr](http://farm5.staticflickr.com/4049/4632437600_9d863c8a11_z.jpg), CC BY | Pršić: vrlo duboko savijena koljena, prsa iznad koljena, niža šaka spremna za ubod. |
| djeca-plug-384666 | [Flickr](http://farm5.staticflickr.com/4036/4417921536_1d4f823e8f_z.jpg), CC BY | Dijete s leđa u kočenju: noge u obliku slova A, prska snijeg ispod obiju cipela; same skije slabo vidljive. |
| vsl-uspravni-stav-161781 | [Flickr](http://farm3.staticflickr.com/2743/4322530211_c50344e485_z.jpg), CC BY-NC-ND | Natjecateljica sa strane: koljeno oko 50°, trup oko 19°, laktovi savijeni, skije blizu. |
| skok-mali-342397 | [Flickr](http://farm9.staticflickr.com/8329/8375153324_eb47fa10d9_z.jpg), CC BY-NC-SA | Mali skok: noge gotovo ispružene, vrhovi niži od repova, ruka u stranu za ravnotežu. |
| skok-grbe-2473 | [Flickr](http://farm5.staticflickr.com/4027/4377710907_7b97c2464d_z.jpg), CC BY | Skok natjecatelja: potpuno ispruženo tijelo, ruke raširene u visini ramena, skije zakrenute zajedno. |
| skok-krizanje-32735 | [Flickr](http://farm9.staticflickr.com/8520/8577295645_aaf98d957a_z.jpg), CC BY-NC-ND | Trik s ukriženim skijama: koljena uz prsa, šake iznad ramena. |
| pad-prsic-176901 | [Flickr](http://farm3.staticflickr.com/2698/4398034587_7bcf1de4dc_z.jpg), CC BY-ND | Nakon pada u mekom snijegu: sjedeći položaj, koljena privučena, trup nagnut naprijed. |
| pad-ustajanje-142790 | [Flickr](http://farm4.staticflickr.com/3452/3397243379_28a0da45e8_z.jpg), CC BY-NC-SA | Nakon pada: skije otkopčane ili zatrpane, sjed uz oslonac iza tijela, drugi skijaš kleči i pomaže. |
| pad-straga-43314 | [Flickr](http://farm3.staticflickr.com/2740/4393014030_48bc86c4f8_z.jpg), CC BY | Pad unatrag: zdjelica pri snijegu, skije podignute i ukrižene pred tijelom, ruke traže oslonac. |
| klizacki-utrka-197388 | [Flickr](http://farm9.staticflickr.com/8375/8507321836_5b8b13188f_z.jpg), CC BY-NC-ND | Utrka klizačkim korakom: odrazna noga ispružena oko 50°, klizno koljeno savijeno, trup naprijed. |
| klizacki-38210 | [Flickr](http://farm4.staticflickr.com/3654/3467469324_f2a706586c_z.jpg), CC BY | Klizački korak: odrazna noga oko 24°, težina na kliznoj skiji, štapovi iza tijela. |
| klizacki-grupa-334767 | [Flickr](http://farm5.staticflickr.com/4010/4330933128_12cc0294e0_z.jpg), CC BY-NC-ND | Klizački korak dvoje trkača: odrazna noga oko 30°, vrhovi štapova iza stopala. |
| straznji-polozaj-329827 | [Flickr](http://farm9.staticflickr.com/8464/8392421738_8a9e29a60c_z.jpg), CC BY | Pogrešan stražnji položaj: zdjelica daleko iza peta, natkoljenice gotovo vodoravne, trup uspravan. |
| pocetnik-hod-445602 | [Flickr](http://farm4.staticflickr.com/3358/3340242354_d04f226bd2_z.jpg), CC BY-NC-ND | Hod po ravnom: raskorak, trup blago naprijed, suprotna ruka i noga. |

**Dopunske fotografije.** `pocetnici-463542` ([Flickr](http://farm5.staticflickr.com/4121/4754085146_a2f3582064_z.jpg), CC BY-NC-ND): zaravnjenje staze s početnicima: širok stav, uspravan trup, jedan pali skijaš u pozadini; `ravnoteza-131556` ([Flickr](http://farm3.staticflickr.com/2509/4065712554_106839a51f_z.jpg), CC BY-NC-ND): klizanje po prepreci: raskoračen stav, koljena savijena, ruke odvojene od tijela; `nauceni-99242` ([Flickr](http://farm5.staticflickr.com/4062/4618354279_3f5d01f9fb_z.jpg), CC BY-NC-SA): miran paralelni zavoj: noge i trup oko 18°, skije usporedne, šake ispred struka; `prsic-duboki-151051` ([Flickr](http://farm3.staticflickr.com/2763/4242680528_3eba24e5d2_z.jpg), CC BY-NC-SA): duboki pršić do pojasa: ruke široko, skije većinom ispod površine; `dijete-klizanje-289417` ([Flickr](http://farm5.staticflickr.com/4057/4431669174_e67a2421a5_z.jpg), CC BY): dijete bez štapova: skije usporedne i razmaknute, ruke nisko u stranu, koljena blago savijena; `dohvat-skija-80671` ([Flickr](http://farm8.staticflickr.com/7067/7040483871_bae1b789be_z.jpg), CC BY): raskorak i duboki pretklon: šake ispred cipela, noge široko, skije se razilaze; `mekani-5529` ([Flickr](http://farm6.staticflickr.com/5325/6906499706_9db8c37927_z.jpg), CC BY-NC): kratki zavoj na mekoj grbi: skije zajedno, šake u visini struka, vrh jednog štapa u snijegu bočno iza tijela; `odterecenje-suma-51712` ([Flickr](http://farm6.staticflickr.com/5101/5597324933_b3d66bd0bb_z.jpg), CC BY-NC-ND): izlaz iz zavoja u mekom snijegu: skije usporedne, koljena savijena, trup nagnut niz padinu, vrh štapa unatrag; `slalom-dijete-326542` ([Flickr](http://farm4.staticflickr.com/3343/3451646252_bf663fdb0d_z.jpg), CC BY): mladi natjecatelj u slalomu: trup jako naprijed, koljena duboko savijena, ruke široko; `stav-bok-314709` ([Flickr](http://farm5.staticflickr.com/4035/4618354537_b1fe1f532c_z.jpg), CC BY-NC-SA): spust ukoso sa strane: potkoljenice naprijed, trup oko 12°, vrhovi štapova unatrag; `skok-visoki-164885` ([Flickr](http://farm9.staticflickr.com/8470/8375152754_5d52841f37_z.jpg), CC BY-NC-SA): viši skok: tijelo uspravno i mirno, skije usporedne, šake uz bokove.

**Nije pronađeno:** jasan plug sprijeda, hokejsko zaustavljanje, ubod štapa u trenutku dodira, trenutak doskoka i nizovi snimaka istog zavoja. Ti su položaji izvedeni iz izvora, geometrije i procjene. Za provjeru treba dopustiti primjerice `commons.wikimedia.org` i `upload.wikimedia.org` u mrežnim postavkama okruženja.

## 6. Zaključci za igru

1. **Tijelo proizlazi iz fizike.** Izračunajte φ iz brzine i polumjera (formula 2), dodajte ψ, pa IK-om postavite noge. Animacija bez te veze izgledat će kao klizanje lutke.
2. **Noge nisu simetrične.** U zavoju je vanjska duga (h ≈ 0,87 do 0,94), unutarnja kratka (h ≈ 0,69 do 0,89) i 0,1 m naprijed. To je najuočljivija razlika između vještog i lošeg skijaša.
3. **Trup je miran.** Rotira se manje od skija i ostaje uspravniji od nogu; teren upijaju koljena. Glavu držati vodoravno; u VR-u naginjanje kamere ograničiti (P: najviše 20 do 30 % vrijednosti φ).
4. **Dva načina skretanja.** Karving (R = R_sc cos θ) i proklizavanje (napadni kut 3 do 11° i više) moraju se postupno miješati. Iznad √(g R_sc) čisti zavoj na ravnom nije ravnotežan.
5. **Razina vještine ograničava φ**: 15° početnik, 40° rekreativac, 65° natjecatelj. Traženi oštriji zavoj pretvorite u proklizavanje, zatim u pad.
6. **Kočenje**: plug raste s kutom klina i rubljenjem; hokejsko zaustavljanje oko 5 m/s² na uređenoj stazi, upola manje na ledu.
7. **Čučanj se mora isplatiti**: C_dA pada s 0,66 na 0,23 m², pa je završna brzina oko 1,7 puta veća (R), ali φ je ograničen na 20°.
8. **Snijeg mijenja stav**: na stazi razmak širine kukova i 70 : 30 na vanjskoj; u pršiću skije blizu, 50 : 50 i ritmično savijanje.
9. **VR ruke**: igračeve šake izravno upravljaju štapovima; položaj ±0,32; +0,12; +0,35 m služi kao zamjena kada praćenje nestane. Odguraj daje brzinu samo ispod 5 do 6 m/s.
10. **Padovi trebaju četiri uzroka**, a ustajanje 2,5 do 4 s, uz preskakanje na dodir.
11. **Prvo podešavati** vrijednosti s oznakom P (plug, led, pršić, hokejsko zaustavljanje); vrijednosti s oznakom I mijenjati samo uz provjeru izvornika.
