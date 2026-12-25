/**
 * Registar blokova. Jedini izvor istine za ID-jeve i svojstva.
 * ID se sprema u Uint8Array i u spremljene svjetove: postojeće brojeve ne mijenjati.
 */
export const B = {
  AIR: 0,
  STORMSTONE: 1,
  LOAM: 2,
  MOSS_TEAL: 3,
  MOSS_AMBER: 4,
  MOSS_FROST: 5,
  WITHERED: 6,
  GLASS_SAND: 7,
  CLOUD_CLAY: 8,
  TRUNK_WIND: 9,
  LEAF_WIND: 10,
  TRUNK_EMBER: 11,
  LEAF_EMBER: 12,
  TRUNK_FROST: 13,
  LEAF_FROST: 14,
  DEADWOOD: 15,
  ORE_EMBER: 16,
  ORE_THUNDER: 17,
  ORE_SPARK: 18,
  WATER: 19,
  PLANKS: 20,
  STONE_TILES: 21,
  CLAY_BRICKS: 22,
  SKYGLASS: 23,
  LANTERN: 24,
  WORKSTUMP: 25,
  HEARTH: 26,
  ANCHOR: 27,
  CURTAIN: 28,
  THATCH: 29,
  THUNDER_PLATE: 30,
  ANCIENT: 31,
  BEACON_OFF: 32,
  BEACON_ON: 33,
  CLOUDBERRY: 34,
  WINDGRASS: 35,
  EMBERBLOOM: 36,
  FROSTBELL: 37,
  GLOWCAP: 38,
  DEEPSTONE: 39,
  ICE: 40,
  WOVEN_TEAL: 41,
  WOVEN_CORAL: 42,
} as const;

export type BlockId = number;
export type BlockShape = 'none' | 'cube' | 'cross' | 'liquid';
export type ToolKind = 'pick' | 'axe' | 'shovel' | 'spear';

/** Ključ teksture; grafički modul za svaki generira pločicu. */
export type TextureKey =
  | 'stormstone' | 'deepstone' | 'loam' | 'moss_teal_top' | 'moss_teal_side'
  | 'moss_amber_top' | 'moss_amber_side' | 'moss_frost_top' | 'moss_frost_side'
  | 'withered_top' | 'withered_side' | 'glass_sand' | 'cloud_clay'
  | 'trunk_wind_side' | 'trunk_wind_top' | 'leaf_wind'
  | 'trunk_ember_side' | 'trunk_ember_top' | 'leaf_ember'
  | 'trunk_frost_side' | 'trunk_frost_top' | 'leaf_frost'
  | 'deadwood_side' | 'deadwood_top' | 'ore_ember' | 'ore_thunder' | 'ore_spark'
  | 'water' | 'planks' | 'stone_tiles' | 'clay_bricks' | 'skyglass' | 'lantern'
  | 'workstump_top' | 'workstump_side' | 'hearth_top' | 'hearth_side'
  | 'anchor_top' | 'anchor_side' | 'curtain' | 'thatch' | 'thunder_plate'
  | 'ancient' | 'beacon_off_side' | 'beacon_on_side' | 'beacon_off_top' | 'beacon_on_top'
  | 'cloudberry' | 'windgrass' | 'emberbloom' | 'frostbell' | 'glowcap' | 'ice'
  | 'woven_teal' | 'woven_coral';

export interface Drop {
  item: number;
  min: number;
  max: number;
  /** 0..1 */
  chance: number;
}

