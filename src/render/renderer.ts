import { Frustum, Group, Matrix4, PerspectiveCamera, Scene, WebGLRenderer, type WebGLRendererParameters } from 'three';
import {
  B, BEACON_RADIUS, CHUNK_SIZE, blockDef, itemDef, toChunk, type BlockId, type IEventBus, type IRenderer, type ITextureSource, type IWorld,
  type RenderFrame, type RenderStats, type ScreenPoint, type Settings, type Vec3,
} from '../shared';
import { Beams } from './beams';
import { BlockMaterials } from './blockMaterials';
import { ChunkView } from './chunkView';
import { CreatureView } from './creatures';
import { DayCycle } from './environment';
import { HeldView } from './held';
import { MENU_BEACON, MENU_CENTER_Y, MENU_CHUNKS, MenuIsland } from './menuIsland';
import { ChunkMesher } from './mesh/mesher';
import { MeshPool } from './mesh/pool';
import { MeshScheduler, type MeshTask } from './mesh/scheduler';
import type { MeshResult } from './mesh/mesher';
import { Particles } from './particles';
import { ResolutionGovernor } from './resolution';
import { Selection } from './selection';
import { SEA_LEVEL, Sky } from './sky';
import { SharedUniforms } from './uniforms';

const FAR = 900;
/** Najdulje čekanje hitnih mreža jedne na drugu, u sekundama. */
const HOLD_LIMIT = 0.2;
const WAVE_SPEED = 11;
const MENU_LIT: readonly Vec3[] = [MENU_BEACON];
/** Zlatni sat u izborniku. */
const MENU_TIME = 0.548;

interface QualityLevel {
  readonly pixelRatio: number;
  readonly uploads: number;
  readonly particles: number;
  readonly anisotropy: number;
  readonly detail: number;
}

const QUALITY: Readonly<Record<Settings['quality'], QualityLevel>> = {
  low: { pixelRatio: 1, uploads: 3, particles: 128, anisotropy: 2, detail: 0 },
  medium: { pixelRatio: 1.25, uploads: 5, particles: 256, anisotropy: 4, detail: 1 },
  high: { pixelRatio: 1.5, uploads: 8, particles: 384, anisotropy: 8, detail: 1 },
};

function workerCount(): number {
  const cores = navigator.hardwareConcurrency || 4;
  return cores >= 8 ? 4 : cores >= 6 ? 3 : 2;
}

interface Pending {
  task: MeshTask;
  result: MeshResult;
}

class GameRenderer implements IRenderer {
  readonly lens: ScreenPoint = { x: 1, y: 1 };
  readonly stats: RenderStats = { drawCalls: 0, triangles: 0, chunksMeshed: 0, meshQueue: 0, geometries: 0, textures: 0 };

  private readonly gl: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(70, 1, 0.06, FAR);
  private readonly shared = new SharedUniforms();
  private readonly day = new DayCycle();
  private readonly resolution = new ResolutionGovernor();
  private readonly materials: BlockMaterials;
  private readonly worldRoot = new Group();
  private readonly menuRoot = new Group();
  private readonly chunks: ChunkView;
  private readonly menuChunks: ChunkView;
  private readonly sky: Sky;
  private readonly creatures: CreatureView;
  private readonly particles: Particles;
  private readonly selection = new Selection();
  private readonly beams: Beams;
  private readonly held: HeldView;
  private readonly frustum = new Frustum();
  private readonly clip = new Matrix4();
  private readonly offs: (() => void)[];

  private world: IWorld | null = null;
  private pool: MeshPool | null = null;
  private readonly scheduler = new MeshScheduler((cx, cz) => this.world?.getChunk(cx, cz) !== undefined);
  private readonly ready: Pending[] = [];
  private readonly urgent: Pending[] = [];
  private urgentAge = 0;

  private settings: Settings;
  private width = 1;
  private height = 1;
  private deviceRatio = 1;
  private lost = false;
  private menuTime = 0;
  private stride = 0;
  private bob = 0;
  private fovKick = 0;
  private wasSubmerged = false;
  private waveAge = Infinity;

