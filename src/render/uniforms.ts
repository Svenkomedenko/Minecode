import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, RGFormat, RepeatWrapping, UnsignedByteType, Vector2, Vector3, Vector4, type IUniform } from 'three';
import type { DayCycle, Rgb3 } from './environment';
import { blotches } from './textures/paint';

const NOISE_SIZE = 128;

/** Beskrajno ponovljiv šum za oblake, valove i krupne tonove tla. */
function noiseTexture(): DataTexture {
  const data = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 2);
  const k = 32 / NOISE_SIZE;
  const a = blotches(401, 4), b = blotches(409, 12), c = blotches(419, 7), d = blotches(421, 20);
  for (let y = 0; y < NOISE_SIZE; y++)
    for (let x = 0; x < NOISE_SIZE; x++) {
      const i = (x + y * NOISE_SIZE) * 2;
      data[i] = (a(x * k, y * k) * 0.68 + b(x * k, y * k) * 0.32) * 255;
      data[i + 1] = (c(x * k, y * k) * 0.6 + d(x * k, y * k) * 0.4) * 255;
    }
  const t = new DataTexture(data, NOISE_SIZE, NOISE_SIZE, RGFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

const color = (): IUniform<Color> => ({ value: new Color() });
const vector = (): IUniform<Vector3> => ({ value: new Vector3() });

/** Uniforme koje dijele svi materijali scene; svaki materijal drži iste objekte. */
export class SharedUniforms {
  readonly uZenith = color();
  readonly uHorizon = color();
  readonly uSea = color();
  readonly uDeep = color();
  readonly uHalo = color();
  readonly uSun = color();
  readonly uAmbient = color();
  readonly uBounce = color();
  readonly uSunDir = vector();
  readonly uMoonDir = vector();
  readonly uLightDir = vector();
  /** Koprena vode ili oluje preko cijelog neba i magle. */
  readonly uVeilColor = color();
  readonly uVeil: IUniform<number> = { value: 0 };
  readonly uFog: IUniform<Vector2> = { value: new Vector2(60, 120) };
  readonly uTime: IUniform<number> = { value: 0 };
  readonly uStars: IUniform<number> = { value: 0 };
  /** 0 = štedljivo, 1 = svi ukrasi. */
  readonly uDetail: IUniform<number> = { value: 1 };
  readonly uNoise: IUniform<DataTexture> = { value: noiseTexture() };
  /** Val života: središte i polumjer; uWaveAmp je jačina. */
  readonly uWave: IUniform<Vector4> = { value: new Vector4() };
  readonly uWaveAmp: IUniform<number> = { value: 0 };
  /** Munja u moru oluje: x, z i jačina. */
  readonly uBolt = vector();

  apply(day: DayCycle): void {
    set(this.uZenith.value, day.zenith);
    set(this.uHorizon.value, day.horizon);
    set(this.uSea.value, day.sea);
    set(this.uDeep.value, day.deep);
    set(this.uHalo.value, day.halo);
    set(this.uSun.value, day.sun);
    set(this.uAmbient.value, day.ambient);
    set(this.uBounce.value, day.bounce);
    this.uSunDir.value.fromArray(day.sunDir);
    this.uMoonDir.value.fromArray(day.moonDir);
    this.uLightDir.value.fromArray(day.lightDir);
    this.uStars.value = day.stars;
  }

  /** Imenovani zapis za materijal; neiskorištene uniforme three.js preskače. */
  record(): Record<string, IUniform> {
    return Object.fromEntries(Object.entries(this)) as Record<string, IUniform>;
  }

  dispose(): void {
    this.uNoise.value.dispose();
  }
}

const set = (c: Color, v: Rgb3): void => {
  c.r = v[0];
  c.g = v[1];
  c.b = v[2];
};
