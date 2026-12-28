import type {
  Difficulty, GhostTrack, IMountain, IRaceSession, ISkierSim, Medal, Racer, RaceEvent, RacePhase, RaceResult, RaceSnapshot, SkierState,
} from '../shared/contracts';
import type { PhysicsConfig } from '../shared/physics-config';
import type { RaceData } from '../shared/mountain-types';
import { createAiDriver } from './ai';
import { AutoSkier } from './autoskier';
import { CourseTracker, ghostSplits, type CourseListener } from './course';
import { GhostRecorder, playGhost } from './ghost';
import { rightX, rightZ } from './line';
import { hashText } from './util';

export interface RaceSessionOptions {
  mountain: IMountain;
  race: RaceData;
  difficulty: Difficulty;
  cfg: PhysicsConfig;
  playerName: string;
  /** Duh koji se prikazuje na stazi. */
  ghost: GhostTrack | null;
  /** Osobni rekord s kaznama; null bez rekorda. */
  best: number | null;
  /** Vožnja prema kojoj se računaju razlike na prolazima; može postojati i kad se duh ne prikazuje. */
  bestSplits?: GhostTrack | null;
}

/** Stvara skijaša; veza prema modulu fizike dolazi izvana jer moduli međusobno ne uvoze. */
export type SkierFactory = (m: IMountain, cfg: PhysicsConfig) => ISkierSim;

const COUNTDOWN = 3.6;

interface Entry { name: string; color: number; lane: number; start: number }

/**
 * Pojedinačni start u razmacima: svatko vozi protiv vlastitog sata, kao u pravoj alpskoj utrci. Dvoje kreće
 * ispred igrača i dvoje iza njega, svatko iz svoje trake, pa se na istim vratima nitko ne preklapa, a igrač ipak ima
 * koga loviti i tko lovi njega. `start` je u odnosu na igračev start.
 */
const FIELD: readonly Entry[] = [
  { name: 'Mira Vihor', color: 0x1f8a8c, lane: -4.2, start: -3.4 },
  { name: 'Jakov Studenac', color: 0xe0a526, lane: -2.2, start: -1.7 },
  { name: 'Tena Bregović', color: 0x7a3f9d, lane: 2.2, start: 1.7 },
  { name: 'Roko Lednik', color: 0x3a6fd0, lane: 4.2, start: 3.4 },
];

/** Vještina svakog protivnika po težini; raspon unutar težine daje borbu za poredak. */
export const SKILLS: Readonly<Record<Difficulty, readonly [number, number, number, number]>> = {
  easy: [0.3, 0.12, 0.22, 0.05],
  medium: [0.6, 0.45, 0.52, 0.4],
  hard: [0.98, 0.84, 0.91, 0.78],
};

/** Protivnik s vlastitim satom i pratiocem vrata. */
export class Opponent implements CourseListener {
  readonly racer: Racer;
  /** Vrijeme s kaznama na svakim vratima. */
  readonly gateTimes: number[] = [];
  private readonly skier: AutoSkier;
  private readonly tracker: CourseTracker;
  private clock: number;

  constructor(private readonly race: RaceData, m: IMountain, cfg: PhysicsConfig, create: SkierFactory, entry: Entry, id: number, skill: number, seed: number) {
    const st = race.start;
    const x = st.x + rightX(st.heading) * entry.lane; const z = st.z + rightZ(st.heading) * entry.lane;
    const sim = create(m, cfg);
    sim.reset(x, z, st.heading);
    this.skier = new AutoSkier(sim, createAiDriver({ mountain: m, race, cfg, skill, seed, laneX: x, laneZ: z }));
    this.tracker = new CourseTracker(race, this);
    this.tracker.place(x, z);
    this.clock = -entry.start;
    this.racer = { id: `protivnik-${id}`, name: entry.name, color: entry.color, state: sim.state, nextGate: 0, missed: 0, time: null, splits: [] };
  }

  /** `dt` teče od početka odbrojavanja; vožnja počinje kad vlastiti sat prijeđe nulu. */
  update(dt: number): void {
    const before = this.clock;
    this.clock += dt;
    const go = Math.min(dt, this.clock);
    if (go <= 0 || (before > 0 && this.racer.time !== null && this.racer.state.speed < 0.05)) return;
    this.skier.update(go);
    this.tracker.move(this.racer.state.pos.x, this.racer.state.pos.z, this.clock, go);
  }

