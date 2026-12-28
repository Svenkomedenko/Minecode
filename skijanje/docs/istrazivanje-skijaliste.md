# Istraživanje: kako izgledaju prava skijališta

Oznake pouzdanosti: **[I]** iz navedenog izvora, **[F]** izmjereno ili viđeno na preuzetoj fotografiji, **[R]** izračun, **[P]** projektna procjena bez izvora (slobodno mijenjati).

Ograničenja: stranice izvora nisu se mogle otvoriti (mreža sesije blokira većinu domena), pa podaci **[I]** potječu iz izvadaka tražilice. Wikimedia Commons nije bio dostupan. Fotografije su iz tri dopuštena javna izvora; među njima **nema** europskih oznaka staza, A-mreža, slalomskih vrata, gondole, vučnice ni prave alpske rumeni.

## 1. Pregledane fotografije

Mapa `skijanje/reference/skijaliste/` (izvan gita, samo za proučavanje, izvori u `IZVORI.txt`): 42 slike, od toga 38 pregledanih na zbirnim listovima, 8 dodatno na uvećanim izrescima. Četiri teksture (`tex_*`) preuzete su, ali nisu pregledane.

| Datoteka | Što se vidi [F] |
|---|---|
| `jd_IMG_20150319_094810` | Rebrasta površina izbliza: rebra su plitka, mjestimično izbrisana zrnatim snijegom; preko njih idu glatki tragovi skija širine 1 do 2 daske |
| `jd_0306161533d` | Nisko sunce: oštra granica toplo-bijelog snijega i plave sjene šume, rebra čitljiva samo zbog bočnog svjetla |
| `jd_0306161206a` | Podne: snijeg gotovo jednoličan, tamnoplavo nebo, sjena stupa i užeta na stazi, žuta zaštita oko podnožja stupa |
| `jd_0203171051e`, `jd_IMG_20160123_143850` | Izlazna postaja šesterosjeda/četverosjeda: tamnozelena kutija, dva cijevna stupa s ljestvama, baterije kotačića, rampa koja se obara od postaje |
| `jd_IMG_20170203_133102_901` | Red sjedala pred šumom; prazna su zakrenuta jednako kao puna |
| `jd_0128171154f`, `jd_0128171155l` | Staza kao prosjeka: rub je mješavina smreka i golih listopadnih stabala, zadnjih nekoliko metara rijetko grmlje |
| `jd_IMG_20161210_122838` | Vršna zona: niske smreke potpuno obložene injem, bez vidljive zelene boje |
| `jd_0211171024c` | Ravno svjetlo: snijeg i nebo gotovo iste svjetline, rub staze čita se samo po stablima |
| `jd_0315171554_Pano`, `jd_IMG_20170104_130651` | Snježenje i izmaglica: daljina postaje jednobojna siva, grbe se jedva vide |
| `jd_IMG_20160116_011803` | Noć: niz bijelo-zelenkastih reflektora, jaka lokalna polja svjetla, tamno između njih, snježna magla svijetli |
| `gh_000000000785` | Tanki narančasto-crveni kolci s užetom uz rub staze |
| `hdri_stierberg_sunrise` | Izlazak: istodobno hladna sjena i topli rub svake neravnine |

## 2. Uzorkovane boje (sRGB)

Medijan ili prosjek područja. Kamera je snijeg podeksponirala, stoga vrijednosti služe za **odnos** tonova; u igri osunčani snijeg treba biti svjetliji.

