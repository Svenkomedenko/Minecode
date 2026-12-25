import {
  DataArrayTexture, DoubleSide, GLSL3, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RawShaderMaterial,
  RepeatWrapping, UnsignedByteType, Vector2, Vector3, type IUniform,
} from 'three';
import type { ITextureSource } from '../shared';
import { FOG, HEAD, LIGHT, OUTPUT, SKY } from './glsl';
import { LAYER_GLOW, TEXTURE_KEYS } from './textures/keys';
import type { SharedUniforms } from './uniforms';

const VERTEX = /* glsl */ `${HEAD}
in uvec2 aData;
uniform mat4 projectionMatrix, viewMatrix, modelMatrix;
uniform vec3 cameraPosition;
uniform float uTime;
uniform float uGlow[${TEXTURE_KEYS.length}];
out vec2 vUv;
out vec3 vRel;
out vec3 vLight;
flat out vec3 vNormal;
flat out float vLayer;
flat out float vGlow;
const vec3 NORMAL[7] = vec3[7](vec3(1,0,0), vec3(-1,0,0), vec3(0,1,0), vec3(0,-1,0), vec3(0,0,1), vec3(0,0,-1), vec3(0,1,0));
const vec3 RIGHT[7] = vec3[7](vec3(0,0,-1), vec3(0,0,1), vec3(1,0,0), vec3(1,0,0), vec3(1,0,0), vec3(-1,0,0), vec3(0));
const vec3 DOWN[7] = vec3[7](vec3(0,-1,0), vec3(0,-1,0), vec3(0,0,1), vec3(0,0,-1), vec3(0,-1,0), vec3(0,-1,0), vec3(0));
const float SHADE[4] = float[4](0.42, 0.62, 0.81, 1.0);
void main() {
  uint a = aData.x, b = aData.y;
  int dir = int(a >> 29u);
  vec3 p = vec3(float(a & 511u), float((a >> 18u) & 2047u), float((a >> 9u) & 511u)) / 16.0;
  vUv = vec2(float((b >> 7u) & 31u), float((b >> 12u) & 127u));
  // Neznatno proširenje plohe zatvara pukotine na T-spojevima spojenih ploha.
  p += (RIGHT[dir] * sign(vUv.x - 0.5) + DOWN[dir] * sign(vUv.y - 0.5)) * 0.0015;
  vec4 world = modelMatrix * vec4(p, 1.0);
  if ((b >> 31u) == 1u) {
    float w = uTime * 1.7 + world.x * 0.35 + world.z * 0.22;
    world.xz += vec2(0.075, 0.05) * (sin(w) + 0.5 * sin(w * 2.3 + world.x)) + vec2(0.03, 0.02);
  }
  int layer = int(b & 127u);
  vLayer = float(layer);
  vGlow = uGlow[layer];
  vNormal = NORMAL[dir];
  vLight = vec3(float((b >> 21u) & 31u) * 0.5, float((b >> 26u) & 31u) * 0.5, SHADE[(b >> 19u) & 3u]);
  vRel = world.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FRAGMENT = /* glsl */ `${HEAD}
