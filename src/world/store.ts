import { CHUNK_VOLUME, chunkKey, type ISaveStore, type SaveState, type WorldMeta } from '../shared';

const VERSION = 1;
const STORES = ['worlds', 'states', 'chunks'] as const;
type StoreName = (typeof STORES)[number];

const recordKey = (worldId: string, cx: number, cz: number): string => `${worldId}:${chunkKey(cx, cz)}`;

function failure(what: string, cause: DOMException | null): Error {
  const reason = cause?.name === 'QuotaExceededError' ? 'nema dovoljno prostora' : (cause?.message ?? 'nepoznat razlog');
  return new Error(`${what}: ${reason}`, { cause });
}

/** Spremište u IndexedDB-u. Svaka je metoda jedna transakcija: uspije u cijelosti ili odbije Promise. */
class SaveStore implements ISaveStore {
  private db: Promise<IDBDatabase> | null = null;
  private closed = false;

  constructor(private readonly name: string) {}

  private open(): Promise<IDBDatabase> {
    if (this.closed) return Promise.reject(new Error('Spremište je zatvoreno.'));
    if (this.db) return this.db;
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('Preglednik ne podržava spremanje (IndexedDB).'));
        return;
      }
      const r = indexedDB.open(this.name, VERSION);
      r.onupgradeneeded = () => {
        for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s);
      };
      r.onsuccess = () => {
        const db = r.result;
        const forget = (): void => {
          if (this.db === opening) this.db = null;
        };
        // Druga kartica nadograđuje bazu, odnosno preglednik je prekinuo vezu u pozadini.
        db.onversionchange = () => {
          db.close();
          forget();
        };
        db.onclose = forget;
        resolve(db);
      };
      r.onerror = () => reject(failure('Otvaranje spremišta nije uspjelo', r.error));
      r.onblocked = () => reject(new Error('Spremište je zauzeto u drugoj kartici.'));
    });
    this.db = opening;
    opening.catch(() => {
      if (this.db === opening) this.db = null;
    });
    return opening;
  }

  private async run<T>(
    what: string, stores: readonly StoreName[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T> | null,
  ): Promise<T | undefined> {
    let tx: IDBTransaction;
    try {
      tx = (await this.open()).transaction(stores, mode);
    } catch (e) {
      // Mobilni preglednici znaju tiho zatvoriti vezu dok je stranica u pozadini.
      if (!(e instanceof DOMException) || e.name !== 'InvalidStateError') throw e;
      this.db = null;
      tx = (await this.open()).transaction(stores, mode);
    }
    return new Promise((resolve, reject) => {
      let request: IDBRequest<T> | null = null;
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = () => reject(failure(what, tx.error));
      try {
        request = work(tx);
      } catch (e) {
        tx.onabort = null;
        tx.abort();
        reject(e instanceof DOMException ? failure(what, e) : e);
      }
    });
  }

  async listWorlds(): Promise<WorldMeta[]> {
    const all = await this.run('Čitanje popisa svjetova nije uspjelo', ['worlds'], 'readonly',
      (tx) => tx.objectStore('worlds').getAll() as IDBRequest<WorldMeta[]>);
    return (all ?? []).sort((a, b) => b.playedAt - a.playedAt);
  }

  async putWorld(meta: WorldMeta): Promise<void> {
    await this.run('Spremanje svijeta nije uspjelo', ['worlds'], 'readwrite', (tx) => tx.objectStore('worlds').put(meta, meta.id));
  }

  async deleteWorld(id: string): Promise<void> {
    await this.run('Brisanje svijeta nije uspjelo', STORES, 'readwrite', (tx) => {
      tx.objectStore('worlds').delete(id);
      tx.objectStore('states').delete(id);
      // Dvotočka i točka-zarez susjedni su znakovi: raspon obuhvaća točno ključeve ovog svijeta.
      return tx.objectStore('chunks').delete(IDBKeyRange.bound(`${id}:`, `${id};`, false, true));
    });
  }

  async loadState(worldId: string): Promise<SaveState | null> {
    const s = await this.run('Čitanje igre nije uspjelo', ['states'], 'readonly',
      (tx) => tx.objectStore('states').get(worldId) as IDBRequest<SaveState | undefined>);
    return s ?? null;
  }

  async saveState(worldId: string, state: SaveState): Promise<void> {
    await this.run('Spremanje igre nije uspjelo', ['states'], 'readwrite', (tx) => tx.objectStore('states').put(state, worldId));
  }

  async loadChunk(worldId: string, cx: number, cz: number): Promise<Uint8Array | null> {
    const blocks = await this.run('Čitanje terena nije uspjelo', ['chunks'], 'readonly',
      (tx) => tx.objectStore('chunks').get(recordKey(worldId, cx, cz)) as IDBRequest<Uint8Array | undefined>);
    if (blocks === undefined) return null;
    if (blocks.length !== CHUNK_VOLUME) throw new Error(`Oštećen zapis chunka ${chunkKey(cx, cz)}.`);
    return blocks;
  }

  async saveChunks(worldId: string, chunks: { cx: number; cz: number; blocks: Uint8Array }[]): Promise<void> {
    if (chunks.length === 0) return;
    await this.run('Spremanje terena nije uspjelo', ['chunks'], 'readwrite', (tx) => {
      const s = tx.objectStore('chunks');
      for (const c of chunks) s.put(c.blocks, recordKey(worldId, c.cx, c.cz));
      return null;
    });
  }

  close(): void {
    this.closed = true;
    this.db?.then((db) => db.close(), () => undefined);
    this.db = null;
  }
}

export function createSaveStore(dbName = 'minecode'): ISaveStore {
  return new SaveStore(dbName);
}
