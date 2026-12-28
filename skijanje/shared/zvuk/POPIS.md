# Popis zvukova i glazbe

Nastaje naredbom `python3 tools/zvuk/izradi.py`; ne uređivati ručno. Sve je sintetizirano u kodu, bez uzoraka i tuđih snimaka.

- `*.ogg` (Ogg Vorbis, 48 kHz) koriste obje igre. Godot: petlje i glazbu uvesti s `loop = true`; duljina datoteke točno je jedna petlja.
- `pricuva/*.mp3` učitava samo preglednik koji ne zna Vorbis (Safari prije 18.4). Godot mapu preskače zbog datoteke `.gdignore`.
  Petlje su ondje s obje strane produljene za 0.1 s vlastitoga nastavka pa se svira samo sredina.
- `zvukovi.json`: isti podaci za program. Jačina je predložena osnovna vrijednost, a množi se vrijednošću iz miksa (`web/src/audio/mix.ts`).
  Petlje su snimljene na -22 LUFS i u pregledniku se zajednički pojačavaju 2,5 puta (+8 dB); glazba je na -18 LUFS i pojačava se 1,6 puta.
- Provjera: `python3 tools/zvuk/provjera.py` (trajanje, glasnoća, pravi vrh, šav petlje, boja).

## Petlje

| Datoteka | Namjena | Trajanje | Kanali | Petlja | Jačina |
|---|---|---:|---:|---|---:|
| `klizanje.ogg` | Klizanje po uređenom snijegu; tiho šištanje sa sitnim pucketanjem | 6,00 s | 1 | da | 0,4 |
| `rezanje.ogg` | Zavoj na rubnicima (carving); gust, trgan šum s rezonancama | 6,00 s | 1 | da | 0,55 |
| `struganje.ogg` | Bočno proklizavanje po uređenom snijegu | 6,00 s | 1 | da | 0,6 |
| `struganje-led.ogg` | Bočno proklizavanje po ledu; tvrđe, s podrhtavanjem i metalnim tonom | 6,00 s | 1 | da | 0,45 |
| `prsic.ogg` | Vožnja kroz dubok snijeg; prigušen šum | 6,00 s | 1 | da | 0,6 |
| `plug.ogg` | Kočenje plugom | 6,00 s | 1 | da | 0,45 |
| `vjetar-blag.ogg` | Blag vjetar na planini | 9,00 s | 2 | da | 0,35 |
| `vjetar-jak.ogg` | Jak vjetar sa zapusima | 10,00 s | 2 | da | 0,55 |
| `brzina.ogg` | Huk zraka oko glave pri velikoj brzini | 6,00 s | 2 | da | 0,7 |
| `oluja.ogg` | Snježna oluja: vjetar, blago zavijanje i udaranje snijega | 9,00 s | 2 | da | 0,6 |
| `postaja.ogg` | Pogon i strojevi postaje žičare | 6,00 s | 1 | da | 0,45 |
| `gondola.ogg` | Unutrašnjost gondole u vožnji | 7,00 s | 2 | da | 0,4 |
| `selo.ogg` | Vrlo tiho selo u dolini: udaljen žamor i koraci po snijegu | 10,00 s | 2 | da | 0,14 |

## Jednokratni zvukovi

| Datoteka | Namjena | Trajanje | Kanali | Petlja | Jačina |
|---|---|---:|---:|---|---:|
| `stap-1.ogg` | Ubod štapa, inačica 1 | 0,26 s | 1 | ne | 0,35 |
| `stap-2.ogg` | Ubod štapa, inačica 2 | 0,26 s | 1 | ne | 0,35 |
| `stap-3.ogg` | Ubod štapa, inačica 3 | 0,26 s | 1 | ne | 0,35 |
| `vrata-1.ogg` | Prolaz kroz vrata uz dodir kolca, inačica 1 | 0,55 s | 1 | ne | 0,5 |
| `vrata-2.ogg` | Prolaz kroz vrata uz dodir kolca, inačica 2 | 0,55 s | 1 | ne | 0,5 |
| `vrata-3.ogg` | Prolaz kroz vrata uz dodir kolca, inačica 3 | 0,55 s | 1 | ne | 0,5 |
| `promasaj.ogg` | Promašena vrata | 0,60 s | 1 | ne | 0,45 |
| `prskanje-1.ogg` | Mlaz snijega ispod skija, inačica 1 | 0,95 s | 1 | ne | 0,4 |
| `prskanje-2.ogg` | Mlaz snijega ispod skija, inačica 2 | 0,95 s | 1 | ne | 0,4 |
| `pad.ogg` | Pad i kotrljanje | 2,10 s | 1 | ne | 0,8 |
| `doskok-mek.ogg` | Mek doskok | 0,55 s | 1 | ne | 0,55 |
| `doskok-tvrd.ogg` | Tvrd doskok | 0,75 s | 1 | ne | 0,8 |
| `skok.ogg` | Odraz | 0,50 s | 1 | ne | 0,4 |
| `sjedalo.ogg` | Sjedanje na sjedežnicu | 0,90 s | 1 | ne | 0,55 |
| `sipka.ogg` | Spuštanje zaštitne šipke | 0,85 s | 1 | ne | 0,45 |
| `vrata-gondole.ogg` | Zatvaranje i otvaranje vrata gondole | 1,50 s | 1 | ne | 0,5 |
| `valjci-1.ogg` | Prelazak preko valjaka na stupu, inačica 1 | 1,50 s | 1 | ne | 0,45 |
| `valjci-2.ogg` | Prelazak preko valjaka na stupu, inačica 2 | 1,50 s | 1 | ne | 0,45 |
| `klik.ogg` | Dodir gumba u sučelju | 0,09 s | 1 | ne | 0,3 |
| `potvrda.ogg` | Potvrda odabira | 0,42 s | 1 | ne | 0,3 |
| `odbrojavanje.ogg` | Kratki ton odbrojavanja | 0,16 s | 1 | ne | 0,38 |
| `start.ogg` | Dugi ton za start | 0,62 s | 1 | ne | 0,42 |
| `zvona.ogg` | Navijačka zvona u cilju | 2,80 s | 2 | ne | 0,45 |
| `navijanje.ogg` | Mala skupina gledatelja navija i plješće | 3,60 s | 2 | ne | 0,45 |
| `medalja.ogg` | Kratka fraza uz osvojenu medalju | 4,20 s | 2 | ne | 0,5 |

## Glazba

| Datoteka | Namjena | Trajanje | Kanali | Petlja | Jačina |
|---|---|---:|---:|---|---:|
| `glazba-izbornik.ogg` | „Jutro u dolini“. Izbornik; 72 otkucaja, D-dur | 80,00 s | 2 | da | 0,9 |
| `glazba-voznja.ogg` | „Bijeli rub“. Slobodna vožnja; 96 otkucaja, G-dur | 100,00 s | 2 | da | 0,9 |
| `glazba-utrka.ogg` | „Na rub“. Utrke; 126 otkucaja, e-mol | 91,43 s | 2 | da | 0,9 |
| `glazba-noc.ogg` | „Svjetla iznad užeta“. Noć i vožnja žičarom; 60 otkucaja, F-dur | 80,00 s | 2 | da | 0,9 |
