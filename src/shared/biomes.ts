import { B, type BlockId } from './blocks';

export type BiomeId = 0 | 1 | 2;

export interface BiomeDef {
  readonly id: BiomeId;
  readonly key: 'wind_meadow' | 'ember_grove' | 'frost_heights';
  readonly name: string;
  readonly surface: BlockId;
  readonly trunk: BlockId;
  readonly leaf: BlockId;
  /** Biljke koje rastu na površini i koje svjetionik vraća. */
  readonly plants: readonly BlockId[];
}

export const BIOMES: readonly [BiomeDef, BiomeDef, BiomeDef] = [
  { id: 0, key: 'wind_meadow', name: 'Vjetrova livada', surface: B.MOSS_TEAL, trunk: B.TRUNK_WIND, leaf: B.LEAF_WIND, plants: [B.WINDGRASS, B.WINDGRASS, B.CLOUDBERRY] },
  { id: 1, key: 'ember_grove', name: 'Žarni gaj', surface: B.MOSS_AMBER, trunk: B.TRUNK_EMBER, leaf: B.LEAF_EMBER, plants: [B.EMBERBLOOM, B.WINDGRASS, B.CLOUDBERRY] },
  { id: 2, key: 'frost_heights', name: 'Injske visine', surface: B.MOSS_FROST, trunk: B.TRUNK_FROST, leaf: B.LEAF_FROST, plants: [B.FROSTBELL, B.WINDGRASS, B.CLOUDBERRY] },
];
