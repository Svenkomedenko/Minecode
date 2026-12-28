import type { AudioFrame, IAudio, Settings, SoundCue } from '../shared/contracts';
import { SoundBank, type Sound } from './bank';
import { LOOPS, Loop, computeMix, createMix, loopTau, pickPlaylist, volumeCurve, type MixInput, type MusicContext } from './mix';
import { MusicPlayer } from './music';

export type { MusicContext } from './mix';

/** Igra javlja samo gdje se igrač nalazi; mirniju glazbu za žičaru i noć zvuk bira sam. */
export interface IGameAudio extends IAudio {
  setMusic(context: MusicContext): void;
}

const CUES: Record<Exclude<SoundCue, 'land'>, readonly string[]> = {
  click: ['klik'], beep: ['odbrojavanje'], beepFinal: ['start'], gate: ['vrata-1', 'vrata-2', 'vrata-3'], gateMiss: ['promasaj'],
  finish: ['zvona'], medal: ['medalja'], fall: ['pad'], pole: ['stap-1', 'stap-2', 'stap-3'], board: ['potvrda'], unboard: ['sipka'],
  cheer: ['navijanje'], jump: ['skok'],
};
const SOFT_LANDING = ['doskok-mek'] as const;
const HARD_LANDING = ['doskok-tvrd'] as const;
const SPRAY = ['prskanje-1', 'prskanje-2'] as const;
const ROLLERS = ['valjci-1', 'valjci-2'] as const;
const SEAT = ['sjedalo'] as const;
const BAR = ['sipka'] as const;
const DOORS = ['vrata-gondole'] as const;
const CHEER = ['navijanje'] as const;

/** Isti zvuk ne smije se udvostručiti kad ga zatraže i igra i ovaj modul. */
const MIN_GAP = 0.18;
const STEP = 1 / 30;
/** Petlje su snimljene na −22 LUFS da vrhovi prežive kodiranje; ovdje dolaze na mjeru kratkih zvukova i glazbe. */
const LOOP_BOOST = 2.5;
const MUSIC_BOOST = 1.6;
const POLE_PLANT = 0.12;

interface LoopVoice { source: AudioBufferSourceNode; gain: GainNode; level: number; lastGain: number; lastRate: number }

class GameAudio implements IGameAudio {
  private ctx: AudioContext | null = null;
  private bank: SoundBank | null = null;
  private music: MusicPlayer | null = null;
  private master: GainNode | null = null;
  private effects: GainNode | null = null;
  private loopBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicDuck: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private snowFilter: BiquadFilterNode | null = null;
  private airFilter: BiquadFilterNode | null = null;
  private readonly loops: (LoopVoice | null)[] = LOOPS.map(() => null);
  private readonly shots = new Map<string, Sound>();
  private readonly lastPlayed = new Map<string, number>();
  private settings: Settings | null = null;
  private loading: Promise<void> | null = null;
  private disposed = false;

  private readonly mix = createMix();
  private readonly input: MixInput = {
    speed: 0, groomed: 1, powder: 0, ice: 0, rock: 0, skid: 0, carve: 0, wedge: 0, tuck: 0, load: 1, mode: 'ski', airTime: 0,
    altitude: 2000, conditions: 'day', liftPhase: 'none', liftKind: null, liftDistance: 1e6, paused: true, menu: true,
  };
  /** Dok igra ne javi drugo, razdoblje prije prve vožnje smatra se izbornikom. */
  private context: MusicContext = 'menu';
  private explicit = false;
  private clock = 0;
  private sinceStep = 0;
  private liftSeconds = 0;
  private duckUntil = 0;
  private lastDuck = 1;
  private lastSnowCutoff = 0;
  private lastAirCutoff = 0;
  private wasPaused = false;
  private wasAir = false;
  private wasBoarded = false;
  private lastPole = 0;
  private lastSkid = 0;
  private lastLiftDistance = 1e6;
  private approaching = false;

