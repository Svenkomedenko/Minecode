import { B, I, type ItemId, type Recipe, type Station } from '../shared';

type Inputs = readonly (readonly [item: ItemId, count: number])[];

const recipe = (
  id: string, category: Recipe['category'], station: Station | null, item: ItemId, count: number, inputs: Inputs,
): Recipe => ({
  id, category, station,
  output: { item, count },
  inputs: inputs.map(([i, n]) => ({ item: i, count: n })),
});

/**
 * Prvo Srce svjetionika ukupno traži 3 iskre, 4 sirova tutnjita i 4 žarne grude, pa ga
 * zalihe zajamčene u blizini početka pokrivaju i ostavljaju dovoljno za alat od tutnjita.
 */
export const RECIPES: readonly Recipe[] = [
  recipe('planks_wind', 'building', null, B.PLANKS, 5, [[B.TRUNK_WIND, 2]]),
  recipe('planks_ember', 'building', null, B.PLANKS, 5, [[B.TRUNK_EMBER, 2]]),
  recipe('planks_frost', 'building', null, B.PLANKS, 5, [[B.TRUNK_FROST, 2]]),
  recipe('planks_dead', 'building', null, B.PLANKS, 3, [[B.DEADWOOD, 2]]),
  recipe('handle', 'materials', null, I.HANDLE, 2, [[B.PLANKS, 2], [I.FIBER, 3]]),
  recipe('workstump', 'building', null, B.WORKSTUMP, 1, [[B.PLANKS, 3], [I.FIBER, 3]]),
  recipe('curtain', 'building', null, B.CURTAIN, 2, [[I.HANDLE, 1], [I.FIBER, 4]]),
  recipe('thatch', 'building', null, B.THATCH, 3, [[I.FIBER, 5]]),
  recipe('lantern', 'building', null, B.LANTERN, 3, [[I.EMBER, 2], [B.CLOUD_CLAY, 1], [I.FIBER, 3]]),

  recipe('pick_wood', 'tools', 'workstump', I.PICK_WOOD, 1, [[I.HANDLE, 1], [B.PLANKS, 4], [I.FIBER, 1]]),
  recipe('axe_wood', 'tools', 'workstump', I.AXE_WOOD, 1, [[I.HANDLE, 1], [B.PLANKS, 2], [I.FIBER, 2]]),
  recipe('pick_stone', 'tools', 'workstump', I.PICK_STONE, 1, [[I.HANDLE, 1], [B.STORMSTONE, 5], [I.FIBER, 2]]),
  recipe('shovel_stone', 'tools', 'workstump', I.SHOVEL_STONE, 1, [[I.HANDLE, 1], [B.STORMSTONE, 2], [I.FIBER, 1]]),
  recipe('spear_stone', 'tools', 'workstump', I.SPEAR_STONE, 1, [[I.HANDLE, 2], [B.STORMSTONE, 2], [I.FIBER, 1]]),
  recipe('pick_thunder', 'tools', 'workstump', I.PICK_THUNDER, 1, [[I.THUNDER_BAR, 3], [I.HANDLE, 1], [I.DOWN, 1]]),
  recipe('axe_thunder', 'tools', 'workstump', I.AXE_THUNDER, 1, [[I.THUNDER_BAR, 2], [I.HANDLE, 1], [I.DOWN, 1]]),
  recipe('spear_thunder', 'tools', 'workstump', I.SPEAR_THUNDER, 1, [[I.THUNDER_BAR, 2], [I.HANDLE, 2], [I.FOG_SILK, 1]]),

  recipe('hearth', 'building', 'workstump', B.HEARTH, 1, [[B.STORMSTONE, 6], [B.CLOUD_CLAY, 2], [I.EMBER, 1]]),
  recipe('anchor', 'building', 'workstump', B.ANCHOR, 1, [[B.PLANKS, 5], [B.STORMSTONE, 2], [I.EMBER, 1]]),
  recipe('stone_tiles', 'building', 'workstump', B.STONE_TILES, 4, [[B.STORMSTONE, 3]]),
  recipe('thunder_plate', 'building', 'workstump', B.THUNDER_PLATE, 3, [[I.THUNDER_BAR, 1], [B.STONE_TILES, 3]]),
  recipe('woven_teal', 'building', 'workstump', B.WOVEN_TEAL, 3, [[I.DOWN, 2], [I.FIBER, 1], [B.MOSS_TEAL, 1]]),
  recipe('woven_coral', 'building', 'workstump', B.WOVEN_CORAL, 3, [[I.DOWN, 2], [I.FIBER, 1], [I.BERRIES, 2]]),

  recipe('clay_bricks', 'building', 'hearth', B.CLAY_BRICKS, 4, [[B.CLOUD_CLAY, 3], [B.LOAM, 1]]),
  recipe('skyglass', 'building', 'hearth', B.SKYGLASS, 4, [[B.GLASS_SAND, 5], [I.EMBER, 1]]),
  recipe('thunder_bar', 'materials', 'hearth', I.THUNDER_BAR, 1, [[I.RAW_THUNDER, 2], [I.EMBER, 1]]),
  recipe('beacon_core', 'materials', 'hearth', I.BEACON_CORE, 1, [[I.SPARK, 3], [I.THUNDER_BAR, 2], [B.SKYGLASS, 2]]),
  recipe('roast_tuber', 'food', 'hearth', I.ROAST_TUBER, 2, [[I.TUBER, 2], [I.FIBER, 1]]),
  recipe('stew', 'food', 'hearth', I.STEW, 1, [[I.TUBER, 2], [I.BERRIES, 3], [B.CLOUD_CLAY, 1]]),
];
