import type { ISaveStore, SaveState, WorldMeta } from '../shared';
import { packKey, type Chunk } from './chunk';

export type Capture = () => { meta: WorldMeta; state: SaveState };

/**
 * Čuva izmijenjene chunkove dok ih spremište ne potvrdi. Otpušteni chunk ostaje ovdje
 * sve do uspješnog zapisa, pa se pri povratku igrača uzima iz memorije, a ne iz seeda.
 */
export class ChunkSaver {
  private readonly parked = new Map<number, Chunk>();
  /** Zapisi idu jedan za drugim, da stariji snimak nikada ne prebriše noviji. */
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly store: ISaveStore) {}

  /** Preuzima otpušteni izmijenjeni chunk. */
  park(c: Chunk): void {
    this.parked.set(packKey(c.cx, c.cz), c);
  }

  /** Vraća chunk koji još nije zapisan, zajedno s njegovim izmjenama. */
  reclaim(key: number): Chunk | undefined {
    const c = this.parked.get(key);
    this.parked.delete(key);
    return c;
  }

  hasParked(key: number): boolean {
    return this.parked.has(key);
  }

  /**
   * Zapisuje stanje igre te otpuštene i učitane chunkove; pri pogrešci sve ostaje označeno za idući pokušaj.
   * `loaded` se čita tek kad zapis počne, da blokovi i stanje budu iz istog trenutka.
   */
  save(loaded: Iterable<Chunk>, capture: Capture): Promise<void> {
    const run = this.queue.then(() => this.write(loaded, capture));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async write(loaded: Iterable<Chunk>, capture: Capture): Promise<void> {
    const batch = [...this.parked.values(), ...loaded].filter((c) => c.dirty);
    // Snimka je nužna: igrač smije mijenjati blokove dok zapis traje.
    const versions = batch.map((c) => c.version);
    const { meta, state } = capture();
    await this.store.saveGame(meta, state, batch.map((c) => ({ cx: c.cx, cz: c.cz, blocks: c.blocks.slice() })));
    batch.forEach((c, i) => {
      c.savedVersion = versions[i]!;
      const key = packKey(c.cx, c.cz);
      if (!c.dirty && this.parked.get(key) === c) this.parked.delete(key);
    });
  }
}
