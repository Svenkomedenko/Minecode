/** Kretanje strelicama po zaslonu: bira najbliži element u smjeru strelice. */
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), a[href], [tabindex="0"]';

const DIRECTIONS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

export function focusables(screen: HTMLElement): HTMLElement[] {
  return [...screen.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => !n.closest('[hidden]'));
}

export function focusFirst(screen: HTMLElement): void {
  const preferred = screen.querySelector<HTMLElement>('[data-autofocus]:not([hidden])');
  (preferred ?? focusables(screen)[0])?.focus({ preventScroll: true });
}

/** Vraća true ako je pritisak obrađen. */
export function moveFocus(screen: HTMLElement, e: KeyboardEvent): boolean {
  const dir = DIRECTIONS[e.key];
  if (!dir) return false;
  const active = document.activeElement;
  // Klizači i tekst sami koriste strelice.
  if (active instanceof HTMLInputElement && active.type !== 'checkbox') return false;
  if (!(active instanceof HTMLElement) || !screen.contains(active)) {
    focusFirst(screen);
    return true;
  }
  const a = active.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const node of focusables(screen)) {
    if (node === active) continue;
    const r = node.getBoundingClientRect();
    const dx = r.left + r.width / 2 - ax;
    const dy = r.top + r.height / 2 - ay;
    const along = dx * dir[0] + dy * dir[1];
    if (along <= 1) continue;
    const score = along + 2.5 * Math.abs(dx * dir[1] + dy * dir[0]);
    if (score < bestScore) {
      bestScore = score;
      best = node;
    }
  }
  best?.focus();
  best?.scrollIntoView({ block: 'nearest' });
  return true;
}
