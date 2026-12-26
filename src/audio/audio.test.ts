// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { B, BLOCKS, EventBus, defaultSettings, type CreatureKind } from '../shared';
import { createAudio } from './index';
import { materialOf } from './materials';

class FakeParam {
  value = 0;
  setValueAtTime(v: number): this { this.value = v; return this; }
  setTargetAtTime(v: number): this { this.value = v; return this; }
  exponentialRampToValueAtTime(v: number): this {
    if (!(v > 0)) throw new RangeError('eksponencijalni prijelaz traži pozitivnu vrijednost');
    return this;
  }
}

/** Bilježi veze da test vidi ostaje li koji čvor spojen. */
class FakeNode {
  readonly gain = new FakeParam();
  readonly frequency = new FakeParam();
  readonly Q = new FakeParam();
  readonly pan = new FakeParam();
  readonly delayTime = new FakeParam();
  type = '';
  loop = false;
  buffer: unknown = null;
  onended: (() => void) | null = null;
  started = false;
  constructor(readonly ctx: FakeContext) {}
  connect(n: FakeNode): FakeNode { this.ctx.connected.add(this); return n; }
  disconnect(): void { this.ctx.connected.delete(this); }
  start(): void { this.started = true; this.ctx.sources.push(this); }
  stop(): void { this.ctx.stopping.push(this); }
}

class FakeContext {
  static last: FakeContext | null = null;
  static made = 0;
  state = 'suspended';
  currentTime = 0;
  sampleRate = 8000;
  readonly destination = new FakeNode(this);
  readonly connected = new Set<FakeNode>();
  readonly sources: FakeNode[] = [];
  readonly stopping: FakeNode[] = [];
  constructor() { FakeContext.last = this; FakeContext.made++; }
  private node = (): FakeNode => new FakeNode(this);
  createGain = this.node;
  createOscillator = this.node;
  createBiquadFilter = this.node;
  createBufferSource = this.node;
  createStereoPanner = this.node;
  createDynamicsCompressor = this.node;
  createDelay = this.node;
  createBuffer(_channels: number, length: number): { getChannelData(): Float32Array } {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  async resume(): Promise<void> { this.state = 'running'; }
  async suspend(): Promise<void> { this.state = 'suspended'; }
  async close(): Promise<void> { this.state = 'closed'; }
  finish(): void { for (const s of this.stopping.splice(0)) s.onended?.(); }
}

const at = { x: 2, y: 0, z: 0 };
const ear = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, night: true, submerged: false, inGame: true };
let bus: EventBus;

beforeEach(() => {
  bus = new EventBus();
  FakeContext.last = null;
  FakeContext.made = 0;
});
afterEach(() => vi.unstubAllGlobals());

function everyEvent(): void {
  for (const b of BLOCKS) {
    bus.emit('block:hit', { ...at, id: b.id });
    FakeContext.last?.finish();
  }
  const plays: (() => void)[] = [
    () => bus.emit('block:broken', { ...at, id: B.PLANKS }), () => bus.emit('block:placed', { ...at, id: B.SKYGLASS }),
    () => bus.emit('player:step', { block: B.LOAM, sprinting: true }), () => bus.emit('player:jump', {}),
    () => bus.emit('player:land', { fall: 5, block: B.LOAM, inWater: false }), () => bus.emit('player:splash', { entering: true }),
    () => bus.emit('player:damaged', { amount: 1, cause: 'fall', health: 9 }), () => bus.emit('player:died', { cause: 'fall' }),
    () => bus.emit('player:ate', { item: 107 }), () => bus.emit('player:attack', { hit: true }), () => bus.emit('item:gained', { item: 1, count: 1 }),
    () => bus.emit('craft:done', { recipe: 'a', item: 1, count: 1 }), () => bus.emit('ui:click', {}), () => bus.emit('beacon:lit', { ...at, total: 1 }),
    () => bus.emit('beacon:goal', { total: 5 }), () => bus.emit('time:nightfall', { day: 1 }), () => bus.emit('spawn:set', at),
  ];
  for (const kind of ['pahuljar', 'mahovnjak', 'munjoskok', 'maglenka'] satisfies CreatureKind[])
    for (const name of ['creature:voice', 'creature:hurt', 'creature:died', 'creature:attack'] as const)
      plays.push(() => bus.emit(name, { id: 1, kind, ...at }));
  for (const play of plays) {
    const before = FakeContext.last?.sources.length ?? 0;
    play();
    if (FakeContext.last) expect(FakeContext.last.sources.length).toBeGreaterThan(before);
    FakeContext.last?.finish();
  }
}

