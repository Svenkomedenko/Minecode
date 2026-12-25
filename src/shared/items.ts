import { B, BLOCKS, I, type BlockId, type ToolKind } from './blocks';
import { MAX_STACK } from './constants';

export { I };
export type ItemId = number;

export interface ToolStats {
  readonly kind: ToolKind;
  /** 1 plutnjak, 2 olujnik, 3 tutnjit. */
  readonly tier: number;
  /** Djelitelj vremena kopanja za odgovarajuće blokove. */
  readonly speed: number;
  readonly damage: number;
  readonly durability: number;
}

export interface ItemDef {
  readonly id: ItemId;
  readonly key: string;
  readonly name: string;
  readonly kind: 'block' | 'material' | 'food' | 'tool';
  readonly maxStack: number;
  /** Kratak opis za sučelje. */
  readonly info: string;
  /** Blok koji se postavlja (samo kind = block). */
  readonly block?: BlockId;
  readonly tool?: ToolStats;
  /** Koliko sitosti i zdravlja vraća (samo kind = food). */
  readonly food?: { readonly food: number; readonly health: number };
  /** Glavna boja ikone. */
  readonly color: string;
}

const items = new Map<ItemId, ItemDef>();

for (const b of BLOCKS) {
  if (!b.placeable) continue;
  items.set(b.id, { id: b.id, key: b.key, name: b.name, kind: 'block', maxStack: MAX_STACK, info: '', block: b.id, color: b.color });
}

function material(id: ItemId, key: string, name: string, color: string, info: string): void {
  items.set(id, { id, key, name, kind: 'material', maxStack: MAX_STACK, info, color });
}
function food(id: ItemId, key: string, name: string, color: string, f: number, health: number, info: string): void {
  items.set(id, { id, key, name, kind: 'food', maxStack: 20, info, color, food: { food: f, health } });
}
function tool(id: ItemId, key: string, name: string, color: string, kind: ToolKind, tier: number, speed: number, damage: number, durability: number, info: string): void {
  items.set(id, { id, key, name, kind: 'tool', maxStack: 1, info, color, tool: { kind, tier, speed, damage, durability } });
}

material(I.FIBER, 'fiber', 'Biljno vlakno', '#a7c957', 'Veže drške i tkanine.');
material(I.HANDLE, 'handle', 'Omotana drška', '#b07f57', 'Osnova svakog alata.');
material(I.EMBER, 'ember', 'Žarna gruda', '#f0683a', 'Gori sporo i dugo.');
material(I.RAW_THUNDER, 'raw_thunder', 'Sirovi tutnjit', '#4f8f9c', 'Treba ga prekaliti na ognjištu.');
material(I.THUNDER_BAR, 'thunder_bar', 'Kovani tutnjit', '#6fd0d6', 'Metal koji pamti grmljavinu.');
material(I.SPARK, 'spark', 'Zarobljena iskra', '#ffe45c', 'Komadić munje iz munjevca.');
material(I.BEACON_CORE, 'beacon_core', 'Srce svjetionika', '#ffd27a', 'Upotrijebite ga na ugašenom svjetioniku.');
material(I.DOWN, 'down', 'Oblačno paperje', '#f3eef8', 'Meko paperje pahuljara.');
material(I.FOG_SILK, 'fog_silk', 'Maglena svila', '#9a8fd0', 'Ostaje kada se maglenka rasprši.');
food(I.BERRIES, 'berries', 'Oblačnice', '#e07a9a', 9, 0, 'Slatke i lagane.');
food(I.TUBER, 'tuber', 'Gomolj vjetrulje', '#c98f5a', 7, 0, 'Bolji je pečen.');
food(I.ROAST_TUBER, 'roast_tuber', 'Pečeni gomolj', '#d9772e', 28, 4, 'Topao i zasitan.');
food(I.STEW, 'stew', 'Pastirski lonac', '#e0a13c', 50, 18, 'Obrok nakon kojeg oluja djeluje dalje.');
tool(I.PICK_WOOD, 'pick_wood', 'Kljunac od plutnice', '#c99a6b', 'pick', 1, 2.2, 8, 60, 'Lomi olujnik i žarnik.');
tool(I.PICK_STONE, 'pick_stone', 'Kljunac od olujnika', '#6c7499', 'pick', 2, 4, 10, 140, 'Lomi tutnjit i munjevac.');
tool(I.PICK_THUNDER, 'pick_thunder', 'Kljunac od tutnjita', '#6fd0d6', 'pick', 3, 7, 13, 420, 'Najbrži kljunac.');
tool(I.AXE_WOOD, 'axe_wood', 'Srpasta sjekira', '#c99a6b', 'axe', 1, 2.6, 11, 80, 'Za debla, lišće i daske.');
tool(I.AXE_THUNDER, 'axe_thunder', 'Tutnjitna sjekira', '#6fd0d6', 'axe', 3, 6, 18, 380, 'Ruši stabla u nekoliko zamaha.');
tool(I.SHOVEL_STONE, 'shovel_stone', 'Lopatica od olujnika', '#6c7499', 'shovel', 2, 4, 7, 150, 'Za zemlju, pijesak i glinu.');
tool(I.SPEAR_STONE, 'spear_stone', 'Koplje od olujnika', '#6c7499', 'spear', 2, 1, 22, 110, 'Drži stvorenja na odstojanju.');
tool(I.SPEAR_THUNDER, 'spear_thunder', 'Gromovo koplje', '#6fd0d6', 'spear', 3, 1, 36, 320, 'Udara poput groma.');

export const ITEMS: ReadonlyMap<ItemId, ItemDef> = items;

export function itemDef(id: ItemId): ItemDef {
  const d = items.get(id);
  if (!d) throw new Error(`Nepoznat predmet: ${id}`);
  return d;
}

/** Dopunska objašnjenja za blokove s posebnom ulogom. */
export const BLOCK_INFO: Readonly<Record<number, string>> = {
  [B.WORKSTUMP]: 'Postaja za izradu alata.',
  [B.HEARTH]: 'Postaja za taljenje i kuhanje.',
  [B.ANCHOR]: 'Uporabom postavlja mjesto povratka.',
  [B.CURTAIN]: 'Propušta Vas, ali ne i bića.',
  [B.LANTERN]: 'Svijetli i odbija noćna bića.',
};
