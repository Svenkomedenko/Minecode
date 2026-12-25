import { CHUNK_VOLUME, type IWorld } from '../../shared';
import { ChunkMesher, type MeshResult } from './mesher';
import type { MeshReply, MeshRequest } from './protocol';
import type { MeshScheduler, MeshTask } from './scheduler';
import { INPUT_SIZE } from './volume';

interface Slot {
  worker: Worker;
  task: MeshTask | null;
}

export type MeshSink = (task: MeshTask, result: MeshResult) => void;

/** Razdjeljuje poslove workerima. Svaki radi jedan posao, pa hitna izmjena čeka najviše jednu mrežu. */
export class MeshPool {
  private readonly slots: Slot[] = [];
  private readonly spare: Uint8Array<ArrayBuffer>[] = [];
  /** Zamjena na glavnoj niti ako se workeri ne mogu pokrenuti. */
  private local: ChunkMesher | null = null;

  constructor(
    count: number,
    private readonly world: IWorld,
    private readonly scheduler: MeshScheduler,
    private readonly sink: MeshSink,
  ) {
    for (let i = 0; i < count; i++) {
      const worker = new Worker(new URL('./mesh.worker.ts', import.meta.url), { type: 'module' });
      const slot: Slot = { worker, task: null };
      worker.onmessage = (e: MessageEvent<MeshReply>) => this.received(slot, e.data);
      worker.onerror = () => this.failed(slot);
      this.slots.push(slot);
    }
  }

  pump(): void {
    for (const slot of this.slots) {
      if (slot.task) continue;
      const task = this.scheduler.take();
      if (!task) return;
      const input = this.collect(task);
      if (!input) continue;
      slot.task = task;
      const request: MeshRequest = { input };
      slot.worker.postMessage(request, [input.buffer]);
    }
    if (this.local) {
      const task = this.scheduler.take();
      const input = task && this.collect(task);
      if (!task || !input) return;
      const result = this.local.build(input);
      this.spare.push(input);
      this.sink(task, result);
    }
  }

  dispose(): void {
    for (const s of this.slots) s.worker.terminate();
    this.slots.length = 0;
    this.spare.length = 0;
    this.local = null;
  }

  private received(slot: Slot, reply: MeshReply): void {
    const task = slot.task;
    slot.task = null;
    this.spare.push(reply.input);
    if (task) this.sink(task, reply.result);
    this.pump();
  }

  private failed(slot: Slot): void {
    console.error('Worker za mreže je pao; posao preuzimaju ostali.');
    slot.worker.terminate();
    const i = this.slots.indexOf(slot);
    if (i >= 0) this.slots.splice(i, 1);
    if (slot.task) this.scheduler.release(slot.task);
    if (this.slots.length === 0) this.local = new ChunkMesher();
    this.pump();
  }

  /** Kopira 3x3 chunka u međuspremnik koji se prenosi workeru. */
  private collect(task: MeshTask): Uint8Array<ArrayBuffer> | null {
    const input = this.spare.pop() ?? new Uint8Array(INPUT_SIZE);
    for (let c = 0; c < 9; c++) {
      const chunk = this.world.getChunk(task.cx + (c % 3) - 1, task.cz + Math.floor(c / 3) - 1);
      if (!chunk) {
        this.scheduler.release(task);
        this.spare.push(input);
        return null;
      }
      input.set(chunk.blocks, c * CHUNK_VOLUME);
    }
    return input;
  }
}
