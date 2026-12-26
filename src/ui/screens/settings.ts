import { defaultSettings, type Settings } from '../../shared';
import { el, setText } from '../dom';
import { button, logPage, type Screen, type UiContext } from '../context';

type KeysOf<T> = { [K in keyof Settings]: Settings[K] extends T ? K : never }[keyof Settings];
type NumberKey = KeysOf<number>;
type ToggleKey = KeysOf<boolean>;
type ChoiceKey = 'quality' | 'touchControls';

interface Row {
  readonly root: HTMLElement;
  read(s: Settings): void;
}

const percent = (v: number): string => `${Math.round(v * 100)} %`;

export function createSettingsScreen(ctx: UiContext): Screen {
  function apply(patch: Partial<Settings>): void {
    ctx.api.updateSettings(patch);
    ctx.settingsChanged();
  }

  function slider(key: NumberKey, label: string, min: number, max: number, step: number, format: (v: number) => string): Row {
    const id = `mc-set-${key}`;
    const out = el('output', { class: 'mc-set__value', attrs: { for: id } });
    const input = el('input', { class: 'mc-range', testid: `setting-${key}`, attrs: { id, type: 'range', min: String(min), max: String(max), step: String(step) } });
    const paint = (v: number): void => {
      setText(out, format(v));
      input.style.setProperty('--fill', `${((v - min) / (max - min)) * 100}%`);
      input.setAttribute('aria-valuetext', format(v));
    };
    input.addEventListener('input', () => {
      const v = input.valueAsNumber;
      paint(v);
      apply({ [key]: v });
    });
    return {
      root: el('div', { class: 'mc-set mc-set--range' }, el('label', { attrs: { for: id } }, label), out, input),
      read(s) {
        input.value = String(s[key]);
        paint(s[key]);
      },
    };
  }

  function toggle(key: ToggleKey, label: string): Row {
    const input = el('input', { class: 'mc-switch', testid: `setting-${key}`, attrs: { type: 'checkbox', role: 'switch' } });
    input.addEventListener('change', () => apply({ [key]: input.checked }));
    return {
      root: el('label', { class: 'mc-set mc-set--toggle' }, el('span', {}, label), input),
      read(s) {
        input.checked = s[key];
      },
    };
  }

  function choice<K extends ChoiceKey>(key: K, label: string, options: readonly (readonly [Settings[K], string])[]): Row {
    const inputs = options.map(([value, text]) => {
      const input = el('input', { testid: `setting-${key}-${value}`, attrs: { type: 'radio', name: `mc-set-${key}`, value } });
      input.addEventListener('change', () => apply({ [key]: value }));
      return { value, input, label: el('label', { class: 'mc-segment' }, input, el('span', {}, text)) };
    });
    return {
      root: el('fieldset', { class: 'mc-set mc-set--choice' }, el('legend', {}, label), el('div', { class: 'mc-segments' }, ...inputs.map((i) => i.label))),
      read(s) {
        for (const i of inputs) i.input.checked = s[key] === i.value;
      },
    };
  }

  const groups: { title: string; rows: Row[] }[] = [
    {
      title: 'Dodir i miš', rows: [
        choice('touchControls', 'Dodirne kontrole', [['auto', 'Automatski'], ['on', 'Uvijek'], ['off', 'Nikad']]),
        slider('touchSensitivity', 'Osjetljivost dodira', 0.2, 3, 0.1, percent),
        slider('touchScale', 'Veličina gumba', 0.8, 1.4, 0.05, percent),
        toggle('leftHanded', 'Raspored za ljevake'),
        slider('mouseSensitivity', 'Osjetljivost miša', 0.2, 3, 0.1, percent),
        toggle('invertY', 'Obrnut okomiti pogled'),
      ],
    },
    {
      title: 'Prikaz', rows: [
        choice('quality', 'Kvaliteta', [['low', 'Niska'], ['medium', 'Srednja'], ['high', 'Visoka']]),
        slider('viewDistance', 'Vidljivost', 3, 10, 1, (v) => `${v * 16} blokova`),
        slider('fov', 'Vidno polje', 55, 100, 1, (v) => `${v}°`),
        toggle('viewBob', 'Njihanje pri hodu'),
        toggle('showStats', 'Prikaz statistike'),
      ],
    },
    {
      title: 'Zvuk', rows: [
        slider('masterVolume', 'Ukupna glasnoća', 0, 1, 0.05, percent),
        slider('sfxVolume', 'Učinci', 0, 1, 0.05, percent),
        slider('musicVolume', 'Glazba', 0, 1, 0.05, percent),
        slider('ambientVolume', 'Vjetar i okolina', 0, 1, 0.05, percent),
      ],
    },
  ];
  const rows = groups.flatMap((g) => g.rows);
  const read = (): void => {
    const s = ctx.api.getSettings();
    for (const r of rows) r.read(s);
  };
  const root = logPage({
    testid: 'screen-settings', title: 'Postavke', onBack: () => ctx.back(),
    body: [el('div', { class: 'mc-columns' }, ...groups.map((g) =>
      el('section', { class: 'mc-group' }, el('h2', { class: 'mc-subtitle' }, g.title), ...g.rows.map((r) => r.root))))],
    actions: [button({
      label: 'Početne vrijednosti', testid: 'btn-reset-settings', kind: 'quiet',
      onClick: () => {
        apply(defaultSettings());
        read();
      },
    })],
  });
  return { root, enter: read };
}
