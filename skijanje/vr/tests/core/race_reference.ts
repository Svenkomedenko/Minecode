/**
 * Vremena protivnika u izvornom modelu, za usporedbu s prijenosom u GDScript. Pokretanje iz web/:
 *   npx esbuild ../vr/tests/core/race_reference.ts --bundle --platform=node --format=esm --outfile=src/world/.utrke.mjs \
 *     && node src/world/.utrke.mjs > ../vr/tests/core/utrke.json; rm src/world/.utrke.mjs
 * Izlaz mora biti u src/world jer učitavač planine traži podatke u odnosu na vlastitu datoteku.
 */
import { createSkier } from '../../../web/src/physics';
import { testConfig as cfg } from '../../../web/src/physics/config.testing';
import { createFreeSkierDriver } from '../../../web/src/race';
import { buildField } from '../../../web/src/race/session';
import { loadMountainNode } from '../../../web/src/world/node';

const m = loadMountainNode();
const races: Record<string, Record<string, { times: (number | null)[]; missed: number[] }>> = {};
for (const race of m.data.races) {
  const levels: (typeof races)[string] = {};
  for (const level of ['easy', 'medium', 'hard'] as const) {
    const field = buildField(race, m, cfg, createSkier, level);
    for (let k = 0; k < 60 * 240 && field.some((o) => o.racer.time === null); k++) for (const o of field) o.update(1 / 60);
    levels[level] = { times: field.map((o) => o.racer.time), missed: field.map((o) => o.racer.missed) };
  }
  races[race.id] = levels;
}
const free: Record<string, number> = {};
for (const style of ['beginner', 'child', 'parallel', 'carver'] as const) {
  const d = createFreeSkierDriver(m, cfg, 'smrekova', 1, style);
  d.respawn(0.35);
  let k = 0;
  while (k < 60 * 700 && !d.finished) { d.update(1 / 60); k++; }
  free[style] = k / 60;
}
console.log(JSON.stringify({ races, free }, null, 1));
