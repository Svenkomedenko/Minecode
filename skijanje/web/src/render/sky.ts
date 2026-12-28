import {
  BackSide, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, Mesh,
  RGFormat, ShaderMaterial, SphereGeometry, type Vector3, Vector4,
} from 'three';
import type { IMountain } from '../shared/contracts';
import type { Environment } from './environment';
import { COMMON, LIGHTING, OUTPUT } from './glsl';
import { HALF, sweepShadow } from './maps';

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FRAG = /* glsl */`
${COMMON}
uniform sampler2D uNoise;
uniform vec3 uCloudLight, uCloudDark;
uniform float uStars, uMoon;
varying vec3 vDir;

float cloudField(vec2 p) {
  float a = texture2D(uNoise, p * 0.055).b;
  float b = texture2D(uNoise, p * 0.21 + 0.37).b;
  float c = texture2D(uNoise, p * 0.83 + 0.11).b;
  return a * 0.62 + b * 0.27 + c * 0.11;
}

vec3 hash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyBase(d);
  float s = dot(d, uSunDir);

  if (uStars > 0.01 && d.y > -0.02) {
    vec3 q = d * 190.0;
    vec3 id = floor(q);
    vec3 r = hash3(id);
    vec3 o = fract(q) - 0.5 - (r - 0.5) * 0.7;
    float m = smoothstep(0.965, 1.0, r.x) * (0.25 + 0.75 * r.y * r.y);
    float star = m * smoothstep(0.018, 0.0, dot(o, o)) * (0.8 + 0.2 * sin(uTime * (1.0 + r.z * 3.0) + r.x * 40.0));
    float band = exp(-pow(dot(d, normalize(vec3(0.5, 0.35, -0.6))) * 3.2, 2.0));
    float milk = texture2D(uNoise, d.xz * 1.3 + d.y).b;
    c += uStars * smoothstep(-0.02, 0.25, d.y) * (star * mix(vec3(1.0, 0.85, 0.7), vec3(0.75, 0.87, 1.0), r.z) * 1.3 + band * milk * milk * vec3(0.020, 0.024, 0.036));
  }
  if (uMoon > 0.01) {
    float disc = smoothstep(0.99979, 0.99984, s);
    float mare = texture2D(uNoise, (d.xz + d.y) * 9.0).b;
    c = mix(c, vec3(0.92, 0.94, 0.90) * (0.72 + 0.4 * mare), disc * uMoon);
  } else {
    c += uSunColor * (smoothstep(0.99989, 0.99996, s) * 8.0 + 0.55 * pow(max(s, 0.0), 900.0));
  }

  // Oblaci na ravnoj plohi; prema obzoru se zbijaju i gube u izmaglici.
  if (uCloudCover > 0.01 && d.y > 0.005) {
    vec2 p = d.xz / (d.y + 0.13) * 1.15 + uCloudOffset * 0.0012;
    float f = cloudField(p);
    float lo = mix(0.70, 0.18, uCloudCover);
    float body = smoothstep(lo, lo + 0.20, f);
    vec2 toSun = normalize(uSunDir.xz + 1e-4) * 0.22;
    float thick = cloudField(p + toSun);
    float lightF = sat(1.0 - (thick - lo) * 3.2);
    float rim = pow(max(s, 0.0), 6.0);
    vec3 cl = mix(uCloudDark, uCloudLight, 0.25 + 0.75 * lightF);
    cl += uGlow * rim * (1.0 - body) * 1.2;
    vec2 wisp = vec2(p.x * 0.35 + p.y * 0.12, p.y * 1.3 - p.x * 0.3);
    float ci = smoothstep(0.50, 0.85, texture2D(uNoise, wisp * 0.13).b * 0.7 + texture2D(uNoise, wisp * 0.6).b * 0.3) * 0.38;
    float fade = smoothstep(0.015, 0.20, d.y);
    c = mix(c, uCloudLight, ci * fade * (1.0 - uCloudCover * 0.6) * (uStars > 0.5 ? 0.4 : 1.0));
    c = mix(c, cl, body * fade * 0.94);
  }
  c = mix(c, skyBase(normalize(vec3(d.x, 0.015, d.z))), smoothstep(0.0, -0.05, d.y));
  gl_FragColor = vec4(c, 1.0);
  ${OUTPUT}
}`;

const FAR_VERT = /* glsl */`
varying vec3 vWp; varying vec3 vN;
void main() {
  vWp = position; vN = normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const FAR_FRAG = /* glsl */`
