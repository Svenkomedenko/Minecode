import { describe, expect, it } from 'vitest';
import { BLOCKS, type TextureKey } from '../../shared';
import { BLOCK_LAYERS, LAYER_GLOW, TEXTURE_KEYS, layerOf } from './keys';
import { createTextureSource } from './index';
import { PAINTERS } from './tiles';

const CUT: readonly TextureKey[] = ['leaf_wind', 'leaf_ember', 'leaf_frost', 'skyglass', 'cloudberry', 'windgrass', 'emberbloom', 'frostbell', 'glowcap'];
const source = createTextureSource();

describe('teksture', () => {
  it('popis slojeva sadrži svaki ključ točno jednom', () => {
    expect([...TEXTURE_KEYS].sort()).toEqual(Object.keys(PAINTERS).sort());
    expect(new Set(TEXTURE_KEYS).size).toBe(TEXTURE_KEYS.length);
    expect(TEXTURE_KEYS.length).toBeLessThan(128);
    expect(LAYER_GLOW).toHaveLength(TEXTURE_KEYS.length);
  });

  it('svaki blok pokazuje na svoje slojeve', () => {
    for (const b of BLOCKS) {
      if (!b.textures) continue;
      expect([...BLOCK_LAYERS.slice(b.id * 3, b.id * 3 + 3)]).toEqual([b.textures.top, b.textures.side, b.textures.bottom].map(layerOf));
    }
  });

  it('sve pločice su 32x32 RGBA, a prozirne su samo one koje smiju biti', () => {
    expect(source.size).toBe(32);
    for (const key of TEXTURE_KEYS) {
      const px = source.pixels(key);
      expect(px, key).toHaveLength(32 * 32 * 4);
      let holes = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i]! < 128) holes++;
      if (CUT.includes(key)) {
        expect(holes, key).toBeGreaterThan(20);
        expect(holes, key).toBeLessThan(1000);
      } else expect(holes, key).toBe(0);
    }
  });

  it('nastaju deterministički i ne mijenjaju se između poziva', () => {
    const other = createTextureSource();
    for (const key of TEXTURE_KEYS) expect(Buffer.from(other.pixels(key)).equals(Buffer.from(source.pixels(key))), key).toBe(true);
    expect(source.pixels('loam')).toBe(source.pixels('loam'));
  });

  it('prirodne pločice nastavljaju se preko ruba bez šava', () => {
    for (const key of ['stormstone', 'deepstone', 'loam', 'moss_teal_top', 'moss_amber_top', 'withered_top', 'cloud_clay', 'glass_sand', 'ice', 'water', 'ancient', 'trunk_wind_side'] as const) {
      const px = source.pixels(key);
      const step = (a: number, b: number): number => Math.abs(px[a * 4]! - px[b * 4]!) + Math.abs(px[a * 4 + 1]! - px[b * 4 + 1]!) + Math.abs(px[a * 4 + 2]! - px[b * 4 + 2]!);
      let seam = 0, inside = 0;
      for (let k = 0; k < 32; k++) {
        seam += step(k * 32 + 31, k * 32) + step(31 * 32 + k, k);
        for (let j = 0; j < 31; j++) inside += step(k * 32 + j, k * 32 + j + 1) + step(j * 32 + k, (j + 1) * 32 + k);
      }
      expect(seam / 64, key).toBeLessThan((inside / (64 * 31)) * 1.9 + 2);
    }
  });
});
