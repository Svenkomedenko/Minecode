import type { Difficulty, IGameApi, RecordEntry, Settings } from './shared/contracts';
import { Storage } from './game/storage';
import { createInput, createUI, loadTexts } from './ui';

/**
 * Izbornik se prikazuje prije nego što se išta drugo počne preuzimati. Naredbe zadane prije kraja
 * učitavanja pamte se i izvrše čim je planina spremna, pa igrač nikad ne čeka na izbornik.
 */
class Boot implements IGameApi {
  private game: import('./game/game').Game | null = null;
  private pending: ((g: IGameApi) => void) | null = null;
  constructor(private readonly storage: Storage, private readonly settings: Settings, private readonly onWait: () => void, private readonly onSettings: (s: Settings) => void) {}

  get mountain() { return this.game?.mountain ?? null; }
  get current() { return this.game; }

  attach(g: import('./game/game').Game): void {
    this.game = g;
    const run = this.pending;
    this.pending = null;
    run?.(g);
  }

  private do(run: (g: IGameApi) => void): void {
    if (this.game) { run(this.game); return; }
    this.pending = run;
    this.onWait();
  }

  startFree(spawnId: string): void { this.do((g) => g.startFree(spawnId)); }
  startRace(raceId: string, difficulty: Difficulty, ghost: boolean): void { this.do((g) => g.startRace(raceId, difficulty, ghost)); }
  startTutorial(): void { this.do((g) => g.startTutorial()); }
  restart(): void { this.game?.restart(); }
  resume(): void { this.game?.resume(); }
  pause(): void { this.game?.pause(); }
  toMenu(): void { this.pending = null; this.game?.toMenu(); }
  recover(): void { this.game?.recover(); }
  boardLift(): void { this.game?.boardLift(); }
  skipLift(): void { this.game?.skipLift(); }
  getSettings(): Settings { return this.settings; }
  setSettings(patch: Partial<Settings>): void {
    if (this.game) this.game.setSettings(patch);
    else { Object.assign(this.settings, patch); this.storage.saveSettings(this.settings); }
    this.onSettings(this.settings);
  }
  records(): Record<string, RecordEntry> { return this.storage.records; }
  clearRecords(): void { this.storage.clearRecords(); }
}

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#platno');
  const root = document.querySelector<HTMLElement>('#sucelje');
  if (!canvas || !root) throw new Error('Nedostaje osnovna struktura stranice.');

  const storage = new Storage();
  const settings = storage.settings();
  const t = await loadTexts();
  const api = new Boot(storage, settings, () => ui.show('loading'), (s) => { if (t.lang !== s.lang) t.setLang(s.lang); });
  t.setLang(settings.lang);
  const ui = createUI(root, api, t);
  ui.show('main');
  performance.mark('izbornik');

  const { load } = await import('./game/load');
  const game = await load({ canvas, root, ui, storage, settings, createInput, onProgress: (p) => ui.setProgress(p) });
  ui.mountainReady(game.mountain);
  api.attach(game);
  performance.mark('spremno');
}

boot().catch((error: unknown) => {
  console.error(error);
  document.documentElement.dataset.greska = '1';
  const box = document.querySelector<HTMLElement>('#greska');
  if (box) box.hidden = false;
});
