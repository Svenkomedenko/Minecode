import type { IMountain } from '../shared/contracts';
import type { MountainData } from '../shared/mountain-types';
import { decodePacked, FILES, type FileName, type MountainRaw } from './decode';
import { createMountain } from './mountain';

export { createMountain } from './mountain';
export { kickerHeight, mogulHeight } from './shapes';
export { decodeFiles, type MountainRaw } from './decode';

async function fetchBytes(url: string, onBytes: (n: number, total: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const total = Number(res.headers.get('Content-Length')) || 0;
  if (!res.body || total === 0) {
    const buf = await res.arrayBuffer();
    onBytes(1, 1);
    return buf;
  }
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const reader = res.body.getReader();
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onBytes(got, Math.max(total, got));
  }
  return new Blob(parts).arrayBuffer();
}

function decodeInWorker(meta: MountainData, packed: Record<FileName, ArrayBuffer>): Promise<MountainRaw> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./decode.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ raw?: MountainRaw; error?: string }>) => {
      worker.terminate();
      if (e.data.raw) resolve(e.data.raw);
      else reject(new Error(e.data.error ?? 'Dekodiranje nije uspjelo'));
    };
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'Radnik se nije pokrenuo')); };
    // Bez prijenosa vlasništva: ako radnik zakaže, isti se podaci dekodiraju u glavnoj niti.
    const { cells, size, minHeight, heightScale, farCells, farMinHeight, farHeightScale } = meta;
    worker.postMessage({ meta: { cells, size, minHeight, heightScale, farCells, farMinHeight, farHeightScale }, packed });
  });
}

/** Dohvaća shared/planina iz `baseUrl` (mapa koja sadrži planina.json); `onProgress` dobiva 0..1. */
export async function loadMountain(baseUrl: string, onProgress: (p: number) => void): Promise<IMountain> {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const names = ['planina.json', ...FILES.map((f) => `${f}.bin`)];
  // Udjeli prema stvarnim veličinama, da traka napreduje jednoliko.
  const share = [0.08, 0.46, 0.26, 0.05, 0.12, 0.01, 0.02];
  const done = new Array<number>(names.length).fill(0);
  const buffers = await Promise.all(names.map((name, i) => fetchBytes(base + name, (n, total) => {
    done[i] = n / total;
    onProgress(0.85 * share.reduce((s, w, k) => s + w * done[k]!, 0));
  })));
  const data = JSON.parse(new TextDecoder().decode(buffers[0])) as MountainData;
  const packed = Object.fromEntries(FILES.map((f, i) => [f, buffers[i + 1]!])) as Record<FileName, ArrayBuffer>;
  let raw: MountainRaw;
  try {
    raw = await decodeInWorker(data, packed);
  } catch {
    raw = await decodePacked(data, packed);
  }
  onProgress(0.95);
  const mountain = createMountain(data, raw);
  onProgress(1);
  return mountain;
}
