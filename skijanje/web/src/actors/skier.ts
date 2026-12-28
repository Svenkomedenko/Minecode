import {
  Bone, BufferGeometry, Color, Matrix4, type Material, Mesh, MeshLambertMaterial, type Object3D, Group, Skeleton, SkinnedMesh, Sphere, Vector3,
} from 'three';
import type { LiftRide, SkierState } from '../shared/contracts';
import { ARM_X, ARM_Y, BONE_COUNT, BONES, FOREARM, HAND } from './kostur';
import { SkierPose } from './pose';
import { fromAxes, quat, v3 } from './vektor';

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
/** Početak rukava iza osi drške u modelu rukavice (m) i njegovo produženje. */
const CUFF_Z = 0.12; const SLEEVE_STRETCH = 2.3;
const LOCAL_BOUNDS = new Sphere(new Vector3(0, 0.9, 0), 2.6);
const INVERSES = BONES.map((b) => new Matrix4().makeTranslation(-b[1], -b[2], -b[3]));
/** Kosti koje se iz vlastitih očiju vide s tijela; trup i glava bili bi u samoj kameri, a šake dolaze iz finijeg modela. */
const OWN_VIEW = new Set(['shinL', 'footL', 'skiL', 'shinR', 'footR', 'skiR'].map((n) => BONES.findIndex((b) => b[0] === n)));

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

/** Podskup trokuta čiji vrhovi prolaze `seen`; dijeli spremnike s izvornom mrežom. */
function subset(g: BufferGeometry, seen: (v: number) => boolean): BufferGeometry {
  const index = g.getIndex();
  const out = new BufferGeometry();
  out.userData.subset = true;
  for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a);
  const keep: number[] = [];
  for (let i = 0; index && i < index.count; i += 3) {
    const a = index.getX(i); const b = index.getX(i + 1); const c = index.getX(i + 2);
    if (seen(a) && seen(b) && seen(c)) keep.push(a, b, c);
  }
  out.setIndex(keep);
  return out;
}

/** Oslobađa samo vlastiti indeks: zajednički spremnici moraju preživjeti jer ih crtaju i drugi. */
function release(g: BufferGeometry): void {
  for (const name of Object.keys(g.attributes)) g.deleteAttribute(name);
  g.dispose();
}

function ownViewGeometry(g: BufferGeometry): BufferGeometry {
  const joints = g.getAttribute('skinIndex'); const weights = g.getAttribute('skinWeight');
  return subset(g, (v) => {
    let w = 0;
    for (let k = 0; k < 4; k++) if (OWN_VIEW.has(joints.getComponent(v, k))) w += weights.getComponent(v, k);
    return w > 0.6;
  });
}

export class SkierFigure implements SkierActor {
  readonly object = new Group();
  private readonly pose: SkierPose;
  private readonly bones: Bone[] = [];
  private readonly skeleton: Skeleton;
  private readonly meshes: (SkinnedMesh | null)[] = [];
  private readonly material: MeshLambertMaterial;
  private readonly hands: Mesh[] = [];
  private own: SkinnedMesh | null = null;
  private shadow: MeshLambertMaterial | null = null;
  private ride: LiftRide | null = null;
  private readonly look: { first: boolean; ride: LiftRide | null } = { first: false, ride: null };
  private lod: number;

  constructor(private readonly models: ActorModels, private readonly o: SkierActorOptions, seed = 0, lods: readonly number[] = [o.lod]) {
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
      this.addHands();
      // Cijelo tijelo ostaje samo u sjeni: igrač na snijegu vidi vlastitu sjenu, a ne unutrašnjost jakne.
      this.shadow = new MeshLambertMaterial({ colorWrite: false, depthWrite: false });
    }
    for (const h of this.hands) h.visible = first;
    if (!this.own || this.own.visible === first && this.meshes[this.lod]?.material === (first ? this.shadow : this.material)) return;
    this.own.visible = first;
    const full = this.meshes[this.lod];
    if (full) full.material = first && this.shadow ? this.shadow : this.material;
  }

  /** Rukavice i štapovi izbliza vise na istim kostima kao grubi; rukav slijedi podlakticu. */
  private addHands(): void {
    const root = this.models.scene('prvo-lice')?.root;
    const find = (name: string): BufferGeometry | null => {
      const o = root?.getObjectByName(name);
      return o instanceof Mesh && o.geometry instanceof BufferGeometry ? o.geometry : null;
    };
    const pole = find('poleFine');
    for (const [side, k] of [['L', -1], ['R', 1]] as const) {
      const turn = fromAxes(quat(), v3(0, 0, -1), v3(-ARM_X * k, ARM_Y, 0));
      const add = (g: BufferGeometry, to: string, along: number, stretch = 1): void => {
        const m = new Mesh(g, this.material);
        m.quaternion.set(turn.x, turn.y, turn.z, turn.w);
        m.scale.z = stretch;
        m.position.set(ARM_X * k * along, -ARM_Y * along, 0);
        this.bones[BONES.findIndex((b) => b[0] === to)]?.add(m);
        this.hands.push(m);
      };
      if (pole) add(pole, `pole${side}`, 0);
      const glove = find(`glove${side}`);
      if (!glove) continue;
      // Rukav je jedini dio rukavice u boji jakne.
      const color = glove.getAttribute('color');
      const sleeve = (v: number): boolean => Math.abs(color.getW(v) - 0.8) < 0.05;
      add(subset(glove, (v) => !sleeve(v)), `hand${side}`, HAND);
      // Rukav se od zapešća produžuje ravno unatrag, pa otvoreni kraj ostaje iza ruba slike.
      add(subset(glove, sleeve), `foreArm${side}`, FOREARM + HAND + CUFF_Z * (SLEEVE_STRETCH - 1), SLEEVE_STRETCH);
    }
  }

  dispose(): void {
    this.object.removeFromParent();
    // Mreže pripadaju zajedničkim modelima; ovdje se oslobađa samo ono što je stvoreno za ovog skijaša.
    if (this.own) release(this.own.geometry);
    // Štap je cijela zajednička mreža, a rukavice i rukavi podskupovi.
    for (const h of this.hands) if (h.geometry.userData.subset === true) release(h.geometry);
    this.material.dispose();
    this.shadow?.dispose();
    this.skeleton.dispose();
  }
}

