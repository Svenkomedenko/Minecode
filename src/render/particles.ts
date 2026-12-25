import {
  BufferAttribute, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, RawShaderMaterial,
} from 'three';
import { FOG, HEAD, LIGHT, OUTPUT, SKY } from './glsl';
import type { SharedUniforms } from './uniforms';

const CAPACITY = 384;

const VERTEX = /* glsl */ `${HEAD}
in vec3 position;
in vec4 aPlace;
in vec4 aTint;
in vec3 aLook;
uniform mat4 projectionMatrix, viewMatrix;
uniform vec3 cameraPosition;
out vec3 vRel;
out vec3 vColor;
flat out vec3 vLook;
void main() {
  float c = cos(aLook.z), s = sin(aLook.z);
  vec2 p = mat2(c, s, -s, c) * position.xy * aPlace.w;
  vec3 right = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x);
  vec3 up = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
  vec3 w = aPlace.xyz + right * p.x + up * p.y;
  vRel = w - cameraPosition;
  // Gornja polovica krhotine svjetlija je, pa se vidi kako se okreće.
  vColor = aTint.rgb * aTint.rgb * (0.85 + position.y * 0.3);
  vLook = vec3(aLook.xy, aTint.a);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const FRAGMENT = /* glsl */ `${HEAD}
${SKY}${FOG}${LIGHT}${OUTPUT}
in vec3 vRel;
in vec3 vColor;
flat in vec3 vLook;
out vec4 outColor;
void main() {
  vec3 c = vColor * (lightOf(vec3(0.0, 0.8, 0.0), vLook.x, vLook.y) + vLook.z * 1.6);
  outColor = toScreen(withFog(c, vRel), 1.0);
}
`;

export interface Burst {
  x: number;
  y: number;
  z: number;
  count: number;
  color: string;
  /** Polumjer u kojem krhotine nastaju. */
  spread: number;
  speed: number;
  /** Početna brzina prema gore. */
  lift: number;
  gravity: number;
  life: number;
  size: number;
  /** 0..1 vlastiti sjaj. */
  glow: number;
  /** nebo << 4 | svjetlo blokova na mjestu nastanka. */
  light: number;
}

/** Skup krhotina stalne veličine; kad je pun, nove zamjenjuju najstarije. */
export class Particles {
  readonly mesh: Mesh<InstancedBufferGeometry, RawShaderMaterial>;
  private readonly place = attribute(4);
  private readonly look = attribute(3);
  private readonly tint = new InstancedBufferAttribute(new Uint8Array(CAPACITY * 4), 4, true).setUsage(DynamicDrawUsage);
  private readonly vel = new Float32Array(CAPACITY * 3);
  /** Preostali život, ukupni život, veličina, gravitacija, vrtnja. */
  private readonly info = new Float32Array(CAPACITY * 5);
  private cursor = 0;
  private limit = CAPACITY;

  constructor(shared: SharedUniforms) {
    const g = new InstancedBufferGeometry();
    // Izduženi romb: krhotina stakla, a ne kvadratić.
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, 1, 0, -0.55, 0, 0, 0, -1, 0, 0.55, 0, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aPlace', this.place);
    g.setAttribute('aTint', this.tint);
    g.setAttribute('aLook', this.look);
    this.mesh = new Mesh(g, new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: shared.record() }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  setLimit(count: number): void {
    this.limit = Math.min(CAPACITY, count);
    if (this.cursor >= this.limit) this.cursor = 0;
    this.info.fill(0, this.limit * 5);
  }

  emit(b: Burst): void {
    const n = parseInt(b.color.slice(1), 16);
    const count = Math.min(this.limit, Math.ceil((b.count * this.limit) / CAPACITY));
    for (let k = 0; k < count; k++) {
      const i = this.cursor;
      this.cursor = (i + 1) % this.limit;
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
      const h = Math.random() * 2 - 1;
      this.place.setXYZW(i, b.x + Math.cos(a) * r * b.spread, b.y + h * b.spread, b.z + Math.sin(a) * r * b.spread, 0);
      this.vel[i * 3] = Math.cos(a) * b.speed * (0.4 + Math.random() * 0.8);
      this.vel[i * 3 + 1] = b.lift * (0.5 + Math.random());
      this.vel[i * 3 + 2] = Math.sin(a) * b.speed * (0.4 + Math.random() * 0.8);
      const life = b.life * (0.6 + Math.random() * 0.7);
      this.info.set([life, life, b.size * (0.55 + Math.random() * 0.8), b.gravity, (Math.random() - 0.5) * 12], i * 5);
      const shade = 0.78 + Math.random() * 0.42;
      this.tint.setXYZW(
        i,
        Math.min(1, (((n >> 16) & 255) / 255) * shade), Math.min(1, (((n >> 8) & 255) / 255) * shade),
        Math.min(1, ((n & 255) / 255) * shade), b.glow,
      );
      this.look.setXYZ(i, b.light >> 4, b.light & 15, a);
    }
    this.mesh.visible = true;
  }

  update(dt: number): void {
    if (!this.mesh.visible) return;
    const { info, vel } = this;
    const place = this.place.array as Float32Array, look = this.look.array as Float32Array;
    let alive = 0;
    for (let i = 0; i < this.limit; i++) {
      const o = i * 5;
      if (info[o]! <= 0) continue;
      info[o]! -= dt;
      const t = Math.max(0, info[o]! / info[o + 1]!);
      vel[i * 3 + 1]! -= info[o + 3]! * dt;
      for (let k = 0; k < 3; k++) place[i * 4 + k]! += vel[i * 3 + k]! * dt;
      place[i * 4 + 3] = t > 0 ? info[o + 2]! * Math.min(1, t * 2.2) : 0;
      look[i * 3 + 2]! += info[o + 4]! * dt;
      if (t > 0) alive = i + 1;
    }
    this.mesh.geometry.instanceCount = alive;
    this.mesh.visible = alive > 0;
    this.place.needsUpdate = this.look.needsUpdate = this.tint.needsUpdate = true;
  }

  clear(): void {
    this.info.fill(0);
    (this.place.array as Float32Array).fill(0);
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const attribute = (size: number): InstancedBufferAttribute =>
  new InstancedBufferAttribute(new Float32Array(CAPACITY * size), size).setUsage(DynamicDrawUsage);