  constructor(private readonly canvas: HTMLCanvasElement, bus: IEventBus, textures: ITextureSource, settings: Settings) {
    this.settings = settings;
    const options: WebGLRendererParameters = {
      canvas, antialias: settings.quality !== 'low', alpha: false, stencil: false, powerPreference: 'high-performance',
    };
    this.gl = new WebGLRenderer(options);
    this.gl.info.autoReset = false;
    this.gl.autoClear = false;
    this.camera.rotation.order = 'YXZ';

    this.materials = new BlockMaterials(textures, this.shared);
    this.chunks = new ChunkView(this.worldRoot, this.materials);
    this.menuChunks = new ChunkView(this.menuRoot, this.materials, this.chunks.index);
    this.sky = new Sky(this.shared, this.camera);
    this.creatures = new CreatureView(this.shared, (x, y, z) => this.chunks.lightAt(x, y, z));
    this.particles = new Particles(this.shared);
    this.beams = new Beams(this.shared);
    this.held = new HeldView(this.shared, this.materials, this.chunks.index);
    this.worldRoot.add(this.creatures.root, this.particles.mesh, this.selection.root);
    this.scene.add(this.sky.root, this.worldRoot, this.menuRoot, this.beams.mesh);
    this.scene.matrixWorldAutoUpdate = true;

    this.offs = this.subscribe(bus);
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    this.applySettings(settings);
    this.gl.compile(this.scene, this.camera);
    this.gl.compile(this.held.scene, this.held.camera);
  }

  // -------------------------------------------------------------- Život

  setWorld(world: IWorld | null): void {
    this.pool?.dispose();
    this.pool = null;
    this.dropMeshes();
    this.creatures.clear();
    this.particles.clear();
    this.selection.root.visible = false;
    this.waveAge = Infinity;
    this.world = world;
    if (world) this.pool = new MeshPool(workerCount(), world, this.scheduler, this.onMesh);
  }

  applySettings(s: Settings): void {
    if (s.quality !== this.settings.quality) this.resolution.reset();
    this.settings = s;
    const q = QUALITY[s.quality];
    this.shared.uDetail.value = q.detail;
    this.particles.setLimit(q.particles);
    this.materials.setAnisotropy(Math.min(q.anisotropy, this.gl.capabilities.getMaxAnisotropy()));
    this.applySize();
  }

  resize(width: number, height: number, devicePixelRatio: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.deviceRatio = devicePixelRatio;
    this.applySize();
  }

  dispose(): void {
    this.setWorld(null);
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    this.menuChunks.clear();
    for (const part of [this.sky, this.creatures, this.particles, this.selection, this.beams, this.held, this.materials, this.shared]) part.dispose();
    this.gl.dispose();
  }

  isReady(x: number, z: number, radius: number): boolean {
    if (!this.world) return false;
    this.view(x, z);
    this.applyResults(0, Infinity);
    this.pool?.pump();
    for (let cz = toChunk(z - radius); cz <= toChunk(z + radius); cz++)
      for (let cx = toChunk(x - radius); cx <= toChunk(x + radius); cx++) {
        const dx = Math.max(cx * CHUNK_SIZE - x, 0, x - (cx + 1) * CHUNK_SIZE), dz = Math.max(cz * CHUNK_SIZE - z, 0, z - (cz + 1) * CHUNK_SIZE);
        if (dx * dx + dz * dz <= radius * radius && !this.chunks.has(cx, cz)) return false;
      }
    return true;
  }

  // -------------------------------------------------------------- Okvir