| Uzorak [F] | Izmjereno | Prijedlog za igru [P] |
|---|---|---|
| Osunčani snijeg, nisko sunce | `#CCCBD0`, vrhunci `#DFDFE7` | `#F4F3F1` |
| Osunčani snijeg, podne | `#C0C6C4` | `#F2F5F7` |
| Rebra u toplom svjetlu | `#B1AEA9` (raspon `#9E9E94` do `#C0BBB7`) | kontrast rebra oko 15 % |
| Snijeg u sjeni, vedro | `#506497` do `#546599` | `#8FA3CC` |
| Snijeg u sjeni, šuma | `#6E8AAF` | `#8FA8CC` |
| Snijeg, oblačno | `#C4C9CD` | `#DDE1E4` |
| Snijeg pri izlasku, topli vrhovi | `#CFC2BA`, najtopliji 1 % `#D2BA9C` | `#F6D9BC` |
| Snijeg pri izlasku, hladni dijelovi | `#5D7799` | `#6F88AE` |
| Zenit, vedro | `#152B54`, `#2F3A56`, `#273A64` | `#1F4480` |
| Obzor, vedro | `#7191B7`; uz mraz `#3A5D93` | `#A9C6E4` |
| Obzor pri izlasku, uz sunce / nasuprot | `#EBECE6` / `#9FC4D7` | `#FFE6C0` / `#A5C4DA` |
| Zenit pri izlasku | `#3D5A84` | `#3D5A84` |
| Nebo, oblačno / olujno | `#C2C7CA` / `#808696` | isto |
| Smreka u sjeni | `#1A191E`, `#2D2E29`; protusvjetlo gotovo crno | `#1D2A22` |
| Smreka osvijetljena | `#61663D` | `#3B4F33` |
| Smreka pod snijegom / injem | `#61605E` / `#8A91A1`, vrhunci `#D0D5DB` | dva materijala: grana i snježna kapa |
| Gola listopadna šuma | `#514748` | `#5A4E4C` |
| Stijena, topla / siva | `#A79787` / `#859B98` | `#8C857C` |
| Daleke planine, vedro | `#47516A` do `#6E7999` | miješati prema boji obzora |
| Planine u snježnoj magli | `#818183` | `#A9ADB2` |
| Noć: snijeg pod reflektorom / u polusvjetlu | `#ADB8B0`, vrhunci `#DBE8DE` / `#666865` | `#DCE8E4` / `#4A5663` |
| Noć: nebo / nebo uz svjetla | `#333532` / `#4E585A` | `#10161F` / `#3C4852` |

**Alpska rumen:** nije pronađena upotrebljiva fotografija, pa nema izmjerenog uzorka. Projektna procjena [P]: osunčani vrhovi `#F2A48C`, prijelaz `#C98AA6`, dolina u sjeni `#51618C`.

Glavno opažanje [F]: sjena na snijegu pri vedrom nebu nije siva, nego izrazito plava; na istoj fotografiji omjer plavog i crvenog kanala raste s oko 1,0 na suncu na oko 1,9 u sjeni.

## 3. Uređena staza i snijeg

