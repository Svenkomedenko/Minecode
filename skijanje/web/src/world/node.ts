/** Samo za testove i alate u Nodeu: ista planina s diska, bez mreže i radnika. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import type { IMountain } from '../shared/contracts';
import type { MountainData } from '../shared/mountain-types';
import { decodeFiles, FILES, type RawFiles } from './decode';
import { createMountain } from './mountain';

export const PLANINA_DIR = fileURLToPath(new URL('../../../shared/planina/', import.meta.url));

export function loadMountainNode(dir = PLANINA_DIR): IMountain {
  const data = JSON.parse(readFileSync(`${dir}planina.json`, 'utf8')) as MountainData;
  const files = Object.fromEntries(FILES.map((f) => [f, new Uint8Array(gunzipSync(readFileSync(`${dir}${f}.bin`)))])) as RawFiles;
  return createMountain(data, decodeFiles(data, files));
}
