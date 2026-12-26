import {
  CHUNK_SIZE, EventBus, blockDef, loadSettings, mergeSettings, parseSeed, saveSettings,
  type GameMode, type HudFrame, type IAudio, type IGameApi, type IPlayer, type IRenderer, type ISaveStore,
  type ISystems, type IUI, type IWorld, type RenderFrame, type SaveState, type Settings, type WorldMeta,
} from '../shared';
import { createAudio } from '../audio';
import { createDesktopInput, createPlayer, mergeInput, physics } from '../player';
import { createRenderer, createTextureSource } from '../render';
import { createSystems } from '../systems';
import { createIconProvider, createUI } from '../ui';
import { createSaveStore, createWorld } from '../world';

/** Dulji okviri se skraćuju da nagli zastoj ne bi pomaknuo svijet unaprijed. */
const MAX_DT = 0.1;
const AUTOSAVE_SECONDS = 30;
/** Polumjer u chunkovima koji mora biti spreman prije početka igre. */
const START_CHUNKS = 2;
const LOAD_TIMEOUT_MS = 90_000;

interface Session {
  meta: WorldMeta;
  world: IWorld;
  player: IPlayer;
  systems: ISystems;
  sinceSave: number;
}

/** Povezuje module i vodi glavnu petlju. */
export class Game implements IGameApi {
  readonly bus = new EventBus();
  readonly ui: IUI;
  private settings: Settings = loadSettings();
  private readonly renderer: IRenderer;
  private readonly audio: IAudio;
  private readonly store: ISaveStore = createSaveStore();
  private readonly desktop: ReturnType<typeof createDesktopInput>;
  private session: Session | null = null;
  /** Svijet koji se učitava; petlja mu omogućuje napredak prije početka igre. */
  private loading: { world: IWorld; x: number; z: number } | null = null;
  private lastTime = 0;
  private fps = 60;
  private readonly hud: HudFrame;
  private readonly frame: RenderFrame;
  private readonly listener = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, night: false, submerged: false, inGame: false };

  constructor(canvas: HTMLCanvasElement, root: HTMLElement) {
    const textures = createTextureSource();
    this.renderer = createRenderer(canvas, this.bus, textures, this.settings);
    this.desktop = createDesktopInput(canvas, () => this.settings);
    this.audio = createAudio(this.bus, this.settings);
    this.ui = createUI({ root, api: this, bus: this.bus, icons: createIconProvider(textures) });
    this.hud = {
      fps: 0, pos: { x: 0, y: 0, z: 0 }, yaw: 0, biome: 0, air: 1, submerged: false, targetName: null, stats: this.renderer.stats,
    };
    this.frame = {
      dt: 0, eye: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, time: 0.1, submerged: false, sprinting: false, speed: 0,
      target: null, breakProgress: 0, swing: 0, held: null, creatures: [], litBeacons: [],
    };

    addEventListener('resize', this.resize);
    addEventListener('pointerdown', this.unlockAudio);
    addEventListener('keydown', this.unlockAudio);
    addEventListener('pagehide', this.saveQuietly);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.resize();
    this.ui.show('menu');
    requestAnimationFrame(this.tick);
  }

  // ------------------------------------------------------------ IGameApi

  listWorlds(): Promise<WorldMeta[]> {
    return this.store.listWorlds();
  }

  async createWorld(opts: { name: string; seedText: string; mode: GameMode }): Promise<void> {
    const now = Date.now();
    const seedText = opts.seedText.trim();
    const meta: WorldMeta = {
      id: `${now.toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`,
      name: opts.name.trim() || 'Novi otok',
      seed: seedText ? parseSeed(seedText) : Math.floor(Math.random() * 2 ** 31),
      mode: opts.mode,
      playedAt: now, playTime: 0, beaconsLit: 0, day: 1,
    };
    await this.start(meta, null);
  }

  async loadWorld(id: string): Promise<void> {
    const meta = (await this.store.listWorlds()).find((w) => w.id === id);
    if (!meta) throw new Error('Svijet nije pronađen.');
    const saved = await this.store.loadState(id);
    if (saved && saved.version !== 1) throw new Error('Svijet je spremljen novijom inačicom igre.');
    await this.start(meta, saved);
  }

  deleteWorld(id: string): Promise<void> {
    return this.store.deleteWorld(id);
  }

  save(auto = false): Promise<void> {
    const s = this.session;
    if (!s) return Promise.resolve();
    s.sinceSave = 0;
    return s.world.flush(() => {
      s.meta.playedAt = Date.now();
      s.meta.beaconsLit = s.systems.beacons.lit.length;
      s.meta.day = s.systems.clock.day;
      return { meta: { ...s.meta }, state: { version: 1, player: s.player.serialize(), systems: s.systems.serialize() } };
    }).then(() => this.bus.emit('game:saved', { auto }));
  }

  async quitToMenu(opts?: { discard: boolean }): Promise<void> {
    if (!opts?.discard) await this.save();
    this.endSession();
    this.ui.show('menu');
  }

  setPaused(paused: boolean): void {
    if (!this.session) return;
    if (paused) this.saveQuietly();
    else this.captureMouse();
  }

  respawn(): void {
    if (!this.session) return;
    this.session.systems.respawn();
    this.captureMouse();
  }

  getSettings(): Settings {
    return this.settings;
  }

  updateSettings(patch: Partial<Settings>): void {
    this.settings = mergeSettings(this.settings, patch);
    saveSettings(this.settings);
    this.renderer.applySettings(this.settings);
    this.audio.applySettings(this.settings);
    this.session?.world.setViewDistance(this.settings.viewDistance);
  }

  // ------------------------------------------------------------ Sesija

  private async start(meta: WorldMeta, saved: SaveState | null): Promise<void> {
    if (this.loading) throw new Error('Drugi se svijet već učitava.');
    this.endSession();
    this.ui.show('loading');
    this.ui.setLoading('Otoci izranjaju iz oluje…', 0);
    const world = createWorld({
      seed: meta.seed, worldId: meta.id, store: this.store, bus: this.bus, viewDistance: this.settings.viewDistance,
    });
    try {
      const pos = saved?.player.pos;
      const usable = pos !== undefined && [pos.x, pos.y, pos.z].every(Number.isFinite);
      const at = usable ? pos : world.findSpawn();
      this.renderer.setWorld(world);
      this.loading = { world, x: at.x, z: at.z };
      await this.withTimeout(world.whenReady(at.x, at.z, START_CHUNKS));
      this.ui.setLoading('Oblikovanje krajolika…', 0.6);
      await this.withTimeout(this.meshesReady(at.x, at.z));

      const systems = createSystems({ world, bus: this.bus, physics, mode: meta.mode, saved: saved?.systems ?? null });
      const player = createPlayer({
        world, bus: this.bus, inventory: systems.inventory, creatures: systems.creatures, mode: meta.mode,
      });
      if (saved && usable) player.restore(saved.player);
      else player.teleport(at);
      systems.attachPlayer(player);
      this.session = { meta, world, player, systems, sinceSave: 0 };
      this.loading = null;
      this.ui.attach({ systems, mode: meta.mode, meta });
      // Kartica skrivena tijekom učitavanja ne smije započeti igru bez igrača.
      this.ui.show(document.hidden ? 'pause' : 'game');
      if (matchMedia('(pointer: fine)').matches) this.bus.emit('ui:toast', { text: 'Kliknite u prizor za upravljanje mišem.', tone: 'info' });
      await this.save(true);
      // Bez ovoga preglednik pri manjku prostora smije sam obrisati svjetove.
      void navigator.storage?.persist?.().catch(() => false);
    } catch (e) {
      this.loading = null;
      if (this.session) {
        // Igra radi, ali spremanje nije uspjelo; igrač to mora znati prije nego što uloži trud.
        this.bus.emit('ui:toast', { text: 'Svijet se ne može spremiti. Provjerite slobodan prostor.', tone: 'bad' });
        return;
      }
      this.renderer.setWorld(null);
      world.dispose();
      throw e;
    }
  }

  private withTimeout<T>(p: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Učitavanje svijeta traje predugo. Pokušajte ponovno.')), LOAD_TIMEOUT_MS);
      p.then(resolve, reject).finally(() => clearTimeout(t));
    });
  }

  private meshesReady(x: number, z: number): Promise<void> {
    return new Promise((resolve) => {
      const check = (): void => {
        if (!this.loading || this.renderer.isReady(x, z, START_CHUNKS * CHUNK_SIZE)) resolve();
        else setTimeout(check, 50);
      };
      check();
    });
  }

  private endSession(): void {
    const s = this.session;
    if (!s) return;
    this.session = null;
    this.ui.attach(null);
    s.player.dispose();
    s.systems.dispose();
    this.renderer.setWorld(null);
    s.world.dispose();
  }

  // ------------------------------------------------------------ Petlja

  private readonly tick = (now: number): void => {
    requestAnimationFrame(this.tick);
    const raw = this.lastTime ? (now - this.lastTime) / 1000 : 1 / 60;
    this.lastTime = now;
    const dt = Math.min(MAX_DT, Math.max(0, raw));
    if (raw > 0) this.fps += (1 / raw - this.fps) * 0.05;
    const s = this.session;
    if (s) {
      const playing = this.ui.screen === 'game';
      this.desktop.setEnabled(playing);
      this.ui.touch.setEnabled(playing);
      if (playing) this.simulate(s, dt, true);
      s.world.update(s.player.body.pos.x, s.player.body.pos.z);
      this.draw(s, dt);
    } else if (this.loading) {
      const { world, x, z } = this.loading;
      world.update(x, z);
      // Zaslon učitavanja je neproziran: mreže se pripremaju, ali se prizor ne crta.
      this.renderer.isReady(x, z, START_CHUNKS * CHUNK_SIZE);
    } else {
      this.renderer.renderMenu(dt);
    }
    this.updateHud(dt);
  };

  /** Jedan korak igre bez crtanja. */
  private simulate(s: Session, dt: number, readInput: boolean): void {
    const input = mergeInput(this.desktop.sample(dt), this.ui.touch.sample(dt));
    if (readInput) {
      if (input.pause) {
        this.ui.show('pause');
        return;
      }
      if (input.openInventory) {
        this.ui.show('inventory');
        return;
      }
    }
    if (input.point) {
      const { lens } = this.renderer;
      input.aim = { x: input.point.x * lens.x, y: input.point.y * lens.y };
    }
    s.player.frozen = s.systems.vitals.dead;
    s.player.update(dt, input);
    s.systems.update(dt);
    s.meta.playTime += dt;
    s.sinceSave += dt;
    if (s.sinceSave > AUTOSAVE_SECONDS) this.saveQuietly();
  }

  private draw(s: Session, dt: number): void {
    const f = this.frame;
    const { player, systems } = s;
    f.dt = dt;
    f.eye.x = player.eye.x;
    f.eye.y = player.eye.y;
    f.eye.z = player.eye.z;
    f.yaw = player.yaw;
    f.pitch = player.pitch;
    f.time = systems.clock.time;
    f.submerged = player.body.submerged;
    f.sprinting = player.sprinting;
    f.speed = player.body.onGround ? Math.hypot(player.body.vel.x, player.body.vel.z) : 0;
    f.target = player.target;
    f.breakProgress = player.breakProgress;
    f.swing = player.swing;
    f.held = systems.inventory.held()?.item ?? null;
    f.creatures = systems.creatures.list;
    f.litBeacons = systems.beacons.lit;
    this.renderer.render(f);
  }

  private updateHud(dt: number): void {
    const h = this.hud;
    const s = this.session;
    h.fps = this.fps;
    h.stats = this.renderer.stats;
    const l = this.listener;
    l.inGame = s !== null;
    if (s) {
      const { pos, submerged } = s.player.body;
      h.pos.x = l.pos.x = pos.x;
      h.pos.y = l.pos.y = pos.y;
      h.pos.z = l.pos.z = pos.z;
      h.yaw = l.yaw = s.player.yaw;
      h.biome = s.world.biomeAt(pos.x, pos.z);
      h.air = s.systems.vitals.air;
      h.submerged = l.submerged = submerged;
      h.targetName = s.player.target ? blockDef(s.player.target.id).name : null;
      l.night = s.systems.clock.isNight;
    }
    this.ui.update(dt, h);
    this.audio.update(dt, l);
  }

  // ------------------------------------------------------------ Preglednik

  private readonly resize = (): void => {
    this.renderer.resize(innerWidth, innerHeight, devicePixelRatio);
  };

  private readonly unlockAudio = (): void => {
    this.audio.unlock();
  };

  /** Preglednik dopušta zaključavanje samo unutar korisničke geste, zato se ne čeka idući okvir. */
  private captureMouse(): void {
    if (!matchMedia('(pointer: fine)').matches) return;
    this.desktop.setEnabled(true);
    this.desktop.lock();
  }

  /** Mobilni preglednik može ugasiti skrivenu karticu bez daljnje najave. */
  private readonly onVisibility = (): void => {
    if (document.hidden) this.saveQuietly();
  };

  private readonly saveQuietly = (): void => {
    this.save(true).catch(() => {
      this.bus.emit('ui:toast', { text: 'Spremanje nije uspjelo. Provjerite slobodan prostor na uređaju.', tone: 'bad' });
    });
  };

  /** Pristup za automatske testove; izlaže se samo uz ?test u adresi. */
  testApi(): GameTestApi {
    return {
      session: () => this.session,
      bus: this.bus,
      renderer: this.renderer,
      step: (seconds) => {
        const s = this.session;
        if (!s) return;
        for (let t = 0; t < seconds && this.session === s; t += 1 / 30) {
          this.simulate(s, 1 / 30, false);
          s.world.update(s.player.body.pos.x, s.player.body.pos.z);
        }
      },
    };
  }
}

export interface GameTestApi {
  session(): Session | null;
  bus: EventBus;
  renderer: IRenderer;
  /** Ubrzano odvija igru bez crtanja. */
  step(seconds: number): void;
}
