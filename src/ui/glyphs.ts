import { fromMarkup } from './dom';

/** Vlastite linijske ikone sučelja, mreža 24x24. */
const PATHS = {
  play: '<path d="M7 4.5L19.5 12 7 19.5c1.2-5 1.2-10 0-15Z" fill="currentColor"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  map: '<path d="M4 7l5-2 6 2 5-2v12l-5 2-6-2-5 2ZM9 5v12M15 7v12"/>',
  gear: '<path d="M4 8h8M17 8h3M4 16h3M12 16h8"/><circle cx="14.5" cy="8" r="2.5"/><circle cx="9.5" cy="16" r="2.5"/>',
  help: '<path d="M5 4h11l3 3v13H5Z"/><path d="M9.5 10a2.5 2.5 0 1 1 3.5 2.3c-.8.4-1 .8-1 1.7M12 16.8v.2"/>',
  dice: '<path d="M6 5l13 1.5L18 19 5 17.5Z"/><path d="M9.5 9.3v.1M14.7 14.8v.1M12 12v.1" stroke-width="2.8"/>',
  trash: '<path d="M5 7h14M9.5 7l.8-3h3.4l.8 3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5"/>',
  back: '<path d="M20 12H5M11 5.5C9.5 8.5 7.5 10.7 5 12c2.5 1.3 4.5 3.5 6 6.5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  full: '<path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6"/>',
  door: '<path d="M10 4H5v16h5M10 12h10M16 7.5c1 2 2.3 3.5 4 4.5-1.7 1-3 2.5-4 4.5"/>',
  quill: '<path d="M20 4C12 4 8 9 7 16c6 0 11-3 13-12ZM7 16l-3 4M8.5 14.5L14 9"/>',
  pack: '<path d="M7 9c0-3.5 2-5 5-5s5 1.5 5 5M5.5 10.5C5.5 9 7 8.5 12 8.5s6.5.5 6.5 2L19.5 20h-15ZM8.5 14.5h7M12 13v3.5"/>',
  pause: '<path d="M9 5l-.7 14M15.7 5L15 19" stroke-width="3"/>',
  jump: '<path d="M12 15V4.5M6.5 10C9 8.7 11 6.9 12 4.5c1 2.4 3 4.2 5.5 5.5M5 19.5c4.5-1.7 9.5-1.7 14 0"/>',
  descend: '<path d="M12 9v10.5M6.5 14c2.5 1.3 4.5 3.1 5.5 5.5 1-2.4 3-4.2 5.5-5.5M5 4.5c4.5 1.7 9.5 1.7 14 0"/>',
  dig: '<path d="M8 8L19.5 19.5M4 12.5C4.5 8 8 4.5 12.5 4M4 12.5L8 8l4.5-4M15 5.5l2-2.5M18.5 9l3-1"/>',
  build: '<path d="M12 11l8-3.5L12 4 4 7.5ZM4 7.5v6l8 3.5 8-3.5v-6M12 11v6M12 19.5v3M10.5 21h3"/>',
  sort: '<path d="M4 6h15M4 11h11M4 16h7M17 13v7M14 17.5c1.5.6 2.4 1.3 3 2.5.6-1.2 1.5-1.9 3-2.5"/>',
  split: '<path d="M12 4v5M12 9c0 4-6 3-6 9M12 9c0 4 6 3 6 9M3.5 16c1.3.4 2 1 2.5 2.5.5-1.5 1.2-2.1 2.5-2.5M15.5 16c1.3.4 2 1 2.5 2.5.5-1.5 1.2-2.1 2.5-2.5"/>',
  swap: '<path d="M8 4v15M5 16c1.5.7 2.5 1.6 3 3 .5-1.4 1.5-2.3 3-3M16 20V5M13 8c1.5-.7 2.5-1.6 3-3 .5 1.4 1.5 2.3 3 3"/>',
  toss: '<path d="M4 20h9M6 17c0-6 4-10 11-10.5M13 3.5c1 1.8 2.4 2.7 4.5 3-1.7 1.2-2.7 2.5-3 4.5"/>',
  all: '<path d="M5 5h6v6H5ZM13 7l5-2 2 5-5 2ZM5 14l5-1 1 5-5 1ZM14 14h5v5h-5Z"/>',
  tools: '<path d="M5 19L15 9M12 5c3-1 6 0 8 4M12 5l3 4h5"/>',
  house: '<path d="M4 12l8-7 8 7M6.5 10.5V19h11v-8.5M10.5 19v-5h3v5"/>',
  bowl: '<path d="M4 12h16c0 4-3 7-8 7s-8-3-8-7ZM9 9c-1-2 1-2.5 0-4.5M14 9c-1-2 1-2.5 0-4.5"/>',
  gem: '<path d="M8 5h8l4 5-8 10L4 10ZM4 10h16M12 20l-3-10 3-5 3 5Z"/>',
  leaf: '<path d="M5 19C4 10 9 5 19 5c0 10-5 15-14 14ZM5 19l8-8"/>',
  life: '<path d="M13 3c.5 3.5 4.5 6 4.5 11a5.5 5.5 0 0 1-11 0C6.5 11.5 8 10 8.5 8c1.5.5 2.5 1.5 2.5 3 1.5-2 2-5 2-8Z"/>',
  tower: '<path d="M10 9l-1.5 11h7L14 9ZM9 9h6V5.5L12 3 9 5.5ZM18 5l3-1M18 8l3 1M6 5L3 4M6 8L3 9"/>',
  check: '<path d="M5 13l5 5L19 6"/>',
  turn: '<rect x="3" y="6" width="9" height="15" rx="2"/><path d="M15 21h4a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2h-4M14 4c3.5 0 5.5 1.5 6 5M17.5 7c1.2.3 2 1 2.5 2 .3-1.1 1-1.9 2-2.3"/>',
  look: '<path d="M3 12c5-7 13-7 18 0-5 7-13 7-18 0Z"/><circle cx="12" cy="12" r="2.5"/>',
  stick: '<circle cx="12" cy="12" r="8.5" stroke-dasharray="3 3"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/>',
} as const;

export type GlyphName = keyof typeof PATHS;

export function glyph(name: GlyphName): Element {
  return fromMarkup(
    `<svg class="mc-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`,
  );
}