  gate(index: number, ok: boolean, time: number): void {
    const r = this.racer;
    r.nextGate = index + 1;
    if (!ok) r.missed++;
    this.gateTimes[index] = time + r.missed * this.race.missPenalty;
    if (this.race.splits.includes(index)) r.splits.push(time + r.missed * this.race.missPenalty);
  }

  finish(time: number): void { this.racer.time = time + this.racer.missed * this.race.missPenalty; }

  /** Sat kreće od odbrojavanja igrača. */
  shift(countdown: number): void { this.clock -= countdown; }
}

export function buildField(race: RaceData, m: IMountain, cfg: PhysicsConfig, create: SkierFactory, difficulty: Difficulty): Opponent[] {
  return FIELD.map((e, i) => {
    const o = new Opponent(race, m, cfg, create, e, i + 1, SKILLS[difficulty][i as 0 | 1 | 2 | 3], hashText(`${race.id}/${difficulty}/${e.name}`));
    o.shift(COUNTDOWN);
    return o;
  });
}

export function medalFor(time: number, medals: RaceData['medals']): Medal {
  return time <= medals.gold ? 'gold' : time <= medals.silver ? 'silver' : time <= medals.bronze ? 'bronze' : null;
}

class RaceSession implements IRaceSession, CourseListener {
  readonly snapshot: RaceSnapshot;
  private readonly race: RaceData;
  private readonly field: Opponent[];
  /**
   * Ista polja protivnika odvoze se unaprijed, malo po malo u svakom okviru. Vožnje su determinističke pa sjena daje
   * točna konačna vremena, a rezultati su potpuni i kad igrač stigne prvi.
   */
  private readonly shadow: Opponent[];
  private shadowTime = 0;
  private readonly tracker: CourseTracker;
  private readonly recorder = new GhostRecorder();
  private readonly bestTimes: number[];
  private readonly gateTimes: number[] = [];
  private readonly ghostOut: NonNullable<RaceSnapshot['ghost']> | null;
  private events: RaceEvent[] = [];
  private beep = 3;
  private placed = false;
  private ghostTrack: GhostTrack | null = null;

  constructor(private readonly o: RaceSessionOptions, create: SkierFactory) {
    this.race = o.race;
    this.field = buildField(o.race, o.mountain, o.cfg, create, o.difficulty);
    this.shadow = buildField(o.race, o.mountain, o.cfg, create, o.difficulty);
    this.tracker = new CourseTracker(o.race, this);
    this.bestTimes = o.bestSplits ? ghostSplits(o.race, o.bestSplits) : [];
    this.ghostOut = o.ghost ? { pos: { x: 0, y: 0, z: 0 }, heading: 0, lean: 0, tuck: 0 } : null;
    if (o.ghost && this.ghostOut) playGhost(o.ghost, 0, this.ghostOut);
    const idle = create(o.mountain, o.cfg);
    idle.reset(o.race.start.x, o.race.start.z, o.race.start.heading);
    this.snapshot = {
      race: o.race, phase: 'countdown', countdown: COUNTDOWN, elapsed: 0, splitDelta: null, rank: 1, ghost: this.ghostOut,
      player: { id: 'igrac', name: o.playerName, color: 0xd8402a, state: idle.state, nextGate: 0, missed: 0, time: null, splits: [] },
      opponents: this.field.map((f) => f.racer),
    };
  }

  update(dt: number, player: SkierState): void {
    const s = this.snapshot;
    s.player.state = player;
    if (!this.placed) { this.placed = true; this.tracker.place(player.pos.x, player.pos.z); }
    for (const f of this.field) f.update(dt);
    this.runShadow(dt);
    if (s.phase === 'countdown') this.count(dt, player);
    else if (s.phase === 'running') this.run(dt, player);
    if (this.o.ghost && this.ghostOut) playGhost(this.o.ghost, s.elapsed, this.ghostOut);
  }

  drainEvents(): RaceEvent[] {
    const out = this.events;
    if (out.length > 0) this.events = [];
    return out;
  }

  recordedGhost(): GhostTrack | null { return this.ghostTrack; }