  render(f: RenderFrame): void {
    if (this.lost) return;
    if (this.resolution.sample(f.dt, this.wantedRatio())) this.applySize();
    const { eye } = f, { camera, shared } = this;
    this.worldRoot.visible = true;
    this.menuRoot.visible = false;
    this.advance(f.dt, f.time);

    this.stride += f.speed * f.dt;
    this.bob += ((this.settings.viewBob ? Math.min(1, f.speed / 5) : 0) - this.bob) * Math.min(1, f.dt * 8);
    camera.position.set(eye.x, eye.y - Math.abs(Math.cos(this.stride * 2.1)) * 0.035 * this.bob, eye.z);
    camera.rotation.set(f.pitch, f.yaw, 0);
    this.zoom(f.dt, f.sprinting);
    this.lens.y = Math.tan((camera.fov * Math.PI) / 360);
    this.lens.x = this.lens.y * camera.aspect;
    camera.updateMatrixWorld();

    this.view(eye.x, eye.z);
    this.applyResults(f.dt, QUALITY[this.settings.quality].uploads);
    this.pool?.pump();

    const range = this.settings.viewDistance * CHUNK_SIZE;
    this.weather(eye.y, f.submerged, range);
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.clip);
    this.chunks.cull(this.frustum, camera.position, range);

    if (this.world) this.creatures.update(f.dt, f.creatures, this.world, camera.position, range);
    if (f.submerged !== this.wasSubmerged) this.splash(eye);
    this.wasSubmerged = f.submerged;
    this.particles.update(f.dt);
    this.selection.update(f.target, f.breakProgress, shared.uTime.value);
    this.beams.update(f.litBeacons);
    this.wave(f.dt);
    this.sky.update(f.dt, camera.position);
    this.held.setLight(this.chunks.lightAt(eye.x, eye.y, eye.z), f.dt);
    this.held.update(f.dt, f.held, f.swing, f.speed, this.settings.viewBob);

