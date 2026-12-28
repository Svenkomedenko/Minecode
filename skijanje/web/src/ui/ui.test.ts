// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IGameApi, IUI, Settings } from '../shared/contracts';
import type { MountainData } from '../shared/mountain-types';
import { createTranslate } from './i18n';
import { courseShape } from './parts';
import { createUI } from './ui';

const mountain = JSON.parse(readFileSync(join(import.meta.dirname, '../../../shared/planina/planina.json'), 'utf8')) as MountainData;
const settings = { lang: 'hr', conditions: 'day', units: 'kmh', reducedMotion: false } as Settings;
let root: HTMLElement;
let ui: IUI;
let api: IGameApi;

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  root = document.createElement('div');
  document.body.replaceChildren(root);
  const t = createTranslate('hr');
  api = {
    startFree: vi.fn(), startRace: vi.fn(), startTutorial: vi.fn(), restart: vi.fn(), resume: vi.fn(), pause: vi.fn(), toMenu: vi.fn(),
    recover: vi.fn(), boardLift: vi.fn(), skipLift: vi.fn(), getSettings: () => settings, setSettings: vi.fn(), records: () => ({}), clearRecords: vi.fn(), mountain: null,
  };
  ui = createUI(root, api, t);
  ui.show('main');
});
const press = (text: string): void => {
  const b = [...root.querySelectorAll('button')].find((x) => x.textContent?.includes(text));
  if (!b) throw new Error(`Nema gumba ${text}`);
  b.click();
};

describe('tijek izbornika', () => {
  it('slobodna vožnja čeka planinu, zatim nudi sva mjesta početka', () => {
    press('Slobodna vožnja');
    expect(root.textContent).toContain('Planina se još učitava');
    ui.mountainReady(mountain);
    expect(root.querySelectorAll('.row')).toHaveLength(mountain.spawns.length);
    press('Kreni');
    expect(api.startFree).toHaveBeenCalledWith(mountain.spawns[0]?.id);
  });

  it('kraj učitavanja ne izbacuje igrača iz podzaslona', () => {
    ui.show('settings');
    ui.show('main');
    expect(ui.screen).toBe('settings');
  });

  it('utrka se pokreće s odabranom težinom i bez duha kad nema rekorda', () => {
    ui.mountainReady(mountain);
    ui.show('races');
    press('Spust');
    press('Teški');
    press('Na start');
    expect(api.startRace).toHaveBeenCalledWith('spust', 'hard', false);
  });

  it('Escape u pauzi nastavlja, a iz postavki otvorenih u pauzi vraća u pauzu', () => {
    ui.show('none');
    ui.show('pause');
    ui.show('settings');
    const esc = (): boolean => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    esc();
    expect(ui.screen).toBe('pause');
    esc();
    expect(api.resume).toHaveBeenCalledOnce();
  });

  it('dispose uklanja sve elemente', () => {
    ui.dispose();
    expect(root.childElementCount).toBe(0);
  });
});

it('profil utrke pada od starta do cilja', () => {
  for (const race of mountain.races) {
    const c = courseShape(race);
    expect(c.gates).toHaveLength(race.gates.length);
    expect(c.drop).toBeGreaterThan(50);
    expect(c.length).toBeGreaterThan(c.drop);
  }
});
