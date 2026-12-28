import {
  Bone, BufferGeometry, Color, Matrix4, type Material, MeshLambertMaterial, type Object3D, Group, Skeleton, SkinnedMesh, Sphere, Vector3,
} from 'three';
import type { LiftRide, SkierState } from '../shared/contracts';
import { BONE_COUNT, BONES } from './kostur';
import { SkierPose } from './pose';

/** Ono što modul treba od učitanih modela; `ModelLibrary` iz prikaza to zadovoljava. */
export interface ActorModels { scene(file: string): { readonly root: Object3D } | null }

export interface SuitColors { jacket: number; accent: number; trousers: number; helmet: number }
export interface SkierActorOptions extends SuitColors { lod: number; ghost?: boolean }

export interface SkierActor {
  readonly object: Object3D;
  update(dt: number, s: SkierState, view?: 'first' | 'third'): void;
  setRide(ride: LiftRide | null): void;
  dispose(): void;
}

export const LODS = 3;
const LOCAL_BOUNDS = new Sphere(new Vector3(0, 0.9, 0), 2.6);
const INVERSES = BONES.map((b) => new Matrix4().makeTranslation(-b[1], -b[2], -b[3]));
/** Kosti čiji se dijelovi vide iz vlastitih očiju; trup i glava bili bi u samoj kameri. */
const OWN_VIEW = new Set(['foreArmL', 'handL', 'poleL', 'foreArmR', 'handR', 'poleR', 'shinL', 'footL', 'skiL', 'shinR', 'footR', 'skiR'].map((n) => BONES.findIndex((b) => b[0] === n)));

/** Boje odijela po područjima zapisanima u alfi vrha: 1 vlastita, 0,8 jakna, 0,6 naglasak, 0,4 hlače, 0,2 kaciga. */
function suitMaterial(c: SuitColors, ghost: boolean): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ vertexColors: true, transparent: ghost, opacity: ghost ? 0.34 : 1, depthWrite: !ghost });
  const suit = { value: [new Color(1, 1, 1), new Color(c.jacket), new Color(c.accent), new Color(c.trousers), new Color(c.helmet)] };
  m.onBeforeCompile = (s) => {
    s.uniforms.uSuit = suit;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSuit[5];')
      .replace('#include <color_fragment>', /* glsl */`
  diffuseColor.rgb *= vColor.rgb * uSuit[ int( ( 1.0 - vColor.a ) * 5.0 + 0.5 ) ];`);
  };
  m.customProgramCacheKey = () => 'skijas-odijelo';
  return m;
}

/** Trokuti kojima sva tri vrha nose vidljive kosti; dijeli spremnike s izvornom mrežom. */
function ownViewGeometry(g: BufferGeometry): BufferGeometry {
  const joints = g.getAttribute('skinIndex'); const weights = g.getAttribute('skinWeight'); const index = g.getIndex();
  const out = new BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a);
  if (!index) return out;
  const seen = (v: number): boolean => {
    let w = 0;
    for (let k = 0; k < 4; k++) if (OWN_VIEW.has(joints.getComponent(v, k))) w += weights.getComponent(v, k);
    return w > 0.55;
  };
  const keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i); const b = index.getX(i + 1); const c = index.getX(i + 2);
    if (seen(a) && seen(b) && seen(c)) keep.push(a, b, c);
  }
  out.setIndex(keep);
  return out;
}

export class SkierFigure implements SkierActor {
  readonly object = new Group();
  private readonly pose: SkierPose;
  private readonly bones: Bone[] = [];
  private readonly skeleton: Skeleton;
  private readonly meshes: (SkinnedMesh | null)[] = [];
  private readonly material: MeshLambertMaterial;
  private own: SkinnedMesh | null = null;
  private shadow: MeshLambertMaterial | null = null;
  private ride: LiftRide | null = null;
  private readonly look: { first: boolean; ride: LiftRide | null } = { first: false, ride: null };
  private lod: number;