  dispose(): void {
    this.events = [];
    this.field.length = 0;
    this.shadow.length = 0;
  }

  private count(dt: number, player: SkierState): void {
    const s = this.snapshot;
    s.countdown -= dt;
    while (this.beep > 0 && s.countdown <= this.beep) { this.events.push({ type: 'beep', final: false }); this.beep--; }
    if (s.countdown > 0) return;
    s.countdown = 0;
    s.phase = 'running';
    this.events.push({ type: 'beep', final: true });
    this.tracker.place(player.pos.x, player.pos.z);
    this.recorder.sample(0, player);
  }

  private run(dt: number, player: SkierState): void {
    const s = this.snapshot;
    s.elapsed += dt;
    this.recorder.sample(s.elapsed, player);
    this.tracker.move(player.pos.x, player.pos.z, s.elapsed, dt);
  }

  /** Najviše 8 simuliranih okvira po okviru igre; cijela utrka gotova je prije nego što je igrač odveze. */
  private runShadow(dt: number): void {
    if (this.shadowTime > 240) return;
    let steps = Math.min(8, Math.ceil(dt * 60 * 2.5));
    while (steps-- > 0 && this.shadow.some((f) => f.racer.time === null)) this.stepShadow();
  }

  private stepShadow(): void {
    this.shadowTime += 1 / 60;
    for (const f of this.shadow) if (f.racer.time === null) f.update(1 / 60);
  }

  gate(index: number, ok: boolean, time: number): void {
    const s = this.snapshot; const p = s.player;
    p.nextGate = index + 1;
    if (!ok) p.missed++;
    const total = time + p.missed * this.race.missPenalty;
    this.gateTimes[index] = total;
    this.events.push({ type: 'gate', index, ok });
    s.rank = this.rankAt(index, total);
    if (!this.race.splits.includes(index)) return;
    const best = this.bestTimes[p.splits.length];
    p.splits.push(total);
    s.splitDelta = best === undefined ? null : total - best;
    this.events.push({ type: 'split', index, time: total, delta: s.splitDelta });
  }

  /** Poredak na istim vratima; protivnik koji ih još nije prošao uzima se iz unaprijed odvožene sjene. */
  private rankAt(index: number, total: number): number {
    let rank = 1;
    for (let i = 0; i < this.field.length; i++) {
      const t = this.field[i]?.gateTimes[index] ?? this.shadow[i]?.gateTimes[index];
      if (t !== undefined && t < total) rank++;
    }
    return rank;
  }

  finish(time: number): void {
    const s = this.snapshot; const p = s.player;
    while (this.shadowTime < 240 && this.shadow.some((f) => f.racer.time === null)) this.stepShadow();
    const total = time + p.missed * this.race.missPenalty;
    // Tek više od trećine propuštenih vrata poništava vožnju; manji promašaji koštaju samo vremena.
    const valid = p.missed <= this.race.gates.length / 3;
    const phase: RacePhase = valid ? 'finished' : 'disqualified';
    p.time = total;
    s.elapsed = time;
    s.phase = phase;
    const standings: RaceResult['standings'] = [];
    for (let i = 0; i < this.field.length; i++) {
      const real = this.field[i]?.racer; const early = this.shadow[i]?.racer;
      const r = real?.time !== null && real !== undefined ? real : early;
      if (r && r.time !== null) standings.push({ name: r.name, time: r.time, missed: r.missed, player: false });
    }
    const mine = { name: p.name, time: total, missed: p.missed, player: true };
    standings.push(mine);
    standings.sort((a, b) => (a.player && !valid ? 1 : b.player && !valid ? -1 : a.time - b.time));
    s.rank = standings.indexOf(mine) + 1;
    const previousBest = this.o.best;
    const record = valid && (previousBest === null || total < previousBest);
    this.ghostTrack = this.recorder.track(this.race.id, total);
    this.events.push({
      type: 'finish',
      result: {
        raceId: this.race.id, time: total, missed: p.missed, medal: valid ? medalFor(total, this.race.medals) : null,
        rank: s.rank, record, previousBest, standings, splits: p.splits.slice(),
      },
    });
  }
}

export function openRaceSession(o: RaceSessionOptions, create: SkierFactory): IRaceSession {
  return new RaceSession(o, create);
}
