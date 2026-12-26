import type { Settings, Vec3 } from '../shared';

/** Najviše istodobnih glasova; bez granice bi mobilni procesor počeo krckati. */
const MAX_VOICES = 20;
const HEARING = 34;
const NOISE_SECONDS = 2;
const OPEN_HZ = 18_000;
const UNDERWATER_HZ = 520;

export type BusName = 'sfx' | 'ambient' | 'music';

export interface ToneSpec {
  type?: OscillatorType;
  from: number;
  to?: number;
  /** Odmak od početka glasa u sekundama. */
  at?: number;
  attack?: number;
  /** Trajanje pune glasnoće između porasta i stišavanja. */
  hold?: number;
  length: number;
  gain: number;
  /** Titranje visine: frekvencija i raspon u Hz. */
  vibrato?: { rate: number; depth: number };
}

export interface NoiseSpec {
  filter?: BiquadFilterType;
  from: number;
  to?: number;
  q?: number;
  at?: number;
  attack?: number;
  length: number;
  gain: number;
}

interface Graph {
  ctx: AudioContext;
  noise: AudioBuffer;
  master: GainNode;
  muffle: BiquadFilterNode;
  buses: Record<BusName, GainNode>;
}

/** Jedan zvuk sastavljen od tonova i šuma; čvorove otpušta kad utihne zadnji izvor. */
export class Voice {
  private readonly nodes: AudioNode[] = [];
  private pending = 0;

  constructor(private readonly graph: Graph, private readonly out: AudioNode, private readonly onDone: () => void) {
    this.nodes.push(out);
  }

  tone(s: ToneSpec): this {
    const { ctx } = this.graph;
    const start = ctx.currentTime + (s.at ?? 0);
    const osc = ctx.createOscillator();
    osc.type = s.type ?? 'sine';
    osc.frequency.setValueAtTime(s.from, start);
    if (s.to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, s.to), start + s.length);
    if (s.vibrato) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = s.vibrato.rate;
      depth.gain.value = s.vibrato.depth;
      lfo.connect(depth).connect(osc.frequency);
      this.nodes.push(lfo, depth);
      this.run(lfo, start, s.length);
    }
    osc.connect(this.envelope(start, s.attack ?? 0.005, s.length, s.gain, s.hold));
    this.nodes.push(osc);
    this.run(osc, start, s.length);
    return this;
  }

  noise(s: NoiseSpec): this {
    const { ctx, noise } = this.graph;
    const start = ctx.currentTime + (s.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = s.filter ?? 'bandpass';
    filter.Q.value = s.q ?? 1;
    filter.frequency.setValueAtTime(s.from, start);
    if (s.to !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(20, s.to), start + s.length);
    src.connect(filter).connect(this.envelope(start, s.attack ?? 0.004, s.length, s.gain));
    this.nodes.push(src, filter);
    this.run(src, start, s.length, Math.random() * NOISE_SECONDS);
    return this;
  }

  private envelope(start: number, attack: number, length: number, peak: number, hold = 0): GainNode {
    const env = this.graph.ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    const top = Math.max(0.0002, peak);
    const risen = start + Math.min(attack, length * 0.9);
    env.gain.exponentialRampToValueAtTime(top, risen);
    if (hold > 0) env.gain.setValueAtTime(top, Math.min(risen + hold, start + length * 0.95));
    env.gain.exponentialRampToValueAtTime(0.0001, start + length);
    env.connect(this.out);
    this.nodes.push(env);
    return env;
  }

  private run(src: AudioScheduledSourceNode, start: number, length: number, offset?: number): void {
    this.pending++;
    src.onended = () => {
      if (--this.pending > 0) return;
      for (const n of this.nodes) n.disconnect();
      this.onDone();
    };
    if (offset !== undefined) (src as AudioBufferSourceNode).start(start, offset);
    else src.start(start);
    src.stop(start + length + 0.03);
  }
}

/** AudioContext, sabirnice glasnoće i raspodjela glasova. Prije otključavanja sve je tiho. */
export class AudioEngine {
  private graph: Graph | null = null;
  private voices = 0;
  private settings: Settings;
  private submerged = false;
  private readonly ear = { x: 0, y: 0, z: 0, yaw: 0 };

  constructor(settings: Settings, private readonly onReady: (engine: AudioEngine) => void) {
    this.settings = settings;
  }

  get running(): boolean {
    return this.graph?.ctx.state === 'running';
  }

  /** Sat zvučnog sklopa u sekundama; stoji dok je zvuk zaustavljen. */
  get time(): number {
    return this.graph?.ctx.currentTime ?? 0;
  }

  unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    if (!this.graph) {
      try {
        this.graph = createGraph();
      } catch {
        // Uređaj bez zvučnog izlaza; igra se nastavlja bez zvuka.
        return;
      }
      this.applySettings(this.settings);
      this.onReady(this);
    }
    this.resume();
  }

  /** iOS nakon poziva ostavlja kontekst u stanju "interrupted", pa se nastavlja iz svakog stanja osim aktivnog. */
  resume(): void {
    const ctx = this.graph?.ctx;
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && !document.hidden) ctx.resume().catch(() => undefined);
  }

  suspend(): void {
    if (this.running) this.graph?.ctx.suspend().catch(() => undefined);
  }

  applySettings(s: Settings): void {
    this.settings = s;
    const g = this.graph;
    if (!g) return;
    const t = g.ctx.currentTime;
    // Kvadrat približno odgovara doživljenoj glasnoći.
    g.master.gain.setTargetAtTime(s.masterVolume ** 2 * 0.9, t, 0.05);
    g.buses.sfx.gain.setTargetAtTime(s.sfxVolume ** 2, t, 0.05);
    g.buses.ambient.gain.setTargetAtTime(s.ambientVolume ** 2, t, 0.05);
    g.buses.music.gain.setTargetAtTime(s.musicVolume ** 2, t, 0.05);
  }

  setListener(pos: Vec3, yaw: number, submerged: boolean): void {
    this.ear.x = pos.x;
    this.ear.y = pos.y;
    this.ear.z = pos.z;
    this.ear.yaw = yaw;
    if (submerged === this.submerged) return;
    this.submerged = submerged;
    this.graph?.muffle.frequency.setTargetAtTime(submerged ? UNDERWATER_HZ : OPEN_HZ, this.graph.ctx.currentTime, 0.08);
  }

  /** Novi glas ili null ako je zvuk isključen ili je previše glasova. Važni zvukovi smiju prijeći granicu. */
  voice(gain = 1, bus: BusName = 'sfx', important = false, pan = 0): Voice | null {
    const g = this.graph;
    // Glazba svira jedan glas po taktu i ne smije oduzimati mjesta zvukovima igre.
    const counted = bus !== 'music';
    if (!g || !this.running || (counted && this.voices >= (important ? MAX_VOICES * 1.5 : MAX_VOICES))) return null;
    const out = g.ctx.createGain();
    out.gain.value = gain;
    let tail: AudioNode = out;
    if (pan !== 0 && typeof g.ctx.createStereoPanner === 'function') {
      const panner = g.ctx.createStereoPanner();
      panner.pan.value = pan;
      out.connect(panner);
      tail = panner;
    }
    tail.connect(g.buses[bus]);
    if (counted) this.voices++;
    return new Voice(g, out, () => {
      if (counted) this.voices--;
      if (tail !== out) tail.disconnect();
    });
  }

  /** Glas na mjestu u svijetu: tiši s udaljenošću i pomaknut na stranu s koje dolazi. */
  voiceAt(x: number, y: number, z: number, gain = 1): Voice | null {
    const dx = x - this.ear.x;
    const dy = y - this.ear.y;
    const dz = z - this.ear.z;
    const distance = Math.hypot(dx, dy, dz);
    if (distance > HEARING) return null;
    const side = distance < 0.5 ? 0 : (dx * Math.cos(this.ear.yaw) - dz * Math.sin(this.ear.yaw)) / distance;
    const fade = (1 - distance / HEARING) / (1 + distance * 0.12);
    return this.voice(gain * fade, 'sfx', false, side * 0.75);
  }

  /** Neprekidni šum za vjetar; vraća upravljanje glasnoćom i bojom. */
  loop(filter: BiquadFilterType, frequency: number, q: number): { set(gain: number, frequency: number): void } | null {
    const g = this.graph;
    if (!g) return null;
    const src = g.ctx.createBufferSource();
    src.buffer = g.noise;
    src.loop = true;
    const band = g.ctx.createBiquadFilter();
    band.type = filter;
    band.frequency.value = frequency;
    band.Q.value = q;
    const level = g.ctx.createGain();
    level.gain.value = 0;
    src.connect(band).connect(level).connect(g.buses.ambient);
    src.start();
    return {
      set(gain, hz) {
        level.gain.setTargetAtTime(gain, g.ctx.currentTime, 0.9);
        band.frequency.setTargetAtTime(hz, g.ctx.currentTime, 0.9);
      },
    };
  }

  /** Zatvaranje konteksta zaustavlja i otpušta sve preostale čvorove. */
  dispose(): void {
    const ctx = this.graph?.ctx;
    this.graph = null;
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => undefined);
  }
}

/**
 * iPhone u tihom načinu utišava zvuk mrežnih stranica, osim ako se predstave kao reprodukcija.
 * Svojstvo postoji samo u Safariju, zato ga nema u TypeScriptovim tipovima.
 */
function requestPlayback(): void {
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
  if (audioSession) audioSession.type = 'playback';
}

function createGraph(): Graph {
  requestPlayback();
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * NOISE_SECONDS), ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const master = ctx.createGain();
  const muffle = ctx.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.value = OPEN_HZ;
  const limiter = ctx.createDynamicsCompressor();
  muffle.connect(master).connect(limiter).connect(ctx.destination);
  const bus = (): GainNode => {
    const g = ctx.createGain();
    g.connect(muffle);
    return g;
  };
  const buses = { sfx: bus(), ambient: bus(), music: bus() };
  // Kratka jeka daje glazbi prostor bez teške konvolucije.
  const echo = ctx.createDelay(1);
  const feedback = ctx.createGain();
  echo.delayTime.value = 0.43;
  feedback.gain.value = 0.38;
  buses.music.connect(echo).connect(feedback).connect(echo);
  feedback.connect(muffle);
  return { ctx, noise, master, muffle, buses };
}
