export interface Settings {
  /** Vidljivost u chunkovima, 3..10. */
  viewDistance: number;
  /** Okomito vidno polje u stupnjevima, 55..100. */
  fov: number;
  quality: 'low' | 'medium' | 'high';
  mouseSensitivity: number;
  touchSensitivity: number;
  invertY: boolean;
  masterVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  musicVolume: number;
  showStats: boolean;
  touchControls: 'auto' | 'on' | 'off';
  leftHanded: boolean;
  /** Veličina dodirnih gumba 0.8..1.4. */
  touchScale: number;
  viewBob: boolean;
}

const KEY = 'minecode:postavke';

export function isTouchDevice(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

export function defaultSettings(touch = isTouchDevice()): Settings {
  return {
    viewDistance: touch ? 4 : 8,
    fov: 70,
    quality: touch ? 'low' : 'high',
    mouseSensitivity: 1,
    touchSensitivity: 1,
    invertY: false,
    masterVolume: 0.8,
    sfxVolume: 0.9,
    ambientVolume: 0.6,
    musicVolume: 0.7,
    showStats: false,
    touchControls: 'auto',
    leftHanded: false,
    touchScale: 1,
    viewBob: true,
  };
}

const RANGES: { readonly [K in keyof Settings]?: readonly [number, number] } = {
  viewDistance: [3, 10],
  fov: [55, 100],
  mouseSensitivity: [0.2, 3],
  touchSensitivity: [0.2, 3],
  masterVolume: [0, 1],
  sfxVolume: [0, 1],
  ambientVolume: [0, 1],
  musicVolume: [0, 1],
  touchScale: [0.8, 1.4],
};

const CHOICES: { readonly [K in keyof Settings]?: readonly string[] } = {
  quality: ['low', 'medium', 'high'],
  touchControls: ['auto', 'on', 'off'],
};

/** Prihvaća samo poznata polja ispravnog tipa i raspona; ostalo ostaje iz base. */
export function mergeSettings(base: Settings, patch: unknown): Settings {
  const out: Record<string, unknown> = { ...base };
  if (typeof patch !== 'object' || patch === null) return base;
  for (const [k, v] of Object.entries(patch)) {
    const key = k as keyof Settings;
    if (!(key in base) || typeof v !== typeof base[key]) continue;
    const range = RANGES[key];
    if (range) {
      if (!Number.isFinite(v)) continue;
      out[key] = Math.min(range[1], Math.max(range[0], v as number));
    } else if (!CHOICES[key] || CHOICES[key].includes(v as string)) {
      out[key] = v;
    }
  }
  out.viewDistance = Math.round(out.viewDistance as number);
  return out as unknown as Settings;
}

export function loadSettings(): Settings {
  const base = defaultSettings();
  try {
    return mergeSettings(base, JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return base;
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Privatni način rada može zabraniti pohranu; postavke tada vrijede do zatvaranja kartice.
  }
}
