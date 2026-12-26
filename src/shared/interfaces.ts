/**
 * Ugovori između modula. Svaki modul izvozi tvornice navedene u ARCHITECTURE.md,
 * a ostali ga koriste samo kroz ova sučelja.
 */
import type { BiomeId } from './biomes';
import type { BlockId, TextureKey } from './blocks';
import type { IEventBus } from './events';
import type { ItemId } from './items';
import type { Settings } from './settings';
import type {
  BlockHit, Body, CreatureState, DamageCause, GameMode, ItemStack, SaveState, Station, SystemsSave, Vec3, WorldMeta,
} from './types';

// ---------------------------------------------------------------- Svijet

export interface IChunk {
  readonly cx: number;
  readonly cz: number;
  /** CHUNK_VOLUME blokova, raspored iz coords.blockIndex. Samo za čitanje izvan src/world. */
  readonly blocks: Uint8Array;
}

/** Čitanje blokova; dovoljno za fiziku, zrake i umjetnu inteligenciju bića. */
export interface IBlockReader {
  /** Zrak za neučitan chunk i za y izvan svijeta. */
  getBlock(x: number, y: number, z: number): BlockId;
  /** Je li stupac (svjetske koordinate) u učitanom chunku. */
  isLoaded(x: number, z: number): boolean;
}

export interface IWorld extends IBlockReader {
  readonly seed: number;
  /** false ako chunk nije učitan ili y nije valjan. Emitira block:changed. */
  setBlock(x: number, y: number, z: number, id: BlockId): boolean;
  getChunk(cx: number, cz: number): IChunk | undefined;
  biomeAt(x: number, z: number): BiomeId;
  /** Najviši y čvrstog bloka u stupcu ili -1 (praznina ili neučitano). */
  surfaceY(x: number, z: number): number;
  /** Učitava chunkove oko točke i otpušta daleke. Zvati svaki okvir; sama ograničava posao. */
  update(x: number, z: number): void;
  /** Udaljenost prikaza u chunkovima. Svijet drži jedan prsten više, za susjede pri meshingu. */
  setViewDistance(chunks: number): void;
  /** Sigurna početna točka (sredina dna igrača), čista funkcija seeda. */
  findSpawn(): Vec3;
  /** Položaji blokova svjetionika u krugu, čista funkcija seeda; ne traži učitane chunkove. */
  beaconSites(x: number, z: number, radius: number): Vec3[];
  /** Razrješava se kada su učitani svi chunkovi u polumjeru (u chunkovima) oko točke; odbija se ako se svijet zatvori. */
  whenReady(x: number, z: number, chunks: number): Promise<void>;
  /**
   * Zapisuje izmijenjene chunkove zajedno sa stanjem igre u jednoj transakciji, da nagli prekid
   * ne bi umnožio ili izgubio predmete. `capture` se zove u istom trenutku u kojem se snimaju blokovi.
   */
  flush(capture: () => { meta: WorldMeta; state: SaveState }): Promise<void>;
  dispose(): void;
}

export interface WorldOptions {
  seed: number;
  worldId: string;
  store: ISaveStore;
  bus: IEventBus;
  viewDistance: number;
}

export interface ISaveStore {
  listWorlds(): Promise<WorldMeta[]>;
  /** Briše zapis, stanje i sve chunkove svijeta. */
  deleteWorld(id: string): Promise<void>;
  loadState(worldId: string): Promise<SaveState | null>;
  /** null ako chunk nije mijenjan; CorruptChunkError ako je zapis trajno neupotrebljiv. */
  loadChunk(worldId: string, cx: number, cz: number): Promise<Uint8Array | null>;
  /** Jedna transakcija: zapis svijeta, stanje i chunkovi uspijevaju ili propadaju zajedno. */
  saveGame(meta: WorldMeta, state: SaveState, chunks: { cx: number; cz: number; blocks: Uint8Array }[]): Promise<void>;
  close(): void;
}

// ---------------------------------------------------------------- Fizika i igrač

export interface IPhysics {
  /**
   * Pomiče tijelo za vel * dt uz kolizije po osima, ažurira onGround/inWater/submerged
   * i poništava brzinu na osi sudara. Ne dodaje gravitaciju. Neučitani chunkovi su čvrsti.
   */
  moveBody(world: IBlockReader, body: Body, dt: number, opts?: { creature?: boolean; stepUp?: number; edgeGuard?: boolean }): { hitX: boolean; hitY: boolean; hitZ: boolean };
  /** Prvi blok koji se može ciljati (sve osim zraka i tekućine) duž zrake. */
  raycast(world: IBlockReader, origin: Vec3, dir: Vec3, maxDistance: number): BlockHit | null;
  overlapsBlock(body: Body, x: number, y: number, z: number): boolean;
}

/** Stanje upravljanja za jedan okvir. Tipkovnica/miš i dodir daju isti oblik. */
export interface ScreenPoint {
  x: number;
  y: number;
}

