import {
  type BufferGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type Scene, ShaderMaterial, Sphere, Vector3,
} from 'three';
import type { RaceData } from '../shared/mountain-types';
import type { Environment } from './environment';
import { COMMON, LIGHTING, OUTPUT } from './glsl';
import { OBJECT_SHADE } from './scatter';
import { ShapeBuilder, TAG, WHITE } from './shapes';

const PLACE = /* glsl */`
attribute vec4 iA; // položaj, smjer prolaska
attribute vec4 iB; // boja (0 crvena, 1 plava), savijanje, istaknutost, -
vec3 place(vec3 p) {
  // Motka se savija od zgloba uz snijeg; savijanje raste s visinom.
  float b = iB.y * clamp(p.y / 1.2, 0.0, 1.0);
  float y = p.y * cos(b), f = p.y * sin(b);
  vec2 fw = vec2(-sin(iA.w), -cos(iA.w));
  vec2 rt = vec2(-fw.y, fw.x);
  return iA.xyz + vec3(0.0, y, 0.0) + vec3(rt.x, 0.0, rt.y) * p.x + vec3(fw.x, 0.0, fw.y) * (f - p.z);
}`;

const VERT = /* glsl */`
${PLACE}
attribute vec4 color;
varying vec3 vWp, vN;
varying vec4 vC;
varying vec2 vI;
void main() {
  vWp = place(position);
  vec2 fw = vec2(-sin(iA.w), -cos(iA.w));
  vN = vec3(-fw.y * normal.x - fw.x * normal.z, normal.y, fw.x * normal.x - fw.y * normal.z);
  vC = color; vI = iB.xz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWp, 1.0);
  vC.a = position.y;
}`;

const FRAG = /* glsl */`
${COMMON}
${LIGHTING}
${OBJECT_SHADE}
varying vec3 vWp, vN;
varying vec4 vC;
varying vec2 vI;
void main() {
  float isTag = step(0.98, vC.r) * step(vC.g, 0.02);
  vec3 tag = mix(vec3(0.72, 0.022, 0.026), vec3(0.012, 0.13, 0.62), vI.x);
  vec3 alb = mix(vC.rgb, tag, isTag);
  vec3 c = shadeObject(alb, normalize(vN), vWp, max(vC.a, 0.0), 0.25);
  // Iduća vrata pulsiraju da se nađu pogledom i u sjeni ili magli.
  c += alb * vI.y * (0.55 + 0.35 * sin(uTime * 5.0));
  gl_FragColor = vec4(applyFog(c, vWp), 1.0);
  ${OUTPUT}
}`;

const DEPTH_VERT = /* glsl */`${PLACE}
void main() { gl_Position = projectionMatrix * viewMatrix * vec4(place(position), 1.0); }`;

