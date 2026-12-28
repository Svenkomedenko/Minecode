import type {
  AudioFrame, Difficulty, HudState, IGameApi, IInput, IMountain, IRaceSession, ISkierSim, IUI,
  RecordEntry, Screen, Settings, SkiInput, SkierState, Vec3,
} from '../shared/contracts';
import type { MountainData, PosePoint, RaceData } from '../shared/mountain-types';
import type { PhysicsConfig } from '../shared/physics-config';
import { createCrowd, createSkierActor, type SkierActor } from '../actors';
import type { IGameAudio } from '../audio';
import { createLifts, type ILifts } from '../lifts';
import { createSkier } from '../physics';
import { createFreeSkierDriver, createRaceSession } from '../race';
import { createSceneRenderer, type ISceneRenderer, type ModelLibrary } from '../render';
import { applyAssist } from './assist';
import { CameraRig } from './camera-rig';
import type { Storage } from './storage';
import { Tutorial } from './tutorial';

type Mode = 'menu' | 'free' | 'race' | 'tutorial';
type Crowd = ReturnType<typeof createCrowd>;

export interface GameDeps {
  canvas: HTMLCanvasElement;
  mountain: IMountain;
  models: ModelLibrary;
  physics: PhysicsConfig;
  ui: IUI;
  input: IInput;
  audio: IGameAudio;
  storage: Storage;
  settings: Settings;
}

const PLAYER_ID = 'igrac';
/** Najdulji korak simulacije po okviru; dulji zastoj (skrivena kartica) samo zaustavlja vrijeme. */
const MAX_FRAME = 0.25;

