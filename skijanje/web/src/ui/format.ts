import type { Settings } from '../shared/contracts';
import type { Translate } from './i18n';

/** 62,31 -> "1:02,31". */
export function formatTime(t: Translate, seconds: number, decimals = 2): string {
  const factor = 10 ** decimals;
  // Zaokružuje se prije rastavljanja da 59,999 ne postane "0:60,00".
  const total = Math.round(Math.max(0, seconds) * factor) / factor;
  const minutes = Math.floor(total / 60);
  const rest = total - minutes * 60;
  return `${minutes}:${rest < 10 ? '0' : ''}${t.num(rest, decimals)}`;
}

export function formatDelta(t: Translate, seconds: number): string {
  return `${seconds < 0 ? '−' : '+'}${t.num(Math.abs(seconds), 2)}`;
}

export function toUnits(speed: number, units: Settings['units']): number {
  return speed * (units === 'mph' ? 2.236936 : 3.6);
}