precision highp sampler2DArray;
${SKY}${FOG}${LIGHT}${OUTPUT}
uniform sampler2DArray uTiles;
uniform sampler2D uNoise;
uniform vec3 cameraPosition;
uniform vec4 uWave;
uniform float uWaveAmp;
#ifdef ITEM
uniform vec2 uItemLight;
#endif
in vec2 vUv;
in vec3 vRel;
in vec3 vLight;
flat in vec3 vNormal;
flat in float vLayer;
flat in float vGlow;
out vec4 outColor;
void main() {
  vec4 t = texture(uTiles, vec3(vUv, vLayer));
#ifdef CUTOUT
  if (t.a < 0.5) discard;
#endif
  vec3 base = t.rgb * t.rgb;
#ifdef ITEM
  vec3 c = base * lightOf(normalize(vNormal), uItemLight.x, uItemLight.y) * vLight.z;
#else
  vec3 world = vRel + cameraPosition;
  // Krupni tonovi preko više blokova skrivaju ponavljanje pločice.
  float tone = texture(uNoise, (world.xz + world.y * vec2(0.7, -0.7)) / 47.0).r;
  base *= 0.8 + tone * 0.4;
  vec3 c = base * lightOf(vNormal, vLight.x, vLight.y) * vLight.z;
#endif
  c += base * vGlow * smoothstep(0.35, 0.85, max(t.r, t.g)) * 1.1;
#ifndef ITEM
  if (uWaveAmp > 0.0) {
    float d = distance(world, uWave.xyz);
    float ring = smoothstep(3.5, 0.0, abs(d - uWave.w)) + 0.25 * smoothstep(uWave.w, uWave.w - 14.0, d);
    c += (vec3(0.16, 0.75, 0.5) + base) * ring * uWaveAmp;
  }
  c = withFog(c, vRel);
#endif
  outColor = toScreen(c, 1.0);
}
`;

const WATER_FRAGMENT = /* glsl */ `${HEAD}
precision highp sampler2DArray;
${SKY}${FOG}${LIGHT}${OUTPUT}
uniform sampler2DArray uTiles;
uniform sampler2D uNoise;
uniform vec3 cameraPosition;
uniform float uTime;
in vec2 vUv;
in vec3 vRel;
in vec3 vLight;
flat in vec3 vNormal;
flat in float vLayer;
out vec4 outColor;
void main() {
  vec3 world = vRel + cameraPosition;
  vec2 p = abs(vNormal.y) > 0.5 ? world.xz : vec2(world.x + world.z, world.y * 0.6 + uTime * 0.25);
  vec2 n1 = texture(uNoise, p / 19.0 + uTime * vec2(0.011, 0.007)).rg;
  vec2 n2 = texture(uNoise, p.yx / 11.0 - uTime * vec2(0.013, 0.009)).rg;
  vec2 slope = (n1 + n2 - 1.0);
  // Pločica daje samo blagi potez; oblik valova dolazi iz šuma pa se ne vidi ponavljanje.
  vec3 t = mix(vec3(0.2, 0.5, 0.68), texture(uTiles, vec3(vUv + slope * 0.35 + uTime * 0.02, vLayer)).rgb, 0.45);
  vec3 n = normalize(vNormal + vec3(slope.x, 0.0, slope.y) * 0.55);
  vec3 light = lightOf(vNormal, vLight.x, vLight.y);
  vec3 dir = normalize(vRel);
  if (!gl_FrontFacing) n = -n;
  float fresnel = 0.06 + 0.7 * pow(1.0 - max(dot(n, -dir), 0.0), 3.0);
  vec3 bounce = reflect(dir, n);
  bounce.y = abs(bounce.y);
  float open = smoothstep(0.4, 1.0, vLight.x / 15.0);
  vec3 c = t * t * light * 1.1;
  c = mix(c, skyBase(bounce), fresnel * open);
  // Svijetle krijeste valova.
  float crest = smoothstep(0.62, 0.7, n1.r * 0.5 + n2.g * 0.5);
  c += light * crest * 0.16;
  c += uSun * pow(max(dot(bounce, uLightDir), 0.0), 90.0) * 2.5 * open;
  c = withFog(c, vRel);
  outColor = toScreen(c, gl_FrontFacing ? 0.76 + fresnel * 0.22 : 0.62);
}
`;

/** Teksture blokova u jednom polju slojeva: spojene plohe ponavljaju pločicu bez curenja susjeda iz atlasa. */
function tileArray(source: ITextureSource): DataArrayTexture {
  const n = source.size, stride = n * n * 4;
  const data = new Uint8Array(stride * TEXTURE_KEYS.length);
  TEXTURE_KEYS.forEach((key, i) => data.set(source.pixels(key), i * stride));
  const t = new DataArrayTexture(data, n, n, TEXTURE_KEYS.length);
  t.format = RGBAFormat;
  t.type = UnsignedByteType;
  t.wrapS = t.wrapT = RepeatWrapping;
  // Linearno uvećanje čuva meke poteze kista umjesto oštrih kvadratića.
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Materijali svijeta i predmeta u ruci koji čitaju zbijene vrhove. */
export class BlockMaterials {
  readonly tiles: DataArrayTexture;
  readonly opaque: RawShaderMaterial;
  readonly cutout: RawShaderMaterial;
  readonly water: RawShaderMaterial;
  /** Blok u ruci: vlastito svjetlo, bez magle. */
  readonly item: RawShaderMaterial;
  readonly itemLight: IUniform<Vector2> = { value: new Vector2(15, 0) };

  constructor(source: ITextureSource, shared: SharedUniforms) {
    this.tiles = tileArray(source);
    const uniforms: Record<string, IUniform> = { ...shared.record(), uTiles: { value: this.tiles }, uGlow: { value: LAYER_GLOW } };
    const base = { glslVersion: GLSL3, vertexShader: VERTEX, uniforms };
    this.opaque = new RawShaderMaterial({ ...base, fragmentShader: FRAGMENT });
    this.cutout = new RawShaderMaterial({ ...base, fragmentShader: FRAGMENT, defines: { CUTOUT: 1 } });
    this.water = new RawShaderMaterial({ ...base, fragmentShader: WATER_FRAGMENT, transparent: true, side: DoubleSide });
    this.water.forceSinglePass = true;
    this.item = new RawShaderMaterial({
      ...base,
      fragmentShader: FRAGMENT,
      defines: { CUTOUT: 1, ITEM: 1 },
      uniforms: { ...uniforms, uItemLight: this.itemLight, uLightDir: { value: HAND_LIGHT_DIR } },
    });
  }

  setAnisotropy(value: number): void {
    if (this.tiles.anisotropy === value) return;
    this.tiles.anisotropy = value;
    this.tiles.needsUpdate = true;
  }

  dispose(): void {
    this.tiles.dispose();
    for (const m of [this.opaque, this.cutout, this.water, this.item]) m.dispose();
  }
}

/** Ruka se osvjetljava iz smjera vezanog uz pogled, da oblik uvijek ostane čitljiv. */
export const HAND_LIGHT_DIR = new Vector3(-0.35, 0.8, 0.5).normalize();
