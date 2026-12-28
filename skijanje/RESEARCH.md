# Istraživanje

Cjelovite bilješke s poveznicama, mjerama i popisom fotografija:

| Tema | Datoteka |
|---|---|
| Kako ljudi stvarno skijaju: položaji, kutovi, konstante | [docs/istrazivanje-tehnika.md](docs/istrazivanje-tehnika.md) |
| Kako izgledaju skijališta: snijeg, boje, oznake, mreže, vrata | [docs/istrazivanje-skijaliste.md](docs/istrazivanje-skijaliste.md) |
| Kako rade liftovi: brzine, razmaci, ukrcaj i iskrcaj | [docs/istrazivanje-liftovi.md](docs/istrazivanje-liftovi.md) |
| Postojeće skijaške igre, udobnost i Metini zahtjevi | [docs/istrazivanje-igre-vr.md](docs/istrazivanje-igre-vr.md) |
| Godot, OpenXR i izrada APK-a | [docs/VR-ALAT.md](docs/VR-ALAT.md) |

## Ograničenja istraživanja

- Mrežna pravila ove okoline ne dopuštaju pristup Wikimedijinu spremištu, Metinim i Godotovim stranicama dokumentacije ni većini časopisa.
  Dio podataka zato potječe iz izvadaka tražilice, a ne iz otvorenih izvornika. Uz svaku vrijednost u bilješkama stoji je li iz izvora,
  očitana s fotografije, izračunata ili procijenjena.
- Pregledano je 36 fotografija skijaša (skup COCO, s Flickr poveznicama i licencama) i 38 fotografija snijega i skijališta (Poly Haven i drugi dopušteni izvori).
- Nisu pronađene fotografije hokejskog zaustavljanja, jasnog pluga sprijeda, doskoka, gondole, vučnice ni utrkivačkih vrata.
  Ti dijelovi igre počivaju na tekstovima o tehnici i na procjeni.
- Fotografije su u mapi `reference/`, koja nije u gitu i nije dio igre.

## Najvažniji zaključci

1. Polumjer rezanog zavoja je `R = R_sc · cos θ`; pri većim brzinama od `√(g · R_sc)` skija mora i proklizavati. Na tome počiva model fizike.
2. Trenje: uređeni snijeg oko 0,04, led 0,02, dubok snijeg oko 0,10. Otpor zraka (CdA): uspravno 0,66 m², „jaje“ 0,23 m².
3. Noge se naginju više od trupa: vanjska je noga gotovo ispružena, unutarnja jako savijena, a ramena ostaju gotovo vodoravna.
4. Snijeg u sjeni je plav, nikad siv; brazde ratraka vide se samo pri niskom bočnom svjetlu, pa je Sunce u igri nisko.
5. Liftovi: sjedežnica 5 m/s na trasi i oko 1 m/s u postaji, gondola 6 do 7 m/s, vučnica 2 do 3 m/s; uže je krivulja, bez fizikalne simulacije.
6. Igrači hvale osjećaj brzine, slobodu i naginjanje tijela, a kude trom odziv, nametnutu kameru i siromašan sadržaj.
7. U VR-u: vodoravan obzor, skretanje neovisno o pogledu, snježna vinjeta, sjedeći način, bez prevrtanja kamere pri padu.
8. Metini izvori nisu suglasni oko najmanjeg broja sličica (60 odnosno 72); cilj ove igre je stalnih 72.
   Okvir za Quest 2: oko 150 poziva crtanja i 500 tisuća trokuta.
