import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadMountainNode } from '../world/node';
import { SHARED_DIR, testConfig } from './config.testing';
import { buildGolden, type GoldenFile } from './golden';

const FILE = `${SHARED_DIR}provjera-fizike.json`;

describe('referentne vožnje', () => {
  it('odgovaraju spremljenima (obnova: tools/ugodi-voznju.sh)', () => {
    const fresh = buildGolden(loadMountainNode(), testConfig);
    if (process.env['GOLDEN'] === '1') {
      const text = JSON.stringify(fresh, null, 1).replace(/\[\s+(-?[\d.e+-]+(?:,\s+-?[\d.e+-]+)*)\s+\]/g, (_all, inner: string) => `[${inner.replace(/\s+/g, '')}]`);
      writeFileSync(FILE, `${text}\n`);
    }
    expect(existsSync(FILE)).toBe(true);
    const saved = JSON.parse(readFileSync(FILE, 'utf8')) as GoldenFile;
    expect(saved.scenarios.map((s) => s.name)).toEqual(fresh.scenarios.map((s) => s.name));
    saved.scenarios.forEach((s, i) => expect(fresh.scenarios[i]?.samples, s.name).toEqual(s.samples));
    expect(saved).toEqual(fresh);
    // Zajedno moraju proći kroz sva tri načina gibanja; inače provjera u GDScriptu ne pokriva let i pad.
    const modes = new Set(saved.scenarios.flatMap((s) => s.samples.map((q) => q[11])));
    expect([...modes].sort()).toEqual([0, 1, 2]);
  });
});
