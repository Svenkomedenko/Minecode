import { generateChunk } from './generate';
import type { GenRequest, GenResponse } from './generator';

// Zasebna nit samo generira; o učitavanju i spremanju odlučuje glavna.
const post = postMessage as (message: GenResponse, transfer: Transferable[]) => void;

addEventListener('message', (e: MessageEvent<GenRequest>) => {
  const { seed, cx, cz } = e.data;
  const blocks = generateChunk(seed, cx, cz);
  post({ cx, cz, blocks }, [blocks.buffer as ArrayBuffer]);
});
