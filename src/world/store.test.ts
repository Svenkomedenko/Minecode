import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHUNK_VOLUME, type SaveState, type WorldMeta } from '../shared';
import { createSaveStore } from './store';

const meta = (id: string, playedAt: number): WorldMeta => ({
  id, name: `Svijet ${id}`, seed: 1, mode: 'survival', createdAt: 1, playedAt, playTime: 0, beaconsLit: 0, day: 1,
});
const state: SaveState = {
  version: 1,
  player: { pos: { x: 1, y: 2, z: 3 }, yaw: 0, pitch: 0, flying: false },
  systems: { time: 0, day: 1, health: 100, food: 100, selected: 0, slots: [], spawn: null, litBeacons: [] },
};
const filled = (v: number): Uint8Array => new Uint8Array(CHUNK_VOLUME).fill(v);

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('spremište', () => {
  it('čuva svjetove, stanje i chunkove između otvaranja', async () => {
    const a = createSaveStore();
    await a.saveGame(meta('a', 10), state, [{ cx: -1, cz: 2, blocks: filled(3) }]);
    await a.saveGame(meta('b', 20), state, []);
    a.close();

    const b = createSaveStore();
    expect((await b.listWorlds()).map((w) => w.id)).toEqual(['b', 'a']);
    expect(await b.loadState('a')).toEqual(state);
    expect(await b.loadState('c')).toBeNull();
    expect(await b.loadChunk('a', -1, 2)).toEqual(filled(3));
    expect(await b.loadChunk('a', 1, 2)).toBeNull();
    expect(await b.loadChunk('b', -1, 2)).toBeNull();
    b.close();
  });

  it('briše samo zadani svijet', async () => {
    const s = createSaveStore();
    for (const id of ['a', 'a1']) {
      await s.saveGame(meta(id, 1), state, [{ cx: 0, cz: 0, blocks: filled(1) }, { cx: -5, cz: 9, blocks: filled(2) }]);
    }
    await s.deleteWorld('a');
    expect((await s.listWorlds()).map((w) => w.id)).toEqual(['a1']);
    expect(await s.loadState('a')).toBeNull();
    expect(await s.loadChunk('a', -5, 9)).toBeNull();
    expect(await s.loadChunk('a1', -5, 9)).toEqual(filled(2));
    s.close();
  });

  it('kad ponestane prostora, ni blokovi ni stanje ne zapisuju se djelomično', async () => {
    const s = createSaveStore();
    const put = IDBObjectStore.prototype.put;
    let calls = 0;
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      if (++calls === 3) throw new DOMException('Puno', 'QuotaExceededError');
      return put.call(this, value, key);
    });
    const two = [{ cx: 0, cz: 0, blocks: filled(1) }, { cx: 1, cz: 0, blocks: filled(1) }];
    await expect(s.saveGame(meta('a', 1), state, two)).rejects.toThrow('nema dovoljno prostora');
    spy.mockRestore();
    expect(await s.loadChunk('a', 0, 0)).toBeNull();
    expect(await s.loadState('a')).toBeNull();
    expect(await s.listWorlds()).toEqual([]);
    s.close();
  });

  it('odbija oštećen zapis i rad nakon zatvaranja', async () => {
    const s = createSaveStore();
    await s.saveGame(meta('a', 1), state, [{ cx: 0, cz: 0, blocks: new Uint8Array(5) }]);
    await expect(s.loadChunk('a', 0, 0)).rejects.toThrow('Oštećen');
    s.close();
    await expect(s.listWorlds()).rejects.toThrow('zatvoreno');
  });

  it('ponovno otvara vezu koju je preglednik prekinuo', async () => {
    const s = createSaveStore();
    await s.saveGame(meta('a', 1), state, []);
    const spy = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementationOnce(() => {
      throw new DOMException('Zatvoreno', 'InvalidStateError');
    });
    expect(await s.listWorlds()).toHaveLength(1);
    expect(spy).toHaveBeenCalledTimes(2);
    s.close();
  });
});