  constructor(private readonly base: string) {
    document.addEventListener('visibilitychange', this.onVisibility);
    // iOS prekine zvuk pri pozivu ili zaključavanju; vraća ga tek idući dodir.
    addEventListener('pointerdown', this.onGesture, { passive: true });
  }

  async unlock(): Promise<void> {
    if (this.disposed) return;
    const ctx = this.ctx ?? this.build();
    // resume mora biti pozvan unutar geste, prije bilo kakvog čekanja.
    const running = ctx.state === 'running' || document.hidden ? Promise.resolve() : ctx.resume();
    this.loading ??= this.loadAll().catch(() => { this.loading = null; });
    await running.catch(() => undefined);
  }

  setMusic(context: MusicContext): void {
    this.explicit = true;
    this.context = context;
  }

  applySettings(s: Settings): void {
    this.settings = s;
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.effects || !this.musicBus) return;
    const t = ctx.currentTime;
    this.master.gain.setTargetAtTime(volumeCurve(s.master), t, 0.04);
    this.effects.gain.setTargetAtTime(volumeCurve(s.effects), t, 0.04);
    this.musicBus.gain.setTargetAtTime(s.musicOn ? volumeCurve(s.music) : 0, t, 0.15);
  }

  cue(name: SoundCue, volume = 1): void {
    if (name === 'land') { this.shot(volume < 0.5 ? SOFT_LANDING : HARD_LANDING, 0.35 + 0.65 * volume); return; }
    if (name === 'unboard' && this.input.liftKind === 'gondola') { this.shot(DOORS, volume); return; }
    this.shot(CUES[name], volume, name === 'medal' ? 0.5 : 0);
    if (name === 'finish') this.shot(CHEER, volume * 0.8, 0.15);
    // Fraza medalje ima svoj tonalitet pa se glazba utrke nakratko povuče.
    if (name === 'medal') this.duckUntil = this.clock + 5;
  }

  update(f: AudioFrame): void {
    this.track(f);
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    this.events(f);
    this.clock += f.dt;
    this.sinceStep += f.dt;
    if (this.sinceStep < STEP) return;
    this.sinceStep = 0;
    this.applyMix(ctx.currentTime);
    const s = this.settings;
    const audible = s === null || (s.musicOn && s.music > 0 && s.master > 0);
    this.music?.play(audible ? pickPlaylist(this.context, f.conditions, this.liftSeconds) : null);
    this.music?.update();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    document.removeEventListener('visibilitychange', this.onVisibility);
    removeEventListener('pointerdown', this.onGesture);
    this.bank?.dispose();
    this.music?.dispose();
    for (const l of this.loops) l?.source.stop();
    this.loops.fill(null);
    this.shots.clear();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }

  private readonly onVisibility = (): void => {
    const ctx = this.ctx;
    if (!ctx) return;
    void (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => undefined);
  };

  private readonly onGesture = (): void => {
    if (this.ctx && this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume().catch(() => undefined);
  };

  private build(): AudioContext {
    let ctx: AudioContext;
    // Sve je snimljeno u 48 kHz: bez pretvorbe pri dekodiranju rubovi petlji ostaju točni.
    try { ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' }); } catch { ctx = new AudioContext(); }
    this.ctx = ctx;
    const gain = (v: number, to: AudioNode): GainNode => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const lowpass = (hz: number, to: AudioNode): BiquadFilterNode => {
      const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = hz; b.Q.value = 0.5; b.connect(to); return b;
    };
    // Kompresor preglednika sam pojačava izlaz pa ga završna jačina vraća na mjeru.
    const trim = gain(0.8, ctx.destination);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.18;
    limiter.connect(trim);
    this.master = gain(0, limiter);
    this.effects = gain(0, this.master);
    this.musicBus = gain(0, this.master);
    this.musicDuck = gain(1, gain(MUSIC_BOOST, this.musicBus));
    this.musicFilter = lowpass(18000, this.musicDuck);
    this.loopBus = gain(LOOP_BOOST, this.effects);
    this.snowFilter = lowpass(8000, this.loopBus);
    this.airFilter = lowpass(14000, this.loopBus);
    this.bank = new SoundBank(ctx, this.base);
    this.music = new MusicPlayer(ctx, this.bank, this.musicFilter);
    if (this.settings) this.applySettings(this.settings);
    else { this.master.gain.value = 1; this.effects.gain.value = 1; this.musicBus.gain.value = 0.5; }
    return ctx;
  }

  /** Prvo sučelje i kratki zvukovi, zatim petlje; glazbu učitava svirač kad je zatreba. */
  private async loadAll(): Promise<void> {
    const bank = this.bank;
    if (!bank) return;
    await bank.open();
    const queue = [...bank.names('jednokratno').reverse(), ...LOOPS];
    const worker = async (): Promise<void> => {
      for (let name = queue.shift(); name !== undefined && !this.disposed; name = queue.shift()) {
        // Nedostaje li jedan zvuk, ostali i dalje rade.
        const s = await bank.load(name).catch(() => null);
        if (!s || this.disposed) continue;
        const i = (LOOPS as readonly string[]).indexOf(name);
        if (i < 0) this.shots.set(name, s); else this.startLoop(i, s);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }

  private startLoop(i: number, s: Sound): void {
    const ctx = this.ctx;
    const to = i <= Loop.Wedge ? this.snowFilter : i <= Loop.Storm ? this.airFilter : this.loopBus;
    if (!ctx || !to) return;
    const source = ctx.createBufferSource();
    source.buffer = s.buffer;
    source.loop = true; source.loopStart = s.start; source.loopEnd = s.end;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(to);
    source.start(0, s.start + Math.random() * (s.end - s.start) * 0.98);
    this.loops[i] = { source, gain, level: s.info.jacina, lastGain: 0, lastRate: 1 };
  }

  private shot(names: readonly string[], volume = 1, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.effects || ctx.state !== 'running' || volume <= 0) return;
    const name = names[Math.floor(Math.random() * names.length)];
    const s = name === undefined ? undefined : this.shots.get(name);
    if (!s) return;
    const key = names[0] ?? '';
    const t = ctx.currentTime;
    if (t - (this.lastPlayed.get(key) ?? -1) < (names === CHEER || names === CUES.cheer ? 2 : MIN_GAP)) return;
    this.lastPlayed.set(key, t);
    const source = ctx.createBufferSource();
    source.buffer = s.buffer;
    // Tonski zvukovi moraju ostati ugođeni; samo se šumni blago mijenjaju da se ne ponavljaju.
    if (names.length > 1) source.playbackRate.value = 0.95 + 0.1 * Math.random();
    const gain = ctx.createGain();
    gain.gain.value = s.info.jacina * Math.min(1, volume);
    source.connect(gain).connect(this.effects);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start(t + delay);
  }

  /** Prepisuje okvir u ulaz miksa; radi i prije otključavanja da prvi zvuk krene iz ispravnog stanja. */
  private track(f: AudioFrame): void {
    const s = f.skier;
    const i = this.input;
    if (!this.explicit && !f.paused) this.context = 'free';
    i.speed = s.speed; i.groomed = s.surface.groomed; i.powder = s.surface.powder; i.ice = s.surface.ice; i.rock = s.surface.rock;
    i.skid = s.skid; i.carve = s.carve; i.wedge = s.wedge; i.tuck = s.tuck; i.load = s.load; i.mode = s.mode; i.airTime = s.airTime;
    i.altitude = s.pos.y; i.conditions = f.conditions; i.liftDistance = f.liftDistance; i.paused = f.paused; i.menu = this.context === 'menu';
    i.liftPhase = f.lift?.phase ?? 'none';
    if (f.lift?.lift) i.liftKind = f.lift.lift.kind;
    if (i.liftPhase === 'riding') this.liftSeconds += f.dt; else if (i.liftPhase === 'none') this.liftSeconds = 0;
  }

  /** Zvukovi koje igra ne javlja, nego se čitaju iz promjena stanja. */
  private events(f: AudioFrame): void {
    if (f.paused) return;
    const s = f.skier;
    if (s.polePhase >= POLE_PLANT && this.lastPole < POLE_PLANT) this.shot(CUES.pole, 0.9);
    this.lastPole = s.polePhase;
    const inAir = s.mode === 'air';
    if (inAir && !this.wasAir && s.vel.y > 1.2) this.shot(CUES.jump, Math.min(1, 0.4 + s.vel.y / 8));
    this.wasAir = inAir;
    if (s.mode === 'ski' && s.skid > 0.55 && this.lastSkid <= 0.55 && s.speed > 6 && s.surface.ice < 0.5) {
      this.shot(SPRAY, Math.min(1, 0.25 + s.speed / 26));
    }
    this.lastSkid = s.skid;
    this.liftEvents(f);
  }

  private liftEvents(f: AudioFrame): void {
    const ride = f.lift;
    const kind = this.input.liftKind;
    const boarded = ride !== null && (kind === 'chair' ? ride.seated : ride.phase === 'riding');
    if (boarded && !this.wasBoarded) {
      if (kind === 'gondola') this.shot(DOORS);
      else if (kind === 'tbar') this.shot(BAR, 0.7);
      else { this.shot(SEAT); this.shot(BAR, 1, 1.6); }
    }
    this.wasBoarded = boarded;
    // Najbliža točka stupu: udaljenost se prestala smanjivati.
    const d = f.liftDistance;
    if (d > this.lastLiftDistance && this.approaching && d < 14 && ride?.phase === 'riding') this.shot(ROLLERS, kind === 'gondola' ? 0.45 : 0.9);
    this.approaching = d < this.lastLiftDistance;
    this.lastLiftDistance = d;
  }

  private applyMix(t: number): void {
    const m = computeMix(this.input, this.mix);
    for (let i = 0; i < this.loops.length; i++) {
      const l = this.loops[i];
      if (!l) continue;
      const g = (m.gain[i] ?? 0) * l.level;
      const r = m.rate[i] ?? 1;
      if (Math.abs(g - l.lastGain) > 0.002 || (g === 0 && l.lastGain !== 0)) {
        l.gain.gain.setTargetAtTime(g, t, this.input.paused ? 0.08 : loopTau(i, g > l.lastGain));
        l.lastGain = g;
      }
      if (Math.abs(r - l.lastRate) > 0.004) { l.source.playbackRate.setTargetAtTime(r, t, 0.12); l.lastRate = r; }
    }
    if (this.snowFilter && Math.abs(m.snowCutoff - this.lastSnowCutoff) > 60) {
      this.snowFilter.frequency.setTargetAtTime(m.snowCutoff, t, 0.1); this.lastSnowCutoff = m.snowCutoff;
    }
    if (this.airFilter && m.airCutoff !== this.lastAirCutoff) {
      this.airFilter.frequency.setTargetAtTime(m.airCutoff, t, 0.25); this.lastAirCutoff = m.airCutoff;
    }
    const paused = this.input.paused && !this.input.menu;
    const duck = (paused ? 0.45 : 1) * (this.clock < this.duckUntil ? 0.2 : 1);
    if (this.musicDuck && duck !== this.lastDuck) { this.musicDuck.gain.setTargetAtTime(duck, t, 0.25); this.lastDuck = duck; }
    if (this.musicFilter && paused !== this.wasPaused) { this.musicFilter.frequency.setTargetAtTime(paused ? 900 : 18000, t, 0.2); this.wasPaused = paused; }
  }
}

/** `base` je adresa mape sa zvukovima, sa završnom kosom crtom. */
export function createAudio(base: string): IGameAudio {
  return new GameAudio(base);
}
