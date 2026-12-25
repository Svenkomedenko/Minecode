import type { ITextureSource, TextureKey } from '../../shared';
import { SIZE } from './paint';
import { PAINTERS } from './tiles';

/** Pločice nastaju pri prvom traženju i ostaju u međuspremniku. */
export function createTextureSource(): ITextureSource {
  const cache = new Map<TextureKey, Uint8ClampedArray>();
  return {
    size: SIZE,
    pixels(key) {
      let px = cache.get(key);
      if (!px) cache.set(key, (px = PAINTERS[key]().toPixels()));
      return px;
    },
  };
}
