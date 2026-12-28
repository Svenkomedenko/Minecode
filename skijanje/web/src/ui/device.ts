import type { IInput } from '../shared/contracts';

/**
 * Zajedničko stanje ulaza i HUD-a. HUD po uređaju bira upute, a ulaz po brzini odlučuje
 * znači li tipka „naprijed“ zamah štapovima ili spust u jajetu.
 */
export const device: { last: IInput['lastDevice']; speed: number; listeners: Set<() => void> } = {
  last: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard',
  speed: 0,
  listeners: new Set(),
};

export function setDevice(next: IInput['lastDevice']): void {
  if (device.last === next) return;
  device.last = next;
  for (const fn of device.listeners) fn();
}
