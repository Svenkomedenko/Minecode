import type { IInput, IUI, Settings } from '../shared/contracts';
import type { RaceData } from '../shared/mountain-types';
import type { PhysicsConfig } from '../shared/physics-config';
import { createAudio } from '../audio';
import { loadModels } from '../render';
import { loadMountain } from '../world';
import { applyMedals, Game } from './game';
import type { Storage } from './storage';

interface LoadOptions {
  canvas: HTMLCanvasElement;
  root: HTMLElement;
  ui: IUI;
  storage: Storage;
  settings: Settings;
  createInput: (canvas: HTMLCanvasElement, root: HTMLElement, getSettings: () => Settings) => IInput;
  onProgress: (p: number) => void;
}

declare global {
  interface Window { bijeliRub?: Game }
}

async function json<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Neuspjelo učitavanje: ${url} (${r.status})`);
  return (await r.json()) as T;
}

export async function load(o: LoadOptions): Promise<Game> {
  const base = new URL('shared/', document.baseURI).href;
  let mountainPart = 0;
  let modelPart = 0;
  const report = (): void => o.onProgress(mountainPart * 0.65 + modelPart * 0.25);
  const [mountain, models, physics, medals] = await Promise.all([
    loadMountain(`${base}planina/`, (p) => { mountainPart = p; report(); }),
    loadModels(`${base}modeli/`).then((m) => { modelPart = 1; report(); return m; }),
    json<PhysicsConfig>(`${base}fizika.json`),
    json<Record<string, RaceData['medals']>>(`${base}medalje.json`),
  ]);
  applyMedals(mountain.data.races, medals);

  const audio = createAudio(`${base}zvuk/`);
  audio.applySettings(o.settings);
  const input = o.createInput(o.canvas, o.root, () => o.settings);
  const unlock = (): void => {
    removeEventListener('pointerdown', unlock);
    removeEventListener('keydown', unlock);
    void audio.unlock();
  };
  addEventListener('pointerdown', unlock);
  addEventListener('keydown', unlock);

  o.root.addEventListener('ui-klik', () => audio.cue('click'));

  const game = new Game({ canvas: o.canvas, mountain, models, physics, ui: o.ui, input, audio, storage: o.storage, settings: o.settings });
  await game.start();
  o.onProgress(1);
  // Ispitni pristup za Playwright; ne otkriva ništa osim onoga što igra ionako drži u memoriji.
  if (new URLSearchParams(location.search).has('test')) window.bijeliRub = game;
  return game;
}