export class Game implements IGameApi {
  readonly mountain: MountainData;
  private readonly sim: ISkierSim;
  private readonly view: ISceneRenderer;
  private readonly rig: CameraRig;
  private readonly actor: SkierActor;
  private readonly lifts: ILifts;
  private crowd: Crowd | null = null;
  private opponents: SkierActor[] = [];
  private ghost: SkierActor | null = null;
  private ghostState: SkierState | null = null;
  private race: IRaceSession | null = null;
  private tutorial: Tutorial | null = null;
  private mode: Mode = 'menu';
  private paused = false;
  private resultShown = false;
  private again: (() => void) | null = null;
  private last = 0;
  private raf = 0;
  private startY = 0;
  private outside = 0;
  private wasFallen = false;
  private lookBack = 0;
  private fps = 60;
  private readonly intent: SkiInput = { steer: 0, edge: 0, wedge: 0, brake: 0, tuck: 0, pole: 0, jump: false, foreAft: 0 };
  private readonly hud: HudState;
  private readonly frame: AudioFrame;
  private readonly spray = { pos: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: 0, z: 0 } };

  constructor(private readonly d: GameDeps) {
    const { mountain, models, settings } = d;
    this.mountain = mountain.data;
    this.view = createSceneRenderer({ canvas: d.canvas, mountain, models, settings, conditions: settings.conditions });
    this.sim = createSkier(mountain, d.physics);
    this.rig = new CameraRig(this.view.camera, mountain);
    this.actor = createSkierActor(models, { jacket: 0xd8402a, accent: 0xf4f1ea, trousers: 0x18263f, helmet: 0xf4f1ea, lod: 0 });
    this.view.scene.add(this.actor.object);
    this.lifts = createLifts({ scene: this.view.scene, mountain, models, quality: settings.quality });
    this.hud = {
      speed: 0, altitude: 0, drop: 0, piste: null, surface: 'groomed', mode: 'ski', canRecover: false, liftPrompt: null,
      ride: null, race: null, tutorial: null, mapX: 0, mapZ: 0, heading: 0, fps: 60, airTime: 0,
    };
    this.frame = { dt: 0, skier: this.sim.state, conditions: settings.conditions, lift: null, liftDistance: 1e3, paused: true };
    this.lifts.setNight(settings.conditions === 'night');
    const first = this.mountain.spawns[0];
    if (first) this.place(first);
    addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  async start(): Promise<void> {
    this.toMenu();
    await this.view.compile();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  // ---------------------------------------------------------------- IGameApi

  startFree(spawnId: string): void {
    const spawn = this.mountain.spawns.find((s) => s.id === spawnId) ?? this.mountain.spawns[0];
    if (!spawn) return;
    this.begin('free', spawn, () => this.startFree(spawnId));
    this.crowd = createCrowd(this.view.scene, this.d.mountain, this.d.models, (i: number) => {
      const pistes = this.mountain.pistes;
      const piste = pistes[i % pistes.length];
      if (!piste) throw new Error('Planina nema staza.');
      return createFreeSkierDriver(this.d.mountain, this.d.physics, piste.id, i);
    }, this.d.settings.quality === 'low' ? 8 : 16);
  }

  startRace(raceId: string, difficulty: Difficulty, useGhost: boolean): void {
    const race = this.mountain.races.find((r) => r.id === raceId);
    if (!race) return;
    this.begin('race', race.start, () => this.startRace(raceId, difficulty, useGhost));
    const best = this.d.storage.records[raceId]?.time ?? null;
    const ghost = this.d.storage.ghost(raceId);
    this.race = createRaceSession({
      mountain: this.d.mountain, race, difficulty, cfg: this.d.physics, best,
      playerName: this.d.settings.lang === 'hr' ? 'Vi' : 'You', ghost: useGhost ? ghost : null, bestSplits: ghost,
    });
    this.view.setRace(race);
    for (const o of this.race.snapshot.opponents) {
      const actor = createSkierActor(this.d.models, { jacket: o.color, accent: 0xf4f1ea, trousers: 0x20242c, helmet: o.color, lod: 1 });
      this.view.scene.add(actor.object);
      this.opponents.push(actor);
    }
    if (this.race.snapshot.ghost) {
      this.ghost = createSkierActor(this.d.models, { jacket: 0x9fd4ff, accent: 0x9fd4ff, trousers: 0x9fd4ff, helmet: 0x9fd4ff, lod: 1, ghost: true });
      this.ghostState = structuredClone(this.sim.state);
      this.view.scene.add(this.ghost.object);
    }
  }

  startTutorial(): void {
    this.begin('tutorial', this.mountain.tutorial.start, () => this.startTutorial());
    this.tutorial = new Tutorial();
  }

  restart(): void { this.again?.(); }

  pause(): void {
    if (this.mode === 'menu' || this.paused || this.resultShown) return;
    this.paused = true;
    this.d.input.setEnabled(false);
    this.d.ui.show('pause');
  }

  resume(): void {
    if (this.mode === 'menu') return;
    this.paused = false;
    this.d.input.setEnabled(true);
    this.d.ui.show('none');
  }

  toMenu(): void {
    this.clear();
    this.mode = 'menu';
    this.paused = false;
    this.actor.object.visible = false;
    this.d.input.setEnabled(false);
    this.d.audio.setMusic('menu');
    this.d.ui.show('main');
  }

  recover(): void { if (this.sim.state.mode === 'fallen') this.sim.recover(); }

  boardLift(): void {
    if (this.mode === 'race' || this.sim.state.mode !== 'ski') return;
    if (this.lifts.requestBoard(this.sim.state)) this.d.audio.cue('board');
  }

  skipLift(): void { this.lifts.skip(); }

  getSettings(): Settings { return this.d.settings; }

  setSettings(patch: Partial<Settings>): void {
    const s = this.d.settings;
    const before = { conditions: s.conditions, quality: s.quality };
    Object.assign(s, patch);
    this.d.storage.saveSettings(s);
    this.d.audio.applySettings(s);
    this.frame.conditions = s.conditions;
    if (s.conditions !== before.conditions) {
      this.view.setConditions(s.conditions, 0);
      this.lifts.setNight(s.conditions === 'night');
    }
    if (s.quality !== before.quality) this.view.setQuality(s.quality);
  }

  records(): Record<string, RecordEntry> { return this.d.storage.records; }

  clearRecords(): void { this.d.storage.clearRecords(); }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.clear();
    this.actor.dispose();
    this.lifts.dispose();
    this.view.dispose();
  }

  // ---------------------------------------------------------------- ispitna sučelja

  get debug(): { mode: Mode; paused: boolean; skier: SkierState; race: IRaceSession | null; ride: ILifts['ride']; stats: ISceneRenderer['stats']; hud: HudState; intent: SkiInput } {
    return { mode: this.mode, paused: this.paused, skier: this.sim.state, race: this.race, ride: this.lifts.ride, stats: this.view.stats, hud: this.hud, intent: this.intent };
  }

  teleport(x: number, z: number, heading: number, speed = 0): void {
    this.lifts.cancel();
    this.sim.reset(x, z, heading, speed);
    this.rig.snap(this.sim.state);
  }

  groundHeight(x: number, z: number): number { return this.d.mountain.height(x, z); }

  showScreen(screen: Screen): void { this.d.ui.show(screen); }

  /** Najbliže stablo zadanoj točki, za ispitivanje sudara. */
  findTree(x: number, z: number): { x: number; z: number } | null {
    const t = this.d.mountain.raw.trees;
    let best = Infinity;
    let at = -1;
    for (let k = 0; k < t.length; k += 6) {
      const d = ((t[k] ?? 0) - x) ** 2 + ((t[k + 1] ?? 0) - z) ** 2;
      if (d < best) { best = d; at = k; }
    }
    return at < 0 ? null : { x: t[at] ?? 0, z: t[at + 1] ?? 0 };
  }

  // ---------------------------------------------------------------- petlja

  private begin(mode: Mode, pose: PosePoint, again: () => void): void {
    this.clear();
    this.mode = mode;
    this.again = again;
    this.paused = false;
    this.resultShown = false;
    this.place(pose);
    this.actor.object.visible = true;
    this.d.input.setEnabled(true);
    this.d.audio.setMusic(mode === 'race' ? 'race' : 'free');
    this.d.ui.show('none');
  }

  private place(p: PosePoint): void {
    this.sim.reset(p.x, p.z, p.heading);
    this.startY = this.sim.state.pos.y;
    this.outside = 0;
    this.rig.snap(this.sim.state);
  }

  private clear(): void {
    this.lifts.cancel();
    this.actor.setRide(null);
    this.crowd?.dispose();
    this.crowd = null;
    this.race?.dispose();
    this.race = null;
    this.tutorial = null;
    this.view.setRace(null);
    for (const o of this.opponents) { o.object.removeFromParent(); o.dispose(); }
    this.opponents = [];
    if (this.ghost) { this.ghost.object.removeFromParent(); this.ghost.dispose(); }
    this.ghost = null;
    this.ghostState = null;
    this.resultShown = false;
  }

  private readonly onResize = (): void => { this.view.resize(); };

  private readonly onVisibility = (): void => { if (document.hidden) this.pause(); };

  private readonly tick = (now: number): void => {
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(MAX_FRAME, Math.max(0.0005, (now - this.last) / 1000));
    this.last = now;
    this.fps += (1 / dt - this.fps) * 0.05;
    this.actions();
    if (!this.paused) this.step(dt);
    this.present(dt);
  };

  private actions(): void {
    const { input } = this.d;
    if (input.consume('pause')) { if (this.paused) this.resume(); else this.pause(); }
    if (this.mode === 'menu' || this.paused) return;
    if (input.consume('camera')) this.setSettings({ camera: this.d.settings.camera === 'first' ? 'third' : 'first' });
    if (input.consume('restart')) this.restart();
    if (input.consume('recover')) this.recover();
    if (input.consume('interact')) this.boardLift();
    if (input.consume('skip')) this.skipLift();
    if (input.consume('lookBack')) this.lookBack = 1.2;
  }

  private step(dt: number): void {
    const { mountain, input, settings, audio, ui } = this.d;
    const s = this.sim.state;
    const playing = this.mode !== 'menu';
    input.sample(dt, this.intent);
    const i = this.intent;

    if (playing) {
      if (settings.assist && this.mode !== 'race') applyAssist(mountain, s, i);
      const locked = this.race?.snapshot.phase === 'countdown' || this.lifts.ride.phase !== 'none';
      if (!locked) this.sim.update(dt, i);
      if (s.landing > 1.2) audio.cue('land', Math.min(1, s.landing / 6));
      if (s.mode === 'fallen' && !this.wasFallen) { audio.cue('fall'); input.vibrate(1, 350); }
      this.wasFallen = s.mode === 'fallen';
      this.keepInBounds(dt);
    }

    this.lifts.update(dt, this.view.camera.position);
    if (playing && this.mode !== 'race' && this.lifts.ride.phase === 'none' && s.mode === 'ski' && this.lifts.autoBoard(s)) audio.cue('board');
    if (playing) this.rideLift();
    this.crowd?.update(dt, this.view.camera.position);
    if (this.race) this.updateRace(dt);
    if (this.tutorial) {
      const r = this.tutorial.update(dt, s, i, this.lifts.ride.phase !== 'none');
      if (r === 'step') { audio.cue('gate'); ui.toast('tutorial.stepDone'); }
      if (r === 'done') { this.d.storage.finishTutorial(); this.tutorial = null; this.mode = 'free'; ui.toast('tutorial.complete'); }
    }
    if (playing) this.snow(s);
  }

  private rideLift(): void {
    const ride = this.lifts.ride;
    const s = this.sim.state;
    if (ride.phase !== 'none') {
      this.sim.attach(ride.feet, ride.heading);
      this.actor.setRide(ride);
      return;
    }
    const exit = this.lifts.takeExit();
    if (exit) {
      this.actor.setRide(null);
      this.sim.reset(exit.pos.x, exit.pos.z, exit.heading);
      this.sim.release(exit.speed);
      this.startY = s.pos.y;
      this.rig.snap(s);
      this.d.audio.cue('unboard');
    }
  }

  private updateRace(dt: number): void {
    const session = this.race;
    if (!session) return;
    const { audio, ui, storage, input } = this.d;
    session.update(dt, this.sim.state);
    for (const e of session.drainEvents()) {
      if (e.type === 'beep') audio.cue(e.final ? 'beepFinal' : 'beep');
      else if (e.type === 'gate') {
        audio.cue(e.ok ? 'gate' : 'gateMiss');
        if (e.ok) { this.view.hitGate(e.index); input.vibrate(0.35, 60); } else ui.toast('race.gateMissed', { seconds: session.snapshot.race.missPenalty });
      } else if (e.type === 'finish') {
        const r = e.result;
        if (r.record) {
          storage.setRecord(r.raceId, { time: r.time, medal: r.medal, date: new Date().toISOString().slice(0, 10) });
          const ghost = session.recordedGhost();
          if (ghost) storage.saveGhost(ghost);
        }
        audio.cue('finish');
        audio.cue(r.medal ? 'medal' : 'cheer');
        this.resultShown = true;
        ui.showResult(r, session.snapshot.race);
        input.setEnabled(false);
      }
    }
    const snap = session.snapshot;
    this.view.setNextGate(snap.player.nextGate);
    for (let k = 0; k < this.opponents.length; k++) {
      const o = snap.opponents[k];
      const a = this.opponents[k];
      if (!o || !a) continue;
      a.update(dt, o.state, 'third');
      this.view.addTrack(o.id, o.state.left, o.state.right, o.state.skid, o.state.carve, o.state.mode === 'ski');
    }
    if (this.ghost && this.ghostState && snap.ghost) {
      const g = this.ghostState;
      Object.assign(g.pos, snap.ghost.pos);
      g.heading = snap.ghost.heading; g.lean = snap.ghost.lean; g.tuck = snap.ghost.tuck;
      this.placeSkis(g);
      this.ghost.update(dt, g, 'third');
    }
  }

  /** Duh nema simulaciju, pa se skije postavljaju usporedno ispod zapisanog položaja. */
  private placeSkis(s: SkierState): void {
    for (const [side, ski] of [[-1, s.left], [1, s.right]] as const) {
      ski.pos.x = s.pos.x + Math.cos(s.heading) * 0.13 * side;
      ski.pos.z = s.pos.z - Math.sin(s.heading) * 0.13 * side;
      ski.pos.y = this.d.mountain.height(ski.pos.x, ski.pos.z);
      ski.heading = s.heading;
      ski.edge = s.lean;
    }
  }

  private snow(s: SkierState): void {
    const onSnow = s.mode === 'ski';
    this.view.addTrack(PLAYER_ID, s.left, s.right, s.skid, s.carve, onSnow);
    const p = this.spray;
    if (onSnow && s.speed > 2.5) {
      const outer = s.lean > 0 ? s.left : s.right;
      const amount = Math.min(1, (s.skid * 1.1 + s.carve * 0.3 + s.wedge * 0.35) * Math.min(1, s.speed / 13));
      const powder = s.surface.powder * Math.min(1, s.speed / 9);
      if (amount > 0.05 || powder > 0.1) {
        const side = s.lean > 0 ? -1 : 1;
        Object.assign(p.pos, outer.pos);
        p.dir.x = s.vel.x * 0.35 + Math.cos(s.heading) * side * s.speed * 0.35;
        p.dir.y = 1 + s.speed * 0.09;
        p.dir.z = s.vel.z * 0.35 - Math.sin(s.heading) * side * s.speed * 0.35;
        this.view.emitSnow({ pos: p.pos, dir: p.dir, amount: Math.max(amount, powder * 0.8), kind: powder > amount ? 'powder' : 'spray' });
      }
    }
    if (s.landing > 1) this.burst(s, 'landing', Math.min(1, s.landing / 6));
    if (s.mode === 'fallen' && s.speed > 1.5) this.burst(s, 'fall', Math.min(1, s.speed / 12));
  }

  private burst(s: SkierState, kind: 'landing' | 'fall', amount: number): void {
    const p = this.spray;
    Object.assign(p.pos, s.pos);
    p.dir.x = s.vel.x * 0.5; p.dir.y = 1.8; p.dir.z = s.vel.z * 0.5;
    this.view.emitSnow({ pos: p.pos, dir: p.dir, amount, kind });
  }

  private keepInBounds(dt: number): void {
    const { pos } = this.sim.state;
    const b = this.mountain.bounds;
    const out = pos.x < b.minX || pos.x > b.maxX || pos.z < b.minZ || pos.z > b.maxZ;
    if (!out) { this.outside = 0; return; }
    if (this.outside === 0) this.d.ui.toast('free.outOfBounds');
    this.outside += dt;
    if (this.outside > 5) this.returnToPiste(pos);
  }

  private returnToPiste(pos: Vec3): void {
    let best = Infinity;
    let x = 0; let z = 0; let h = Math.PI;
    for (const p of this.mountain.pistes) {
      for (let k = 1; k < p.line.length - 1; k++) {
        const a = p.line[k]; const n = p.line[k + 1];
        if (!a || !n) continue;
        const dist = (a[0] - pos.x) ** 2 + (a[1] - pos.z) ** 2;
        if (dist < best) { best = dist; x = a[0]; z = a[1]; h = Math.atan2(-(n[0] - a[0]), -(n[1] - a[1])); }
      }
    }
    this.teleport(x, z, h);
    this.outside = 0;
  }

  private present(dt: number): void {
    const { settings, input, ui, audio, mountain } = this.d;
    const s = this.sim.state;
    const ride = this.lifts.ride;
    const calm = settings.reducedMotion;
    this.lookBack = Math.max(0, this.lookBack - dt);
    if (this.mode === 'menu') this.rig.menu(dt, calm);
    else if (ride.phase === 'riding' || ride.phase === 'unloading') this.rig.ride(dt, ride, settings.camera, input.look, settings.fov);
    else this.rig.follow(this.paused ? 0.0001 : dt, s, settings.camera, input.look, settings.fov, calm, this.lookBack > 0);

    if (this.mode !== 'menu') {
      if (!this.paused) this.actor.update(dt, s, settings.camera);
      const h = this.hud;
      h.speed = ride.phase === 'riding' ? (ride.lift?.lineSpeed ?? 0) : s.speed;
      h.altitude = s.pos.y; h.drop = Math.max(0, this.startY - s.pos.y);
      this.updatePiste(mountain, s);
      const f = s.surface;
      h.surface = f.ice > 0.5 ? 'ice' : f.rock > 0.6 ? 'rock' : f.groomed > 0.5 ? 'groomed' : 'powder';
      h.mode = s.mode; h.canRecover = s.mode === 'fallen' && s.fallTime > 0.6;
      h.liftPrompt = this.mode === 'race' || ride.phase !== 'none' ? null : this.lifts.prompt(s.pos, s.speed);
      h.ride = ride.phase === 'none' ? null : ride;
      h.race = this.race?.snapshot ?? null;
      h.tutorial = this.tutorial?.view ?? null;
      h.mapX = s.pos.x / 1536; h.mapZ = s.pos.z / 1536; h.heading = s.heading; h.fps = this.fps; h.airTime = s.airTime;
      ui.updateHud(dt, h);
    }
    const f = this.frame;
    f.dt = dt; f.paused = this.paused || this.mode === 'menu'; f.lift = ride.phase === 'none' ? null : ride;
    f.liftDistance = this.lifts.nearestDistance(s.pos);
    audio.update(f);
    this.view.render(dt, this.mode === 'menu' ? this.view.camera.position : s.pos, this.mode === 'menu' ? 0 : s.speed);
  }

  private readonly pisteHit = { piste: null, t: 0, lateral: 0, distance: 0 } as Parameters<IMountain['nearestPiste']>[2];

  private updatePiste(m: IMountain, s: SkierState): void {
    m.nearestPiste(s.pos.x, s.pos.z, this.pisteHit);
    this.hud.piste = s.surface.sdf > -3 ? this.pisteHit.piste : null;
  }
}

/** Utrke se nude redom kojim su zapisane u podacima; medalje dolaze iz zasebne datoteke jer se ugađaju mjerenjem. */
export function applyMedals(races: RaceData[], medals: Record<string, RaceData['medals']>): void {
  for (const r of races) {
    const m = medals[r.id];
    if (m) r.medals = m;
  }
}
