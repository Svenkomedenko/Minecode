import {
  Color, CustomToneMapping, DirectionalLight, FogExp2, Frustum, HemisphereLight, Matrix4, PCFShadowMap, PerspectiveCamera,
  Scene, ShaderChunk, Vector3, WebGLRenderer,
} from 'three';
import type { Conditions, IMountain, Quality, Settings, SkiPose, Vec3 } from '../shared/contracts';
import type { RaceData } from '../shared/mountain-types';
import { Environment, PRESETS } from './environment';
import { Gates } from './gates';
import { installToneMapping } from './glsl';
import { Impostors } from './impostor';
import { Kickers } from './kickers';
import { breathe, buildNoise, buildOldTracks, buildTerrainMaps, HALF, N3, ShadeMaps, type TerrainMaps } from './maps';
import { type ModelAsset, type ModelLibrary, windowGlow } from './models';
import { Particles, type SnowBurst } from './particles';
import { Post } from './post';
import { Props } from './props';
import { QualityController } from './quality';
import { Scatter, type ScatterKind } from './scatter';
import { Sky } from './sky';
import { Terrain } from './terrain';
import { Tracks } from './tracks';

export { loadModels, type ModelAsset, type ModelLibrary, type RiggedScene } from './models';
export type { SnowBurst } from './particles';

export interface RenderStats { drawCalls: number; triangles: number; fps: number; quality: Quality; pixelRatio: number }

export interface SceneRendererOptions {
  canvas: HTMLCanvasElement;
  mountain: IMountain;
  models: ModelLibrary;
  settings: Settings;
  conditions: Conditions;
}

export interface ISceneRenderer {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly renderer: WebGLRenderer;
  readonly stats: RenderStats;
  setConditions(c: Conditions, blendSeconds?: number): void;
  setQuality(q: Quality | 'auto'): void;
  resize(): void;
  /** Poziva se svaki okvir za svakog vidljivog skijaša. */
  addTrack(skierId: string, left: SkiPose, right: SkiPose, skid: number, carve: number, onSnow: boolean): void;
  emitSnow(e: SnowBurst): void;
  setRace(race: RaceData | null): void;
  setNextGate(index: number): void;
  hitGate(index: number): void;
  render(dt: number, focus: Vec3, speed: number): void;
  /** Izrađuje karte, mreže i programe; do tada `render` ne crta. */
  compile(): Promise<void>;
  dispose(): void;
}

/** Redoslijed odgovara polju `vrsta` u drvece.bin i stijene.bin. */
const TREES = ['spruceLargeA', 'spruceLargeB', 'spruceSlimA', 'spruceSlimB', 'spruceSmallA', 'spruceSmallB', 'larchA', 'larchB'] as const;
const ROCKS = ['rockSmall', 'rockMedium', 'rockLarge', 'rockHuge'] as const;

/** Udaljenost od koje stablo postaje slika. */
const IMPOSTOR_FROM = 118;

/** Ugrađeni materijali (skijaši, liftovi) dobivaju istu eksponencijalnu izmaglicu kao vlastiti shaderi. */
function installFog(): void {
  ShaderChunk.fog_fragment = ShaderChunk.fog_fragment.replace('1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth )', '1.0 - exp( - fogDensity * vFogDepth )');
}

/** Sve što nastaje tek u `compile`. */
interface World {
  maps: TerrainMaps; shade: ShadeMaps; terrain: Terrain; sky: Sky; trees: Scatter; rocks: Scatter; impostors: Impostors;
  props: Props; tracks: Tracks; particles: Particles; kickers: Kickers; textures: { dispose(): void }[];
}

class SceneRenderer implements ISceneRenderer {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(70, 1, 0.12, 22000);
  readonly renderer: WebGLRenderer;
  readonly stats: RenderStats = { drawCalls: 0, triangles: 0, fps: 60, quality: 'medium', pixelRatio: 1 };
  private readonly env: Environment;
  private readonly mountain: IMountain;
  private readonly sun = new DirectionalLight(0xffffff, 1);
  private readonly lamp = new DirectionalLight(0xffedcc, 0);
  private readonly hemi = new HemisphereLight(0xffffff, 0xffffff, 1);
  private readonly fog = new FogExp2(0xffffff, 0.0001);
  private readonly quality: QualityController;
  private readonly gates: Gates;
  private post: Post | null = null;
  private world: World | null = null;
  private building: Promise<void> | null = null;
  private disposed = false;
  private lit = 1;
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private readonly shadowCenter = new Vector3();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly color = new Color();

