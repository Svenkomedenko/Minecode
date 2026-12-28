// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import texts from '../../../shared/tekstovi.json';
import { formatDelta, formatTime } from './format';
import { createTranslate } from './i18n';

const entries = Object.entries(texts as Record<string, Record<string, string>>);
const holders = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? '').sort();

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /(?<!\.test)\.ts$/.test(name) ? [readFileSync(path, 'utf8')] : [];
  });
}
const code = sources(join(import.meta.dirname, '..')).join('\n');

describe('tekstovi', () => {
  it.each(entries)('%s ima oba jezika i jednake oznake', (_key, text) => {
    expect(Object.keys(text).sort()).toEqual(['en', 'hr']);
    expect(text['hr']?.trim()).toBeTruthy();
    expect(text['en']?.trim()).toBeTruthy();
    expect(holders(text['hr'] ?? '')).toEqual(holders(text['en'] ?? ''));
  });

  it('svaki ključ izravno zadan u kodu postoji', () => {
    const table = new Set(entries.map(([k]) => k));
    const used = [...code.matchAll(/(?:\bt|toast)\(\s*'([a-z]+\.[\w.]+)'/g)].map((m) => m[1] ?? '');
    expect(used.length).toBeGreaterThan(80);
    expect(used.filter((k) => !table.has(k))).toEqual([]);
  });

  it('upute obuke postoje za svaki uređaj', () => {
    const t = createTranslate('hr');
    for (const step of ['pole', 'glide', 'wedge', 'wedgeTurn', 'parallel', 'carve', 'tuck', 'hockey', 'jump', 'lift']) {
      for (const part of ['', '.title', '.keyboard', '.gamepad', '.touch']) expect(t.has(`tutorial.${step}${part}`), step + part).toBe(true);
    }
  });

  it('mijenja jezik, javlja promjenu i popunjava oznake', () => {
    const t = createTranslate('hr');
    let changes = 0;
    const off = t.onChange(() => { changes += 1; });
    expect(t('race.gateMissed', { seconds: 4 })).toBe('Propuštena vrata: +4 s');
    t.setLang('en');
    t.setLang('en');
    off();
    t.setLang('hr');
    expect(changes).toBe(1);
    t.setLang('en');
    expect(t('race.gateMissed', { seconds: 4 })).toBe('Missed gate: +4 s');
    expect(t.name({ hr: 'Livada', en: 'Meadow' })).toBe('Meadow');
    expect(t('nema.kljuca')).toBe('nema.kljuca');
  });

  it('oblikuje vrijeme bez 60. sekunde', () => {
    const t = createTranslate('hr');
    expect(formatTime(t, 62.314)).toBe('1:02,31');
    expect(formatTime(t, 59.999)).toBe('1:00,00');
    expect(formatTime(t, 119.6, 0)).toBe('2:00');
    expect(formatDelta(t, -0.42)).toBe('−0,42');
  });
});
