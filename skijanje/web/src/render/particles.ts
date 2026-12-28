import {
  BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Sphere, Vector3,
} from 'three';
import type { Vec3 } from '../shared/contracts';
import type { Environment } from './environment';
import { COMMON, LIGHTING, OUTPUT } from './glsl';
import { mulberry32 } from './random';

export type SnowBurst = { pos: Vec3; dir: Vec3; amount: number; kind: 'spray' | 'powder' | 'landing' | 'fall' };

const MAX = 4000;

const VERT = /* glsl */`
attribute vec4 pA; // položaj, rođenje
attribute vec4 pB; // brzina, trajanje
attribute vec4 pC; // veličina, rast, neprozirnost, sjeme
uniform float uTime;
uniform vec2 uWind;
varying vec2 vUv;
varying vec3 vWp;
varying vec4 vI;
void main() {
  float t = uTime - pA.w;
  float k = t / pB.w;
  // Otpor zraka gasi početnu brzinu, zatim čestice nosi vjetar uz sporo padanje.
  float drag = mix(3.6, 1.5, step(0.5, pC.y * 0.5));
  float e = (1.0 - exp(-drag * t)) / drag;
  vec3 wp = pA.xyz + pB.xyz * e;
  float g = mix(2.2, 0.45, sat01(pC.y * 0.35));
  wp.y -= g * t * t / (1.0 + t);
  wp.xz += uWind * 0.45 * (t - e);
  float size = pC.x * (1.0 + pC.y * k * 2.2);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float a = pC.w * 6.28 + t * (pC.w - 0.5);
  vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy;
  vUv = position.xy + 0.5;
  vWp = wp + (right * q.x + up * q.y) * size;
  float near = smoothstep(0.35, 1.3, distance(cameraPosition, wp));
  vI = vec4(pC.z * smoothstep(0.0, 0.06, k) * pow(max(1.0 - k, 0.0), 1.4) * near, pC.w, q.x, q.y);
  gl_Position = t < 0.0 || k >= 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vWp, 1.0);
}`.replace('sat01(pC.y * 0.35)', 'clamp(pC.y * 0.35, 0.0, 1.0)');

const FRAG = /* glsl */`
${COMMON}
${LIGHTING}
varying vec2 vUv;
varying vec3 vWp;
varying vec4 vI;
void main() {
  vec2 p = vUv - 0.5;
  float r = 1.0 - smoothstep(0.12, 0.5, length(p));
  float n = texture2D(uNoise, vUv * 0.17 + vI.y * 7.3).b;
  float grain = texture2D(uNoise, vUv * 0.9 + vI.y * 3.1).b;
  float a = r * smoothstep(0.16, 0.46, n * r + grain * 0.30) * vI.x;
  if (a < 0.004) discard;
  vec4 aux = texture2D(uAuxMap, mapUv(vWp.xz));
  float lit = sunLit(vWp, vec3(0.0, 1.0, 0.0), 1.0);
  vec3 v = normalize(cameraPosition - vWp);
  float back = pow(max(dot(-v, uSunDir), 0.0), 4.0);
  float side = sat(0.55 + dot(vec2(vI.z, vI.w), (viewMatrix * vec4(uSunDir, 0.0)).xy) * 1.3);
  vec3 c = vec3(0.94, 0.96, 0.99) * (uSunColor * lit * (0.95 * side * side + 0.9 * back) + uAmbSky * 0.9 + floodLight(aux, vec3(0.0, 1.0, 0.0), 1.0));
  gl_FragColor = vec4(applyFog(c, vWp), a);
  ${OUTPUT}
}`;