describe('zvuk', () => {
  it('bez AudioContexta tiho ne radi ništa', () => {
    vi.stubGlobal('AudioContext', undefined);
    const errors = vi.spyOn(console, 'error');
    const audio = createAudio(bus, defaultSettings(false));
    audio.unlock();
    everyEvent();
    audio.update(0.016, ear);
    audio.dispose();
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  describe('s kontekstom', () => {
    beforeEach(() => vi.stubGlobal('AudioContext', FakeContext));

    it('stvara kontekst tek na gestu i nastavlja ga nakon prekida', async () => {
      const audio = createAudio(bus, defaultSettings(false));
      bus.emit('ui:click', {});
      expect(FakeContext.made).toBe(0);
      window.dispatchEvent(new Event('pointerup'));
      await Promise.resolve();
      expect(FakeContext.last!.state).toBe('running');
      FakeContext.last!.state = 'interrupted';
      window.dispatchEvent(new Event('touchend'));
      expect(FakeContext.last!.state).toBe('running');
      expect(FakeContext.made).toBe(1);
      audio.dispose();
    });

    it('svaki događaj proizvodi zvuk i otpušta sve čvorove', () => {
      const errors = vi.spyOn(console, 'error');
      const audio = createAudio(bus, defaultSettings(false));
      audio.unlock();
      const ctx = FakeContext.last!;
      const idle = ctx.connected.size;
      everyEvent();
      expect(errors).not.toHaveBeenCalled();
      expect(ctx.connected.size).toBe(idle);
      audio.dispose();
      errors.mockRestore();
    });

    it('ograničava istodobne glasove i ne svira daleke', () => {
      const audio = createAudio(bus, defaultSettings(false));
      audio.unlock();
      audio.update(0, ear);
      const ctx = FakeContext.last!;
      const base = ctx.sources.length;
      bus.emit('creature:voice', { id: 1, kind: 'pahuljar', x: 80, y: 0, z: 0 });
      expect(ctx.sources.length).toBe(base);
      for (let i = 0; i < 100; i++) bus.emit('player:jump', {});
      expect(ctx.sources.length - base).toBe(20);
      ctx.finish();
      bus.emit('player:jump', {});
      expect(ctx.sources.length - base).toBe(21);
      audio.dispose();
    });

    it('glazba teče takt po takt i ne nadoknađuje propušteno', () => {
      const audio = createAudio(bus, defaultSettings(false));
      audio.unlock();
      const ctx = FakeContext.last!;
      const play = (): number => {
        const before = ctx.sources.length;
        audio.update(0.01, ear);
        return ctx.sources.length - before;
      };
      expect(play()).toBeGreaterThanOrEqual(8);
      expect(play()).toBe(0);
      ctx.currentTime = 7.1;
      expect(play()).toBeGreaterThanOrEqual(8);
      // Nakon duge stanke dolazi jedan takt, a ne svi odjednom.
      ctx.currentTime = 500;
      const bar = play();
      expect(bar).toBeGreaterThanOrEqual(8);
      expect(bar).toBeLessThan(40);
      expect(play()).toBe(0);
      audio.dispose();
    });

    it('u Safariju traži zvuk i u tihom načinu rada', () => {
      const session = { type: 'auto' };
      Object.defineProperty(navigator, 'audioSession', { value: session, configurable: true });
      const audio = createAudio(bus, defaultSettings(false));
      audio.unlock();
      expect(session.type).toBe('playback');
      audio.dispose();
      Reflect.deleteProperty(navigator, 'audioSession');
    });

    it('s vremenom svira grmljavinu i glazbu', () => {
      const audio = createAudio(bus, defaultSettings(false));
      audio.unlock();
      const ctx = FakeContext.last!;
      const base = ctx.sources.length;
      for (let i = 0; i < 100; i++) audio.update(1, { ...ear, submerged: i > 50 });
      expect(ctx.sources.length).toBeGreaterThan(base + 4);
      audio.dispose();
    });

    it('utišava skrivenu karticu', async () => {
      const audio = createAudio(bus, defaultSettings(false));
      audio.unlock();
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(FakeContext.last!.state).toBe('suspended');
      window.dispatchEvent(new Event('pointerup'));
      expect(FakeContext.last!.state).toBe('suspended');
      hidden.mockReturnValue(false);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(FakeContext.last!.state).toBe('running');
      hidden.mockRestore();
      audio.dispose();
    });

    it('dispose zatvara kontekst i odjavljuje pretplate', () => {
      const audio = createAudio(bus, defaultSettings(false));
      audio.unlock();
      expect(bus.count()).toBeGreaterThan(20);
      audio.dispose();
      expect(bus.count()).toBe(0);
      expect(FakeContext.last!.state).toBe('closed');
      window.dispatchEvent(new Event('pointerup'));
      expect(FakeContext.made).toBe(1);
    });
  });

  it('svrstava blokove prema materijalu', () => {
    expect([B.STORMSTONE, B.LOAM, B.PLANKS, B.WATER, B.WINDGRASS, B.SKYGLASS, B.CURTAIN].map(materialOf))
      .toEqual(['stone', 'soil', 'wood', 'water', 'leaf', 'glass', 'cloth']);
  });
});
