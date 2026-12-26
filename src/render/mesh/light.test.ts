import { describe, expect, it } from 'vitest';
import { B } from '../../shared';
import { GLOW_FROM_BELOW, LightEngine } from './light';
import { TestVolume } from './testVolume';
import { VSIZE, assembleVolume, occupiedRange, vIndex } from './volume';

const engine = new LightEngine();
const blocks = new Uint8Array(VSIZE);

function lit(v: TestVolume): { sky: (x: number, y: number, z: number) => number; block: (x: number, y: number, z: number) => number } {
  assembleVolume(v.input, blocks);
  engine.compute(blocks, occupiedRange(v.input, 0, 9, { min: 0, max: 0 }));
  return { sky: (x, y, z) => engine.sky[vIndex(x, y, z)]!, block: (x, y, z) => engine.block[vIndex(x, y, z)]! };
}

/** Zatvorena soba 12x12x6 s debelim zidovima. */
const room = (): TestVolume => new TestVolume().fill(-4, 8, -4, 20, 20, 20, B.STORMSTONE).fill(2, 11, 2, 13, 16, 13, B.AIR);

describe('svjetlo neba', () => {
  it('pada okomito bez gubitka i ne ulazi u zatvorenu sobu', () => {
    const l = lit(room());
    expect(l.sky(8, 21, 8)).toBe(15);
    expect(l.sky(8, 60, 8)).toBe(15);
    expect(l.sky(8, 12, 8)).toBe(0);
  });

  it('kroz okno pada do poda i slabi za jedan po bloku u stranu', () => {
    const l = lit(room().fill(8, 17, 8, 8, 20, 8, B.AIR));
    expect(l.sky(8, 11, 8)).toBe(15);
    expect(l.sky(9, 11, 8)).toBe(14);
    expect(l.sky(11, 11, 10)).toBe(10);
  });

  it('voda i lišće prigušuju', () => {
    const v = new TestVolume().fill(-16, 10, -16, 31, 10, 31, B.LOAM).fill(-16, 11, -16, 31, 13, 31, B.WATER);
    const l = lit(v);
    expect([13, 12, 11].map((y) => l.sky(5, y, 5))).toEqual([13, 11, 9]);
    const roof = lit(new TestVolume().fill(-16, 10, -16, 31, 10, 31, B.LOAM).fill(-16, 15, -16, 31, 15, 31, B.LEAF_WIND));
    expect(roof.sky(5, 14, 5)).toBe(12);
  });

  it('trbuh otoka obasjava odbljesak odozdo', () => {
    const l = lit(new TestVolume().fill(-16, 20, -16, 31, 24, 31, B.STORMSTONE));
    expect(l.sky(8, 19, 8)).toBe(GLOW_FROM_BELOW);
    expect(l.sky(8, 5, 8)).toBe(GLOW_FROM_BELOW);
  });
});

describe('svjetlo blokova', () => {
  it('opada za jedan po bloku do kraja dometa', () => {
    const l = lit(room().fill(-4, 11, 8, 20, 11, 8, B.AIR).set(0, 11, 8, B.LANTERN));
    expect(l.block(0, 11, 8)).toBe(14);
    expect(l.block(1, 11, 8)).toBe(13);
    expect(l.block(13, 11, 8)).toBe(1);
    expect(l.block(14, 11, 8)).toBe(0);
  });

  it('prelazi granicu chunka, a zid ga zaustavlja', () => {
    const tunnel = (): TestVolume => new TestVolume().fill(-16, 8, -4, 31, 14, 20, B.STORMSTONE).fill(-8, 11, 5, 12, 11, 5, B.AIR).set(-4, 11, 5, B.LANTERN);
    expect(lit(tunnel()).block(3, 11, 5)).toBe(7);
    expect(lit(tunnel().set(0, 11, 5, B.LOAM)).block(3, 11, 5)).toBe(0);
  });

  it('jače svjetlo nadjačava slabije bez obzira na redoslijed', () => {
    const v = room().set(3, 11, 3, B.GLOWCAP).set(5, 11, 3, B.LANTERN);
    const l = lit(v);
    expect(l.block(3, 11, 3)).toBe(12);
    expect(l.block(4, 11, 3)).toBe(13);
  });
});
