import {
  type BufferGeometry, DynamicDrawUsage, type Frustum, Box3, InstancedBufferGeometry, InstancedInterleavedBuffer,
  InterleavedBufferAttribute, Mesh, type Scene, ShaderMaterial, Sphere, Vector3, Vector4,
} from 'three';
import type { Environment } from './environment';
import { COMMON, LIGHTING, OUTPUT } from './glsl';
import { HALF } from './maps';

const TILE = 96;
const TILES = 32;
/** x, y, z, mjerilo, cos, sin, nijansa, boja oznake (24 bita u floatu) */
const STRIDE = 8;

export const INSTANCE_VERT = /* glsl */`
attribute vec4 iA;
attribute vec4 iB;
vec3 place(vec3 p) { p *= iA.w; return vec3(iB.x * p.x + iB.y * p.z, p.y, -iB.y * p.x + iB.x * p.z) + iA.xyz; }
vec3 turn(vec3 n) { return vec3(iB.x * n.x + iB.y * n.z, n.y, -iB.y * n.x + iB.x * n.z); }
`;

/**
 * Boje po vrhu daju samo grubu podjelu snijeg/iglice; ovdje se granica zaoštri šumom, a iglice
 * dobiju sitnu građu, pa krošnja izbliza ne izgleda kao obojeni papir.
 */
export const FOLIAGE = /* glsl */`
vec3 foliage(vec3 c, vec3 p, vec3 n, out float snow) {
  vec2 q = vec2(p.x + p.z * 0.73, p.y * 0.8 + (p.z - p.x) * 0.41);
  vec4 a = texture2D(uNoise, q * 0.37);
  vec4 b = texture2D(uNoise, q * vec2(2.3, 0.9) + 0.2);
  float lum = dot(c, vec3(0.3, 0.4, 0.3));
  snow = smoothstep(0.13, 0.25, lum + (a.b - 0.5) * 0.22 + (b.b - 0.5) * 0.26 + n.y * 0.05);
  vec3 needle = mix(vec3(0.010, 0.022, 0.017), vec3(0.052, 0.082, 0.046), smoothstep(0.25, 0.8, b.b * 0.6 + a.b * 0.4)) * (0.55 + 3.5 * min(lum, 0.13));
  if (c.r > c.g * 1.25) needle = c;
  vec3 cap = vec3(0.86, 0.90, 0.95) * mix(0.62, 1.0, smoothstep(0.12, 0.5, lum)) * (0.92 + 0.16 * a.b);
  return mix(needle, cap, snow);
}
`;

