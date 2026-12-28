import texts from '../../../shared/tekstovi.json';
import type { Lang } from '../shared/contracts';
import type { LocalizedName } from '../shared/mountain-types';

export type TextVars = Record<string, string | number>;

export interface Translate {
  (key: string, vars?: TextVars): string;
  readonly lang: Lang;
  setLang(lang: Lang): void;
  has(key: string): boolean;
  /** Naziv staze, lifta ili utrke iz podataka o planini. */
  name(n: LocalizedName): string;
  /** Broj s decimalnim znakom jezika. */
  num(value: number, decimals?: number): string;
  /** Javlja promjenu jezika; vraća odjavu. */
  onChange(fn: () => void): () => void;
}

const table = texts as Record<string, { hr: string; en: string } | undefined>;

/** Za mali broj natpisa izvan `createUI`, gdje prevoditelj nije dostupan. */
export function textIn(lang: Lang, key: string): string { return table[key]?.[lang] ?? key; }

export function createTranslate(initial: Lang): Translate {
  let lang = initial;
  const listeners = new Set<() => void>();
  const translate = (key: string, vars?: TextVars): string => {
    const text = table[key]?.[lang];
    if (text === undefined) return key;
    return vars ? text.replace(/\{(\w+)\}/g, (whole, name: string) => String(vars[name] ?? whole)) : text;
  };
  return Object.defineProperties(translate, {
    lang: { get: () => lang },
    setLang: {
      value: (next: Lang) => {
        if (next === lang) return;
        lang = next;
        document.documentElement.lang = next;
        for (const fn of [...listeners]) fn();
      },
    },
    has: { value: (key: string) => table[key] !== undefined },
    // Funkcija ima vlastito, nepromjenjivo svojstvo `name`, ali ga je dopušteno preoblikovati.
    name: { value: (n: LocalizedName) => n[lang] },
    num: { value: (v: number, d = 0) => (lang === 'hr' ? v.toFixed(d).replace('.', ',') : v.toFixed(d)) },
    onChange: { value: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; } },
  }) as Translate;
}

/** Tekstovi su u glavnom paketu pa izbornik ne čeka mrežu; obećanje ostaje zbog ugovora s igrom. */
export function loadTexts(): Promise<Translate> {
  const lang: Lang = /^(hr|bs|sr)\b/i.test(navigator.language) ? 'hr' : 'en';
  document.documentElement.lang = lang;
  return Promise.resolve(createTranslate(lang));
}
