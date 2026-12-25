# Minecode: pravila rada

Prije rada pročitajte `ARCHITECTURE.md`; odluke su u `DECISIONS.md`.

## Naredbe

- `npm run dev` razvojni poslužitelj; `npm run build` provjera tipova i izgradnja
- `npm run typecheck`; `npm test` (Vitest); `npm run test:e2e -- --trace off` (Playwright, gradi sam)
- Jedan test: `npx vitest run src/world`
- Preglednik je predinstaliran. Ne pokretati `playwright install`; `@playwright/test` ostaje na 1.63.0.

## Granice

- Svaki modul mijenja samo svoju mapu. `src/shared`, `package.json`, konfiguraciju i `src/game` mijenja voditelj.
- Moduli uvoze samo iz `../shared` (i `three` u `src/render`). Međusobni uvozi nisu dopušteni.
- Nema novih ovisnosti bez voditelja.

## Kod

- TypeScript strict, bez `any`, `@ts-ignore`, TODO oznaka, lažnih funkcija i mrtvog koda.
- Identifikatori na engleskom; tekst za igrača i komentari na hrvatskom (formalno obraćanje, "Vi").
- Komentar objašnjava zašto, ne što.
- Sve što ovisi o svijetu koristi `mulberry32`/`hash3`; `Math.random` samo za učinke bez posljedica.
- U vrućim petljama (svaki okvir, meshing, generiranje) ne alocirati objekte.
- Sve pretplate, slušatelji, workeri i GPU resursi moraju se osloboditi u `dispose()`.
- Testovi stoje uz kod kao `*.test.ts`. Za DOM na vrh datoteke `// @vitest-environment jsdom`.
- Privremene stranice i skripte idu u `playground/` (nije u gitu).

## Izvornost

Bez naziva, likova, tekstura, zvukova, recepata i izgleda sučelja iz Minecrafta ili drugih igara.
Teksture i zvukovi nastaju isključivo kodom. Paleta je u `src/shared/palette.ts`.

## Mobitel je prioritet

Vodoravni zaslon (već od 640x320), sigurni rubovi (`env(safe-area-inset-*)`), dodirne mete od najmanje 44 px,
vidljivost 4 chunka i 30 FPS. Ništa u sučelju ne smije ovisiti samo o prelasku mišem ili desnom gumbu.
