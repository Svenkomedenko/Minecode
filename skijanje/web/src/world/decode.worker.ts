import { decodePacked, type DecodeMeta, type FileName } from './decode';

export interface DecodeRequest { meta: DecodeMeta; packed: Record<FileName, ArrayBuffer> }

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<DecodeRequest>) => void) | null;
  postMessage(data: unknown, transfer: Transferable[]): void;
};

scope.onmessage = (e) => {
  void decodePacked(e.data.meta, e.data.packed).then(
    (raw) => { scope.postMessage({ raw }, Object.values(raw).map((a) => a.buffer as ArrayBuffer)); },
    (err: unknown) => { scope.postMessage({ error: String(err) }, []); },
  );
};