  constructor(private readonly o: SceneRendererOptions) {
    installToneMapping();
    installFog();
    this.mountain = o.mountain;
    this.env = new Environment(o.conditions);
    this.quality = new QualityController(o.settings.quality);
    this.renderer = new WebGLRenderer({ canvas: o.canvas, antialias: true, powerPreference: 'high-performance' });
    const r = this.renderer;
    r.toneMapping = CustomToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    r.info.autoReset = false;
    r.setClearColor(0x9fb8d6);
    this.scene.fog = this.fog;
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target, this.lamp, this.lamp.target, this.hemi);
    this.gates = new Gates(this.env, this.scene);
    this.env.set('uShadowMatrix', this.sun.shadow.matrix);
    this.applyQuality();
  }

  compile(): Promise<void> {
    this.building ??= this.build();
    return this.building;
  }

  private async build(): Promise<void> {
    const { env, scene, mountain } = this;
    const { models } = this.o;
    const trees = TREES.map((n) => models.get(n)).filter((a): a is ModelAsset => a !== null);
    if (trees.length !== TREES.length) throw new Error('Nedostaju modeli drveća (priroda.glb).');
    const maps = await buildTerrainMaps(mountain, trees.map((t) => t.height));
    await breathe();
    const noise = buildNoise();
    const old = buildOldTracks();
    await breathe();
    env.set('uHeightMap', maps.heightTex); env.set('uNormalMap', maps.normalTex); env.set('uMaskMap', maps.maskTex);
    env.set('uLateralMap', maps.lateralTex); env.set('uAuxMap', maps.auxTex); env.set('uNoise', noise); env.set('uOldTracks', old);
    const shade = new ShadeMaps(maps.ground, maps.canopy);
    env.set('uShadeA', shade.a); env.set('uShadeB', shade.b);
    const sky = new Sky(env, mountain);
    shade.retarget(env.now.sunDir); sky.retarget(env.now.sunDir);
    env.set('uShadeMix', 1);
    await breathe();
    const level = this.quality.level;
    const terrain = new Terrain(env, maps.heights, level.shader);
    scene.add(terrain.mesh, sky.far, sky.dome);

    const y = (x: number, z: number): number => mountain.terrainHeight(x, z);
    const treeKinds = trees.map((a): ScatterKind => ({
      lods: [{ geometry: a.hi ?? a.lods[0]!, far: 30 }, { geometry: a.lods[0]!, far: IMPOSTOR_FROM }],
      shadow: a.lods[1] ?? a.lods[0]!, soft: 1, sway: 1, capacity: 2200, height: a.height,
    }));
    const treeScatter = new Scatter(env, scene, treeKinds, this.items(mountain.raw.trees, y, 0));
    const impostors = new Impostors(this.renderer, env, trees, treeScatter.data, (i) => treeScatter.kind(i));
    scene.add(impostors.mesh);
    const rocks = ROCKS.map((n) => models.get(n)).filter((a): a is ModelAsset => a !== null);
    const rockKinds = rocks.map((a): ScatterKind => {
      const far = 160 + a.radius * 190;
      return {
        lods: [{ geometry: a.lods[0]!, far: 22 + a.radius * 14 }, { geometry: a.lods[1] ?? a.lods[0]!, far: 70 + a.radius * 45 }, { geometry: a.lods[2] ?? a.lods[0]!, far }],
        shadow: a.lods[1] ?? a.lods[0]!, soft: 0, sway: 0, capacity: 2500, height: a.height,
      };
    });
    const rockScatter = new Scatter(env, scene, rockKinds, rocks.length ? this.items(mountain.raw.rocks, y, 0.12) : []);
    await breathe();
    const props = new Props(env, scene, mountain, models);
    const tracks = new Tracks(env, level.shader);
    const particles = new Particles(env);
    const kickers = new Kickers(env, mountain, level.shader);
    scene.add(tracks.mesh, particles.spray, particles.flakes, kickers.mesh);
    this.world = { maps, shade, terrain, sky, trees: treeScatter, rocks: rockScatter, impostors, props, tracks, particles, kickers, textures: [noise, old] };
    if (this.disposed) { this.dispose(); return; }
    this.gates.settle(y);
    this.applyQuality();
    this.post?.begin();
    await this.renderer.compileAsync(scene, this.camera);
    this.renderer.setRenderTarget(null);
  }

  private items(raw: Float32Array, y: (x: number, z: number) => number, sink: number): number[][] {
    const out: number[][] = [];
    for (let i = 0; i < raw.length; i += 6) {
      const x = raw[i] as number, z = raw[i + 1] as number, s = raw[i + 3] as number, a = raw[i + 4] as number;
      out.push([x, y(x, z) - sink * s, z, s, Math.cos(a), Math.sin(a), raw[i + 5] as number, 0, (raw[i + 2] as number) | 0]);
    }
    return out;
  }

  setConditions(c: Conditions, blendSeconds = 0): void {
    const w = this.world;
    if (w) { w.shade.retarget(PRESETS[c].sunDir); w.sky.retarget(PRESETS[c].sunDir); }
    this.env.setConditions(c, blendSeconds);
  }

  setQuality(q: Quality | 'auto'): void { this.quality.set(q); this.applyQuality(); }

  private applyQuality(): void {
    const l = this.quality.level;
    const s = this.sun.shadow;
    if (s.mapSize.x !== l.shadowSize) s.mapSize.set(l.shadowSize, l.shadowSize);
    this.env.set('uShadowTexel', 1 / l.shadowSize);
    const c = s.camera;
    c.left = c.bottom = -l.shadowRadius; c.right = c.top = l.shadowRadius; c.near = 1; c.far = 420;
    c.updateProjectionMatrix();
    const w = this.world;
    if (w) {
      w.terrain.setQuality(l.shader, l.lodBase);
      w.tracks.setQuality(l.shader);
      w.trees.setScale(l.scatter); w.rocks.setScale(l.scatter); w.props.setScale(l.scatter);
      w.impostors.setNear(IMPOSTOR_FROM * l.scatter * 0.88, IMPOSTOR_FROM * l.scatter);
      w.particles.setQuality(l.name === 'low' ? 0 : l.name === 'medium' ? 1 : 2);
    }
    if (l.post && !this.post) this.post = new Post(this.renderer);
    if (!l.post && this.post) { this.post.dispose(); this.post = null; }
    this.stats.quality = l.name;
    this.resize();
  }

  resize(): void {
    const canvas = this.renderer.domElement;
    const w = Math.max(1, canvas.clientWidth || innerWidth), h = Math.max(1, canvas.clientHeight || innerHeight);
    const ratio = Math.min(devicePixelRatio || 1, this.quality.level.maxPixelRatio) * this.quality.scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post?.setSize(Math.floor(w * ratio), Math.floor(h * ratio));
    this.stats.pixelRatio = ratio;
  }

  addTrack(skierId: string, left: SkiPose, right: SkiPose, skid: number, carve: number, onSnow: boolean): void {
    this.world?.tracks.add(skierId, left, right, skid, carve, onSnow);
  }

  emitSnow(e: SnowBurst): void { this.world?.particles.emit(e); }

  setRace(race: RaceData | null): void {
    this.gates.set(race);
    if (race) this.gates.settle((x, z) => this.mountain.terrainHeight(x, z));
  }

  setNextGate(index: number): void { this.gates.highlight(index); }

  hitGate(index: number): void { this.gates.hit(index); }

  render(dt: number, focus: Vec3, speed: number): void {
    const w = this.world;
    if (!w) return;
    const { env, camera, renderer } = this;
    this.stats.fps += (1 / Math.max(dt, 1e-3) - this.stats.fps) * 0.06;
    if (this.quality.sample(dt)) this.applyQuality();
    env.update(dt);
    const p = env.now;
    renderer.toneMappingExposure = p.exposure;
    windowGlow.value = p.windows * 2.2;
    camera.updateMatrixWorld();
    env.set('uPixel', (2 * Math.tan((camera.fov * Math.PI) / 360)) / renderer.domElement.height);
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix);

    this.light(dt, focus);
    const shadows = p.sun.r + p.sun.g > 0.03;
    this.sun.castShadow = shadows;
    const map = this.sun.shadow.map?.depthTexture;
    env.set('uShadowOn', shadows && map ? 1 : 0);
    if (map) env.set('uShadowMap', map);

    const eye = camera.position;
    const center = shadows ? this.shadowCenter : null;
    const reach = this.quality.level.shadowRadius * 1.15 + 14;
    w.terrain.update(camera, this.frustum);
    w.trees.update(eye, this.frustum, center, reach);
    w.rocks.update(eye, this.frustum, center, reach);
    w.props.update(eye, this.frustum, center, reach);
    w.props.setNight(p.flood);
    w.particles.update(dt, eye);
    w.tracks.endFrame();
    this.gates.update(dt);

    renderer.info.reset();
    if (this.post) {
      this.post.begin();
      renderer.render(this.scene, camera);
      this.post.end(Math.min(1, Math.max(0, (speed - 12) / 22)));
    } else {
      renderer.render(this.scene, camera);
    }
    this.stats.drawCalls = renderer.info.render.calls;
    this.stats.triangles = renderer.info.render.triangles;
  }

  /** Svjetla scene za skijaše i liftove te smještaj karte sjena ispred kamere. */
  private light(dt: number, focus: Vec3): void {
    const w = this.world;
    if (!w) return;
    const p = this.env.now;
    const { camera } = this;
    const r = this.quality.level.shadowRadius;
    camera.getWorldDirection(this.forward);
    this.forward.y = 0;
    if (this.forward.lengthSq() < 1e-4) this.forward.set(0, 0, 1);
    this.forward.normalize();
    const c = this.shadowCenter;
    const near = Math.hypot(focus.x - camera.position.x, focus.z - camera.position.z) < r;
    c.set(near ? focus.x : camera.position.x, 0, near ? focus.z : camera.position.z).addScaledVector(this.forward, r * 0.62);
    c.y = this.mountain.terrainHeight(c.x, c.z);
    // Središte se pomiče u cijelim tekselima karte, inače rubovi sjena titraju pri vožnji.
    this.right.set(p.sunDir.z, 0, -p.sunDir.x).normalize();
    this.up.crossVectors(p.sunDir, this.right).normalize();
    const texel = (2 * r) / this.quality.level.shadowSize;
    const a = c.dot(this.right), b = c.dot(this.up);
    c.addScaledVector(this.right, Math.round(a / texel) * texel - a).addScaledVector(this.up, Math.round(b / texel) * texel - b);
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(p.sunDir, 220);

    const gi = Math.max(0, Math.min(N3 - 1, Math.round((focus.x + HALF) / 3))), gj = Math.max(0, Math.min(N3 - 1, Math.round((focus.z + HALF) / 3)));
    const k = gj * N3 + gi;
    const s = Math.max(0, Math.min(1, ((w.shade.rel[k] as number) - (focus.y - (w.maps.ground[k] as number)) + 1) / 2.5));
    this.lit += (1 - s - this.lit) * (1 - Math.exp(-6 * dt));
    this.sun.color.copy(p.sun);
    this.sun.intensity = Math.PI * this.lit;
    this.hemi.color.copy(p.ambientSky);
    this.hemi.groundColor.copy(p.ambientGround);
    this.hemi.intensity = Math.PI;
    const f = w.maps.flood;
    const e = (f[k * 3] as number) * p.flood;
    this.lamp.intensity = Math.PI * e * 1.5;
    this.lamp.target.position.set(focus.x, focus.y, focus.z);
    this.lamp.position.set(focus.x + (f[k * 3 + 1] as number) * 14, focus.y + 6, focus.z + (f[k * 3 + 2] as number) * 14);

    const y = Math.max(camera.position.y - p.fog.z, -40);
    this.fog.density = p.fog.x + p.fog.y * Math.exp(-y / p.fog.w);
    camera.getWorldDirection(this.up);
    const g = Math.max(0, this.up.dot(p.sunDir));
    this.fog.color.copy(p.horizon).add(this.color.copy(p.glow).multiplyScalar(g ** p.glowPower * 0.9 + 0.2 * g ** 1.5));
  }

  dispose(): void {
    this.disposed = true;
    const w = this.world;
    this.world = null;
    if (w) {
      for (const d of [w.maps, w.shade, w.terrain, w.sky, w.trees, w.rocks, w.impostors, w.props, w.tracks, w.particles, w.kickers, ...w.textures]) d.dispose();
    }
    this.gates.dispose();
    this.post?.dispose();
    this.sun.shadow.dispose();
    this.env.dispose();
    this.renderer.dispose();
  }
}

export function createSceneRenderer(o: SceneRendererOptions): ISceneRenderer { return new SceneRenderer(o); }
