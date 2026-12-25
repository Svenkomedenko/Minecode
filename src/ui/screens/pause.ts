import type { WorldMeta } from '../../shared';
import { el, setText, type Cleanup } from '../dom';
import { button, quitButtons, runTask, type Screen, type UiContext } from '../context';
import { fullscreenButton } from '../fullscreen';

export interface PauseScreen extends Screen {
  setWorld(meta: WorldMeta): void;
}

export function createPauseScreen(ctx: UiContext, cleanup: Cleanup): PauseScreen {
  const world = el('p', { class: 'mc-pause__world' });
  const resume = button({ label: 'Natrag u igru', testid: 'btn-resume', icon: 'play', kind: 'primary', onClick: () => ctx.go('game') });
  resume.dataset.autofocus = '';
  const save = button({
    label: 'Spremi', testid: 'btn-save', icon: 'quill',
    onClick: () => void runTask(ctx, root, 'Spremanje nije uspjelo.', () => ctx.api.save()),
  });
  const quit = quitButtons(ctx, () => root, 'Spremi i izađi', 'btn-quit');
  const root: HTMLElement = el('section', { class: 'mc-screen mc-pause', testid: 'screen-pause', attrs: { 'aria-label': 'Pauza' } },
    el('div', { class: 'mc-card' },
      el('div', { class: 'mc-card__head' }, el('h1', { class: 'mc-title' }, 'Predah'), world),
      el('div', { class: 'mc-pause__grid' },
        resume, save,
        button({ label: 'Postavke', testid: 'btn-pause-settings', icon: 'gear', onClick: () => ctx.go('settings') }),
        button({ label: 'Kako se igra', testid: 'btn-pause-help', icon: 'help', onClick: () => ctx.go('help') }),
        ...quit.nodes,
        fullscreenButton(cleanup, 'btn-pause-fullscreen'))));
  return { root, enter: quit.reset, setWorld: (meta) => setText(world, meta.name) };
}
