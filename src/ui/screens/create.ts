import type { GameMode } from '../../shared';
import { el } from '../dom';
import { button, logPage, type Screen, type UiContext } from '../context';
import { randomSeed, suggestName } from '../format';
import { glyph, type GlyphName } from '../glyphs';

export function createCreateScreen(ctx: UiContext): Screen {
  let mode: GameMode = 'survival';
  let suggestion = '';
  /** Nakon neuspjelog stvaranja upisane vrijednosti moraju ostati. */
  let fresh = true;

  const text = { type: 'text', autocomplete: 'off', autocapitalize: 'sentences', spellcheck: 'false', enterkeyhint: 'done' };
  const name = el('input', { class: 'mc-input', testid: 'input-world-name', attrs: { ...text, id: 'mc-name', maxlength: '32' } });
  const seed = el('input', { class: 'mc-input', testid: 'input-seed', attrs: { ...text, id: 'mc-seed', maxlength: '40', placeholder: 'Broj ili riječ' } });
  const dice = button({ label: 'Slučajno sjeme', testid: 'btn-random-seed', icon: 'dice', iconOnly: true, onClick: () => { seed.value = randomSeed(); } });

  const modes: { value: GameMode; title: string; info: string; icon: GlyphName }[] = [
    { value: 'survival', title: 'Preživljavanje', info: 'Skupljajte, gradite, pazite na glad i noć.', icon: 'tower' },
    { value: 'creative', title: 'Kreativno', info: 'Svi blokovi, let i bez opasnosti.', icon: 'house' },
  ];
  const radios = modes.map((m) => {
    const input = el('input', { testid: `mode-${m.value}`, attrs: { type: 'radio', name: 'mc-mode', value: m.value } });
    input.addEventListener('change', () => { mode = m.value; });
    const label = el('label', { class: 'mc-mode' }, input, glyph(m.icon),
      el('span', { class: 'mc-mode__title' }, m.title), el('span', { class: 'mc-mode__info' }, m.info));
    return { input, label, value: m.value };
  });

  const submit = button({ label: 'Isplovi', testid: 'btn-create', icon: 'play', kind: 'primary', onClick: () => undefined });
  submit.type = 'submit';
  const form = el('form', { class: 'mc-form' },
    el('div', { class: 'mc-field' }, el('label', { attrs: { for: 'mc-name' } }, 'Naziv svijeta'), name),
    el('div', { class: 'mc-field' }, el('label', { attrs: { for: 'mc-seed' } }, 'Sjeme svijeta (određuje raspored otoka)'),
      el('div', { class: 'mc-field__row' }, seed, dice)),
    el('fieldset', { class: 'mc-modes' }, el('legend', {}, 'Način igre'), ...radios.map((r) => r.label)),
    el('div', { class: 'mc-form__end' }, submit));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const opts = { name: name.value.trim() || suggestion, seedText: seed.value.trim() || randomSeed(), mode };
    void ctx.launch('create', 'Svijet se nije mogao stvoriti.', () => ctx.api.createWorld(opts)).then((ok) => { fresh = ok; });
  });

  const root = logPage({
    testid: 'screen-create', title: 'Novi svijet', body: [form],
    onBack: () => {
      fresh = true;
      ctx.go('menu');
    },
  });
  return {
    root,
    enter() {
      if (!fresh) return;
      fresh = false;
      suggestion = suggestName();
      name.value = '';
      name.placeholder = suggestion;
      seed.value = randomSeed();
      mode = 'survival';
      for (const r of radios) r.input.checked = r.value === mode;
    },
  };
}