export interface InputFrame {
  /** -1..1; naprijed je +moveZ, desno je +moveX. */
  moveX: number;
  moveZ: number;
  /** Pomak pogleda u radijanima od prošlog okvira; desno je +lookX, gore je +lookY. */
  lookX: number;
  lookY: number;
  jump: boolean;
  sprint: boolean;
  /** Spuštanje u letu i oprezan hod po rubu. */
  descend: boolean;
  /** Držanje: kopanje ili udarac. */
  primary: boolean;
  /** Držanje: postavljanje ili uporaba; ponavlja se u razmacima dok se drži. */
  secondary: boolean;
  /**
   * Mjesto prsta koji djeluje izravno na prizor, -1..1 od sredine zaslona (+x desno, +y gore).
   * `src/game` ga pretvara u `aim`; bez njega se cilja sredinom zaslona.
   */
  point?: ScreenPoint | null;
  /** Otklon cilja od smjera pogleda, u tangensima kuta. */
  aim?: ScreenPoint | null;
  /** Dodir: automatski skok na prepreku visine 1 pri hodu naprijed. */
  autoJump?: boolean;
  /** Pritisci (true samo u jednom okviru). */
  toggleFly: boolean;
  openInventory: boolean;
  pause: boolean;
  hotbarSelect: number | null;
  hotbarStep: number;
}

export interface IInputSource {
  /** Vraća i prazni nakupljeni unos. Kad je isključen, vraća mirno stanje. */
  sample(dt: number): InputFrame;
  setEnabled(on: boolean): void;
  dispose(): void;
}

export interface IPlayer {
  readonly body: Body;
  readonly eye: Vec3;
  yaw: number;
  pitch: number;
  readonly flying: boolean;
  readonly sprinting: boolean;
  /** Ciljani blok ili null. */
  readonly target: BlockHit | null;
  /** 0..1 napredak kopanja ciljanog bloka. */
  readonly breakProgress: number;
  /** 0..1 zamah ruke, za prikaz. */
  readonly swing: number;
  /** Postavlja se na true dok je igrač mrtav ili je otvoren izbornik koji zaustavlja kretanje. */
  frozen: boolean;
  update(dt: number, input: InputFrame): void;
  teleport(pos: Vec3): void;
  serialize(): SaveState['player'];
  restore(s: SaveState['player']): void;
  dispose(): void;
}

export interface PlayerDeps {
  world: IWorld;
  bus: IEventBus;
  inventory: IInventory;
  creatures: ICreatures;
  mode: GameMode;
}

// ---------------------------------------------------------------- Sustavi

export interface IInventory {
  /** INVENTORY_SIZE mjesta; samo za čitanje. */
  readonly slots: readonly (ItemStack | null)[];
  readonly selected: number;
  held(): ItemStack | null;
  select(slot: number): void;
  /** Vraća količinu koja nije stala. Emitira item:gained i po potrebi inventory:full. */
  add(item: ItemId, count: number): number;
  count(item: ItemId): number;
  /** Uklanja točno count ili ništa. */
  remove(item: ItemId, count: number): boolean;
  removeAt(slot: number, count: number): boolean;
  /** Premješta, spaja ili zamjenjuje sadržaj dvaju mjesta. */
  move(from: number, to: number): void;
  /** Dijeli hrpu: polovica odlazi na prvo slobodno mjesto. */
  split(slot: number): void;
  setSlot(slot: number, stack: ItemStack | null): void;
  /** Troši alat u ruci; pri nuli ga uklanja i emitira tool:broken. */
  wearHeld(amount: number): void;
  sort(): void;
}

export interface Recipe {
  readonly id: string;
  readonly output: { readonly item: ItemId; readonly count: number };
  readonly inputs: readonly { readonly item: ItemId; readonly count: number }[];
  readonly station: Station | null;
  readonly category: 'tools' | 'building' | 'food' | 'materials';
}

export interface ICrafting {
  readonly recipes: readonly Recipe[];
  /** Postaje u dometu 4 bloka od igrača. */
  nearbyStations(): ReadonlySet<Station>;
  canCraft(recipe: Recipe): boolean;
  craft(recipe: Recipe): boolean;
}

export interface IVitals {
  readonly health: number;
  readonly food: number;
  /** 0..1 preostali zrak pod vodom. */
  readonly air: number;
  readonly dead: boolean;
  damage(amount: number, cause: DamageCause): void;
  heal(amount: number): void;
}

export interface ICreatures {
  readonly list: readonly CreatureState[];
  /** Najbliže biće duž zrake. */
  raycast(origin: Vec3, dir: Vec3, maxDistance: number): { creature: CreatureState; distance: number } | null;
  /** Udarac igrača; dir daje smjer odbacivanja. */
  hit(id: number, damage: number, dir: Vec3): void;
}

export interface IClock {
  /** 0..1 položaj u ciklusu (0 = zora). */
  readonly time: number;
  readonly day: number;
  readonly isNight: boolean;
}

export interface IBeacons {
  readonly lit: readonly Vec3[];
  isProtected(x: number, z: number): boolean;
  /** Najbliži neupaljeni svjetionik, za kompas. */
  nearestUnlit(x: number, z: number): Vec3 | null;
}

