import { fromMarkup } from './dom';

/**
 * Logotip: slova građena potezima s kosim rezovima. Umjesto slova I stoji svjetionik,
 * a slovo O je olujno oko. Ispod je plutajući otok.
 */
const LOGO = `
<svg class="mc-logo" viewBox="0 0 464 132" role="img" aria-label="Minecode">
  <defs>
    <linearGradient id="mc-beam" x1="0" x2="1"><stop offset="0" stop-color="#f0a63a" stop-opacity=".75"/><stop offset="1" stop-color="#f0a63a" stop-opacity="0"/></linearGradient>
    <linearGradient id="mc-ink" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#d9d3cf"/></linearGradient>
  </defs>
  <path class="mc-logo__beam" d="M94 24 L214 2 L214 40 Z" fill="url(#mc-beam)"/>
  <path class="mc-logo__beam" d="M82 24 L6 10 L6 34 Z" fill="url(#mc-beam)" opacity=".55" transform="translate(176 0) scale(-1 1) translate(88 0)"/>
  <g fill="none" stroke="url(#mc-ink)" stroke-width="11" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 88 L17 40 Q30 50 37 68 Q44 50 57 40 L62 88"/>
    <path d="M118 88 V42 Q136 58 154 88 V40"/>
    <path d="M214 42 Q196 38 180 42 L180 86 Q198 90 215 85 M180 64 H206"/>
    <path d="M272 48 Q256 36 243 48 Q230 64 243 80 Q256 92 273 80"/>
    <path d="M344 42 V86 Q386 84 382 62 Q378 42 344 42" transform="translate(6 0)"/>
    <path d="M447 42 Q429 38 413 42 L413 86 Q431 90 448 85 M413 64 H439"/>
  </g>
  <g fill="none" stroke="#2fb5a3" stroke-width="11" stroke-linecap="round">
    <path d="M311 40 A24 24 0 1 1 291 52"/><circle cx="311" cy="64" r="5" fill="#2fb5a3" stroke-width="0"/>
  </g>
  <g>
    <path d="M82 46 L79 93 H97 L94 46 Z" fill="#ef6a5b"/>
    <path d="M81 60 L95 56 L95.7 66 L80.3 70 Z M79.7 80 L96.3 76 L97 86 L79.2 90 Z" fill="#f6ecd8"/>
    <path d="M78 44 H98 L95 40 H81 Z" fill="#b9c9d6"/><rect x="82" y="26" width="12" height="14" rx="2" fill="#ffd98a"/>
    <path d="M79 26 Q88 14 97 26 Z" fill="#b9c9d6"/>
  </g>
  <path d="M10 104 Q60 97 120 103 T240 102 T450 101 Q434 111 392 112 L362 119 Q306 112 262 113 L228 127 Q210 113 170 114 L138 121 Q116 112 74 113 Q26 113 10 104 Z" fill="#2fb5a3" opacity=".9"/>
  <path d="M74 113 Q116 112 138 121 L170 114 Q210 113 228 127 L262 113 Q306 112 362 119 L392 112 Q240 118 74 113 Z" fill="#5d6b8a"/>
</svg>`;

let copies = 0;

/** Svaki primjerak ima svoje oznake prijelaza: prijelaz iz skrivenog logotipa ne iscrtava se. */
export const createLogo = (): Element => {
  const id = `mc-logo-${++copies}`;
  return fromMarkup(LOGO.replaceAll('mc-beam"', `${id}-beam"`).replaceAll('mc-ink"', `${id}-ink"`)
    .replaceAll('#mc-beam)', `#${id}-beam)`).replaceAll('#mc-ink)', `#${id}-ink)`));
};
