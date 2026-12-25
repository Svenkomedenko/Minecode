import { describe, expect, it, vi } from 'vitest';
import {
  B, BLOCKS, BLOCK_COUNT, CHUNK_VOLUME, EventBus, I, ITEMS, blockIndex, defaultSettings, hash3, itemDef,
  mergeSettings, mulberry32, parseSeed, toChunk, toLocal,
} from './index';

describe('registri', () => {
  it('svaki ID bloka ima definiciju, a ključevi i nazivi su jedinstveni', () => {
    const ids = Object.values(B);
    expect(BLOCK_COUNT).toBe(ids.length);
    for (const id of ids) expect(BLOCKS[id]?.id).toBe(id);
    expect(new Set(BLOCKS.map((b) => b.key)).size).toBe(BLOCK_COUNT);
    expect(new Set([...ITEMS.values()].map((i) => i.name)).size).toBe(ITEMS.size);
  });

  it('postoji barem 20 blokova koji se mogu postaviti', () => {
    expect(BLOCKS.filter((b) => b.placeable).length).toBeGreaterThanOrEqual(20);
  });

  it('sav plijen i svi predmeti postoje', () => {
    for (const b of BLOCKS) for (const d of b.drops) expect(() => itemDef(d.item)).not.toThrow();
    for (const id of Object.values(I)) expect(itemDef(id).id).toBe(id);
  });
});

describe('koordinate', () => {
  it('ispravno preslikava negativne koordinate', () => {
    expect([toChunk(-1), toLocal(-1)]).toEqual([-1, 15]);
    expect([toChunk(16), toLocal(16)]).toEqual([1, 0]);
    expect(blockIndex(15, 63, 15)).toBe(CHUNK_VOLUME - 1);
  });
});

describe('slučajnost', () => {
  it('je deterministička i ravnomjerna', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    let sum = 0;
    for (let i = 0; i < 4000; i++) sum += hash3(1, i, -i, 3) / 2 ** 32;
    expect(sum / 4000).toBeGreaterThan(0.47);
    expect(sum / 4000).toBeLessThan(0.53);
  });
  it('tekst i broj daju stabilan seed', () => {
    expect(parseSeed('42')).toBe(42);
    expect(parseSeed('oluja')).toBe(parseSeed(' oluja '));
    expect(parseSeed('oluja')).not.toBe(parseSeed('otok'));
  });
});

describe('sabirnica', () => {
  it('odjavljuje primatelje i preživljava pogrešku jednoga', () => {
    const bus = new EventBus();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ok = vi.fn();
    bus.on('ui:click', () => { throw new Error('x'); });
    const off = bus.on('ui:click', ok);
    bus.emit('ui:click', {});
    off();
    bus.emit('ui:click', {});
    expect(ok).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(2);
    expect(bus.count()).toBe(1);
    log.mockRestore();
  });
});

describe('postavke', () => {
  it('odbacuje neispravne vrijednosti i ograničava raspone', () => {
    const base = defaultSettings(false);
    const s = mergeSettings(base, { viewDistance: 99, fov: 'x', quality: 'ultra', nepoznato: 1, invertY: true, masterVolume: NaN });
    expect(s).toEqual({ ...base, viewDistance: 10, invertY: true });
  });
  it('na dodirnom uređaju zadaje 4 chunka', () => {
    expect(defaultSettings(true).viewDistance).toBe(4);
  });
});
