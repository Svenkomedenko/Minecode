import {
  Color, DataTexture, DepthTexture, LessEqualCompare, Matrix4, type IUniform, type Texture, Vector2, Vector3, Vector4,
} from 'three';
import data from '../../../shared/uvjeti.json';
import type { Conditions } from '../shared/contracts';

interface RawPreset {
  sunAzimuth: number; sunElevation: number; sunColor: string; sunIntensity: number;
  ambientSky: string; ambientGround: string; ambientIntensity: number;
  skyZenith: string; skyHorizon: string; skyGlow: string; glowPower: number; glowIntensity: number;
  fogDensity: number; extinction: number[];
  valleyFog: { density: number; base: number; height: number };
  clouds: { cover: number; light: string; dark: string; shadow: number };
  stars: number; moon: number; flood: number; windows: number; snowfall: number; fresh: number;
  wind: number[]; exposure: number;
}

/** Uvjeti prevedeni u linearne boje i vektore, spremni za miješanje. */
export interface Preset {
  sunDir: Vector3; sun: Color; ambientSky: Color; ambientGround: Color;
  zenith: Color; horizon: Color; glow: Color; cloudLight: Color; cloudDark: Color;
  /** gustoća, gustoća u dolini, visina baze, visina opadanja */
  fog: Vector4; extinction: Vector3; wind: Vector2;
  glowPower: number; cover: number; cloudShadow: number; stars: number; moon: number; flood: number; windows: number;
  snowfall: number; fresh: number; exposure: number;
}

const RAD = Math.PI / 180;

function scaled(hex: string, k: number): Color { return new Color(hex).multiplyScalar(k); }

function parse(r: RawPreset): Preset {
  const el = r.sunElevation * RAD;
  const az = r.sunAzimuth * RAD;
  return {
    sunDir: new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)),
    sun: scaled(r.sunColor, r.sunIntensity),
    ambientSky: scaled(r.ambientSky, r.ambientIntensity),
    ambientGround: scaled(r.ambientGround, r.ambientIntensity),
    zenith: new Color(r.skyZenith), horizon: new Color(r.skyHorizon), glow: scaled(r.skyGlow, r.glowIntensity),
    cloudLight: new Color(r.clouds.light), cloudDark: new Color(r.clouds.dark),
    fog: new Vector4(r.fogDensity, r.valleyFog.density, r.valleyFog.base, r.valleyFog.height),
    extinction: new Vector3(r.extinction[0], r.extinction[1], r.extinction[2]),
    wind: new Vector2(r.wind[0], r.wind[1]),
    glowPower: r.glowPower, cover: r.clouds.cover, cloudShadow: r.clouds.shadow, stars: r.stars, moon: r.moon,
    flood: r.flood, windows: r.windows, snowfall: r.snowfall, fresh: r.fresh, exposure: r.exposure,
  };
}

export const PRESETS: Record<Conditions, Preset> = {
  day: parse(data.day), sunset: parse(data.sunset), night: parse(data.night), snow: parse(data.snow),
};

const NUMBERS = ['glowPower', 'cover', 'cloudShadow', 'stars', 'moon', 'flood', 'windows', 'snowfall', 'fresh', 'exposure'] as const;
const COLORS = ['sun', 'ambientSky', 'ambientGround', 'zenith', 'horizon', 'glow', 'cloudLight', 'cloudDark'] as const;

function clonePreset(p: Preset): Preset {
  const c = { ...p };
  for (const k of COLORS) c[k] = p[k].clone();
  c.sunDir = p.sunDir.clone(); c.fog = p.fog.clone(); c.extinction = p.extinction.clone(); c.wind = p.wind.clone();
  return c;
}

function lerpPreset(out: Preset, a: Preset, b: Preset, t: number): void {
  for (const k of COLORS) out[k].lerpColors(a[k], b[k], t);
  for (const k of NUMBERS) out[k] = a[k] + (b[k] - a[k]) * t;
  out.sunDir.lerpVectors(a.sunDir, b.sunDir, t).normalize();
  out.fog.lerpVectors(a.fog, b.fog, t);
  out.extinction.lerpVectors(a.extinction, b.extinction, t);
  out.wind.lerpVectors(a.wind, b.wind, t);
}