const VERT = /* glsl */`
${INSTANCE_VERT}
attribute vec4 color;
uniform vec4 uFade;
uniform float uTime, uSway;
uniform vec2 uWind;
varying vec3 vWp, vN;
varying vec4 vC;
varying vec3 vInfo;
varying vec3 vTint;
varying float vAbove;
varying vec3 vP;
void main() {
  vP = position;
  vec3 wp = place(position);
  float d = distance(iA.xyz, cameraPosition);
  vInfo = vec3(uFade.y > 0.0 ? clamp((d - uFade.x) / (uFade.y - uFade.x), 0.0, 1.0) : 1.1, clamp((d - uFade.z) / (uFade.w - uFade.z), 0.0, 1.0), iB.z);
  float h = max(position.y, 0.0) * iA.w;
  wp.xz += uWind * uSway * h * h * 0.00022 * (sin(uTime * 1.3 + iA.x * 0.7 + iA.z) + 0.6 * sin(uTime * 2.9 + iA.z * 1.3 + position.x));
  vWp = wp;
  vN = turn(normal);
  vC = color;
  float t = iB.w;
  vTint = vec3(floor(t / 65536.0), floor(mod(t, 65536.0) / 256.0), mod(t, 256.0)) / 255.0;
  vTint *= vTint;
  vAbove = h;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;

export const OBJECT_SHADE = /* glsl */`
/** Svjetlo za drveće, stijene i opremu. above = visina nad tlom; soft = koliko je ploha rahla (krošnja, snijeg). */
vec3 shadeObject(vec3 albedo, vec3 n, vec3 wp, float above, float soft) {
  vec4 aux = texture2D(uAuxMap, mapUv(wp.xz));
  float lit = sunLit(wp + uSunDir * (0.25 + 0.55 * soft), n, above);
  float w = 0.12 + 0.28 * soft;
  float dif = sat((dot(n, uSunDir) + w) / (1.0 + w));
  float ao = mix(aux.a, 1.0, sat(above / 9.0));
  vec3 amb = mix(uAmbGround, uAmbSky, n.y * 0.5 + 0.5) * ao + uSunColor * 0.05 * ao;
  vec3 v = normalize(cameraPosition - wp);
  // Snijeg na granama prema suncu svijetli i kroz rub krošnje.
  float back = pow(max(dot(-v, uSunDir), 0.0), 5.0) * soft * 0.35;
  return albedo * (uSunColor * lit * (dif + back) + amb + floodLight(aux, n, above));
}
`;

const FRAG = /* glsl */`
${COMMON}
${LIGHTING}
${OBJECT_SHADE}
${FOLIAGE}
uniform float uSoft;
varying vec3 vWp, vN;
varying vec4 vC;
varying vec3 vInfo;
varying vec3 vTint;
varying float vAbove;
varying vec3 vP;
void main() {
  float dither = ign(gl_FragCoord.xy);
  if (vInfo.x < dither || vInfo.y > dither) discard;
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  float isTag = step(0.98, vC.r) * step(vC.g, 0.02) * step(0.98, vC.b);
  vec3 alb = mix(vC.rgb, vTint, isTag);
  float white = smoothstep(0.45, 0.75, min(alb.r, alb.g));
  // Nijansa razlikuje susjedna stabla: toplije i hladnije zelene, svjetliji i tamniji snijeg.
  if (uSoft > 0.0) {
    alb = foliage(vC.rgb, vP + vInfo.z * 7.0, n, white);
    alb *= mix(mix(vec3(0.70, 0.82, 0.90), vec3(1.30, 1.14, 0.88), vInfo.z), vec3(1.0), white);
  }
  vec3 c = shadeObject(alb, n, vWp, vAbove, max(uSoft, white * 0.6));
  c += vC.rgb * (1.0 - vC.a) * uWindows * 2.2;
  gl_FragColor = vec4(applyFog(c, vWp), 1.0);
  ${OUTPUT}
}`;

const DEPTH_VERT = /* glsl */`
${INSTANCE_VERT}
void main() { gl_Position = projectionMatrix * viewMatrix * vec4(place(position), 1.0); }`;

const DEPTH_FRAG = /* glsl */`void main() { gl_FragColor = vec4(1.0); }`;

/** Dinamičan popis primjeraka jedne geometrije. */
class Batch {
  readonly mesh: Mesh;
  readonly geometry: InstancedBufferGeometry;
  private data: Float32Array;
  private buffer: InstancedInterleavedBuffer;
  count = 0;
  readonly indexCount: number;

  constructor(source: BufferGeometry, material: ShaderMaterial, capacity: number, readonly near: number, readonly far: number) {
    this.geometry = new InstancedBufferGeometry();
    this.geometry.setIndex(source.getIndex());
    for (const [k, a] of Object.entries(source.attributes)) this.geometry.setAttribute(k, a);
    this.geometry.boundingSphere = new Sphere(new Vector3(), 1e5);
    this.data = new Float32Array(capacity * STRIDE);
    this.buffer = this.attach();
    this.indexCount = source.getIndex()?.count ?? source.getAttribute('position').count;
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }

  private attach(): InstancedInterleavedBuffer {
    const b = new InstancedInterleavedBuffer(this.data, STRIDE, 1);
    b.setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('iA', new InterleavedBufferAttribute(b, 4, 0));
    this.geometry.setAttribute('iB', new InterleavedBufferAttribute(b, 4, 4));
    return b;
  }

  push(src: Float32Array, o: number): void {
    if ((this.count + 1) * STRIDE > this.data.length) return;
    const d = this.data;
    const k = this.count++ * STRIDE;
    for (let i = 0; i < STRIDE; i++) d[k + i] = src[o + i] as number;
  }

  flush(): void {
    this.mesh.visible = this.count > 0;
    this.geometry.instanceCount = this.count;
    if (this.count === 0) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.count * STRIDE);
    this.buffer.needsUpdate = true;
  }

  dispose(): void { this.mesh.removeFromParent(); this.geometry.dispose(); }
}

export interface ScatterLod { geometry: BufferGeometry; /** Udaljenost na kojoj razina završava. */ far: number }
export interface ScatterKind { lods: ScatterLod[]; shadow: BufferGeometry | null; /** 0 = tvrdi predmet, 1 = krošnja */ soft: number; sway: number; capacity: number; height: number }

interface KindRuntime { batches: Batch[]; shadow: Batch | null; maxFar: number; height: number }

/** Širina pojasa pretapanja razina, udio udaljenosti. */
const BAND = 0.08;

/**
 * Raspršeni predmeti (stabla, stijene, oprema): po vrsti i razini detalja jedan poziv crtanja.
 * Popisi se svaki okvir pune samo iz pločica u vidnom polju.
 */
export class Scatter {
  readonly data: Float32Array;
  private readonly kindOf: Uint8Array;
  private readonly starts = new Uint32Array(TILES * TILES + 1);
  private readonly top = new Float32Array(TILES * TILES);
  private readonly bottom = new Float32Array(TILES * TILES);
  private readonly kinds: KindRuntime[] = [];
  private readonly materials: ShaderMaterial[] = [];
  private readonly depth: ShaderMaterial;
  private readonly box = new Box3();
  private readonly reach: number;
  /** Množitelj udaljenosti razina, prema kvaliteti. */
  private scale = 1;

  constructor(private readonly env: Environment, scene: Scene, kinds: readonly ScatterKind[], items: readonly number[][]) {
    this.depth = new ShaderMaterial({ vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG });
    const order = items.map((_, i) => i);
    const tileOf = (it: readonly number[]): number => {
      const x = Math.max(0, Math.min(TILES - 1, Math.floor(((it[0] ?? 0) + HALF) / TILE)));
      const z = Math.max(0, Math.min(TILES - 1, Math.floor(((it[2] ?? 0) + HALF) / TILE)));
      return z * TILES + x;
    };
    const tiles = items.map(tileOf);
    order.sort((a, b) => (tiles[a] as number) - (tiles[b] as number));
    this.data = new Float32Array(items.length * STRIDE);
    this.kindOf = new Uint8Array(items.length);
    this.top.fill(-1e4);
    this.bottom.fill(1e4);
    let reach = 0;
    order.forEach((src, i) => {
      const it = items[src] as number[];
      const k = it[STRIDE] ?? 0;
      for (let c = 0; c < STRIDE; c++) this.data[i * STRIDE + c] = it[c] ?? 0;
      this.kindOf[i] = k;
      const t = tiles[src] as number;
      this.starts[t + 1] = (this.starts[t + 1] as number) + 1;
      const y = it[1] ?? 0;
      this.top[t] = Math.max(this.top[t] as number, y + (kinds[k]?.height ?? 10) * (it[3] ?? 1));
      this.bottom[t] = Math.min(this.bottom[t] as number, y);
    });
    for (let t = 0; t < TILES * TILES; t++) this.starts[t + 1] = (this.starts[t + 1] as number) + (this.starts[t] as number);
    for (const kind of kinds) {
      const batches: Batch[] = [];
      let near = 0;
      for (const l of kind.lods) {
        const m = this.material(kind, near, l.far);
        const b = new Batch(l.geometry, m, kind.capacity, near, l.far);
        b.mesh.renderOrder = 1;
        batches.push(b);
        scene.add(b.mesh);
        near = l.far;
      }
      let shadow: Batch | null = null;
      if (kind.shadow) {
        shadow = new Batch(kind.shadow, this.depth, kind.capacity, 0, 0);
        const s = shadow;
        s.mesh.castShadow = true;
        s.mesh.customDepthMaterial = this.depth;
        // Popis bacača sjena postoji samo za kartu sjena; u glavnom prolazu crta nula primjeraka.
        s.mesh.onBeforeRender = () => { s.geometry.instanceCount = 0; };
        s.mesh.onBeforeShadow = () => { s.geometry.instanceCount = s.count; };
        scene.add(s.mesh);
      }
      reach = Math.max(reach, near);
      this.kinds.push({ batches, shadow, maxFar: near, height: kind.height });
    }
    this.reach = reach;
  }

  private material(kind: ScatterKind, near: number, far: number): ShaderMaterial {
    const m = new ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        ...this.env.uniforms, uSoft: { value: kind.soft }, uSway: { value: kind.sway },
        uFade: { value: new Vector4(near * (1 - BAND), near, far * (1 - BAND), far) },
      },
    });
    this.materials.push(m);
    return m;
  }

  kind(i: number): number { return this.kindOf[i] as number; }

  setScale(s: number): void {
    this.scale = s;
    let i = 0;
    for (const k of this.kinds) {
      for (const b of k.batches) {
        const u = this.materials[i++]?.uniforms.uFade;
        if (u) (u.value as Vector4).set(b.near * s * (1 - BAND), b.near * s, b.far * s * (1 - BAND), b.far * s);
      }
    }
  }

  update(eye: Vector3, frustum: Frustum, shadowCenter: Vector3 | null, shadowRadius: number): void {
    for (const k of this.kinds) { for (const b of k.batches) b.count = 0; if (k.shadow) k.shadow.count = 0; }
    const reach = this.reach * this.scale;
    const x0 = Math.max(0, Math.floor((eye.x - reach + HALF) / TILE)), x1 = Math.min(TILES - 1, Math.floor((eye.x + reach + HALF) / TILE));
    const z0 = Math.max(0, Math.floor((eye.z - reach + HALF) / TILE)), z1 = Math.min(TILES - 1, Math.floor((eye.z + reach + HALF) / TILE));
    const d = this.data;
    const b = this.box;
    for (let tz = z0; tz <= z1; tz++) {
      for (let tx = x0; tx <= x1; tx++) {
        const t = tz * TILES + tx;
        const from = this.starts[t] as number, to = this.starts[t + 1] as number;
        if (from === to) continue;
        b.min.set(tx * TILE - HALF - 5, (this.bottom[t] as number) - 2, tz * TILE - HALF - 5);
        b.max.set(b.min.x + TILE + 10, (this.top[t] as number) + 1, b.min.z + TILE + 10);
        const seen = frustum.intersectsBox(b) && b.distanceToPoint(eye) < reach;
        const casts = shadowCenter !== null && b.distanceToPoint(shadowCenter) < shadowRadius;
        if (!seen && !casts) continue;
        for (let i = from; i < to; i++) {
          const o = i * STRIDE;
          const kind = this.kinds[this.kindOf[i] as number];
          if (!kind) continue;
          const x = d[o] as number, y = d[o + 1] as number, z = d[o + 2] as number;
          if (casts && kind.shadow && shadowCenter) {
            const sx = x - shadowCenter.x, sz = z - shadowCenter.z;
            if (sx * sx + sz * sz < shadowRadius * shadowRadius) kind.shadow.push(d, o);
          }
          if (!seen) continue;
          const dist = Math.hypot(x - eye.x, y - eye.y, z - eye.z) / this.scale;
          if (dist > kind.maxFar) continue;
          for (const l of kind.batches) if (dist >= l.near * (1 - BAND) && dist <= l.far) l.push(d, o);
        }
      }
    }
    for (const k of this.kinds) { for (const l of k.batches) l.flush(); k.shadow?.flush(); }
  }

  dispose(): void {
    for (const k of this.kinds) { for (const b of k.batches) b.dispose(); k.shadow?.dispose(); }
    for (const m of this.materials) m.dispose();
    this.depth.dispose();
  }
}
