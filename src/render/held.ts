import { Group, Mesh, PerspectiveCamera, Scene, Vector3, type BufferAttribute, type BufferGeometry, type IUniform } from 'three';
import { B, itemDef, type ItemId } from '../shared';
import { HAND_LIGHT_DIR, type BlockMaterials } from './blockMaterials';
import { blockGeometry, handGeometry, itemGeometry } from './heldModels';
import { ModelMaterial } from './modelMaterial';
import type { SharedUniforms } from './uniforms';

/** Ruka u zasebnoj sceni preko svijeta, pa predmet ne prodire u zidove. */
export class HeldView {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(52, 1, 0.02, 6);
  private readonly arm = new Group();
  private readonly grip = new Group();
  private readonly material: ModelMaterial;
  private readonly hand: Mesh<BufferGeometry, ModelMaterial>;
  private readonly cache = new Map<ItemId, Mesh>();
  private shown: ItemId | null = null;
  private current: Mesh | null = null;
  /** 0 = spuštena, 1 = podignuta; pri promjeni predmeta ruka se nakratko spusti. */
  private raise = 0;
  private stride = 0;
  private pace = 0;

  constructor(shared: SharedUniforms, private readonly blocks: BlockMaterials, private readonly index: BufferAttribute) {
    const light: IUniform<Vector3> = { value: HAND_LIGHT_DIR };
    this.material = new ModelMaterial(shared, { held: true }, { uLightDir: light });
    this.hand = new Mesh(handGeometry(), this.material);
    this.hand.frustumCulled = false;
    this.arm.scale.setScalar(0.66);
    this.arm.add(this.hand, this.grip);
    this.scene.add(this.arm);
    // Blok odmah u ruci, da se i njegov sjenčar prevede pri pokretanju; prvi okvir ga zamjenjuje.
    this.swap(B.LANTERN);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  setLight(packed: number, dt: number): void {
    const k = Math.min(1, dt * 6), l = this.material.state.light;
    l.x += ((packed >> 4) - l.x) * k;
    l.y += ((packed & 15) - l.y) * k;
    this.blocks.itemLight.value.copy(l);
  }

  update(dt: number, item: ItemId | null, swing: number, speed: number, bob: boolean): void {
    if (item !== this.shown) {
      this.raise -= dt * 7;
      if (this.raise <= 0) {
        this.raise = 0;
        this.swap(item);
      }
    } else this.raise = Math.min(1, this.raise + dt * 5);

    this.pace += (Math.min(1, speed / 5) - this.pace) * Math.min(1, dt * 8);
    this.stride += speed * dt;
    const sway = bob ? this.pace : 0;
    const s = Math.sin(this.stride * 2.1), c = Math.abs(Math.cos(this.stride * 2.1));
    const ease = 1 - (1 - this.raise) ** 2;
    // Zamah: brz izboj naprijed i dolje, zatim mirniji povratak.
    const hit = Math.sin(Math.sqrt(swing) * Math.PI), dip = Math.sin(swing * Math.PI);
    const side = Math.min(0.56, 0.2 + this.camera.aspect * 0.19);
    this.arm.position.set(side + s * 0.018 * sway - hit * 0.2, -0.36 - c * 0.022 * sway - (1 - ease) * 0.5 + hit * 0.1 - dip * 0.06, -0.78 - hit * 0.2);
    this.arm.rotation.set(0.22 - hit * 0.85, 0.3 + hit * 0.35, s * 0.02 * sway + hit * 0.12);
  }

  dispose(): void {
    for (const m of this.cache.values()) {
      m.geometry.setIndex(null);
      m.geometry.dispose();
    }
    this.cache.clear();
    this.hand.geometry.dispose();
    this.material.dispose();
  }

  private swap(item: ItemId | null): void {
    if (this.current) this.grip.remove(this.current);
    this.current = item === null ? null : this.meshOf(item);
    if (this.current) this.grip.add(this.current);
    this.shown = item;
  }

  private meshOf(item: ItemId): Mesh {
    const known = this.cache.get(item);
    if (known) return known;
    const d = itemDef(item);
    let m: Mesh;
    if (d.block !== undefined) {
      m = new Mesh(blockGeometry(d.block, this.index), this.blocks.item);
      m.scale.setScalar(0.3);
      m.position.set(-0.17, 0.09, -0.26);
      m.rotation.set(0, 0.62, 0);
    } else {
      m = new Mesh(itemGeometry(item), this.material);
      if (d.tool) {
        m.position.set(-0.01, 0.06, -0.06);
        m.rotation.set(-0.5, 0.25, 0.12);
        m.scale.setScalar(d.tool.kind === 'spear' ? 0.72 : 0.8);
      } else {
        m.position.set(-0.03, 0.09, -0.1);
        m.scale.setScalar(0.85);
      }
    }
    m.frustumCulled = false;
    this.cache.set(item, m);
    return m;
  }
}
