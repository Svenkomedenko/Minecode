import type { GhostTrack, RecordEntry, Settings } from '../shared/contracts';

const KEY = 'bijeli-rub:v1';

interface Saved {
  settings: Partial<Settings>;
  records: Record<string, RecordEntry>;
  tutorialDone: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  lang: 'hr', quality: 'auto', camera: 'third', fov: 72,
  master: 0.8, music: 0.5, effects: 0.9, musicOn: true,
  conditions: 'day', assist: true, invertY: false, touchSteer: 'buttons', reducedMotion: false, units: 'kmh',
};

function read(): Saved {
  const empty: Saved = { settings: {}, records: {}, tutorialDone: false };
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...empty, ...(JSON.parse(raw) as Partial<Saved>) } : empty;
  } catch {
    // Privatni način rada ili oštećen zapis: igra mora raditi i bez spremanja.
    return empty;
  }
}

/** Postavke, rekordi i duhovi u localStorageu. Duh je Float32 zapisan u base64 (oko 30 kB po utrci). */
export class Storage {
  private data = read();

  settings(): Settings {
    const browser = navigator.language.toLowerCase();
    const lang = /^(hr|bs|sr)/.test(browser) ? 'hr' : 'en';
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    return { ...DEFAULT_SETTINGS, lang, reducedMotion, ...this.data.settings };
  }

  saveSettings(s: Settings): void { this.data.settings = s; this.write(); }

  get records(): Record<string, RecordEntry> { return this.data.records; }

  setRecord(raceId: string, entry: RecordEntry): void { this.data.records[raceId] = entry; this.write(); }

  get tutorialDone(): boolean { return this.data.tutorialDone; }

  finishTutorial(): void { this.data.tutorialDone = true; this.write(); }

  clearRecords(): void {
    for (const id of Object.keys(this.data.records)) this.remove(`${KEY}:duh:${id}`);
    this.data.records = {};
    this.write();
  }

  saveGhost(g: GhostTrack): void {
    const bytes = new Uint8Array(g.samples.buffer, g.samples.byteOffset, g.samples.byteLength);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
    this.put(`${KEY}:duh:${g.raceId}`, JSON.stringify({ time: g.time, data: btoa(bin) }));
  }

  ghost(raceId: string): GhostTrack | null {
    try {
      const raw = localStorage.getItem(`${KEY}:duh:${raceId}`);
      if (!raw) return null;
      const { time, data } = JSON.parse(raw) as { time: number; data: string };
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      return { raceId, time, samples: new Float32Array(bytes.buffer) };
    } catch {
      return null;
    }
  }

  private write(): void { this.put(KEY, JSON.stringify(this.data)); }

  private put(key: string, value: string): void {
    try { localStorage.setItem(key, value); } catch { /* Pun ili nedostupan prostor ne smije prekinuti igru. */ }
  }

  private remove(key: string): void {
    try { localStorage.removeItem(key); } catch { /* Isto kao gore. */ }
  }
}