  constructor(models: ActorModels, private readonly o: SkierActorOptions, seed = 0, lods: readonly number[] = [o.lod]) {
    this.pose = new SkierPose(seed);
    this.lod = o.lod;
    this.material = suitMaterial(o, o.ghost ?? false);
    for (const b of BONES) {
      const node = new Bone();
      node.name = b[0];
      node.position.set(b[1], b[2], b[3]);
      this.bones.push(node);
    }
    // Kosti su ravno pod korijenom jer položaj svake već dolazi u sustavu skijaša.
    this.object.add(...this.bones);
    this.object.name = 'skier';
    this.skeleton = new Skeleton(this.bones, INVERSES);
    const root = models.scene('skijas')?.root;
    for (let i = 0; i < LODS; i++) {
      const src = lods.includes(i) ? root?.getObjectByName(`skier_lod${i}`) : undefined;
      this.meshes.push(src instanceof SkinnedMesh && src.geometry instanceof BufferGeometry ? this.mesh(src.geometry, this.material) : null);
    }
    this.setLod(o.lod);
  }

  private mesh(geometry: BufferGeometry, material: Material): SkinnedMesh {
    const m = new SkinnedMesh(geometry, material);
    m.bind(this.skeleton, new Matrix4());
    m.boundingSphere = LOCAL_BOUNDS;
    m.castShadow = !this.o.ghost;
    m.receiveShadow = !this.o.ghost;
    this.object.add(m);
    return m;
  }

  setLod(lod: number): void {
    this.lod = lod;
    this.meshes.forEach((m, i) => { if (m) m.visible = i === lod; });
  }

  setRide(ride: LiftRide | null): void { this.ride = ride; }

  update(dt: number, s: SkierState, view: 'first' | 'third' = 'third'): void {
    this.setView(view === 'first');
    this.look.first = view === 'first'; this.look.ride = this.ride;
    this.pose.update(dt, s, this.look);
    const p = this.pose.bones;
    for (let i = 0; i < BONE_COUNT; i++) {
      const b = this.bones[i]; const j = i * 7;
      if (!b) continue;
      b.position.set(p[j] ?? 0, p[j + 1] ?? 0, p[j + 2] ?? 0);
      b.quaternion.set(p[j + 3] ?? 0, p[j + 4] ?? 0, p[j + 5] ?? 0, p[j + 6] ?? 1);
    }
    this.place(this.pose.root.x, this.pose.root.y, this.pose.root.z, this.pose.heading);
  }

  /** Samo pomak korijena, za okvire u kojima se položaj tijela ne računa. */
  place(x: number, y: number, z: number, heading: number): void {
    this.object.position.set(x, y, z);
    this.object.rotation.y = heading;
  }

  private setView(first: boolean): void {
    if (first && !this.own) {
      const full = this.meshes[this.lod];
      if (!full) return;
      this.own = this.mesh(ownViewGeometry(full.geometry), this.material);
      this.own.castShadow = false;
      // Cijelo tijelo ostaje samo u sjeni: igrač na snijegu vidi vlastitu sjenu, a ne unutrašnjost jakne.
      this.shadow = new MeshLambertMaterial({ colorWrite: false, depthWrite: false });
    }
    if (!this.own || this.own.visible === first && this.meshes[this.lod]?.material === (first ? this.shadow : this.material)) return;
    this.own.visible = first;
    const full = this.meshes[this.lod];
    if (full) full.material = first && this.shadow ? this.shadow : this.material;
  }

  dispose(): void {
    this.object.removeFromParent();
    // Mreže pripadaju zajedničkim modelima; ovdje se oslobađa samo ono što je stvoreno za ovog skijaša.
    this.own?.geometry.setIndex(null);
    this.material.dispose();
    this.shadow?.dispose();
    this.skeleton.dispose();
  }
}