export interface BlockDef {
  readonly id: BlockId;
  readonly key: string;
  /** Hrvatski naziv za sučelje. */
  readonly name: string;
  readonly shape: BlockShape;
  /** Zaustavlja igrača. */
  readonly solid: boolean;
  /** Zaustavlja bića (zavjesa propušta igrača, ali ne i bića). */
  readonly blocksCreatures: boolean;
  /** Potpuno neproziran: skriva susjedne stranice i zaustavlja svjetlo. */
  readonly opaque: boolean;
  /** Sekunde kopanja golom rukom; Infinity = neuništivo. */
  readonly hardness: number;
  readonly tool: ToolKind | null;
  /** Najniža razina alata uz koju blok daje plijen (0 = i goloruk). */
  readonly minTier: number;
  /** Jačina vlastitog svjetla 0..15. */
  readonly light: number;
  readonly textures: { readonly top: TextureKey; readonly side: TextureKey; readonly bottom: TextureKey } | null;
  /** Prosječna boja za čestice i zamjenski prikaz. */
  readonly color: string;
  /** Prazno = blok ne daje ništa. */
  readonly drops: readonly Drop[];
  /** Blok reagira na uporabu (postaja, sidro, svjetionik). */
  readonly interactive: boolean;
  /** Igrač ga može postaviti iz ranca. */
  readonly placeable: boolean;
  /** Pri postavljanju se smije prebrisati drugim blokom (voda, trava). */
  readonly replaceable: boolean;
}

type Tex = TextureKey | [top: TextureKey, side: TextureKey, bottom: TextureKey];
type Extra = Partial<Omit<BlockDef, 'id' | 'key' | 'name' | 'textures' | 'color' | 'hardness'>>;

const defs: BlockDef[] = [];

function def(id: BlockId, key: string, name: string, tex: Tex | null, color: string, hardness: number, x: Extra = {}): void {
  const shape = x.shape ?? 'cube';
  const cube = shape === 'cube';
  const solid = x.solid ?? cube;
  defs[id] = {
    id, key, name, shape, color, hardness, solid,
    blocksCreatures: x.blocksCreatures ?? solid,
    opaque: x.opaque ?? cube,
    tool: x.tool ?? null,
    minTier: x.minTier ?? 0,
    light: x.light ?? 0,
    textures: tex === null ? null
      : typeof tex === 'string' ? { top: tex, side: tex, bottom: tex }
      : { top: tex[0], side: tex[1], bottom: tex[2] },
    drops: x.drops ?? [{ item: id, min: 1, max: 1, chance: 1 }],
    interactive: x.interactive ?? false,
    placeable: x.placeable ?? true,
    replaceable: x.replaceable ?? false,
  };
}

/** ID-jevi predmeta koji nisu blokovi (vidi items.ts); ovdje zbog plijena. */
export const I = {
  FIBER: 100,
  HANDLE: 101,
  EMBER: 102,
  RAW_THUNDER: 103,
  THUNDER_BAR: 104,
  SPARK: 105,
  BEACON_CORE: 106,
  BERRIES: 107,
  TUBER: 108,
  ROAST_TUBER: 109,
  STEW: 110,
  DOWN: 111,
  FOG_SILK: 112,
  PICK_WOOD: 120,
  PICK_STONE: 121,
  PICK_THUNDER: 122,
  AXE_WOOD: 123,
  AXE_THUNDER: 124,
  SHOVEL_STONE: 125,
  SPEAR_STONE: 126,
  SPEAR_THUNDER: 127,
} as const;

const one = (item: number, chance = 1, min = 1, max = min): Drop => ({ item, min, max, chance });
const plant: Extra = { shape: 'cross', opaque: false, replaceable: true };
const leaf: Extra = { opaque: false, tool: 'axe' };
const log: Extra = { tool: 'axe' };

