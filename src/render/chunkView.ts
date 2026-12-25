import {
  Box3, BufferAttribute, BufferGeometry, Frustum, Mesh, Sphere, Uint32BufferAttribute, Vector3, type Object3D,
} from 'three';
import { CHUNK_AREA, CHUNK_HEIGHT, CHUNK_SIZE, toChunk, toLocal } from '../shared';
import type { BlockMaterials } from './blockMaterials';
import { WORDS_PER_QUAD, type MeshResult } from './mesh/mesher';
import { cellKey } from './mesh/scheduler';

/** Najveći broj ploha po chunku: sve ćelije ispunjene biljkama od četiri plohe. */
const MAX_QUADS = CHUNK_AREA * CHUNK_HEIGHT * 4;
const EMPTY = new Uint32Array(0);

/** Isti raspored indeksa vrijedi za svaku mrežu, pa postoji samo jednom u memoriji. */
export function quadIndex(): BufferAttribute {
  const a = new Uint32Array(MAX_QUADS * 6);
  for (let q = 0, i = 0, v = 0; q < MAX_QUADS; q++, v += 4) {
    a[i++] = v; a[i++] = v + 1; a[i++] = v + 2;
    a[i++] = v; a[i++] = v + 2; a[i++] = v + 3;
  }
  return new BufferAttribute(a, 1);
}

interface Entry {
  cx: number;
  cz: number;
  version: number;
  solid: Mesh | null;
  liquid: Mesh | null;
  box: Box3;
  light: Uint8Array | null;
  /** Još nije crtan: prikazuje se bez provjere vidnog polja da odmah ode na GPU. */
  fresh: boolean;
}

/** Geometrija iz zbijenih vrhova; kopija u memoriji oslobađa se čim stigne na GPU. */
export function packedGeometry(data: Uint32Array, index: BufferAttribute): BufferGeometry {
  const g = new BufferGeometry();
  const attribute = new Uint32BufferAttribute(data, 2);
  attribute.onUpload(() => {
    attribute.array = EMPTY;
  });
  g.setAttribute('aData', attribute);
  g.setIndex(index);
  g.setDrawRange(0, (data.length / WORDS_PER_QUAD) * 6);
  return g;
}

/** Mreže chunkova u sceni: zamjena bez treptaja, uska provjera vidnog polja i očitanje svjetla. */
export class ChunkView {
  private readonly entries = new Map<number, Entry>();
  private readonly toCenter = new Vector3();

  constructor(private readonly root: Object3D, private readonly materials: BlockMaterials, readonly index: BufferAttribute = quadIndex()) {}

  get count(): number {
    return this.entries.size;
  }

  has(cx: number, cz: number): boolean {
    return this.entries.has(cellKey(cx, cz));
  }

  /** Zamjenjuje mrežu; rezultat stariji od prikazanog se odbacuje. */
  put(cx: number, cz: number, version: number, r: MeshResult): void {
    if ((this.entries.get(cellKey(cx, cz))?.version ?? 0) > version) return;
    this.remove(cx, cz);
    const box = new Box3(
      new Vector3(cx * CHUNK_SIZE, r.minY, cz * CHUNK_SIZE),
      new Vector3((cx + 1) * CHUNK_SIZE, r.maxY, (cz + 1) * CHUNK_SIZE),
    );
    const entry: Entry = { cx, cz, version, solid: null, liquid: null, box, light: r.light, fresh: true };
    if (r.solid.length > 0) entry.solid = this.solidMesh(r, cx, cz);
    if (r.liquid.length > 0) {
      entry.liquid = this.mesh(packedGeometry(r.liquid, this.index), cx, cz, r);
      entry.liquid.material = this.materials.water;
    }
    this.entries.set(cellKey(cx, cz), entry);
  }

  remove(cx: number, cz: number): void {
    const k = cellKey(cx, cz), e = this.entries.get(k);
    if (!e) return;
    this.entries.delete(k);
    this.release(e.solid);
    this.release(e.liquid);
  }

  clear(): void {
    for (const e of [...this.entries.values()]) this.remove(e.cx, e.cz);
  }

  /** Određuje vidljivost po chunku. */
  cull(frustum: Frustum, eye: Vector3, maxDistance: number): void {
    const { toCenter } = this;
    for (const e of this.entries.values()) {
      if (!e.solid && !e.liquid) continue;
      toCenter.set((e.cx + 0.5) * CHUNK_SIZE - eye.x, 0, (e.cz + 0.5) * CHUNK_SIZE - eye.z);
      const visible = e.fresh || (toCenter.length() < maxDistance + CHUNK_SIZE && frustum.intersectsBox(e.box));
      e.fresh = false;
      if (e.solid) e.solid.visible = visible;
      if (e.liquid) e.liquid.visible = visible;
    }
  }

  /** Bez provjere, za malu scenu izbornika. */
  showAll(): void {
    for (const e of this.entries.values()) {
      if (e.solid) e.solid.visible = true;
      if (e.liquid) e.liquid.visible = true;
    }
  }

  /** Svjetlo u bloku kao nebo << 4 | blokovi; bez mreže pretpostavlja otvoreno nebo. */
  lightAt(x: number, y: number, z: number): number {
    const by = Math.floor(y);
    if (by >= CHUNK_HEIGHT) return 0xf0;
    const e = this.entries.get(cellKey(toChunk(x), toChunk(z)));
    if (!e?.light) return 0xf0;
    return e.light[toLocal(Math.floor(x)) + toLocal(Math.floor(z)) * CHUNK_SIZE + Math.max(0, by) * CHUNK_AREA]!;
  }

  private solidMesh(r: MeshResult, cx: number, cz: number): Mesh {
    const g = packedGeometry(r.solid, this.index);
    const total = r.solid.length / WORDS_PER_QUAD;
    const m = this.mesh(g, cx, cz, r);
    const { opaque, cutout } = this.materials;
    // Pune plohe crtaju se bez discard, inače mobilni GPU gubi rano odbacivanje skrivenih piksela.
    if (r.opaqueQuads === 0) m.material = cutout;
    else if (r.opaqueQuads === total) m.material = opaque;
    else {
      g.addGroup(0, r.opaqueQuads * 6, 0);
      g.addGroup(r.opaqueQuads * 6, (total - r.opaqueQuads) * 6, 1);
      m.material = [opaque, cutout];
    }
    return m;
  }

  private mesh(g: BufferGeometry, cx: number, cz: number, r: MeshResult): Mesh {
    const half = (r.maxY - r.minY) / 2;
    g.boundingSphere = new Sphere(new Vector3(CHUNK_SIZE / 2, r.minY + half, CHUNK_SIZE / 2), Math.hypot(half, CHUNK_SIZE * 0.71));
    const m = new Mesh(g);
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.matrixWorldAutoUpdate = false;
    m.matrix.makeTranslation(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
    m.matrixWorld.copy(m.matrix);
    this.root.add(m);
    return m;
  }

  private release(m: Mesh | null): void {
    if (!m) return;
    this.root.remove(m);
    // dispose() bi obrisao i zajednički indeks koji koriste ostale mreže.
    m.geometry.setIndex(null);
    m.geometry.dispose();
  }
}
