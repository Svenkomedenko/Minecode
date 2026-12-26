# Odluke

| # | Odluka | Razlog |
| --- | --- | --- |
| 1 | `base` je `/<repozitorij>/` iz workflowa, a inače `./` | Radi na Pagesu, lokalno i nakon preimenovanja repozitorija. |
| 2 | Playwright je učvršćen na 1.63.0 | Odgovara pregledniku predinstaliranom u razvojnom okruženju. |
| 3 | Svjetlo se računa u workeru iz 3x3 chunka i ne sprema se | Domet svjetla (15) manji je od chunka, pa je izračun točan bez međustanja i šavova. |
| 4 | Plijen ide izravno u ranac | Skupljanje predmeta s tla nespretno je na dodirnom zaslonu i troši performanse. |
| 5 | Izrada je popis recepata uz postaje u blizini, bez mreže za slaganje | Izvorno rješenje, brže na mobitelu. |
| 6 | Voda miruje | Otoci imaju zatvorena jezera; simulacija toka donijela bi mnogo ponovnog meshinga. |
| 7 | Vratna zavjesa umjesto vrata | Propušta igrača i zaustavlja bića bez stanja otvoreno/zatvoreno. |
| 8 | Glavni cilj je pet svjetionika | Daje igri kraj, a svijet ostaje otvoren. |
| 9 | Objavljuje se samo grana `main` | Okruženje `github-pages` prema zadanim postavkama dopušta samo zadanu granu. |
| 10 | Otvoren ranac zaustavlja vrijeme | Na mobitelu je premještanje predmeta sporije, pa igrač ne smije zbog toga stradati. |
| 11 | Predmeti ostaju u rancu nakon smrti, gubi se dio sitosti | Bez predmeta na tlu nema ni mjesta s kojeg bi se gubitak vratio. |
| 12 | Bića se ne spremaju | Nakon učitavanja nastaju nova; igra ne ovisi ni o jednom određenom biću. |
| 13 | Most: ako zraka ništa ne pogodi, blok se postavlja ispred ruba na kojem igrač stoji | Ciljanje bočne stranice prstom je nespretno. |
| 14 | Privremeno neuspjelo čitanje chunka se ponavlja; samo trajno oštećen zapis obnavlja se iz seeda | Generirani teren pregazio bi igračeve izmjene, ali jedan oštećen zapis ne smije zaključati cijeli svijet. |
| 15 | Vratna zavjesa u prikazu ne skriva susjedne stranice i propušta malo svjetla | Inače bi se pri prolasku vidjele rupe u zidovima. |
| 16 | Trbuh otoka dobiva slabo svjetlo odozdo | Odbljesak mora oluje; bez njega je donja strana otoka gotovo crna. |
| 17 | Blokovi, stanje i zapis svijeta spremaju se u jednoj transakciji | Odvojeni zapisi mogli su pri naglom prekidu umnožiti ili izgubiti predmete. |
| 18 | Najmanja vidljivost je 3 chunka | Za početak igre trebaju mreže u polumjeru 2, a svaka traži i susjede. |
| 19 | Mahovina prekriva gotovo cijeli bok bloka | Tanki zeleni rub na smeđoj zemlji prepoznatljiv je motiv druge igre. |
| 20 | Špiljska i noćna bića imaju odvojena ograničenja broja | Bića nastala danju u špiljama zauzimala su noćna mjesta, pa je prva noć bila bezopasna. |
| 21 | Razlučivost crtanja najviše je 1,5 piksela po CSS pikselu, a pri trajno sporom crtanju sama se smanjuje do 1 | Na gustim zaslonima broj piksela je glavni trošak; kockasti prizor pritom gubi malo oštrine. |
| 22 | Tijekom učitavanja prizor se ne crta | Zaslon učitavanja je neproziran, pa bi crtanje samo produljilo čekanje. |
| 23 | Zaglađivanje rubova (MSAA) bira se pri pokretanju | WebGL ga zadaje pri stvaranju konteksta; promjena kvalitete na njega djeluje nakon ponovnog otvaranja stranice. |
| 24 | Noćno biće koje 40 s ne vidi igrača i dalje je od 14 blokova ustupa mjesto novome | Bića zapela iza prepreke držala su mjesta cijelu noć. |
| 25 | Držanje prsta kopa, a kratak dodir gradi na mjestu dodira; gumbi i nišan ostaju | Igrač očekuje da djeluje na blok koji dodiruje; gumbi trebaju za kopanje uz okretanje. |
| 26 | U području palice dodir ne kopa i ne gradi | Palac koji miruje na palici inače bi razbijao teren. |
| 27 | Glazba nastaje kodom, takt po takt, i ima zasebnu glasnoću | Bez zvučnih datoteka i bez čujnog ponavljanja; vjetar i glazba različito smetaju. |
| 28 | U Safariju zvuk traži način reprodukcije | Inače tihi način rada na iPhoneu utišava cijelu igru; glasnoća se smanjuje u postavkama. |
| 29 | iOS aplikacija je mala Swift ljuska s WKWebView, bez dodatnih knjižnica | Igra ostaje ista kao na webu, a projekt ne dobiva novu ovisnost. |
