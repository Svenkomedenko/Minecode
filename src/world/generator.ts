import { chunkKey } from '../shared';
import { generateChunk } from './generate';

export interface GenRequest {
  readonly seed: number;
  readonly cx: number;
  readonly cz: number;
}

export interface GenResponse {
  readonly cx: number;
  readonly cz: number;
  readonly blocks: Uint8Array;
}

export interface Generator {
  /** Isti chunk ne smije se tražiti ponovno dok prethodni zahtjev traje. */
  generate(cx: number, cz: number): Promise<Uint8Array>;
  /** Nakon gašenja nedovršeni zahtjevi ostaju bez odgovora. */
  dispose(): void;
}

interface Waiting {
  readonly cx: number;
  readonly cz: number;
  readonly resolve: (blocks: Uint8Array) => void;
  readonly reject: (error: unknown) => void;
}

/** Generira u Web Workeru; bez njega (testovi, otkazan worker) isti kod radi u glavnoj niti. */
export function createGenerator(seed: number): Generator {
  const waiting = new Map<string, Waiting>();
  let worker: Worker | null = null;
  let disposed = false;

  const local = (w: Waiting): void => {
    // Zaseban zadatak po chunku ostavlja pregledniku priliku za iscrtavanje.
    setTimeout(() => {
      if (disposed) return;
      waiting.delete(chunkKey(w.cx, w.cz));
      try {
        w.resolve(generateChunk(seed, w.cx, w.cz));
      } catch (e) {
        w.reject(e);
      }
    }, 0);
  };

  const send = (w: Waiting): void => {
    if (worker) worker.postMessage({ seed, cx: w.cx, cz: w.cz } satisfies GenRequest);
    else local(w);
  };

  if (typeof Worker !== 'undefined') {
    worker = new Worker(new URL('./gen.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<GenResponse>) => {
      const key = chunkKey(e.data.cx, e.data.cz);
      const w = waiting.get(key);
      waiting.delete(key);
      w?.resolve(e.data.blocks);
    };
    worker.onerror = (e) => {
      console.warn('Worker za generiranje nije dostupan, nastavlja se u glavnoj niti.', e.message);
      worker?.terminate();
      worker = null;
      for (const w of waiting.values()) local(w);
    };
  }

  return {
    generate: (cx, cz) =>
      new Promise((resolve, reject) => {
        const w: Waiting = { cx, cz, resolve, reject };
        waiting.set(chunkKey(cx, cz), w);
        send(w);
      }),
    dispose: () => {
      disposed = true;
      worker?.terminate();
      worker = null;
      waiting.clear();
    },
  };
}
