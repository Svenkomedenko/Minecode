import type { RaceData } from '../shared/mountain-types';
import type { Medal } from '../shared/contracts';
import { h } from './dom';
import { icon, type IconName } from './icons';
import type { Translate } from './i18n';

export interface Option<T extends string> { value: T; label: string; icon?: IconName }

/** Skupina međusobno isključivih gumba; vraća element i ponovno označavanje bez gradnje. */
export function segmented<T extends string>(label: string, options: readonly Option<T>[], value: T, onPick: (v: T) => void): HTMLElement {
  const group = h('div', { class: 'seg', role: 'group', 'aria-label': label });
  for (const o of options) {
    group.append(h('button', {
      type: 'button', class: 'seg-btn', 'aria-pressed': String(o.value === value),
      onClick: (e: Event) => {
        for (const b of group.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
        onPick(o.value);
      },
    }, o.icon ? h('span', { class: 'seg-ico', html: icon(o.icon) }) : null, h('span', {}, o.label)));
  }
  return group;
}

export function toggle(label: string, value: boolean, onChange: (v: boolean) => void, hint?: string, disabled = false): HTMLButtonElement {
  const b = h('button', {
    type: 'button', class: 'toggle', role: 'switch', 'aria-checked': String(value), disabled,
    onClick: () => {
      const next = b.getAttribute('aria-checked') !== 'true';
      b.setAttribute('aria-checked', String(next));
      onChange(next);
    },
  }, h('span', { class: 'toggle-text' }, h('span', {}, label), hint ? h('small', {}, hint) : null), h('span', { class: 'toggle-track' }));
  return b;
}

export function slider(label: string, min: number, max: number, step: number, value: number, show: (v: number) => string, onInput: (v: number) => void): HTMLElement {
  const out = h('output', {}, show(value));
  const input = h('input', { type: 'range', min, max, step, value, 'aria-label': label, 'aria-valuetext': show(value) });
  const paint = (): void => { input.style.setProperty('--p', `${((Number(input.value) - min) / (max - min)) * 100}%`); };
  paint();
  input.addEventListener('input', () => {
    const v = Number(input.value);
    out.textContent = show(v);
    input.setAttribute('aria-valuetext', show(v));
    paint();
    onInput(v);
  });
  return h('div', { class: 'slider' }, h('span', { class: 'slider-label' }, label), input, out);
}

export function primary(label: string, onClick: () => void, first = false): HTMLButtonElement {
  return h('button', { type: 'button', class: 'btn btn-primary', 'data-first': first, onClick }, h('span', {}, label));
}

export function secondary(label: string, name: IconName | null, onClick: () => void): HTMLButtonElement {
  return h('button', { type: 'button', class: 'btn', onClick }, name ? h('span', { class: 'btn-ico', html: icon(name) }) : null, h('span', {}, label));
}

/** Zajednički okvir podzaslona: natrag, naslov, sadržaj koji se pomiče i donja traka. */
export function sheet(t: Translate, name: string, title: string, onBack: () => void, body: (Node | null)[], footer?: (Node | null)[]): HTMLElement {
  return h('section', { class: `sheet sheet-${name}`, 'aria-label': title },
    h('header', { class: 'sheet-head' },
      h('button', { type: 'button', class: 'back', 'aria-label': t('common.back'), onClick: onBack, html: icon('back') }),
      h('h1', {}, title)),
    h('div', { class: 'sheet-body', 'data-scroll': true }, ...body),
    footer ? h('footer', { class: 'sheet-foot' }, ...footer) : null);
}

export function medalBadge(t: Translate, medal: Medal): HTMLElement {
  return h('span', { class: `medal medal-${medal ?? 'none'}`, role: 'img', 'aria-label': t(`medal.${medal ?? 'none'}`) });
}

export interface CourseShape { d: string; line: string; gates: { x: number; y: number; red: boolean }[]; width: number; height: number; length: number; drop: number }

/** Uzdužni profil utrke iz visina starta, vrata i cilja; visina je naglašena `lift` puta, kao na profilima utrka. */
export function courseShape(race: RaceData, width = 1000, lift = 1.7): CourseShape {
  const pts = [race.start, ...race.gates, race.finish];
  let length = 0;
  const at: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]; const b = pts[i];
    if (a && b) length += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    at.push(length);
  }
  const top = race.start.y;
  const drop = Math.max(1, top - race.finish.y);
  const k = width / Math.max(1, length);
  const height = drop * k * lift;
  const xy = pts.map((p, i) => [(at[i] ?? 0) * k, (top - p.y) * k * lift] as const);
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  return {
    line, d: `${line}V${(height + 400).toFixed(1)}H0Z`, width, height, length, drop,
    gates: race.gates.map((g, i) => ({ x: xy[i + 1]?.[0] ?? 0, y: xy[i + 1]?.[1] ?? 0, red: g.color === 'red' })),
  };
}

export function courseProfile(race: RaceData): string {
  const c = courseShape(race);
  // Kod slaloma ima mnogo vrata: motke su niže da se ne spoje u jednu plohu.
  const pole = c.gates.length > 40 ? 46 : 62;
  const flags = c.gates.map((g) => `<path class="${g.red ? 'g-red' : 'g-blue'}" d="M${g.x.toFixed(1)} ${g.y.toFixed(1)}v-${pole}h${c.gates.length > 40 ? 11 : 17}v${pole * 0.45}h-${c.gates.length > 40 ? 11 : 17}"/>`).join('');
  return `<svg class="profile" viewBox="0 ${-pole - 30} ${c.width} ${(c.height + pole + 80).toFixed(0)}" preserveAspectRatio="none" aria-hidden="true"><path class="p-snow" d="${c.d}"/>${flags}<path class="p-line" d="${c.line}"/></svg>`;
}
