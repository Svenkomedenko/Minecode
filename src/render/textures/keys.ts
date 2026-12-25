import { BLOCKS, type TextureKey } from '../../shared';

/** Redoslijed slojeva u polju tekstura; indeks je broj sloja u podacima vrhova. */
export const TEXTURE_KEYS: readonly TextureKey[] = [
  'stormstone', 'deepstone', 'loam', 'moss_teal_top', 'moss_teal_side',
  'moss_amber_top', 'moss_amber_side', 'moss_frost_top', 'moss_frost_side',
  'withered_top', 'withered_side', 'glass_sand', 'cloud_clay',
  'trunk_wind_side', 'trunk_wind_top', 'leaf_wind',
  'trunk_ember_side', 'trunk_ember_top', 'leaf_ember',
  'trunk_frost_side', 'trunk_frost_top', 'leaf_frost',
  'deadwood_side', 'deadwood_top', 'ore_ember', 'ore_thunder', 'ore_spark',
  'water', 'planks', 'stone_tiles', 'clay_bricks', 'skyglass', 'lantern',
  'workstump_top', 'workstump_side', 'hearth_top', 'hearth_side',
  'anchor_top', 'anchor_side', 'curtain', 'thatch', 'thunder_plate',
  'ancient', 'beacon_off_side', 'beacon_on_side', 'beacon_off_top', 'beacon_on_top',
  'cloudberry', 'windgrass', 'emberbloom', 'frostbell', 'glowcap', 'ice',
  'woven_teal', 'woven_coral',
];

const LAYER = new Map<TextureKey, number>(TEXTURE_KEYS.map((k, i) => [k, i]));

export function layerOf(key: TextureKey): number {
  const layer = LAYER.get(key);
  if (layer === undefined) throw new Error(`Nepoznata tekstura: ${key}`);
  return layer;
}

/** Slojevi po bloku: [gore, strana, dolje] za svaki ID. */
export const BLOCK_LAYERS: Uint8Array = (() => {
  const t = new Uint8Array(256 * 3);
  for (const b of BLOCKS) {
    if (!b.textures) continue;
    t[b.id * 3] = layerOf(b.textures.top);
    t[b.id * 3 + 1] = layerOf(b.textures.side);
    t[b.id * 3 + 2] = layerOf(b.textures.bottom);
  }
  return t;
})();

/** Koliko svijetli dijelovi pločice sami zrače (0..1); čita ga sjenčar po sloju. */
const GLOW: { readonly [K in TextureKey]?: number } = {
  ore_ember: 0.75, ore_spark: 0.9, ore_thunder: 0.2, lantern: 0.9, hearth_side: 0.85, hearth_top: 0.8,
  beacon_on_side: 1, beacon_on_top: 1, emberbloom: 0.6, glowcap: 0.85, anchor_top: 0.35, anchor_side: 0.35,
};
export const LAYER_GLOW: readonly number[] = TEXTURE_KEYS.map((k) => GLOW[k] ?? 0);
