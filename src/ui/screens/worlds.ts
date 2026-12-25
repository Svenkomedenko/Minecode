import { BEACON_GOAL, type WorldMeta } from '../../shared';
import { el } from '../dom';
import { button, errorText, logPage, runTask, type Screen, type UiContext } from '../context';
import { formatDate, formatPlayTime } from '../format';
import { glyph } from '../glyphs';

export function createWorldsScreen(ctx: UiContext): Screen {
  let visit = 0;
  const list = el('ul', { class: 'mc-worlds', testid: 'world-list' });
  const note = el('p', { class: 'mc-note', testid: 'worlds-note', attrs: { role: 'status' } });
  const root = logPage({
    testid: 'screen-worlds', title: 'Moji svjetovi', onBack: () => ctx.go('menu'), body: [note, list],
    actions: [button({ label: 'Novi svijet', testid: 'btn-worlds-new', icon: 'plus', kind: 'primary', onClick: () => ctx.go('create') })],
  });

  function item(w: WorldMeta): HTMLElement {
    const load = button({
      label: 'Igraj', testid: 'world-load', icon: 'play', kind: 'primary',
      onClick: () => void ctx.launch('worlds', 'Svijet se nije mogao učitati.', () => ctx.api.loadWorld(w.id)),
    });
    load.setAttribute('aria-label', `Igraj svijet ${w.name}`);
    const ask = button({ label: `Izbriši svijet ${w.name}`, testid: 'world-delete', icon: 'trash', kind: 'quiet', iconOnly: true, onClick: () => confirm(true) });
    const no = button({ label: 'Odustani', testid: 'world-delete-cancel', onClick: () => confirm(false) });
    const yes = button({
      label: 'Izbriši', testid: 'world-delete-confirm', icon: 'trash', kind: 'danger',
      onClick: () => void remove(w),
    });
    const normal = el('div', { class: 'mc-world__actions' }, ask, load);
    const sure = el('div', { class: 'mc-world__actions', attrs: { role: 'group', 'aria-label': `Potvrda brisanja svijeta ${w.name}` } },
      el('span', { class: 'mc-world__sure' }, 'Izbrisati zauvijek?'), no, yes);
    sure.hidden = true;
    function confirm(on: boolean): void {
      normal.hidden = on;
      sure.hidden = !on;
      (on ? no : ask).focus();
    }
    const kind = w.mode === 'creative' ? 'Kreativno' : 'Preživljavanje';
    return el('li', { class: 'mc-world', testid: 'world-item', attrs: { 'data-world-id': w.id } },
      el('div', { class: 'mc-world__info' },
        el('h2', { class: 'mc-world__name' }, w.name),
        el('p', { class: 'mc-world__meta' }, `${kind} · ${w.day}. dan · ${formatPlayTime(w.playTime)}`),
        el('p', { class: 'mc-world__meta' }, glyph('tower'), ` ${w.beaconsLit}/${BEACON_GOAL} · zadnji put ${formatDate(w.playedAt)}`)),
      normal, sure);
  }

  async function remove(w: WorldMeta): Promise<void> {
    if (await runTask(ctx, root, 'Svijet se nije mogao izbrisati.', () => ctx.api.deleteWorld(w.id))) {
      ctx.toast(`Izbrisan je svijet ${w.name}.`, 'info');
      root.querySelector<HTMLElement>('[data-testid="btn-back"]')?.focus();
    }
    await refresh();
  }

  async function refresh(): Promise<void> {
    const token = ++visit;
    try {
      const worlds = await ctx.api.listWorlds();
      if (token !== visit) return;
      list.replaceChildren(...worlds.sort((a, b) => b.playedAt - a.playedAt).map(item));
      note.textContent = worlds.length === 0 ? 'Dnevnik je još prazan. Stvorite prvi svijet.' : '';
    } catch (e) {
      if (token !== visit) return;
      list.replaceChildren();
      note.textContent = errorText('Popis svjetova nije dostupan.', e);
    }
    note.hidden = note.textContent === '';
  }

  return { root, enter: () => void refresh(), leave: () => void visit++ };
}