/** Vrata jedne utrke; dvije motke (ili dva para motki s platnom) po vratima. */
export class Gates {
  private mesh: Mesh | null = null;
  private a: InstancedBufferAttribute | null = null;
  private b: InstancedBufferAttribute | null = null;
  private bend = new Float32Array(0);
  private speed = new Float32Array(0);
  private active = false;
  private next = -1;
  private readonly slalom: BufferGeometry;
  private readonly giant: BufferGeometry;
  private readonly material: ShaderMaterial;
  private readonly depth = new ShaderMaterial({ vertexShader: DEPTH_VERT, fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' });

  constructor(env: Environment, private readonly scene: Scene) {
    this.slalom = new ShapeBuilder().pole(0, 0, -0.3, 1.8, 0.0165, TAG, 8).pole(0, 0, 1.35, 1.42, 0.0175, WHITE, 8).build();
    const g = new ShapeBuilder();
    for (const x of [-0.375, 0.375]) g.pole(x, 0, -0.3, 1.9, 0.0165, TAG, 7);
    this.giant = g.panel(-0.375, 0.375, 1.0, 1.52, 0, TAG).panel(-0.375, 0.375, 1.2, 1.29, 0.006, WHITE).panel(-0.375, 0.375, 1.2, 1.29, -0.006, WHITE).build();
    this.material = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...env.uniforms } });
  }

  set(race: RaceData | null): void {
    if (this.mesh) { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh = null; }
    this.next = -1;
    if (!race) return;
    const n = race.gates.length * 2;
    const a = new Float32Array(n * 4), b = new Float32Array(n * 4);
    race.gates.forEach((g, i) => {
      // Zadana točka je sredina prolaza; unutarnja motka je na strani skretanja.
      const rx = Math.cos(g.heading), rz = -Math.sin(g.heading);
      for (let k = 0; k < 2; k++) {
        const side = (k === 0 ? g.turn : -g.turn) * g.width * 0.5;
        const o = (i * 2 + k) * 4;
        a[o] = g.x + rx * side; a[o + 1] = g.y; a[o + 2] = g.z + rz * side; a[o + 3] = g.heading;
        b[o] = g.color === 'blue' ? 1 : 0;
      }
    });
    const source = race.kind === 'slalom' ? this.slalom : this.giant;
    const geo = new InstancedBufferGeometry();
    geo.setIndex(source.getIndex());
    for (const [k, attr] of Object.entries(source.attributes)) geo.setAttribute(k, attr);
    this.a = new InstancedBufferAttribute(a, 4);
    this.b = new InstancedBufferAttribute(b, 4);
    this.b.setUsage(DynamicDrawUsage);
    geo.setAttribute('iA', this.a);
    geo.setAttribute('iB', this.b);
    geo.instanceCount = n;
    geo.boundingSphere = new Sphere(new Vector3(), 1e5);
    this.bend = new Float32Array(n);
    this.speed = new Float32Array(n);
    this.mesh = new Mesh(geo, this.material);
    this.mesh.customDepthMaterial = this.depth;
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 2;
    this.mesh.name = 'vrata';
    this.scene.add(this.mesh);
  }

  /** Postavlja visine motki na snijeg (sredina vrata nije u istoj visini kao motke). */
  settle(height: (x: number, z: number) => number): void {
    if (!this.a) return;
    const d = this.a.array as Float32Array;
    for (let i = 0; i < d.length; i += 4) d[i + 1] = height(d[i] as number, d[i + 2] as number);
    this.a.needsUpdate = true;
  }

  highlight(index: number): void {
    if (index === this.next || !this.b) return;
    this.mark(this.next, 0);
    this.next = index;
    this.mark(index, 1);
  }

  private mark(i: number, v: number): void {
    if (!this.b || i < 0 || i * 2 + 1 >= this.b.count) return;
    this.b.setZ(i * 2, v);
    this.b.setZ(i * 2 + 1, v);
    this.b.needsUpdate = true;
  }

  hit(index: number): void {
    const k = index * 2;
    if (k >= this.speed.length || k < 0) return;
    this.speed[k] = 26;
    this.active = true;
  }

  update(dt: number): void {
    if (!this.active || !this.b) return;
    let moving = false;
    const h = Math.min(dt, 0.033) / 2;
    for (let i = 0; i < this.bend.length; i += 2) {
      let x = this.bend[i] as number, v = this.speed[i] as number;
      if (x === 0 && v === 0) continue;
      for (let s = 0; s < 2; s++) { v += (-210 * x - 7 * v) * h; x += v * h; }
      if (x > 1.4) { x = 1.4; v = Math.min(v, 0); }
      if (Math.abs(x) < 0.003 && Math.abs(v) < 0.05) { x = 0; v = 0; }
      this.bend[i] = x; this.speed[i] = v;
      this.b.setY(i, x);
      moving = true;
    }
    if (moving) this.b.needsUpdate = true;
    this.active = moving;
  }

  dispose(): void {
    this.set(null);
    this.slalom.dispose(); this.giant.dispose();
    this.material.dispose(); this.depth.dispose();
  }
}