function copyPreset(out: Preset, a: Preset): void { lerpPreset(out, a, a, 0); }

/**
 * Stanje svjetla i uniformi koje dijele svi materijali. Svaki materijal drži iste objekte `{ value }`,
 * pa je promjena uvjeta jedan upis bez obilaska scene.
 */
export class Environment {
  readonly now: Preset;
  private readonly from: Preset;
  private to: Preset;
  private t = 1;
  private duration = 0;
  readonly uniforms: Record<string, IUniform>;

  constructor(start: Conditions) {
    this.now = clonePreset(PRESETS[start]);
    this.from = clonePreset(PRESETS[start]);
    this.to = PRESETS[start];
    const p = this.now;
    const white = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    white.needsUpdate = true;
    // Prije prvog crtanja sjena uzorkivač mora imati teksturu s usporedbom, inače WebGL odbija poziv.
    const depth = new DepthTexture(1, 1);
    depth.compareFunction = LessEqualCompare;
    depth.needsUpdate = true;
    this.uniforms = {
      uTime: { value: 0 }, uPixel: { value: 0.001 }, uResolution: { value: new Vector2(1, 1) },
      uSunDir: { value: p.sunDir }, uSunColor: { value: p.sun }, uAmbSky: { value: p.ambientSky }, uAmbGround: { value: p.ambientGround },
      uZenith: { value: p.zenith }, uHorizon: { value: p.horizon }, uGlow: { value: p.glow }, uGlowPower: { value: p.glowPower },
      uFog: { value: p.fog }, uExtinction: { value: p.extinction }, uWind: { value: p.wind }, uCloudOffset: { value: new Vector2() },
      uCloudCover: { value: p.cover }, uCloudLight: { value: p.cloudLight }, uCloudDark: { value: p.cloudDark }, uCloudShadow: { value: p.cloudShadow },
      uStars: { value: p.stars }, uMoon: { value: p.moon }, uFlood: { value: p.flood }, uWindows: { value: p.windows }, uFresh: { value: p.fresh },
      uHeightMap: { value: white as Texture }, uNormalMap: { value: white as Texture }, uMaskMap: { value: white as Texture },
      uLateralMap: { value: white as Texture }, uAuxMap: { value: white as Texture }, uShadeA: { value: white as Texture }, uShadeB: { value: white as Texture },
      uShadeMix: { value: 0 }, uNoise: { value: white as Texture }, uOldTracks: { value: white as Texture },
      uShadowMap: { value: depth as Texture }, uShadowMatrix: { value: new Matrix4() }, uShadowOn: { value: 0 }, uShadowTexel: { value: 1 / 2048 },
    };
    this.white = white;
    this.depth = depth;
  }

  private readonly white: DataTexture;
  private readonly depth: DepthTexture;

  /** Napredak prijelaza 0..1; 1 kad miruje. */
  get blend(): number { return this.t; }

  setConditions(c: Conditions, seconds: number): void {
    copyPreset(this.from, this.now);
    this.to = PRESETS[c];
    this.duration = seconds;
    this.t = seconds > 0 ? 0 : 1;
    this.apply();
  }

  update(dt: number): void {
    const u = this.uniforms;
    if (u.uTime) u.uTime.value = (u.uTime.value as number) + dt;
    // Oblaci na visini putuju brže od vjetra na snijegu.
    const off = u.uCloudOffset?.value as Vector2;
    off.x += this.now.wind.x * dt * 2.2;
    off.y += this.now.wind.y * dt * 2.2;
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.duration);
      this.apply();
    }
  }

  private apply(): void {
    const s = this.t * this.t * (3 - 2 * this.t);
    lerpPreset(this.now, this.from, this.to, s);
    const p = this.now;
    this.set('uGlowPower', p.glowPower); this.set('uCloudCover', p.cover); this.set('uCloudShadow', p.cloudShadow);
    this.set('uStars', p.stars); this.set('uMoon', p.moon); this.set('uFlood', p.flood); this.set('uWindows', p.windows);
    this.set('uFresh', p.fresh); this.set('uShadeMix', s);
  }

  set(name: string, value: unknown): void {
    const u = this.uniforms[name];
    if (u) u.value = value;
  }

  dispose(): void {
    this.white.dispose();
    this.depth.dispose();
  }
}