- Finišer iza frezera glača i ostavlja uzorak; proizvođač navodi [trostupanjski češalj](https://www.pistenbully.com/en/smartcuttillers) [I].
- Razmak: za jedan nordijski uređaj navodi se [15 utora po stopi](https://www.snowgroomers.net/?p=1851) [I], što je oko 20 mm [R]. Za velike alpske ratrake pouzdan podatak nije pronađen. Za igru: razmak **25 mm**, dubina **10 mm**, trapezni profil [P].
- Prolaz ratraka širine 5 do 6 m, susjedni prolazi se preklapaju oko 0,5 m i ostavljaju nizak šav [P].
- Rebra idu niz padnicu; skijaški zavoj ih briše, a rub skije ostavlja sjajniji utor i nabačeni snijeg s vanjske strane [F].
- Prhki snijeg: bez rebara, valna duljina neravnina 0,5 do 3 m, meke sjene, trag dubine 10 do 40 cm [P].
- Rub staze: nasip 0,2 do 0,5 m, pojas grmlja i mladih stabala 3 do 8 m, zatim puna šuma [P, usklađeno s F].

## 4. Europske oznake staza

- Boje: plava (lagana), crvena (srednja), crna (teška); u [Francuskoj i zelena](https://www.sports.gouv.fr/pratiquer-l-hiver-balisage-et-signalisation-697) za najlakše [I].
- Rubni kolci nose boju težine; **desni rub u smjeru spusta ima narančasti vrh** (Francuska) [I, isti izvor]. Izgled vrijedi u magli kada boja staze nije dovoljna. Austrija i Njemačka imaju vlastite norme ([ÖNORM S 4611](https://www.tirol.gv.at/fileadmin/themen/sport/berg-und-ski/downloads_berg_und_ski/guetesiegel/Pistenguetesiegel_Bericht.pdf)), čiji detalji nisu bili dostupni.
- Ploče nose naziv staze i **broj koji opada prema dnu; 1 je kraj staze** [I, isti francuski izvor]. Broj je zato ujedno i pokazatelj napretka.
- Promjer okrugle ploče: [oko 40 cm u bavarskom propisu](https://www.gesetze-bayern.de/Content/Pdf/BayPistenKennzV-ANL_1?all=False) [I].
- Kolci: jedan proizvođač navodi [promjer 40 mm, duljine 1, 1,5 i 2 m](https://www.jansen.com/fileadmin/user_upload/DataSheet_Schneestange.pdf), narančasta približno RAL 2001 [I].
- Opasnost: [žuto-crni kolci](https://www.sports.gouv.fr/pratiquer-l-hiver-balisage-et-signalisation-697) [I]. Na američkoj fotografiji: narančasto platno na dva kolca, s crnim trokutom [F].
- Za igru [P]: kolac 1,8 m iznad snijega svakih 25 m (u zavoju 12 m), narančasti vrh 30 cm samo desno, ploča 45 cm na 2 m visine svakih 150 do 200 m.

## 5. Mreže

| Vrsta | Mjere | Primjena |
|---|---|---|
| A | [4 m visine, oko 50 x 50 mm](https://www.research.unipd.it/retrieve/e14fb267-808b-3de1-e053-1705fe0ac030/1-s2.0-S1877705810002912-main_impact.pdf) [I] | [strmi zavoji, doskoci, kompresije s malo prostora](https://assets.fis-ski.com/f/252177/65c13f96ab/06062022_safety_material_list.pdf) [I] |
| B | [2 m visine, polietilen 3,5 mm, 50 x 50 mm, PVC kolci](https://www.research.unipd.it/retrieve/e14fb267-808b-3de1-e053-1705fe0ac030/1-s2.0-S1877705810002912-main_impact.pdf) [I] | veće izletne zone, 3 ili više redova po 20 m |

- Mreža B: [10 do 13 kolaca na 20 m](https://alpinecanada.org/uploads/images/WCS_B-Net_Guidelines_0.pdf) [I], dakle razmak oko 1,7 do 2,2 m [R]; [4 m od zaštićenog predmeta](https://reliableracing.com/downloads/b-net%20installation%20and%20maintenance%20guidelines_rev_5-15-12.pdf) kao dobra praksa [I].
- Boje su projektni izbor: A crvena `#C62828`, B narančasto-crvena `#F0501E` [P]. Mreža u igri: jedna ploha s alfa-testom, izdaleka jednobojna prozirna traka.

## 6. Natjecateljska vrata

| Disciplina | Visinska razlika M / Ž | Broj vrata | Razmak | Širina vrata |
|---|---|---|---|---|
| Slalom | 180-220 / 140-220 m [I1] | 40-75 [I1] | 6-10 m [I2] | [4-6 m](https://assets.fis-ski.com/f/252177/bfc1f5fe48/icr_02072020.pdf) [I] |
| Veleslalom | 250-450 / 250-400 m [I1] | 30-65 [I1] | 12-20 m za mlađe uzraste [I2]; 22-27 m za odrasle [P] | 4-8 m [P] |
| Superveleslalom | 400-650 / 400-600 m [I1] | 28-45 [I1] | 35-50 m [P] | 6-8 m [P] |
| Spust | 750-1100 / 450-800 m [I1] | prema stazi [I1] | 60-120 m [P] | 8 m i više [P] |

[I1] [Salomon, pregled disciplina](https://www.salomon.com/en-gb/alpine/alpine-advice/what-are-the-disciplines-alpine-ski-racing) (sekundarni izvor). [I2] [Novozelandske upute 2024.](https://snowsports.co.nz/assets/Sports/Alpine/Resources/Rules/Course-Setting-Rules-2024.pdf), nacionalne, a ne FIS. Prije tvrdnje o službenim pravilima treba provjeriti članke 700 do 1000 FIS ICR-a.

- Slalomski kolac: [najmanje 1,8 m iznad snijega; tip B 25-28,9 mm, tip A 29-32 mm (Svjetski kup)](https://assets.fis-ski.com/f/252177/fc0f441715/specifications_for_-flex_-poles_alpine_courses_nov-2020.pdf) [I]; zglob je pri tlu, kolac se obara i vraća za oko 0,3 s [P].
- Platno vrata: [oko 75 x 50 cm, donji rub oko 1 m iznad snijega](https://res.cloudinary.com/fis-production/image/upload/v1536847975/fis-prod/assets/Specifications_for_Gate_Panels_Alpine_Courses.pdf) [I]; vrata naizmjence crvena i plava.

## 7. Objekti uz stazu

- Snježni top: jedan stupni model ima [visinu uređaja 4 m, duljinu 1,75 m, širinu 1,17 m](https://www.technoalpin.com/fileadmin/user_upload/Pdf/TT9_Prospekt_US.pdf) [I]. U igri: žuto ili bijelo kućište, razmak 60 do 80 m, koplje visine 8 do 10 m [P].
- Rasvjeta: stup [najmanje 7,6 m iznad snijega, visoki sustavi od 18 m](https://online.flippingbook.com/view/954360411/8); rekreacijsko [okomito osvjetljenje 2 do 5 lx](https://online.flippingbook.com/view/954360411/7) (priručnik na različitim mjestima navodi različite vrijednosti); izmjereni primjer staze 350 x 50 m ima [prosjek 24 lx i jednolikost 0,27](https://db-thueringen.de/servlets/MCRFileNodeServlet/dbt_derivate_00045561/ilm1-2019200472_189-195.pdf) [I]. Slaba jednolikost znači vidljiva polja svjetla, što potvrđuje i fotografija [F].
- Koliba [P]: kameno prizemlje, tamno drvo, nagib krova 25 do 35 stupnjeva, 0,5 do 1 m snijega na krovu, terasa, topli prozori `#FFC36B`.

## Zaključci za igru

1. Snijeg se čita iz **svjetla**: zadano sunce na visini 15 do 30 stupnjeva, bočno na padnicu. Podnevno sunce briše teren.
2. Sjene na snijegu obojiti plavo (`#8FA3CC`), nikada sivo; ambijentalna boja dolazi iz neba.
3. Rebra (25 mm) prikazati kao normalnu mapu do oko 15 m, zatim ih utopiti u svjetlinu jer bi u VR-u treperila.
4. Ravno svjetlo i snježenje stvarno skrivaju teren; zato kolci, tragovi, sjene ispod skijaša i rub šume moraju nositi orijentaciju.
5. Desni kolci s narančastim vrhom i brojevi ploča koji opadaju do 1 služe kao prirodno sučelje, bez lebdećih strelica.
6. Četiri rasporeda svjetla: vedro jutro, zlatni sat, snježenje, noć s reflektorima. Noć: jedno usmjereno svjetlo i pečena polja, bez desetaka stvarnih svjetala.
7. Rub šume: 2 do 3 sloja (snježne smreke, gola stabla, tamna zadnja ploha); u vršnoj zoni zamijeniti ih stablima u inju.
8. Daljina: magla u boji obzora, 3 sloja planinskih silueta; pri snježenju doseg 80 do 150 m.
9. Natjecateljske mjere čuvati u podacima po disciplini, jer su neke vrijednosti u tablici procjene.
