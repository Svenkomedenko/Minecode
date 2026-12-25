import type { MeshResult } from './mesher';

export interface MeshRequest {
  input: Uint8Array<ArrayBuffer>;
}

/** Ulazni međuspremnik vraća se glavnoj niti radi ponovne uporabe. */
export interface MeshReply {
  input: Uint8Array<ArrayBuffer>;
  result: MeshResult;
}
