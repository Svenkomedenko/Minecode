import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, DoubleSide, GLSL3, Group, Mesh, Points,
  RawShaderMaterial, type Camera, type IUniform, type Vector3,
} from 'three';
import { mulberry32 } from '../shared';
import { HEAD, OUTPUT, SKY } from './glsl';
import type { SharedUniforms } from './uniforms';

/** Visina gornje plohe mora oluje, ispod najnižih otoka. */
export const SEA_LEVEL = -12;
const SEA_RADIUS = 700;
const STARS = 460;

const DOME_VERTEX = /* glsl */ `${HEAD}
in vec3 position;
uniform mat4 uUnproject;
out vec3 vDir;
void main() {
  // Trokut preko cijelog zaslona na najvećoj dubini: boji samo piksele bez terena.
  gl_Position = vec4(position.xy, 1.0, 1.0);
  vec4 d = uUnproject * vec4(position.xy, 1.0, 1.0);
  vDir = d.xyz / d.w;
}
`;

const DOME_FRAGMENT = /* glsl */ `${HEAD}
${SKY}${OUTPUT}
uniform vec3 uMoonDir, uSea, uSun, uAmbient;
uniform sampler2D uNoise;
uniform float uTime, uDetail, uStars;
in vec3 vDir;
out vec4 outColor;

// Disk s mijenom: osvijetljena strana prelazi u tamnu preko nagnutog ruba.
vec3 moon(vec3 d, vec3 at, float size, vec3 tint, float phase, inout float cover) {
  vec3 u = normalize(cross(vec3(0.0, 1.0, 0.13), at)), v = cross(at, u);
  vec2 p = vec2(dot(d, u), dot(d, v)) / size;
  float r = length(p);
  if (dot(d, at) < 0.0 || r > 3.0) return vec3(0.0);
  float disk = smoothstep(1.0, 0.93, r);
  float lit = smoothstep(-0.12, 0.2, p.x + phase * sqrt(max(1.0 - p.y * p.y, 0.0)));
  float mark = 0.86 + 0.14 * smoothstep(0.1, 0.0, abs(length(p - vec2(0.25, 0.15)) - 0.42));
  cover = max(cover, disk);
  return tint * (disk * (0.06 + lit * mark) + 0.07 * exp(-r * 1.6));
}

void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyBase(d);
  float clear = 1.0 - uVeil;
  float above = smoothstep(-0.02, 0.06, d.y) * clear;
  if (above > 0.0) {
    // Dugi pramenovi vjetra visoko iznad otoka.
    vec2 p = d.xz / (d.y + 0.22);
    vec2 q = vec2(p.x + p.y, (p.x - p.y) * 3.2) * 0.055 + uTime * vec2(0.0011, 0.0004);
    float wisp = texture(uNoise, q).r;
    if (uDetail > 0.5) wisp = wisp * 0.62 + texture(uNoise, q * 2.7 + 0.31).g * 0.38;
    wisp = smoothstep(0.5, 0.78, wisp) * above;
    c = mix(c, uSea * 1.05 + uHalo * 0.25, wisp * 0.62);
    float cover = 0.0;
    float night = smoothstep(0.0, 1.0, uStars);
    vec3 m = moon(d, uMoonDir, 0.05, vec3(1.0, 0.86, 0.62), 0.45, cover);
    vec3 second = normalize(uMoonDir + vec3(0.12, 0.22, 0.42));
    m += moon(d, second, 0.026, vec3(0.42, 0.95, 0.86), -0.1, cover);
    c = mix(c, c * 0.35, cover * night) + m * night * above;
    // Sunce s mekim rubom i tankim prstenom.
    float s = distance(d, uSunDir);
    float disk = smoothstep(0.056, 0.05, s);
    float ring = smoothstep(0.012, 0.0, abs(s - 0.092)) * 0.22;
    float day = smoothstep(0.03, 0.2, max(uSun.r, uSun.g) );
    c += (vec3(1.0, 0.9, 0.66) * disk * 1.5 + uHalo * ring) * above * day;
  }
  outColor = toScreen(c, 1.0);
}
`;

const SEA_VERTEX = /* glsl */ `${HEAD}
in vec3 position;
uniform mat4 projectionMatrix, viewMatrix, modelMatrix;
uniform vec3 cameraPosition;
out vec3 vRel;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vRel = w.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const SEA_FRAGMENT = /* glsl */ `${HEAD}
${SKY}${OUTPUT}
uniform vec3 uSea, uSun, uBolt, uLightDir;
uniform vec3 cameraPosition;
uniform vec2 uFog;
uniform sampler2D uNoise;
uniform float uTime, uDetail;
in vec3 vRel;
out vec4 outColor;

float billow(vec2 p) {
  float h = texture(uNoise, p / 260.0 + uTime * vec2(0.0016, 0.0009)).r * 0.62;
  h += texture(uNoise, p.yx / 96.0 - uTime * vec2(0.0021, 0.0032)).g * 0.38;
  return h;
}

