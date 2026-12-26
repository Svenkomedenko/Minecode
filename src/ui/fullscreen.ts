import type { Cleanup } from './dom';
import { button } from './context';

/** Zaključavanje orijentacije nije u TypeScriptovim tipovima jer ga podržava samo dio preglednika. */
interface LockableOrientation {
  lock?: (orientation: 'landscape') => Promise<void>;
}

/** iPhone nema Fullscreen API; tamo pomoć upućuje na dodavanje na početni zaslon. */
export const canFullscreen = (): boolean => document.fullscreenEnabled === true;

/** Aplikacija za iPhone (mapa `ios`) već radi preko cijelog zaslona. */
export const isNativeApp = (): boolean => navigator.userAgent.includes('MinecodeApp');

async function toggle(): Promise<void> {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    const orientation = screen.orientation as LockableOrientation | undefined;
    await orientation?.lock?.('landscape');
  } catch {
    // Preglednik smije odbiti puni zaslon ili zaključavanje; igra tada radi kao i prije.
  }
}

export function fullscreenButton(cleanup: Cleanup, testid: string): HTMLButtonElement {
  const b = button({ label: 'Cijeli zaslon', testid, icon: 'full', kind: 'quiet', onClick: () => void toggle() });
  const label = b.querySelector('.mc-btn__label')!;
  b.hidden = !canFullscreen();
  cleanup.listen(document, 'fullscreenchange', () => {
    label.textContent = document.fullscreenElement ? 'Izađi iz cijelog zaslona' : 'Cijeli zaslon';
  });
  return b;
}
