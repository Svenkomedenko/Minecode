import { itemDef, type Recipe } from '../shared';

export function formatPlayTime(seconds: number): string {
  const min = Math.floor(seconds / 60);
  if (min < 1) return 'manje od minute';
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString('hr-HR', { day: 'numeric', month: 'numeric', year: 'numeric' });
}

export function ingredientsText(r: Recipe): string {
  return r.inputs.map((i) => `${i.count} × ${itemDef(i.item).name}`).join(', ');
}

const FIRST = ['Tiha', 'Slana', 'Zlatna', 'Siva', 'Daleka', 'Vjetrovita', 'Budna', 'Izgubljena'];
const SECOND = ['greda', 'lađa', 'uvala', 'pučina', 'luka', 'bura', 'sjena', 'obala'];

/** Prijedlog naziva svijeta; ne utječe na teren, stoga smije biti nasumičan. */
export function suggestName(): string {
  const pick = (list: readonly string[]): string => list[Math.floor(Math.random() * list.length)]!;
  return `${pick(FIRST)} ${pick(SECOND)}`;
}

export function randomSeed(): string {
  return String(Math.floor(Math.random() * 2_000_000_000));
}