def(B.AIR, 'air', 'Zrak', null, '#000000', 0, { shape: 'none', drops: [], placeable: false, replaceable: true });
def(B.STORMSTONE, 'stormstone', 'Olujnik', 'stormstone', '#5b6286', 3.2, { tool: 'pick', minTier: 1 });
def(B.LOAM, 'loam', 'Rahla zemlja', 'loam', '#7a4f4a', 0.8, { tool: 'shovel' });
def(B.MOSS_TEAL, 'moss_teal', 'Tirkizna mahovina', ['moss_teal_top', 'moss_teal_side', 'loam'], '#2fb5a3', 0.9, { tool: 'shovel' });
def(B.MOSS_AMBER, 'moss_amber', 'Jantarna mahovina', ['moss_amber_top', 'moss_amber_side', 'loam'], '#e0913a', 0.9, { tool: 'shovel' });
def(B.MOSS_FROST, 'moss_frost', 'Injska mahovina', ['moss_frost_top', 'moss_frost_side', 'loam'], '#b7e3ee', 0.9, { tool: 'shovel' });
def(B.WITHERED, 'withered', 'Ugaslo tlo', ['withered_top', 'withered_side', 'loam'], '#7d7a80', 0.8, { tool: 'shovel' });
def(B.GLASS_SAND, 'glass_sand', 'Stakleni pijesak', 'glass_sand', '#e6d3c0', 0.7, { tool: 'shovel' });
def(B.CLOUD_CLAY, 'cloud_clay', 'Oblačna glina', 'cloud_clay', '#c9b7d6', 0.9, { tool: 'shovel' });
def(B.TRUNK_WIND, 'trunk_wind', 'Vjetrovo deblo', ['trunk_wind_top', 'trunk_wind_side', 'trunk_wind_top'], '#8c6f86', 2, log);
def(B.LEAF_WIND, 'leaf_wind', 'Vjetrovo lišće', 'leaf_wind', '#3fc9a6', 0.35, { ...leaf, drops: [one(I.FIBER, 0.6), one(I.BERRIES, 0.08)] });
def(B.TRUNK_EMBER, 'trunk_ember', 'Žarno deblo', ['trunk_ember_top', 'trunk_ember_side', 'trunk_ember_top'], '#5a3340', 2, log);
def(B.LEAF_EMBER, 'leaf_ember', 'Žarno lišće', 'leaf_ember', '#f07a45', 0.35, { ...leaf, drops: [one(I.FIBER, 0.6), one(I.EMBER, 0.05)] });
def(B.TRUNK_FROST, 'trunk_frost', 'Mrazno deblo', ['trunk_frost_top', 'trunk_frost_side', 'trunk_frost_top'], '#8fa3c4', 2, log);
def(B.LEAF_FROST, 'leaf_frost', 'Mrazne iglice', 'leaf_frost', '#8fd3e6', 0.35, { ...leaf, drops: [one(I.FIBER, 0.6)] });
def(B.DEADWOOD, 'deadwood', 'Suho deblo', ['deadwood_top', 'deadwood_side', 'deadwood_top'], '#8d8583', 1.6, log);
def(B.ORE_EMBER, 'ore_ember', 'Žarnik', 'ore_ember', '#c2573f', 3.4, { tool: 'pick', minTier: 1, light: 3, drops: [one(I.EMBER, 1, 1, 2)] });
def(B.ORE_THUNDER, 'ore_thunder', 'Tutnjit', 'ore_thunder', '#4f8f9c', 4, { tool: 'pick', minTier: 2, drops: [one(I.RAW_THUNDER)] });
def(B.ORE_SPARK, 'ore_spark', 'Munjevac', 'ore_spark', '#e8dc6a', 4.6, { tool: 'pick', minTier: 2, light: 6, drops: [one(I.SPARK)] });
def(B.WATER, 'water', 'Kišnica', 'water', '#3d8fc4', Infinity, { shape: 'liquid', opaque: false, drops: [], placeable: false, replaceable: true });
def(B.PLANKS, 'planks', 'Daske plutnice', 'planks', '#c99a6b', 1.6, { tool: 'axe' });
def(B.STONE_TILES, 'stone_tiles', 'Pločnik od olujnika', 'stone_tiles', '#6c7499', 3.4, { tool: 'pick', minTier: 1 });
def(B.CLAY_BRICKS, 'clay_bricks', 'Opeka od gline', 'clay_bricks', '#b58ac0', 3, { tool: 'pick', minTier: 1 });
def(B.SKYGLASS, 'skyglass', 'Nebesko staklo', 'skyglass', '#cfeef2', 0.6, { opaque: false });
def(B.LANTERN, 'lantern', 'Žarna svjetiljka', 'lantern', '#ffcf6b', 0.6, { light: 14 });
def(B.WORKSTUMP, 'workstump', 'Majstorski panj', ['workstump_top', 'workstump_side', 'deadwood_top'], '#b07f57', 1.8, { tool: 'axe', interactive: true });
def(B.HEARTH, 'hearth', 'Olujno ognjište', ['hearth_top', 'hearth_side', 'stone_tiles'], '#a5553f', 3.2, { tool: 'pick', minTier: 1, light: 9, interactive: true });
def(B.ANCHOR, 'anchor', 'Sidro doma', ['anchor_top', 'anchor_side', 'anchor_top'], '#d98b5f', 2.4, { tool: 'axe', light: 5, interactive: true });
def(B.CURTAIN, 'curtain', 'Vratna zavjesa', 'curtain', '#c4574f', 0.5, { solid: false, blocksCreatures: true });
def(B.THATCH, 'thatch', 'Pleteni krov', 'thatch', '#d9b560', 0.8, { tool: 'axe' });
def(B.THUNDER_PLATE, 'thunder_plate', 'Tutnjitna ploča', 'thunder_plate', '#5fb0b8', 5, { tool: 'pick', minTier: 2 });
def(B.ANCIENT, 'ancient', 'Drevni kamen', 'ancient', '#a79c8c', 6, { tool: 'pick', minTier: 2 });
def(B.BEACON_OFF, 'beacon_off', 'Ugašeni svjetionik', ['beacon_off_top', 'beacon_off_side', 'ancient'], '#6a6675', Infinity, { interactive: true, placeable: false, drops: [] });
def(B.BEACON_ON, 'beacon_on', 'Upaljeni svjetionik', ['beacon_on_top', 'beacon_on_side', 'ancient'], '#ffe9a3', Infinity, { interactive: true, placeable: false, drops: [], light: 15 });
def(B.CLOUDBERRY, 'cloudberry', 'Grm oblačnice', 'cloudberry', '#e07a9a', 0.2, { ...plant, drops: [one(I.BERRIES, 1, 1, 3)] });
def(B.WINDGRASS, 'windgrass', 'Vjetrulja', 'windgrass', '#5fd1b3', 0.1, { ...plant, drops: [one(I.FIBER, 0.7), one(I.TUBER, 0.12)] });
def(B.EMBERBLOOM, 'emberbloom', 'Žarocvijet', 'emberbloom', '#ff8a4c', 0.1, { ...plant, light: 4 });
def(B.FROSTBELL, 'frostbell', 'Injsko zvonce', 'frostbell', '#a9d8ff', 0.1, plant);
def(B.GLOWCAP, 'glowcap', 'Špiljska svjetlica', 'glowcap', '#8ff0d0', 0.1, { ...plant, light: 8 });
def(B.DEEPSTONE, 'deepstone', 'Dubinac', 'deepstone', '#3b3f5e', 4.2, { tool: 'pick', minTier: 1 });
def(B.ICE, 'ice', 'Nebeski led', 'ice', '#a8dcf0', 0.9, { tool: 'pick' });
def(B.WOVEN_TEAL, 'woven_teal', 'Tirkizno tkanje', 'woven_teal', '#38a89a', 0.6);
def(B.WOVEN_CORAL, 'woven_coral', 'Koraljno tkanje', 'woven_coral', '#e2705f', 0.6);

export const BLOCKS: readonly BlockDef[] = defs;
export const BLOCK_COUNT = defs.length;

/** Definicija bloka; nepoznat ID tretira se kao zrak. */
export const blockDef = (id: BlockId): BlockDef => BLOCKS[id] ?? BLOCKS[0]!;

/** Brze tablice za vruće petlje (meshing, svjetlo, kolizije). */
export const IS_OPAQUE = Uint8Array.from(BLOCKS, (b) => (b.opaque ? 1 : 0));
export const IS_SOLID = Uint8Array.from(BLOCKS, (b) => (b.solid ? 1 : 0));
export const BLOCKS_CREATURES = Uint8Array.from(BLOCKS, (b) => (b.blocksCreatures ? 1 : 0));
export const LIGHT_LEVEL = Uint8Array.from(BLOCKS, (b) => b.light);
