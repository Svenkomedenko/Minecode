# Arhitektura Minecodea

Minecode je klijentska igra bez poslužitelja: TypeScript (strict), Vite, Three.js (WebGL2), IndexedDB.

## Zamisao

Velika oluja razlomila je zemlju u plutajuće otoke. Oko ugašenih svjetionika tlo je sivo i mrtvo.
Igrač skuplja materijale, gradi sklonište, kuje Srce svjetionika i pali svjetionike. Val života tada
oživljava tlo i drveće u krugu od 24 bloka, a neprijateljska bića više ne prilaze. Cilj je pet
svjetionika, nakon čega se igra može nastaviti.

## Moduli

Moduli ovise samo o `src/shared`. Ne uvoze jedan drugoga; povezuje ih isključivo `src/game`.

| Mapa | Odgovornost | Izvoz iz `index.ts` |
| --- | --- | --- |
| `src/shared` | tipovi, registri blokova i predmeta, sabirnica, postavke | sve iz `index.ts` |
| `src/world` | generiranje, chunkovi, IndexedDB | `createWorld(o: WorldOptions): IWorld`, `createSaveStore(dbName?: string): ISaveStore` |
| `src/render` | meshing, teksture, svjetlo, nebo, voda, bića | `createTextureSource(): ITextureSource`, `createRenderer(canvas, bus, textures, settings): IRenderer` |
| `src/player` | fizika, kretanje, kopanje, gradnja, tipkovnica i miš | `physics: IPhysics`, `createPlayer(d: PlayerDeps): IPlayer`, `createDesktopInput(canvas, getSettings): IInputSource & { readonly locked: boolean; lock(): void }`, `mergeInput(a, b): InputFrame` |
| `src/systems` | ranac, recepti, zdravlje, vrijeme, bića, svjetionici | `createSystems(d: SystemsDeps): ISystems`, `RECIPES` |
| `src/ui` | izbornici, HUD, dodir, ikone | `createUI(d: UIDeps): IUI`, `createIconProvider(t: ITextureSource): IIconProvider` |
| `src/audio` | sintetizirani zvukovi | `createAudio(bus, settings): IAudio` |
| `src/game` | petlja i spajanje modula, provedba `IGameApi` (voditelj) | `Game` |

## Koordinate

- Y je gore, 1 blok = 1 jedinica, blok (x,y,z) zauzima [x,x+1). Chunk je 16x16x64 (x, z, visina).
- `blockIndex = x + z*16 + y*256`. Ispod otoka je praznina.
- `yaw = 0` gleda prema -Z; pozitivan yaw okreće ulijevo (kao Three.js `rotation.y`), pozitivan pitch gleda gore.
  Smjer pogleda: `(-sin(yaw)*cos(pitch), sin(pitch), -cos(yaw)*cos(pitch))`.
  `InputFrame.lookX > 0` znači udesno, dakle smanjuje yaw.
- `body.pos` je sredina dna tijela.

## Redoslijed okvira (`src/game`)

1. `input = mergeInput(desktop.sample(dt), ui.touch.sample(dt))`
2. `player.update(dt, input)` pomiče tijelo, kopa, postavlja i poziva inventar i bića
3. `systems.update(dt)` vodi vrijeme, zdravlje, bića i svjetionike
4. `world.update(x, z)` učitava i otpušta chunkove
5. `renderer.render(frame)`
6. `ui.update(dt, hud)` i `audio.update(dt, slušatelj)`

U stanju pauze preskaču se koraci 2 i 3. Vrijeme stoji i dok je otvoren ranac.

## Tko radi što

- **Kopanje**: `player` računa napredak iz `hardness`, vrste i razine alata; poziva `world.setBlock`,
  zatim izračuna plijen iz `drops` (uz `minTier`) i zove `inventory.add`. Nema predmeta na tlu.
- **Postavljanje**: `player` provjeri `replaceable`, preklapanje s igračem i bićima, zatim `setBlock` i `removeAt`.
- **Uporaba**: ako je cilj `interactive`, `player` emitira `block:use`. Na `WORKSTUMP`/`HEARTH` reagira `ui`
  (otvara izradu), na `ANCHOR`/`BEACON_OFF` reagira `systems`. Inače hrana u ruci emitira `item:use`, na što reagira `systems`.
- **Udarac**: `player` gađa biće preko `creatures.raycast` ako je bliže od bloka i zove `creatures.hit`.
- **Šteta**: `player` emitira `player:land`, `player:void`; `systems` računa štetu. `body.submerged` troši zrak.
- **Kreativni način**: neograničeni blokovi, trenutačno kopanje, let, bez štete i gladi. Inventar se puni iz palete u `ui` preko `setSlot`.
- **Oživljavanje**: `systems` mijenja `WITHERED` u `surface` bioma i `DEADWOOD` u `trunk`, dodaje biljke i krošnje.

## Svjetlo i mreže

Posao za Web Worker dobiva 3x3 chunka i sam računa svjetlo neba i blokova poplavom do 15 blokova, pa
nema spremanja svjetla ni šavova. Mreža se izrađuje tek kad je učitano svih osam susjeda; zato svijet
drži jedan prsten više od vidljivosti. Doba dana mijenja samo uniforme, ne i mreže.

## Spremanje

IndexedDB `minecode`: `worlds` (WorldMeta), `states` (SaveState), `chunks` (samo izmijenjeni chunkovi,
ključ `svijet:cx,cz`). Neizmijenjeni teren uvijek se ponovno generira iz seeda, stoga promjena
generatora mijenja neposjećene dijelove postojećih svjetova. Postavke su u localStorage.

`world.flush(capture)` uzima blokove, stanje i zapis svijeta u istom trenutku i sprema ih jednom
transakcijom. Izmijenjeni chunk koji se otpusti prije spremanja čeka u memoriji. Trajno oštećen zapis
chunka obnavlja se iz seeda uz obavijest, a kad spremanje ne uspije, igrač može izaći bez spremanja.

## Dodir prizora

`ui.touch` u `InputFrame.point` upisuje mjesto prsta koji kopa (držanje) ili gradi (kratak dodir), od -1 do 1.
`src/game` ga množi s `renderer.lens` u `aim`, a `player` tim otklonom pomiče zraku. Bez `aim` cilja se nišanom.

## iOS

`ios/` je ljuska koja `dist` poslužuje preko sheme `minecode://`. Projekt za Xcode nastaje iz `ios/project.yml`.
`SelfCheck.swift` postoji samo u simulatoru: stvara svijet i javlja ishod workflowu.