export interface ISystems {
  readonly inventory: IInventory;
  readonly crafting: ICrafting;
  readonly vitals: IVitals;
  readonly creatures: ICreatures;
  readonly clock: IClock;
  readonly beacons: IBeacons;
  /** Povezuje igrača nakon njegova stvaranja (igrač treba inventar, a bića trebaju igrača). */
  attachPlayer(player: IPlayer): void;
  update(dt: number): void;
  /** Vraća igrača na mjesto povratka nakon smrti. */
  respawn(): void;
  serialize(): SystemsSave;
  dispose(): void;
}

export interface SystemsDeps {
  world: IWorld;
  bus: IEventBus;
  physics: IPhysics;
  mode: GameMode;
  /** null = novi svijet. */
  saved: SystemsSave | null;
}

// ---------------------------------------------------------------- Prikaz

export interface ITextureSource {
  /** Duljina stranice pločice u pikselima. */
  readonly size: number;
  /** RGBA pikseli, size*size*4, prvi redak je gornji. */
  pixels(key: TextureKey): Uint8ClampedArray;
}

export interface RenderFrame {
  dt: number;
  eye: Vec3;
  yaw: number;
  pitch: number;
  /** 0..1 iz IClock. */
  time: number;
  /** Glava igrača je pod vodom. */
  submerged: boolean;
  sprinting: boolean;
  /** Brzina hoda, za njihanje ruke. */
  speed: number;
  target: BlockHit | null;
  breakProgress: number;
  swing: number;
  held: ItemId | null;
  creatures: readonly CreatureState[];
  /** Upaljeni svjetionici, za svjetlosni stup. */
  litBeacons: readonly Vec3[];
}

export interface RenderStats {
  drawCalls: number;
  triangles: number;
  chunksMeshed: number;
  meshQueue: number;
  geometries: number;
  textures: number;
}

export interface IRenderer {
  /** Povezuje ili odvaja svijet; odvajanje oslobađa svu geometriju. */
  setWorld(world: IWorld | null): void;
  applySettings(s: Settings): void;
  resize(width: number, height: number, devicePixelRatio: number): void;
  render(frame: RenderFrame): void;
  /** Mirna scena za glavni izbornik, bez učitanog svijeta. */
  renderMenu(dt: number): void;
  readonly stats: RenderStats;
  /** Tangensi polovice vodoravnog i okomitog vidnog kuta u zadnjem okviru. */
  readonly lens: Readonly<ScreenPoint>;
  /** Jesu li mreže svih chunkova u polumjeru (u blokovima) oko točke gotove. */
  isReady(x: number, z: number, radius: number): boolean;
  dispose(): void;
}

export interface IIconProvider {
  /** data: URL ikone predmeta, iz međuspremnika. */
  icon(item: ItemId): string;
}

// ---------------------------------------------------------------- Sučelje i zvuk

/** Radnje koje sučelje traži od igre. */
export interface IGameApi {
  listWorlds(): Promise<WorldMeta[]>;
  createWorld(opts: { name: string; seedText: string; mode: GameMode }): Promise<void>;
  loadWorld(id: string): Promise<void>;
  deleteWorld(id: string): Promise<void>;
  save(): Promise<void>;
  /** Sprema i vraća se u glavni izbornik; uz discard izlazi bez spremanja. */
  quitToMenu(opts?: { discard: boolean }): Promise<void>;
  setPaused(paused: boolean): void;
  respawn(): void;
  getSettings(): Settings;
  updateSettings(patch: Partial<Settings>): void;
}

/** Podaci za HUD, jednom po okviru. */
export interface HudFrame {
  fps: number;
  pos: Vec3;
  yaw: number;
  biome: BiomeId;
  air: number;
  submerged: boolean;
  targetName: string | null;
  stats: RenderStats;
}

export type ScreenName = 'loading' | 'menu' | 'worlds' | 'create' | 'settings' | 'help' | 'game' | 'pause' | 'inventory' | 'death';

export interface IUI {
  readonly screen: ScreenName;
  show(screen: ScreenName): void;
  /** Tekst i udio 0..1 na zaslonu učitavanja. */
  setLoading(text: string, progress: number): void;
  /** Povezuje pokrenutu igru; null pri izlasku u izbornik. */
  attach(session: { systems: ISystems; mode: GameMode; meta: WorldMeta } | null): void;
  update(dt: number, hud: HudFrame): void;
  /** Unos preko dodira; uvijek postoji, a prikazuje se prema postavkama i uređaju. */
  readonly touch: IInputSource;
  dispose(): void;
}

export interface UIDeps {
  root: HTMLElement;
  api: IGameApi;
  bus: IEventBus;
  icons: IIconProvider;
}

export interface IAudio {
  /** Pozvati iz prve korisničke geste (pravila preglednika). */
  unlock(): void;
  applySettings(s: Settings): void;
  /** Prostorni zvuk i ambijent. */
  update(dt: number, listener: { pos: Vec3; yaw: number; night: boolean; submerged: boolean; inGame: boolean }): void;
  dispose(): void;
}
