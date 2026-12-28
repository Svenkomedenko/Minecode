import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial, Sphere, Vector3 } from 'three';
import type { SkiPose } from '../shared/contracts';
import type { Environment } from './environment';
import { COMMON, LIGHTING, OUTPUT, SNOW } from './glsl';
import { TERRAIN_HEIGHT } from './terrain';

/** Odsječci vrpce u kružnom spremniku: oko 3 km traga jedne skije. */
const CAPACITY = 8000;
const SPACING = 0.4;

const VERT = /* glsl */`
${TERRAIN_HEIGHT}
attribute vec4 aPos;
attribute vec4 aInfo;
varying vec3 vWp;
varying vec4 vT;
varying vec3 vAcross;
void main() {
  float h = hSmooth(aPos.xy);
  vec3 wp = vec3(aPos.x, h, aPos.y);
  float d = distance(wp, cameraPosition);
  wp.y += 0.006 + d * 0.0016;
  vWp = wp;
  vT = vec4(aPos.z, aPos.w, aInfo.x, aInfo.y);
  vAcross = vec3(position.xy, aInfo.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;

const FRAG = /* glsl */`
${COMMON}
${LIGHTING}
${SNOW}
varying vec3 vWp;
varying vec4 vT;
varying vec3 vAcross;
void main() {
  vec3 v = cameraPosition - vWp;
  float dist = length(v);
  v /= dist;
  float x = vT.x;
  float half_ = vT.y;
  float skid = vT.w;
  float depth = vAcross.z;
  float px = fwidth(x) + 1e-4;
  vec2 across = normalize(vAcross.xy + 1e-5);
  vec2 along = vec2(-across.y, across.x);
  Surface s = snowSurface(vWp, v, dist);

  // Presjek: ravno dno, strmi rubovi i mali nasip istisnutog snijega izvana.
  float a = abs(x);
  float wall = smoothstep(0.50, 0.66, a) * (1.0 - smoothstep(0.66, 0.80, a));
  float lip = smoothstep(0.74, 0.84, a) * (1.0 - smoothstep(0.86, 1.0, a));
  float inside = 1.0 - smoothstep(0.60 - px, 0.70 + px, a);
  vec2 slope = -across * sign(x) * wall * 1.1 + across * sign(x) * lip * 0.5;
  // Rubnik u čistom rezu ostavlja usku oštru crtu, a bočno proklizavanje nazubljene struge.
  float cut = exp(-pow((x - 0.38) * 7.0, 2.0)) * (1.0 - skid);
  slope += across * (x - 0.38) * cut * 9.0;
  float chatterFade = 1.0 - smoothstep(0.15, 0.5, fwidth(vT.z) * 8.0);
  vec4 g = texture2D(uNoise, vec2(vT.z * 0.35, x * half_ * 2.2));
  slope += along * sin(vT.z * 50.0 + g.b * 9.0) * 0.30 * skid * inside * chatterFade;
  slope += across * (g.r - 0.5) * 0.7 * skid * inside;
  float fade = clamp(1.4 - px * 0.9, 0.0, 1.0);
  s.n = normalize(mix(s.n, normalize(vec3(texture2D(uNormalMap, (((vWp.xz + 1536.0) / 1.5) + 0.5) / 2049.0).rg * 2.0 - 1.0, 1.0).xzy), inside * 0.85) + vec3(slope.x, 0.0, slope.y) * depth * fade);
  s.albedo = mix(s.albedo, vec3(0.885, 0.915, 0.955), inside * 0.8);
  s.albedo *= 1.0 - depth * (inside * (0.09 + 0.06 * g.b * skid) + cut * 0.16 + wall * 0.10);
  s.gloss = max(s.gloss, inside * (1.0 - skid) * 0.10);
  s.sparkle *= 1.0 - 0.6 * inside;
  vec3 c = shadeSnow(s, vWp, v, dist, 0.0);
  float alpha = (1.0 - smoothstep(0.86, 1.0, a)) * sat(depth * 3.0) * (1.0 - smoothstep(180.0, 320.0, dist));
  gl_FragColor = vec4(applyFog(c, vWp), alpha);
  ${OUTPUT}
}`;

/** Kraj zadnjeg odsječka: sljedeći počinje točno ondje pa je vrpca bez pukotina. */
interface Trail { x: number; z: number; ax: number; az: number; half: number; along: number; slide: number; depth: number; live: boolean; slot: number; seen: number }

function newTrail(): Trail { return { x: 0, z: 0, ax: 1, az: 0, half: 0.07, along: 0, slide: 0, depth: 0, live: false, slot: -1, seen: 0 }; }

/**
 * Tragovi skija kao jedna mreža u kružnom spremniku odsječaka. Sjenčaju se istim kodom kao teren,
 * uz izračunat presjek žlijeba, pa su oštri i neposredno pred očima.
 */
export class Tracks {
  readonly mesh: Mesh;
  private readonly geometry = new BufferGeometry();
  private readonly across: BufferAttribute;
  private readonly pos: BufferAttribute;
  private readonly info: BufferAttribute;
  private readonly trails = new Map<string, [Trail, Trail]>();
  private readonly material: ShaderMaterial;
  private readonly tip = newTrail();
  private head = 0;
  private filled = 0;
  private frame = 1;

  constructor(env: Environment, quality: number) {
    const n = CAPACITY * 4;
    this.across = new BufferAttribute(new Float32Array(n * 3), 3);
    this.pos = new BufferAttribute(new Float32Array(n * 4), 4);
    this.info = new BufferAttribute(new Float32Array(n * 4), 4);
    for (const a of [this.across, this.pos, this.info]) a.setUsage(DynamicDrawUsage);
    const index = new Uint16Array(CAPACITY * 6);
    for (let s = 0; s < CAPACITY; s++) {
      const v = s * 4, o = s * 6;
      index[o] = v; index[o + 1] = v + 1; index[o + 2] = v + 3;
      index[o + 3] = v; index[o + 4] = v + 3; index[o + 5] = v + 2;
    }
    this.geometry.setAttribute('position', this.across);
    this.geometry.setAttribute('aPos', this.pos);
    this.geometry.setAttribute('aInfo', this.info);
    this.geometry.setIndex(new BufferAttribute(index, 1));
    this.geometry.boundingSphere = new Sphere(new Vector3(), 1e5);
    this.geometry.setDrawRange(0, 0);
    this.material = new ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...env.uniforms }, defines: { QUALITY: quality },
      transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 25;
    this.mesh.name = 'tragovi';
    this.mesh.onAfterRender = () => { for (const a of [this.pos, this.info, this.across]) a.clearUpdateRanges(); };
  }

  setQuality(q: number): void {
    if (this.material.defines.QUALITY !== q) { this.material.defines.QUALITY = q; this.material.needsUpdate = true; }
  }

  get segments(): number { return this.filled; }

  add(id: string, left: SkiPose, right: SkiPose, skid: number, carve: number, onSnow: boolean): void {
    let t = this.trails.get(id);
    if (!t) {
      t = [newTrail(), newTrail()];
      this.trails.set(id, t);
    }
    this.step(t[0], left, skid, carve, onSnow);
    this.step(t[1], right, skid, carve, onSnow);
  }

  private step(t: Trail, ski: SkiPose, skid: number, carve: number, onSnow: boolean): void {
    // Trag koji se jedan okvir nije nastavio (udaljen skijaš, novi početak) ne smije se spojiti ravnom crtom.
    const fresh = !t.live || this.frame - t.seen > 1;
    t.seen = this.frame;
    if (!onSnow) { t.live = false; return; }
    const { x, z } = ski.pos;
    const dx = x - t.x, dz = z - t.z;
    const d = Math.hypot(dx, dz);
    if (fresh || d > 5) {
      t.live = true; t.x = x; t.z = z; t.slot = -1; t.depth = 0;
      return;
    }
    if (d < 0.03) return;
    const mx = dx / d, mz = dz / d;
    // Skija niz smjer gibanja ostavlja uzak, a poprijeko širok ostružen pojas.
    const sin = Math.min(1, Math.abs(-Math.sin(ski.heading) * mz + Math.cos(ski.heading) * mx));
    const wide = Math.min(1, sin * 1.15);
    const clean = Math.min(1, carve) * (1 - wide);
    // Unutarnji rub zavoja nosi rez: poprečna os gleda prema njemu.
    const side = ski.edge >= 0 ? 1 : -1;
    const e = this.tip;
    e.x = x; e.z = z; e.ax = -mz * side; e.az = mx * side;
    e.half = 0.085 - clean * 0.022 + wide * 0.62;
    e.slide = Math.min(1, Math.max(wide * 1.4, skid * 0.8));
    e.depth = Math.min(1, 0.45 + ski.load * 0.6 + clean * 0.2);
    e.along = t.along + d;
    // Promjena rubnika okreće poprečnu os; početak odsječka tada preuzima novu stranu.
    if (t.ax * e.ax + t.az * e.az < 0) { t.ax = -t.ax; t.az = -t.az; }
    if (t.slot < 0) {
      if (t.depth === 0) { t.ax = e.ax; t.az = e.az; t.half = e.half; t.slide = e.slide; }
      t.slot = this.head;
      this.head = (this.head + 1) % CAPACITY;
      this.filled = Math.min(CAPACITY, this.filled + 1);
      this.write(t.slot, 0, t);
    }
    // Kraj odsječka prati skiju svaki okvir da trag ne zaostaje za njom.
    this.write(t.slot, 1, e);
    if (d >= SPACING) {
      t.x = e.x; t.z = e.z; t.ax = e.ax; t.az = e.az; t.half = e.half; t.along = e.along; t.slide = e.slide; t.depth = e.depth;
      t.slot = -1;
    }
  }

  private write(slot: number, end: number, t: Trail): void {
    const p = this.pos.array as Float32Array, n = this.info.array as Float32Array, c = this.across.array as Float32Array;
    const base = slot * 4 + end * 2;
    for (let k = 0; k < 2; k++) {
      const v = base + k;
      const side = k === 0 ? -1 : 1;
      p[v * 4] = t.x + t.ax * t.half * side; p[v * 4 + 1] = t.z + t.az * t.half * side; p[v * 4 + 2] = side; p[v * 4 + 3] = t.half;
      n[v * 4] = t.along; n[v * 4 + 1] = t.slide; n[v * 4 + 2] = t.depth;
      c[v * 3] = t.ax; c[v * 3 + 1] = t.az;
    }
    this.pos.addUpdateRange(base * 4, 8); this.info.addUpdateRange(base * 4, 8); this.across.addUpdateRange(base * 3, 6);
    this.pos.needsUpdate = this.info.needsUpdate = this.across.needsUpdate = true;
  }

  /** Poziva se jednom po okviru, prije crtanja. */
  endFrame(): void {
    this.frame++;
    this.geometry.setDrawRange(0, this.filled * 6);
  }

  dispose(): void { this.mesh.removeFromParent(); this.geometry.dispose(); this.material.dispose(); }
}