    this.draw(true);
  }

  renderMenu(dt: number): void {
    if (this.lost) return;
    if (this.menuChunks.count === 0) this.buildMenu();
    this.worldRoot.visible = false;
    this.menuRoot.visible = true;
    this.menuTime += dt;
    const t = this.menuTime, { camera } = this;
    this.advance(dt, MENU_TIME + Math.sin(t * 0.05) * 0.022);
    const a = t * 0.045 + 2.2;
    camera.position.set(Math.sin(a) * 31, MENU_CENTER_Y + 7 + Math.sin(t * 0.21) * 1.4, Math.cos(a) * 31);
    camera.lookAt(0, MENU_CENTER_Y + 1.5, 0);
    this.zoom(dt, false);
    camera.updateMatrixWorld();
    this.shared.uVeil.value = 0;
    this.shared.uFog.value.set(70, 170);
    this.shared.uWaveAmp.value = 0;
    this.menuChunks.showAll();
    this.beams.update(MENU_LIT);
    this.sky.update(dt, camera.position);
    this.draw(false);
  }

  private advance(dt: number, time: number): void {
    // Povremeni povratak na nulu čuva preciznost uniforme u dugim igrama.
    this.shared.uTime.value = (this.shared.uTime.value + dt) % 3600;
    this.day.update(time);
    this.shared.apply(this.day);
  }

  private zoom(dt: number, sprinting: boolean): void {
    this.fovKick += ((sprinting ? 1 : 0) - this.fovKick) * Math.min(1, dt * 7);
    const fov = this.settings.fov * (1 + this.fovKick * 0.07);
    if (Math.abs(fov - this.camera.fov) < 0.01) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  /** Magla prema vidljivosti, plavičasta koprena pod vodom i oblaci pri padu u oluju. */
  private weather(eyeY: number, submerged: boolean, range: number): void {
    const { uFog, uVeil, uVeilColor, uAmbient, uDeep } = this.shared;
    if (submerged) {
      uVeil.value = 0.94;
      const a = uAmbient.value;
      uVeilColor.value.setRGB(0.012 + a.r * 0.06, 0.05 + a.g * 0.3, 0.085 + a.b * 0.42);
      uFog.value.set(1, 24);
      return;
    }
    const sink = Math.min(1, Math.max(0, (SEA_LEVEL + 7 - eyeY) / 8));
    uVeil.value = sink;
    uVeilColor.value.copy(uDeep.value).multiplyScalar(1.15);
    const near = range * 0.55, far = range * 0.97;
    uFog.value.set(near + (0 - near) * sink, far + (16 - far) * sink);
  }

  private draw(withHand: boolean): void {
    const { gl, stats } = this;
    gl.info.reset();
    gl.clear();
    gl.render(this.scene, this.camera);
    if (withHand) {
      gl.clearDepth();
      gl.render(this.held.scene, this.held.camera);
    }
    stats.drawCalls = gl.info.render.calls;
    stats.triangles = gl.info.render.triangles;
    stats.geometries = gl.info.memory.geometries;
    stats.textures = gl.info.memory.textures;
    stats.chunksMeshed = this.chunks.count;
    stats.meshQueue = this.scheduler.queueLength + this.ready.length + this.urgent.length;
  }

  private wantedRatio(): number {
    return Math.min(this.deviceRatio, QUALITY[this.settings.quality].pixelRatio);
  }

  private applySize(): void {
    this.gl.setPixelRatio(this.resolution.ratio(this.wantedRatio()));
    this.gl.setSize(this.width, this.height, false);
    this.sky.setPixelRatio(this.gl.getPixelRatio());
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.held.resize(this.camera.aspect);
  }

  // -------------------------------------------------------------- Mreže

  private view(x: number, z: number): void {
    this.scheduler.setView(toChunk(x), toChunk(z), this.settings.viewDistance);
  }

  private readonly onMesh = (task: MeshTask, result: MeshResult): void => {
    if (this.scheduler.finish(task, result.border)) (task.urgent ? this.urgent : this.ready).push({ task, result });
  };

  /** Predaje gotove mreže sceni uz ograničen broj po okviru; hitne idu zajedno, čim su sve gotove. */
  private applyResults(dt: number, limit: number): void {
    if (this.urgent.length > 0) {
      this.urgentAge += dt;
      if (this.urgentAge > HOLD_LIMIT || !this.scheduler.hasUrgent()) {
        for (const p of this.urgent) this.apply(p);
        this.urgent.length = 0;
        this.urgentAge = 0;
      }
    }
    const n = Math.min(limit, this.ready.length);
    for (let i = 0; i < n; i++) this.apply(this.ready[i]!);
    this.ready.splice(0, n);
  }

  private apply({ task, result }: Pending): void {
    if (this.scheduler.isCurrent(task)) this.chunks.put(task.cx, task.cz, task.version, result);
  }

  private dropMeshes(): void {
    this.ready.length = this.urgent.length = 0;
    this.urgentAge = 0;
    this.scheduler.clear();
    this.chunks.clear();
  }

  private buildMenu(): void {
    const island = new MenuIsland(), mesher = new ChunkMesher();
    for (const [cx, cz] of MENU_CHUNKS) this.menuChunks.put(cx, cz, 1, mesher.build(island.input(cx, cz)));
  }

  private readonly onLost = (e: Event): void => {
    e.preventDefault();
    this.lost = true;
    this.dropMeshes();
    this.menuChunks.clear();
  };

  private readonly onRestored = (): void => {
    this.lost = false;
    // Kopije vrhova u memoriji su oslobođene, pa se sve mreže izrađuju iznova iz svijeta.
    this.dropMeshes();
  };

  // -------------------------------------------------------------- Događaji

  private subscribe(bus: IEventBus): (() => void)[] {
    return [
      bus.on('chunk:loaded', () => this.scheduler.chunkLoaded()),
      bus.on('chunk:unloaded', ({ cx, cz }) => {
        this.scheduler.chunkUnloaded(cx, cz);
        this.chunks.remove(cx, cz);
      }),
      bus.on('block:changed', (e) => this.scheduler.blockChanged(e.x, e.y, e.z, e.prev, e.next)),
      bus.on('block:hit', (e) => this.debris(e, e.id, 5, 0.4)),
      bus.on('block:broken', (e) => this.debris(e, e.id, 22, 0.42)),
      bus.on('block:placed', (e) => this.debris(e, e.id, 8, 0.6)),
      bus.on('player:ate', ({ item }) => {
        const p = this.camera.position;
        this.puff(p.x - Math.sin(this.camera.rotation.y) * 0.5, p.y - 0.25, p.z - Math.cos(this.camera.rotation.y) * 0.5, itemDef(item).color, 10, 0.12, 0);
      }),
      bus.on('creature:hurt', (e) => this.puff(e.x, e.y + 0.5, e.z, CREATURE_DUST[e.kind], 10, 0.3, 0)),
      bus.on('creature:died', (e) => this.puff(e.x, e.y + 0.4, e.z, CREATURE_DUST[e.kind], 34, 0.45, 0.4)),
      bus.on('beacon:lit', (e) => this.ignite(e)),
    ];
  }

  private debris(at: Vec3, id: BlockId, count: number, spread: number): void {
    if (!this.world || id === B.AIR) return;
    const d = blockDef(id), x = at.x + 0.5, y = at.y + 0.5, z = at.z + 0.5;
    this.particles.emit({
      x, y, z, count, color: d.color, spread, speed: 1.5, lift: 2.1, gravity: 9, life: 0.55, size: 0.075,
      glow: d.light > 0 ? 0.7 : 0, light: this.brightest(x, y, z),
    });
  }

  private puff(x: number, y: number, z: number, color: string, count: number, spread: number, glow: number): void {
    this.particles.emit({ x, y, z, count, color, spread, speed: 1.1, lift: 1.2, gravity: 2.5, life: 0.7, size: 0.075, glow, light: this.chunks.lightAt(x, y, z) });
  }

  private splash(eye: Vec3): void {
    this.particles.emit({ x: eye.x, y: eye.y - 0.1, z: eye.z, count: 26, color: '#9fe0ee', spread: 0.5, speed: 1.8, lift: 2.6, gravity: 9, life: 0.6, size: 0.05, glow: 0.05, light: this.chunks.lightAt(eye.x, eye.y + 1, eye.z) });
  }

  /** Unutar punog bloka nema svjetla, pa krhotine uzimaju najsvjetliji susjedni zrak. */
  private brightest(x: number, y: number, z: number): number {
    let sky = 0, block = 0;
    for (const [dx, dy, dz] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]] as const) {
      const l = this.chunks.lightAt(x + dx, y + dy, z + dz);
      sky = Math.max(sky, l >> 4);
      block = Math.max(block, l & 15);
    }
    return (sky << 4) | block;
  }

  private ignite(at: Vec3): void {
    this.shared.uWave.value.set(at.x + 0.5, at.y + 0.5, at.z + 0.5, 0);
    this.waveAge = 0;
    const base = { x: at.x + 0.5, z: at.z + 0.5, gravity: -0.4, glow: 1, light: 0xff };
    this.particles.emit({ ...base, y: at.y + 1.2, count: 130, color: '#ffd27a', spread: 0.9, speed: 2.4, lift: 5, life: 2.1, size: 0.1 });
    this.particles.emit({ ...base, y: at.y + 0.5, count: 130, color: '#5ff0d2', spread: 1.6, speed: 6, lift: 1.3, life: 2.4, size: 0.1 });
  }

  private wave(dt: number): void {
    const { uWave, uWaveAmp } = this.shared;
    this.waveAge += dt;
    const r = this.waveAge * WAVE_SPEED;
    uWave.value.w = r;
    uWaveAmp.value = r > BEACON_RADIUS * 1.5 ? 0 : Math.min(1, 1.5 - r / BEACON_RADIUS) * 0.9;
  }
}

const CREATURE_DUST = { pahuljar: '#fdf6ec', mahovnjak: '#3fc9a6', munjoskok: '#ffe45c', maglenka: '#a79ddb' } as const;

export function createRenderer(canvas: HTMLCanvasElement, bus: IEventBus, textures: ITextureSource, settings: Settings): IRenderer {
  return new GameRenderer(canvas, bus, textures, settings);
}
