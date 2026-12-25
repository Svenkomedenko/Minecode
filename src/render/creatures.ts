import {
  BufferAttribute, DoubleSide, DynamicDrawUsage, GLSL3, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, RawShaderMaterial,
  type BufferGeometry, type Vector3,
} from 'three';
import { IS_SOLID, type CreatureKind, type CreatureState, type IBlockReader } from '../shared';
import { CREATURE_MODELS, type Motion } from './creatureModels';
import { HEAD } from './glsl';
import { ModelMaterial } from './modelMaterial';
import type { SharedUniforms } from './uniforms';

interface View {
  readonly kind: CreatureKind;
  readonly mesh: Mesh<BufferGeometry, ModelMaterial>;
  readonly motion: Motion;
  seen: number;
}

export type LightProbe = (x: number, y: number, z: number) => number;

const MAX_SHADOWS = 32;
const SHADOW_DEPTH = 7;

const SHADOW_VERTEX = /* glsl */ `${HEAD}
in vec3 position;
in vec4 aSpot;
in float aStrength;
uniform mat4 projectionMatrix, viewMatrix;
out vec2 vP;
out float vStrength;
void main() {
  vP = position.xz;
  vStrength = aStrength;
  gl_Position = projectionMatrix * viewMatrix * vec4(aSpot.xyz + position * aSpot.w, 1.0);
}
`;
const SHADOW_FRAGMENT = /* glsl */ `${HEAD}
in vec2 vP;
in float vStrength;
out vec4 outColor;
void main() {
  outColor = vec4(0.05, 0.05, 0.12, smoothstep(1.0, 0.25, length(vP)) * vStrength);
}
`;

/** Prikaz bića: jedan poziv crtanja po biću i zajedničke sjene pod njima. */
export class CreatureView {
  readonly root = new Group();
  private readonly geometries = new Map<CreatureKind, BufferGeometry>();
  private readonly active = new Map<number, View>();
  private readonly idle: View[] = [];
  private readonly spots = new InstancedBufferAttribute(new Float32Array(MAX_SHADOWS * 4), 4).setUsage(DynamicDrawUsage);
  private readonly strengths = new InstancedBufferAttribute(new Float32Array(MAX_SHADOWS), 1).setUsage(DynamicDrawUsage);
  private readonly shadows: Mesh<InstancedBufferGeometry, RawShaderMaterial>;
  private tick = 0;

  constructor(private readonly shared: SharedUniforms, private readonly probe: LightProbe) {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aSpot', this.spots);
    g.setAttribute('aStrength', this.strengths);
    this.shadows = new Mesh(g, new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: SHADOW_VERTEX, fragmentShader: SHADOW_FRAGMENT, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    this.shadows.frustumCulled = false;
    this.shadows.visible = false;
    this.root.add(this.shadows);
    // Po jedan primjerak unaprijed: prvo biće u igri ne smije zaustaviti okvir gradnjom modela i sjenčara.
    for (const kind of Object.keys(CREATURE_MODELS) as CreatureKind[]) this.park(this.acquire(kind));
  }

  update(dt: number, list: readonly CreatureState[], world: IBlockReader, eye: Vector3, maxDistance: number): void {
    this.tick++;
    let shadows = 0;
    for (let i = 0; i < list.length; i++) {
      const c = list[i]!;
      const dx = c.body.pos.x - eye.x, dz = c.body.pos.z - eye.z;
      if (dx * dx + dz * dz > maxDistance * maxDistance) continue;
      let v = this.active.get(c.id);
      if (!v) this.active.set(c.id, (v = this.acquire(c.kind)));
      v.seen = this.tick;
      this.place(dt, v, c);
      if (shadows < MAX_SHADOWS && this.shadow(shadows, c, world)) shadows++;
    }
    for (const [id, v] of this.active) {
      if (v.seen === this.tick) continue;
      this.active.delete(id);
      this.park(v);
    }
    this.shadows.geometry.instanceCount = shadows;
    this.shadows.visible = shadows > 0;
    this.spots.needsUpdate = this.strengths.needsUpdate = shadows > 0;
  }

  clear(): void {
    for (const v of this.active.values()) this.park(v);
    this.active.clear();
    this.shadows.visible = false;
  }

  dispose(): void {
    this.clear();
    for (const v of this.idle) v.mesh.material.dispose();
    this.idle.length = 0;
    for (const g of this.geometries.values()) g.dispose();
    this.geometries.clear();
    this.shadows.geometry.dispose();
    this.shadows.material.dispose();
  }

  private place(dt: number, v: View, c: CreatureState): void {
    const { body } = c, { mesh, motion } = v, model = CREATURE_MODELS[c.kind];
    const speed = Math.hypot(body.vel.x, body.vel.z);
    motion.stride += speed * dt;
    motion.pace += (Math.min(1, speed / 2.2) - motion.pace) * Math.min(1, dt * 8);
    const state = mesh.material.state;
    model.animate(state.bones, c, motion);
    const grow = Math.min(1, 0.25 + c.age * 1.6);
    const w = (body.width / model.width) * grow, h = (body.height / model.height) * grow;
    mesh.scale.set(w, h, w);
    mesh.position.set(body.pos.x, body.pos.y, body.pos.z);
    mesh.rotation.y = c.yaw;
    const light = this.probe(body.pos.x, body.pos.y + body.height * 0.6, body.pos.z);
    // Zaglađeno, da biće ne trepne na prijelazu između dva bloka.
    const k = Math.min(1, dt * 7);
    state.light.x += ((light >> 4) - state.light.x) * k;
    state.light.y += ((light & 15) - state.light.y) * k;
    state.flash.value = Math.max(0, 1 - c.hurtAge / 0.28) * 0.75;
    state.charge.value = c.kind === 'munjoskok' || c.kind === 'maglenka' ? c.attack : 0;
    state.fade.value = grow;
  }

  private shadow(i: number, c: CreatureState, world: IBlockReader): boolean {
    const { x, y, z } = c.body.pos;
    const bx = Math.floor(x), bz = Math.floor(z), from = Math.floor(y + 0.05);
    for (let d = 0; d <= SHADOW_DEPTH; d++) {
      if (!IS_SOLID[world.getBlock(bx, from - d, bz)]) continue;
      const top = from - d + 1, gap = Math.max(0, y - top);
      this.spots.setXYZW(i, x, top + 0.02, z, c.body.width * (0.62 + gap * 0.05));
      this.strengths.setX(i, 0.5 / (1 + gap * 0.5));
      return true;
    }
    return false;
  }

  private park(v: View): void {
    v.mesh.visible = false;
    this.idle.push(v);
  }

  private acquire(kind: CreatureKind): View {
    const free = this.idle.findIndex((v) => v.kind === kind);
    const found = free >= 0 ? this.idle.splice(free, 1)[0] : undefined;
    if (found) {
      found.mesh.visible = true;
      found.motion.stride = found.motion.pace = 0;
      return found;
    }
    const model = CREATURE_MODELS[kind];
    let g = this.geometries.get(kind);
    if (!g) {
      g = model.build();
      this.geometries.set(kind, g);
    }
    const material = new ModelMaterial(this.shared, { transparent: model.transparent });
    if (model.transparent) {
      material.depthWrite = true;
      material.side = DoubleSide;
      material.forceSinglePass = true;
    }
    const mesh = new Mesh(g, material);
    mesh.rotation.order = 'YXZ';
    this.root.add(mesh);
    return { kind, mesh, motion: { stride: 0, pace: 0 }, seen: 0 };
  }
}
