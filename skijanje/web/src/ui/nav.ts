import { setDevice } from './device';
import { PAD } from './input-map';

const FOCUSABLE = 'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), a[href]';
type Dir = 'up' | 'down' | 'left' | 'right';

function visible(el: HTMLElement): boolean {
  return el.getClientRects().length > 0 && !el.closest('[inert]');
}

/** Najbliži element u smjeru: udaljenost u smjeru plus kazna za bočni odmak. */
export function nearest(from: DOMRect, items: readonly { el: HTMLElement; rect: DOMRect }[], dir: Dir): HTMLElement | null {
  const horizontal = dir === 'left' || dir === 'right';
  const sign = dir === 'left' || dir === 'up' ? -1 : 1;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const { el, rect } of items) {
    const main = horizontal ? (sign > 0 ? rect.left - from.right : from.left - rect.right) : (sign > 0 ? rect.top - from.bottom : from.top - rect.bottom);
    if (main < -6) continue;
    const overlap = horizontal
      ? Math.max(rect.top - from.bottom, from.top - rect.bottom, 0)
      : Math.max(rect.left - from.right, from.left - rect.right, 0);
    const centre = horizontal
      ? Math.abs((rect.top + rect.bottom - from.top - from.bottom) / 2)
      : Math.abs((rect.left - from.left));
    const score = Math.max(0, main) + overlap * 4 + centre * 0.15;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  return best;
}

/** Kretanje izbornicima strelicama i kontrolerom; radi samo dok je neki izbornik otvoren. */
export class MenuNav {
  private raf = 0;
  private scope: HTMLElement | null = null;
  private repeatAt = 0;
  private heldDir: Dir | null = null;
  private readonly was: boolean[] = new Array<boolean>(17).fill(true);

  constructor(private readonly root: HTMLElement, private readonly onBack: () => void) {
    addEventListener('keydown', this.onKey, true);
    root.addEventListener('pointerdown', this.onPointer);
  }

  open(scope: HTMLElement): void {
    this.scope = scope;
    this.was.fill(true);
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.poll);
    const first = scope.querySelector<HTMLElement>('[data-first]') ?? scope.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus({ preventScroll: true });
  }

  close(): void {
    this.scope = null;
    cancelAnimationFrame(this.raf);
    if (document.activeElement instanceof HTMLElement && this.root.contains(document.activeElement)) document.activeElement.blur();
  }

  dispose(): void {
    this.close();
    removeEventListener('keydown', this.onKey, true);
    this.root.removeEventListener('pointerdown', this.onPointer);
  }

  private readonly onPointer = (): void => { delete this.root.dataset['nav']; };

  private move(dir: Dir): void {
    if (!this.scope) return;
    this.root.dataset['nav'] = '1';
    const active = document.activeElement;
    const current = active instanceof HTMLElement && this.scope.contains(active) ? active : null;
    if (current instanceof HTMLInputElement && current.type === 'range' && (dir === 'left' || dir === 'right')) {
      if (dir === 'left') current.stepDown(); else current.stepUp();
      current.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    const items: { el: HTMLElement; rect: DOMRect }[] = [];
    for (const el of this.scope.querySelectorAll<HTMLElement>(FOCUSABLE)) if (el !== current && visible(el)) items.push({ el, rect: el.getBoundingClientRect() });
    const next = current ? nearest(current.getBoundingClientRect(), items, dir) : items[0]?.el;
    if (next) { next.focus({ preventScroll: true }); next.scrollIntoView({ block: 'nearest', inline: 'nearest' }); return; }
    // Na rubu popisa nema više gumba, ali tekst ispod njega možda još nije vidljiv.
    if (dir === 'up' || dir === 'down') this.scope.querySelector('[data-scroll]')?.scrollBy({ top: dir === 'down' ? 120 : -120 });
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (!this.scope || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      // Zaustavlja se ovdje da isti pritisak u igri ne bi odmah ponovno otvorio pauzu.
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) this.onBack();
      return;
    }
    if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') { this.root.dataset['nav'] = '1'; return; }
    const dir: Dir | null = e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowDown' ? 'down' : e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : null;
    if (!dir) return;
    e.preventDefault(); e.stopPropagation();
    this.move(dir);
  };

  private readonly poll = (now: number): void => {
    if (!this.scope) return;
    this.raf = requestAnimationFrame(this.poll);
    if (typeof navigator.getGamepads !== 'function') return;
    for (const p of navigator.getGamepads()) if (p?.connected) { this.readPad(p, now); return; }
  };

  private readPad(p: Gamepad, now: number): void {
    const edge = (i: number): boolean => {
      const on = p.buttons[i]?.pressed ?? false;
      const hit = on && !this.was[i];
      this.was[i] = on;
      return hit;
    };
    const x = p.axes[0] ?? 0; const y = p.axes[1] ?? 0;
    const btn = (i: number): boolean => p.buttons[i]?.pressed ?? false;
    const dir: Dir | null = btn(PAD.up) || y < -0.55 ? 'up' : btn(PAD.down) || y > 0.55 ? 'down' : btn(PAD.left) || x < -0.55 ? 'left' : btn(PAD.right) || x > 0.55 ? 'right' : null;
    if (dir !== this.heldDir) {
      this.heldDir = dir;
      this.repeatAt = now + 380;
      if (dir) { setDevice('gamepad'); this.move(dir); }
    } else if (dir && now > this.repeatAt) { this.repeatAt = now + 120; this.move(dir); }
    if (edge(PAD.a)) {
      setDevice('gamepad');
      this.root.dataset['nav'] = '1';
      if (document.activeElement instanceof HTMLElement && this.scope?.contains(document.activeElement)) document.activeElement.click();
    } else if (edge(PAD.b) || edge(PAD.start)) this.onBack();
  }
}
