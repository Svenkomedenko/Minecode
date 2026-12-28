// Natpis, planina s početnog zaslona, ikone i referentni miks iz istih izvora kao u pregledniku.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const out = `${root}vr/ui/`;
const { chromium } = createRequire(`${root}web/package.json`)('playwright-core');
const { logo } = await import(`${root}web/src/ui/logo.ts`);
const { backdrop } = await import(`${root}web/src/ui/backdrop.ts`);
const { icon } = await import(`${root}web/src/ui/icons.ts`);
const { computeMix, createMix, LOOPS } = await import(`${root}web/src/audio/mix.ts`);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const shot = async (html, w, h, file, transparent) => {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>*{margin:0}body{color:#0e1f3d}svg{display:block;width:${w}px;height:${h}px;fill:#0e1f3d}</style>${html}`);
  await page.screenshot({ path: out + file, omitBackground: transparent, ...(file.endsWith('.jpg') ? { type: 'jpeg', quality: 90 } : {}) });
};
await shot(logo('hr'), 760, 160, 'natpis-hr.png', true);
await shot(logo('en'), 760, 134, 'natpis-en.png', true);
await shot(backdrop(), 1600, 1000, 'planina.jpg', false);
await browser.close();

mkdirSync(`${out}ikone`, { recursive: true });
for (const name of ['back', 'close', 'pause', 'play', 'restart', 'home', 'settings', 'info', 'mountain', 'gate', 'school', 'day', 'sunset', 'night', 'snow', 'medal', 'ghost', 'check', 'skip', 'chair', 'gondola', 'tbar']) {
  writeFileSync(`${out}ikone/${name}.svg`, icon(name).replace('<svg class="ico"', '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"').replace(' aria-hidden="true"', '').replaceAll('currentColor', '#ffffff'));
}

const base = { speed: 0, groomed: 1, powder: 0, ice: 0, rock: 0, skid: 0, carve: 0, wedge: 0, tuck: 0, load: 1, mode: 'ski', airTime: 0, altitude: 1500, conditions: 'day', liftPhase: 'none', liftKind: null, liftDistance: 1e6, paused: false, menu: false };
const states = {
  izbornik: { menu: true, paused: true }, izbornikSnijeg: { menu: true, conditions: 'snow' }, pauza: { paused: true, speed: 12 },
  mirovanje: {}, klizanje: { speed: 8 }, rezanje: { speed: 18, carve: 0.9, load: 1.7 }, proklizavanje: { speed: 14, skid: 0.8, load: 1.3 },
  led: { speed: 16, ice: 0.9, groomed: 0.1, skid: 0.5 }, prsic: { speed: 12, powder: 1, groomed: 0, carve: 0.3 }, plug: { speed: 6, wedge: 1, ice: 0.2 },
  stijena: { speed: 9, rock: 0.8, groomed: 0.2 }, jaje: { speed: 30, tuck: 1 }, zrak: { speed: 20, mode: 'air', airTime: 0.6 }, pad: { speed: 7, mode: 'fallen', powder: 0.4 },
  nocSelo: { speed: 5, conditions: 'night', altitude: 1230 }, oluja: { speed: 10, conditions: 'snow', altitude: 1250 },
  gondola: { mode: 'lift', liftPhase: 'riding', liftKind: 'gondola', liftDistance: 12, speed: 7 }, sjedeznica: { mode: 'lift', liftPhase: 'riding', liftKind: 'chair', liftDistance: 5, speed: 2.5 },
  vucnica: { mode: 'lift', liftPhase: 'riding', liftKind: 'tbar', liftDistance: 30, speed: 2.4 }, ukrcaj: { mode: 'lift', liftPhase: 'boarding', liftKind: 'chair', liftDistance: 3 },
};
const rows = Object.entries(states).map(([name, patch]) => {
  const input = { ...base, ...patch };
  const m = computeMix(input, createMix());
  return { name, input, gain: [...m.gain], rate: [...m.rate], snowCutoff: m.snowCutoff, airCutoff: m.airCutoff };
});
writeFileSync(fileURLToPath(new URL('miks.json', import.meta.url)), JSON.stringify({ loops: LOOPS, rows }));
