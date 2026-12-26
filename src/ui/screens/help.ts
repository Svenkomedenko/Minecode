import { BEACON_GOAL } from '../../shared';
import { el } from '../dom';
import { logPage, type Screen, type UiContext } from '../context';
import { canFullscreen, isNativeApp } from '../fullscreen';
import { glyph, type GlyphName } from '../glyphs';

const TOUCH: readonly (readonly [GlyphName, string])[] = [
  ['stick', 'Prst na strani bez gumba stvara palicu. Do kraja naprijed znači trčanje.'],
  ['look', 'Povlačenje po ostatku zaslona okreće pogled.'],
  ['dig', 'Držite prst na bloku za kopanje, a na biću za udarce. Gumb isto čini prema nišanu.'],
  ['build', 'Kratak dodir postavlja blok, jede hranu, otvara postaje i pali svjetionik. Gumb isto čini prema nišanu.'],
  ['jump', 'Skok; u vodi plivanje prema gore. U kreativnom dvostruki dodir uključuje let.'],
  ['pack', 'Otvara ranac i izradu. Predmet u ruci birate dodirom trake.'],
];

const KEYS: readonly (readonly [string, string])[] = [
  ['W A S D', 'kretanje'],
  ['Razmaknica', 'skok i plivanje'],
  ['Shift', 'trčanje (ili dvaput W)'],
  ['C', 'oprezan hod, spuštanje, gradnja uz postaje'],
  ['Lijevi gumb', 'kopanje i udarac'],
  ['Desni gumb', 'gradnja i uporaba'],
  ['1 do 8, kotačić', 'predmet u ruci'],
  ['E', 'ranac i izrada'],
  ['F', 'let u kreativnom'],
  ['Esc ili P', 'pauza'],
];

const TIPS: readonly string[] = [
  `Upalite ${BEACON_GOAL} svjetionika. Kompas na vrhu pokazuje najbliži ugašeni.`,
  'Od debla napravite daske i drške, zatim Majstorski panj za alat.',
  'Kljuncem vadite olujnik i rude, a na Olujnom ognjištu talite i kuhate.',
  'Za Srce svjetionika trebate tutnjit i iskre iz dubine otoka.',
  'Prije mraka sagradite sklonište. Svjetiljke odbijaju noćna bića.',
  'Pazite na rub otoka: ispod je samo oluja.',
];

export function createHelpScreen(ctx: UiContext): Screen {
  const section = (title: string, ...content: Node[]): HTMLElement =>
    el('section', { class: 'mc-group' }, el('h2', { class: 'mc-subtitle' }, title), ...content);
  const home = canFullscreen() || isNativeApp() ? null : el('p', { class: 'mc-note', testid: 'help-homescreen' },
    'Za cijeli zaslon na iPhoneu: u Safariju odaberite Podijeli, zatim Dodaj na početni zaslon i igru pokrenite odande.');
  const root = logPage({
    testid: 'screen-help', title: 'Kako se igra', onBack: () => ctx.back(),
    body: [el('div', { class: 'mc-columns' },
      section('Dodir', el('ul', { class: 'mc-help__touch' }, ...TOUCH.map(([icon, text]) => el('li', {}, glyph(icon), el('span', {}, text)))),
        ...(home ? [home] : [])),
      section('Cilj i savjeti', el('ol', { class: 'mc-help__tips' }, ...TIPS.map((t) => el('li', {}, t)))),
      section('Tipkovnica i miš', el('dl', { class: 'mc-help__keys' }, ...KEYS.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]))))],
  });
  return { root };
}
