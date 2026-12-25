import { el, setText } from '../dom';
import type { Screen } from '../context';
import { createLogo } from '../logo';

export interface LoadingScreen extends Screen {
  set(text: string, progress: number): void;
}

export function createLoadingScreen(): LoadingScreen {
  const text = el('p', { class: 'mc-loading__text', testid: 'loading-text', attrs: { role: 'status' } }, 'Otvaram dnevnik…');
  const fill = el('div', { class: 'mc-loading__fill' });
  const bar = el('div', {
    class: 'mc-loading__bar', testid: 'loading-bar',
    attrs: { role: 'progressbar', 'aria-label': 'Napredak učitavanja', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' },
  }, fill);
  const root = el('section', { class: 'mc-screen mc-screen--loading', testid: 'screen-loading', attrs: { 'aria-label': 'Učitavanje' } },
    el('div', { class: 'mc-loading' }, createLogo(), text, bar));
  return {
    root,
    set(label, progress) {
      const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);
      setText(text, label);
      fill.style.transform = `scaleX(${percent / 100})`;
      bar.setAttribute('aria-valuenow', String(percent));
    },
  };
}
