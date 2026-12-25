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