void main() {
  vec2 p = vRel.xz + cameraPosition.xz;
  float h = billow(p);
  // Razlika visine prema svjetlu daje oblacima obasjanu i zasjenjenu stranu.
  float side = h - billow(p + normalize(uLightDir.xz + 0.001) * 9.0);
  if (uDetail > 0.5) h += (texture(uNoise, p / 37.0 + uTime * 0.004).r - 0.5) * 0.14;
  float top = smoothstep(0.32, 0.72, h);
  vec3 c = mix(uDeep, uSea, top);
  c *= 1.0 + clamp(side * 3.2, -0.45, 0.6);
  c += uSun * 0.12 * top;
  // Munja svijetli iz dubine, jače kroz tanke dijelove oblaka.
  float far = distance(p, uBolt.xy);
  c += vec3(0.55, 0.72, 1.0) * uBolt.z * exp(-far * far / 5200.0) * (1.25 - top);
  c = mix(c, uVeilColor, uVeil);
  float d = length(vRel);
  float fade = smoothstep(uFog.x * 1.3, max(uFog.y * 2.4, 260.0), d);
  c = mix(c, skyBase(vRel / d), fade);
  outColor = toScreen(c, 1.0);
}
`;

const STAR_VERTEX = /* glsl */ `${HEAD}
in vec3 position;
in vec2 aStar;
uniform mat4 projectionMatrix, viewMatrix;
uniform float uTime, uStars, uPixel;
out float vBright;
out float vTint;
void main() {
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
  float twinkle = 0.75 + 0.25 * sin(uTime * (1.0 + aStar.y * 2.0) + aStar.x * 40.0);
  vBright = uStars * twinkle * (0.35 + aStar.x * 0.75) * smoothstep(0.0, 0.25, position.y);
  vTint = aStar.y;
  gl_PointSize = (1.6 + aStar.x * aStar.x * 3.2) * uPixel;
}
`;

const STAR_FRAGMENT = /* glsl */ `${HEAD}
uniform float uVeil;
in float vBright;
in float vTint;
out vec4 outColor;
void main() {
  vec2 p = abs(gl_PointCoord - 0.5) * 2.0;
  // Četverokraka iskra umjesto kvadratne točke.
  float a = clamp(1.0 - (p.x + p.y + p.x * p.y * 6.0), 0.0, 1.0);
  outColor = vec4(mix(vec3(1.0, 0.88, 0.7), vec3(0.66, 0.94, 1.0), vTint) * a * vBright * (1.0 - uVeil), 1.0);
}
`;

/** Nebo, zvijezde i more oluje; prati kameru i nema svoje svjetlo. */
export class Sky {
  readonly root = new Group();
  private readonly dome: Mesh<BufferGeometry, RawShaderMaterial>;
  private readonly sea: Mesh<CircleGeometry, RawShaderMaterial>;
  private readonly stars: Points<BufferGeometry, RawShaderMaterial>;
  private readonly pixel: IUniform<number> = { value: 1 };
  private nextBolt = 6;
  private boltAge = 10;

  constructor(private readonly shared: SharedUniforms, private readonly camera: Camera) {
    const uniforms = shared.record();
    const full = new BufferGeometry();
    full.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.dome = new Mesh(full, new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: DOME_VERTEX, fragmentShader: DOME_FRAGMENT, depthWrite: false,
      uniforms: { ...uniforms, uUnproject: { value: this.camera.matrixWorld.clone() } },
    }));
    // Nakon terena: skupi sjenčar neba računa se samo gdje se nebo stvarno vidi.
    this.dome.renderOrder = 20;

    const disc = new CircleGeometry(SEA_RADIUS, 40);
    disc.rotateX(-Math.PI / 2);
    this.sea = new Mesh(disc, new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: SEA_VERTEX, fragmentShader: SEA_FRAGMENT, side: DoubleSide, uniforms,
    }));
    this.sea.renderOrder = 10;

    this.stars = new Points(starField(), new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: STAR_VERTEX, fragmentShader: STAR_FRAGMENT,
      uniforms: { ...uniforms, uPixel: this.pixel }, transparent: true, depthWrite: false, blending: AdditiveBlending,
    }));
    this.stars.renderOrder = 21;
    for (const m of [this.dome, this.sea, this.stars]) m.frustumCulled = false;
    this.root.add(this.dome, this.sea, this.stars);
  }

  setPixelRatio(ratio: number): void {
    this.pixel.value = Math.max(1, ratio);
  }

  update(dt: number, eye: Vector3): void {
    this.sea.position.set(eye.x, SEA_LEVEL, eye.z);
    this.stars.visible = this.shared.uStars.value > 0.02;
    const unproject = this.dome.material.uniforms['uUnproject']!.value as Camera['matrixWorld'];
    // Smjer pogleda bez pomaka kamere: rotacija * obrnuta projekcija.
    unproject.extractRotation(this.camera.matrixWorld).multiply(this.camera.projectionMatrixInverse);
    this.lightning(dt, eye);
  }

  /** Rijetke munje: dvostruki bljesak, zatim duga stanka. */
  private lightning(dt: number, eye: Vector3): void {
    this.boltAge += dt;
    this.nextBolt -= dt;
    const bolt = this.shared.uBolt.value;
    if (this.nextBolt <= 0) {
      const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 190;
      bolt.x = eye.x + Math.cos(a) * r;
      bolt.y = eye.z + Math.sin(a) * r;
      this.boltAge = 0;
      this.nextBolt = 7 + Math.random() * 16;
    }
    const t = this.boltAge;
    bolt.z = t > 1.4 ? 0 : (t < 0.09 ? 1 : t < 0.16 ? 0.25 : t < 0.26 ? 1.3 : 1.3 * Math.exp(-(t - 0.26) * 5)) * 1.1;
  }

  dispose(): void {
    for (const m of [this.dome, this.sea, this.stars]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}

function starField(): BufferGeometry {
  const r = mulberry32(6061);
  const pos = new Float32Array(STARS * 3), star = new Float32Array(STARS * 2);
  for (let i = 0; i < STARS; i++) {
    const a = r() * Math.PI * 2, y = r() ** 1.2, h = Math.sqrt(1 - y * y);
    pos.set([Math.cos(a) * h, y, Math.sin(a) * h], i * 3);
    star.set([r() ** 3, r()], i * 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aStar', new BufferAttribute(star, 2));
  return g;
}
