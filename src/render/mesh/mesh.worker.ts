import { ChunkMesher } from './mesher';
import type { MeshReply, MeshRequest } from './protocol';

const mesher = new ChunkMesher();

addEventListener('message', (e: MessageEvent<MeshRequest>) => {
  const { input } = e.data;
  const result = mesher.build(input);
  const transfer: Transferable[] = [input.buffer, result.solid.buffer, result.liquid.buffer, result.border.buffer];
  if (result.light) transfer.push(result.light.buffer);
  const reply: MeshReply = { input, result };
  postMessage(reply, { transfer });
});
