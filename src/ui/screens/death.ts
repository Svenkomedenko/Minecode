import type { DamageCause } from '../../shared';
import { el, setText } from '../dom';
import { button, quitButtons, type Screen, type UiContext } from '../context';

const CAUSES: Readonly<Record<DamageCause, string>> = {
  fall: 'Pad je bio predubok.',
  void: 'Odnijela Vas je oluja ispod otoka.',
  hunger: 'Ponestalo Vam je snage bez hrane.',
  drown: 'Ostali ste bez zraka pod vodom.',
  creature: 'Svladalo Vas je noćno biće.',
};

export interface DeathScreen extends Screen {
  setCause(cause: DamageCause): void;
}

export function createDeathScreen(ctx: UiContext): DeathScreen {
  const cause = el('p', { class: 'mc-death__cause', testid: 'death-cause' });
  const again = button({ label: 'Vrati me na otok', testid: 'btn-respawn', icon: 'play', kind: 'primary', onClick: () => ctx.api.respawn() });
  again.dataset.autofocus = '';
  const quit = quitButtons(ctx, () => root, 'Izađi u izbornik', 'btn-death-quit');
  const root: HTMLElement = el('section', { class: 'mc-screen mc-pause mc-death', testid: 'screen-death', attrs: { 'aria-label': 'Izgubili ste snagu' } },
    el('div', { class: 'mc-card' },
      el('div', { class: 'mc-card__head' }, el('h1', { class: 'mc-title' }, 'Svjetlo se ugasilo'), cause),
      el('div', { class: 'mc-pause__grid' },
        again,
        ...quit.nodes)));
  return { root, enter: quit.reset, setCause: (c) => setText(cause, CAUSES[c]) };
}
