import { type AnimationClip, BufferGeometry, Color, type Group, type IUniform, Material, Mesh, MeshLambertMaterial } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** Jedan model: razine detalja s već ugrađenom transformacijom čvora, ishodište na tlu. */
export interface ModelAsset {
  readonly name: string;
  readonly lods: readonly BufferGeometry[];
  /** Najdetaljnija inačica za neposrednu blizinu, ako postoji. */
  readonly hi: BufferGeometry | null;
  readonly height: number;
  readonly radius: number;
}

export interface ModelLibrary {
  get(name: string): ModelAsset | null;
  /** Netaknuta scena datoteke s kosturom (`skijas`, `prvo-lice`); prije uporabe klonirati. */
  scene(file: string): RiggedScene | null;
  readonly names: readonly string[];
  /** Zajednički materijal za boje po vrhu; ne oslobađati. */
  readonly material: Material;
  /** Kao `material`, ali vrhovi boje (1,0,1) dobivaju `color`. Vlasnik ga sam oslobađa. */
  createMaterial(opts?: { color?: number; ghost?: boolean }): Material;
  dispose(): void;
}

export interface RiggedScene { readonly root: Group; readonly animations: readonly AnimationClip[] }

const STATIC = ['priroda', 'zgrade', 'liftovi', 'oprema'] as const;
const RIGGED = ['skijas', 'prvo-lice'] as const;
const FILES: readonly string[] = [...STATIC, ...RIGGED];

/** Jačina svjetla u prozorima i žaruljama; prikaz je mijenja s uvjetima. */
export const windowGlow: IUniform<number> = { value: 0 };

function vertexColorMaterial(color: number, ghost: boolean): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ vertexColors: true, transparent: ghost, opacity: ghost ? 0.38 : 1, depthWrite: !ghost });
  const tag: IUniform<Color> = { value: new Color(color) };
  m.onBeforeCompile = (s) => {
    s.uniforms.uTag = tag;
    s.uniforms.uWindowGlow = windowGlow;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTag;\nuniform float uWindowGlow;')
      .replace('#include <color_fragment>', /* glsl */`
#if defined( USE_COLOR_ALPHA )
  float isTag = step( 0.98, vColor.r ) * step( vColor.g, 0.02 ) * step( 0.98, vColor.b );
  diffuseColor.rgb *= mix( vColor.rgb, uTag, isTag );
  totalEmissiveRadiance += vColor.rgb * ( 1.0 - vColor.a ) * uWindowGlow;
#elif defined( USE_COLOR )
  diffuseColor.rgb *= vColor.rgb;
#endif`);
  };
  m.customProgramCacheKey = () => 'boje-po-vrhu';
  return m;
}

class Library implements ModelLibrary {
  readonly material = vertexColorMaterial(0xffffff, false);
  constructor(private readonly assets: Map<string, ModelAsset>, private readonly rigged: Map<string, RiggedScene>) {}
  get names(): readonly string[] { return [...this.assets.keys()]; }
  get(name: string): ModelAsset | null { return this.assets.get(name) ?? null; }
  scene(file: string): RiggedScene | null { return this.rigged.get(file) ?? null; }
  createMaterial(opts: { color?: number; ghost?: boolean } = {}): Material {
    return vertexColorMaterial(opts.color ?? 0xffffff, opts.ghost ?? false);
  }
  dispose(): void {
    this.material.dispose();
    for (const a of this.assets.values()) { a.hi?.dispose(); for (const g of a.lods) g.dispose(); }
    for (const r of this.rigged.values()) {
      r.root.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        (o.geometry as BufferGeometry).dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m instanceof Material) m.dispose();
      });
    }
    this.assets.clear();
    this.rigged.clear();
  }
}

/** Izgradnja modele isporučuje sažete (`.glbz`), a razvojni poslužitelj izvorne. */
async function fetchModel(url: string): Promise<ArrayBuffer> {
  const packed = import.meta.env.PROD;
  const r = await fetch(packed ? `${url}z` : url);
  if (!r.ok || !r.body) throw new Error(`${url}: ${r.status}`);
  return packed ? new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : r.arrayBuffer();
}

export async function loadModels(baseUrl: string, onProgress?: (p: number) => void): Promise<ModelLibrary> {
  const loader = new GLTFLoader();
  const parts = new Map<string, { lods: Map<number, BufferGeometry>; hi: BufferGeometry | null }>();
  const rigged = new Map<string, RiggedScene>();
  let done = 0;
  await Promise.all(FILES.map(async (file) => {
    try {
      const gltf = await loader.parseAsync(await fetchModel(`${baseUrl.replace(/\/$/, '')}/${file}.glb`), '');
      if ((RIGGED as readonly string[]).includes(file)) {
        rigged.set(file, { root: gltf.scene, animations: gltf.animations });
        return;
      }
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        if (!(o instanceof Mesh) || !(o.geometry instanceof BufferGeometry)) return;
        // Mreža s jednim čvorom nosi ime čvora; loader kod više primitiva ime čvora ostavlja na roditelju.
        const label = o.name || o.parent?.name || '';
        const match = /^(.*?)(?:_(hi|lod(\d)))?$/.exec(label);
        const name = match?.[1];
        if (!name) return;
        const g = o.geometry;
        g.applyMatrix4(o.matrixWorld);
        const entry = parts.get(name) ?? { lods: new Map<number, BufferGeometry>(), hi: null };
        if (match[2] === 'hi') entry.hi = g; else entry.lods.set(Number(match[3] ?? 0), g);
        parts.set(name, entry);
        if (o.material instanceof Material) o.material.dispose();
      });
    } catch (e) {
      // Igra je upotrebljiva i bez pojedine skupine modela, pa se učitavanje ne prekida.
      console.warn(`Modeli ${file}.glb nisu učitani.`, e);
    } finally {
      onProgress?.(++done / FILES.length);
    }
  }));
  const assets = new Map<string, ModelAsset>();
  for (const [name, p] of parts) {
    const lods = [...p.lods.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
    const first = lods[0] ?? p.hi;
    if (!first) continue;
    first.computeBoundingBox();
    const b = first.boundingBox;
    if (!b) continue;
    assets.set(name, {
      name, lods: lods.length ? lods : [first], hi: p.hi, height: b.max.y,
      radius: Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z),
    });
  }
  return new Library(assets, rigged);
}
