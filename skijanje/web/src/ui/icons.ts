/** Ikone na mreži 24x24, jedna debljina crte; ispune samo gdje oblik bez njih nije čitljiv. */
const ICONS = {
  back: '<path d="M14.5 5 7.5 12l7 7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  pause: '<path d="M8.5 5v14M15.5 5v14" stroke-width="3"/>',
  play: '<path d="M8 5.2v13.6L19 12z" fill="currentColor"/>',
  restart: '<path d="M5 12a7 7 0 1 0 2.4-5.3"/><path d="M4.6 3.6v4h4"/>',
  home: '<path d="m4 11.5 8-7 8 7M6.5 10v9.5h11V10"/>',
  settings: '<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.5" cy="7" r="2.4"/><circle cx="8.5" cy="17" r="2.4"/>',
  help: '<path d="M8.6 9a3.5 3.5 0 1 1 5 3.2c-1.1.6-1.6 1.2-1.6 2.5"/><path d="M12 18.4v.2" stroke-width="2.6"/>',
  info: '<path d="M12 11v7.5"/><path d="M12 6.2v.2" stroke-width="2.6"/>',
  camera: '<path d="M3.5 8h4l1.6-2.5h5.8L16.5 8h4v11h-17z"/><circle cx="12" cy="13.2" r="3.3"/>',
  mountain: '<path d="m2.5 19 6.7-12 3.9 7 2.4-3.8L21.5 19z"/><path d="m7 11 2.2 1.7L11.3 11"/>',
  gate: '<path d="M6 21V4M18 21V4"/><path d="M6 6.5h12v5.5H6z" fill="currentColor"/>',
  school: '<path d="M5 20 9.5 5M19 20 14.5 5"/><path d="M12 17v3M12 12v2M12 8v1.5"/>',
  chair: '<path d="M4 4.5 20 3M12 3.8V9M6 9h12M6.5 9v7.5H17M17 16.5V20"/>',
  gondola: '<path d="M4 4.5 20 3M12 3.8V8"/><path d="M6 8h12l1 6-1.5 6h-11L5 14z"/><path d="M5 14h14M12 8v6"/>',
  tbar: '<path d="M4 4.5 20 3M12 3.8V17M6.5 17h11"/>',
  hut: '<path d="m3.5 12 8.5-7 8.5 7M6 10.5V19h12v-8.5M10.5 19v-5h3v5"/>',
  restaurant: '<path d="M7 4v6M9.5 4v6M4.5 4v6c0 2.5 5 2.5 5 0M7 12v8M16.5 20V4c3 1.5 3.5 6 .2 9"/>',
  summit: '<path d="M12 3v13M8 7h8M5 21l7-5 7 5"/>',
  day: '<circle cx="12" cy="12" r="4.2" fill="currentColor"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>',
  sunset: '<path d="M7 16a5 5 0 0 1 10 0z" fill="currentColor"/><path d="M2.5 16h19M6 20h12M12 5v2.8M4.8 8.8l1.9 1.8M19.2 8.8l-1.9 1.8"/>',
  night: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" fill="currentColor"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.8 4.6 12 6.7l2.2-2.1M9.8 19.4 12 17.3l2.2 2.1"/>',
  medal: '<path d="m8 3 3 6M16 3l-3 6"/><circle cx="12" cy="15" r="5.5" fill="currentColor"/>',
  ghost: '<path d="M6 20V10.5a6 6 0 0 1 12 0V20l-3-2-3 2-3-2z"/><path d="M10 11v.8M14 11v.8" stroke-width="2.4"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  skip: '<path d="M5 5.5v13L14 12z" fill="currentColor"/><path d="M18 5v14" stroke-width="2.6"/>',
  trash: '<path d="M4.5 7h15M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
  up: '<path d="m5 14.5 7-7 7 7"/>',
  rotate: '<rect x="8.5" y="3" width="7" height="12" rx="1.2"/><path d="M4 14.5c.8 3.8 4.2 6 8 6h6M15.5 17.8l2.7 2.7-2.7 2.7"/>',
  tuck: '<circle cx="17.2" cy="7.8" r="2.4" fill="currentColor"/><path d="M14.6 9.8 7.5 9l-2 4.5 6 .8-1.7 4.2M13.5 10.5l3 3.5"/><path d="M3.5 20h17"/>',
  brake: '<path d="m10.8 3.5-6 17M13.2 3.5l6 17" stroke-width="2.8"/>',
  jump: '<path d="M3 20c5.5 0 8-2 9.5-6"/><path d="M13 13.5 20 5M14.5 4.6 20 5l.2 5.6"/>',
} as const;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName): string {
  return `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="square" aria-hidden="true">${ICONS[name]}</svg>`;
}