const FLAKE_VERT = /* glsl */`
attribute vec4 pA;
uniform vec3 uShift, uVelocity;
uniform float uPixel, uAmount;
varying vec2 vUv;
varying vec3 vWp;
varying float vA;
void main() {
  vec3 size = vec3(26.0, 18.0, 26.0);
  float layer = pA.w;
  vec3 p = mod(pA.xyz * size + uShift * (0.75 + 0.5 * layer), size) - size * 0.5;
  p += 0.35 * vec3(sin(p.y * 1.1 + layer * 40.0), 0.0, cos(p.y * 0.9 + layer * 23.0));
  vec3 wp = cameraPosition + p;
  vec3 to = -p;
  float d = length(p);
  // Pahulja se rasteže u smjeru gibanja prema oku: pri brzoj vožnji nastaju pruge.
  vec3 streak = uVelocity * 0.013;
  float len = length(streak);
  vec3 dir = len > 1e-4 ? streak / len : vec3(0.0, 1.0, 0.0);
  float w = max(0.010 + 0.012 * layer, d * uPixel * 0.75);
  vec3 side = normalize(cross(dir, to) + vec3(1e-4, 0.0, 0.0));
  vec3 up = normalize(cross(to, side));
  wp += side * position.x * w * 2.0 + mix(up, dir, step(w, len)) * position.y * (w * 2.0 + len);
  vUv = position.xy + 0.5;
  vWp = wp;
  vA = (1.0 - smoothstep(8.0, 13.0, d)) * smoothstep(0.5, 1.6, d) * step(fract(layer * 91.7), uAmount) * clamp(1.6 * w / (w + len * 0.25), 0.25, 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;

const FLAKE_FRAG = /* glsl */`
${COMMON}
${LIGHTING}
varying vec2 vUv;
varying vec3 vWp;
varying float vA;
void main() {
  float r = length(vUv - 0.5);
  float a = (1.0 - smoothstep(0.18, 0.5, r)) * vA;
  if (a < 0.01) discard;
  vec4 aux = texture2D(uAuxMap, mapUv(vWp.xz));
  vec3 c = vec3(0.97) * (uSunColor + uAmbSky * 1.15 + floodLight(aux, vec3(0.0, 1.0, 0.0), 1.0));
  gl_FragColor = vec4(c, a * 0.85);
  ${OUTPUT}
}`;

function quad(): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.boundingSphere = new Sphere(new Vector3(), 1e5);
  return g;
}

/** Snijeg u zraku: oblačići ispod skija i oborina oko kamere. Gibanje računa vršni shader. */
export class Particles {
  readonly spray: Mesh;
  readonly flakes: Mesh;
  private readonly a = new InstancedBufferAttribute(new Float32Array(MAX * 4).fill(-100), 4);
  private readonly b = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly c = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly buffers = [this.a, this.b, this.c];
  private head = 0;
  private fresh = 0;
  private lastBirth = -100;
  private readonly rnd = mulberry32(5150);
  private readonly shift = new Vector3();
  private readonly velocity = new Vector3();
  private readonly lastEye = new Vector3();
  private readonly amount = { value: 0 };
  private dt = 1 / 60;

  constructor(private readonly env: Environment) {
    const g = quad();
    for (const x of [this.a, this.b, this.c]) x.setUsage(DynamicDrawUsage);
    g.setAttribute('pA', this.a); g.setAttribute('pB', this.b); g.setAttribute('pC', this.c);
    g.instanceCount = MAX;
    this.spray = new Mesh(g, new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...env.uniforms }, transparent: true, depthWrite: false }));
    this.spray.name = 'prsaj';
    const f = quad();
    const seeds = new Float32Array(9000 * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = this.rnd();
    f.setAttribute('pA', new InstancedBufferAttribute(seeds, 4));
    f.instanceCount = 9000;
    this.flakes = new Mesh(f, new ShaderMaterial({
      vertexShader: FLAKE_VERT, fragmentShader: FLAKE_FRAG, transparent: true, depthWrite: false,
      uniforms: { ...env.uniforms, uShift: { value: this.shift }, uVelocity: { value: this.velocity }, uAmount: this.amount },
    }));
    this.flakes.name = 'oborina';
    for (const m of [this.spray, this.flakes]) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 40; }
  }

  setQuality(q: number): void {
    (this.flakes.geometry as InstancedBufferGeometry).instanceCount = [3500, 6000, 9000][q] ?? 6000;
  }

  emit(e: SnowBurst): void {
    const burst = e.kind === 'landing' || e.kind === 'fall';
    const rate = e.kind === 'powder' ? 340 : 560;
    const wanted = burst ? 14 + 46 * e.amount : rate * e.amount * Math.min(this.dt, 0.05);
    let n = Math.floor(wanted);
    if (this.rnd() < wanted - n) n++;
    const now = this.env.uniforms.uTime?.value as number;
    const speed = Math.hypot(e.dir.x, e.dir.y, e.dir.z);
    const A = this.a.array as Float32Array, B = this.b.array as Float32Array, C = this.c.array as Float32Array;
    const r = this.rnd;
    for (let i = 0; i < n; i++) {
      const k = this.head * 4;
      const soft = e.kind === 'powder' || r() < 0.35;
      const spread = burst ? 2.6 : 0.5 + speed * 0.16;
      const len = burst ? 1.1 : 0.75;
      A[k] = e.pos.x + (r() - 0.5) * len; A[k + 1] = e.pos.y + 0.03 + r() * 0.08; A[k + 2] = e.pos.z + (r() - 0.5) * len;
      A[k + 3] = now - r() * Math.min(this.dt, 0.05);
      const f = 0.55 + r() * 0.75;
      B[k] = e.dir.x * f + (r() - 0.5) * spread; B[k + 1] = e.dir.y * f * (0.5 + r()) + r() * 0.5; B[k + 2] = e.dir.z * f + (r() - 0.5) * spread;
      const life = soft ? 0.9 + r() * 1.5 : 0.45 + r() * 0.6;
      B[k + 3] = life;
      this.lastBirth = Math.max(this.lastBirth, now + life);
      C[k] = soft ? 0.3 + r() * 0.5 : 0.09 + r() * 0.2;
      C[k + 1] = soft ? 1.2 + r() * 1.4 : 0.6;
      C[k + 2] = (soft ? 0.5 : 0.9) * (0.55 + 0.45 * e.amount);
      C[k + 3] = r();
      this.head = (this.head + 1) % MAX;
    }
    this.fresh = Math.min(MAX, this.fresh + n);
  }

  /** Šalje samo novonastale čestice, u najviše dva raspona (kružni međuspremnik). */
  private upload(): void {
    if (this.fresh === 0) return;
    const start = (this.head - this.fresh + MAX) % MAX;
    const first = Math.min(this.fresh, MAX - start);
    for (const x of this.buffers) {
      x.addUpdateRange(start * 4, first * 4);
      if (first < this.fresh) x.addUpdateRange(0, (this.fresh - first) * 4);
      x.needsUpdate = true;
    }
    this.fresh = 0;
  }

  update(dt: number, eye: Vector3): void {
    this.dt = dt;
    this.upload();
    const time = this.env.uniforms.uTime?.value as number;
    this.spray.visible = time < this.lastBirth;
    const p = this.env.now;
    this.amount.value = p.snowfall;
    this.flakes.visible = p.snowfall > 0.01;
    const vx = p.wind.x, vy = -1.5, vz = p.wind.y;
    this.velocity.set(vx, vy, vz);
    if (dt > 0 && this.lastEye.distanceToSquared(eye) < 100) {
      this.velocity.x -= (eye.x - this.lastEye.x) / dt;
      this.velocity.y -= (eye.y - this.lastEye.y) / dt;
      this.velocity.z -= (eye.z - this.lastEye.z) / dt;
    }
    this.velocity.clampLength(0, 45);
    this.shift.x += vx * dt; this.shift.y += vy * dt; this.shift.z += vz * dt;
    // Pahulje miruju u svijetu dok se kamera giba kroz njih.
    this.shift.x -= eye.x - this.lastEye.x; this.shift.y -= eye.y - this.lastEye.y; this.shift.z -= eye.z - this.lastEye.z;
    this.lastEye.copy(eye);
  }

  dispose(): void {
    for (const m of [this.spray, this.flakes]) { m.removeFromParent(); m.geometry.dispose(); (m.material as ShaderMaterial).dispose(); }
  }
}