${COMMON}
${LIGHTING}
uniform sampler2D uFarA, uFarB;
uniform vec4 uFarInfo;
varying vec3 vWp; varying vec3 vN;
void main() {
  vec3 n0 = normalize(vN);
  vec2 uv = ((vWp.xz / uFarInfo.x + 0.5) * uFarInfo.y + 0.5) / (uFarInfo.y + 1.0);
  vec3 a = texture2D(uNoise, vWp.xz / 1500.0).rgb;
  vec3 b = texture2D(uNoise, vec2(vWp.x + vWp.y * 0.7, vWp.z - vWp.y * 0.6) / 390.0).rgb;
  vec3 e = texture2D(uNoise, vec2(vWp.x - vWp.y, vWp.z + vWp.y) / 97.0).rgb;
  float dist = distance(cameraPosition, vWp);
  float detail = 1.0 / (1.0 + dist / 9000.0);
  vec3 n = normalize(n0 + vec3(a.r - 0.5, 0.0, a.g - 0.5) * 0.9 * detail + vec3(b.r - 0.5, 0.0, b.g - 0.5) * 0.9 * detail + vec3(e.r - 0.5, 0.0, e.g - 0.5) * 0.45 * detail);
  float steep = 1.0 - n0.y;
  float rock = smoothstep(0.20, 0.42, steep + (b.b - 0.5) * 0.45 + (e.b - 0.5) * 0.2);
  // Ispod gornje granice šume obronci su tamni od smreka, s čistinama.
  float line = 1560.0 + (a.b - 0.5) * 420.0;
  float wood = (1.0 - smoothstep(line - 130.0, line + 90.0, vWp.y)) * smoothstep(0.36, 0.50, a.b * 0.45 + b.b * 0.55 + steep * 0.5) * (1.0 - smoothstep(0.62, 0.8, steep));
  wood *= smoothstep(0.03, 0.10, steep);
  vec3 alb = mix(vec3(0.90, 0.925, 0.96), vec3(0.20, 0.19, 0.185) * (0.7 + 0.6 * e.b), rock * 0.85);
  alb = mix(alb, mix(vec3(0.045, 0.065, 0.058), vec3(0.30, 0.34, 0.37), smoothstep(0.35, 0.8, e.b) * 0.55), wood * 0.92);
  float s = mix(texture2D(uFarA, uv).r, texture2D(uFarB, uv).r, uShadeMix);
  float lit = 1.0 - smoothstep(-15.0, 15.0, s);
  if (uCloudShadow > 0.0) lit *= 1.0 - uCloudShadow * smoothstep(0.52, 0.66, texture2D(uNoise, (vWp.xz + uCloudOffset * 3.0) / 2300.0).b);
  float dif = sat((dot(n, uSunDir) + 0.1) / 1.1);
  vec3 c = alb * (uSunColor * dif * lit + mix(uAmbGround, uAmbSky, n.y * 0.5 + 0.5) + uSunColor * 0.03);
  gl_FragColor = vec4(applyFog(c, vWp), 1.0);
  ${OUTPUT}
}`;

/** Nebeska kupola i daleki lanci izvan skijališta. */
export class Sky {
  readonly dome: Mesh;
  readonly far: Mesh;
  private readonly farA: DataTexture;
  private readonly farB: DataTexture;
  private readonly rel: Float32Array;
  private readonly heights: Float32Array;
  private readonly n: number;
  private readonly cell: number;

  constructor(env: Environment, m: IMountain) {
    this.dome = new Mesh(new SphereGeometry(1, 48, 24), new ShaderMaterial({
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: { ...env.uniforms }, side: BackSide, depthWrite: false,
    }));
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 20;
    this.dome.name = 'nebo';

    this.n = Math.round(Math.sqrt(m.raw.far.length));
    this.cell = m.data.farSize / (this.n - 1);
    this.heights = m.raw.far;
    this.rel = new Float32Array(this.n * this.n);
    this.farA = this.makeShade();
    this.farB = this.makeShade();
    this.far = new Mesh(this.buildFar(m), new ShaderMaterial({
      vertexShader: FAR_VERT, fragmentShader: FAR_FRAG,
      uniforms: { ...env.uniforms, uFarA: { value: this.farA }, uFarB: { value: this.farB }, uFarInfo: { value: new Vector4(m.data.farSize, this.n - 1, 0, 0) } },
    }));
    this.far.frustumCulled = false;
    this.far.matrixAutoUpdate = false;
    this.far.renderOrder = 10;
    this.far.name = 'daljina';
  }

  private makeShade(): DataTexture {
    const t = new DataTexture(new Uint16Array(this.n * this.n * 2), this.n, this.n, RGFormat, HalfFloatType);
    t.minFilter = t.magFilter = LinearFilter;
    t.wrapS = t.wrapT = ClampToEdgeWrapping;
    return t;
  }

  retarget(dir: Vector3): void {
    (this.farA.image.data as Uint16Array).set(this.farB.image.data as Uint16Array);
    this.farA.needsUpdate = true;
    sweepShadow(this.heights, this.heights, this.n, this.cell, dir, this.rel);
    const d = this.farB.image.data as Uint16Array;
    for (let k = 0; k < this.rel.length; k++) d[k * 2] = DataUtils.toHalfFloat(this.rel[k] as number);
    this.farB.needsUpdate = true;
  }

  /** Mreža daljine; ćelije potpuno unutar skijališta izostavljaju se, a rub se podvlači pod teren. */
  private buildFar(m: IMountain): BufferGeometry {
    const { n, cell } = this;
    const half = m.data.farSize / 2;
    const pos = new Float32Array(n * n * 3), nrm = new Float32Array(n * n * 3);
    const at = (i: number, j: number): number => this.heights[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))] as number;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const x = i * cell - half, z = j * cell - half;
        const r = Math.max(Math.abs(x), Math.abs(z));
        pos[k * 3] = x; pos[k * 3 + 1] = at(i, j) - (r < HALF - 1 ? 14 : r < HALF + 1 ? 0.4 : 0); pos[k * 3 + 2] = z;
        const gx = (at(i - 1, j) - at(i + 1, j)) / (2 * cell), gz = (at(i, j - 1) - at(i, j + 1)) / (2 * cell);
        const inv = 1 / Math.sqrt(gx * gx + gz * gz + 1);
        nrm[k * 3] = gx * inv; nrm[k * 3 + 1] = inv; nrm[k * 3 + 2] = gz * inv;
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const x = (i + 0.5) * cell - half, z = (j + 0.5) * cell - half;
        if (Math.max(Math.abs(x), Math.abs(z)) < HALF - cell) continue;
        const a = j * n + i;
        idx.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(nrm, 3));
    g.setIndex(idx);
    return g;
  }

  dispose(): void {
    for (const m of [this.dome, this.far]) {
      m.removeFromParent();
      m.geometry.dispose();
      (m.material as ShaderMaterial).dispose();
    }
    this.farA.dispose();
    this.farB.dispose();
  }
}
