import type { WorldMeta } from '../../shared';
import { el, setText, type Cleanup } from '../dom';
import { button, errorText, type Screen, type UiContext } from '../context';
import { fullscreenButton } from '../fullscreen';
import { createLogo } from '../logo';

export function createMenuScreen(ctx: UiContext, cleanup: Cleanup): Screen {
  let last: WorldMeta | null = null;
  let visit = 0;

  const cont = button({
    label: 'Nastavi', testid: 'btn-continue', icon: 'play', kind: 'primary',
    onClick: () => {
      const world = last;
      if (world) void ctx.launch('menu', 'Svijet se nije mogao učitati.', () => ctx.api.loadWorld(world.id));
    },
  });
  const contInfo = el('small', { class: 'mc-btn__sub' });
  cont.append(contInfo);
  cont.hidden = true;
  const create = button({ label: 'Novi svijet', testid: 'btn-new-world', icon: 'plus', onClick: () => ctx.go('create') });
  create.dataset.autofocus = '';
  const nav = el('nav', { class: 'mc-menu__nav', attrs: { 'aria-label': 'Glavni izbornik' } },
    cont, create,
    button({ label: 'Moji svjetovi', testid: 'btn-worlds', icon: 'map', onClick: () => ctx.go('worlds') }),
    button({ label: 'Postavke', testid: 'btn-settings', icon: 'gear', onClick: () => ctx.go('settings') }),
    button({ label: 'Kako se igra', testid: 'btn-help', icon: 'help', onClick: () => ctx.go('help') }));

  const root = el('section', { class: 'mc-screen mc-menu', testid: 'screen-menu', attrs: { 'aria-label': 'Glavni izbornik' } },
    el('div', { class: 'mc-menu__brand' },
      createLogo(),
      el('p', { class: 'mc-menu__tag' }, 'Oluja je prošla. Otoci čekaju svjetlo.'),
      fullscreenButton(cleanup, 'btn-fullscreen')),
    nav);

  function showLast(world: WorldMeta | null): void {
    last = world;
    cont.hidden = world === null;
    create.classList.toggle('mc-btn--primary', world === null);
    if (!world) return;
    setText(contInfo, `${world.name}, ${world.day}. dan`);
    if (document.activeElement === create) cont.focus({ preventScroll: true });
  }

  return {
    root,
    enter() {
      const token = ++visit;
      ctx.api.listWorlds().then(
        (worlds) => {
          if (token !== visit) return;
          showLast(worlds.reduce<WorldMeta | null>((a, b) => (a && a.playedAt >= b.playedAt ? a : b), null));
        },
        (e: unknown) => {
          if (token !== visit) return;
          showLast(null);
          ctx.toast(errorText('Popis svjetova nije dostupan.', e), 'bad');
        });
    },
    leave() {
      visit++;
    },
  };
}
