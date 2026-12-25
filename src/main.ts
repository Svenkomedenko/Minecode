import { Game, type GameTestApi } from './game';

declare global {
  interface Window {
    /** Samo uz ?test u adresi. */
    minecodeTest?: GameTestApi;
  }
}

function fail(root: HTMLElement, text: string): void {
  const p = document.createElement('p');
  p.setAttribute('role', 'alert');
  p.style.cssText = 'color:#f6ecd8;font:18px/1.5 system-ui;max-width:32em;margin:20vh auto;padding:0 24px;text-align:center';
  p.textContent = text;
  root.append(p);
}

const root = document.querySelector<HTMLElement>('#sucelje')!;
try {
  const game = new Game(document.querySelector<HTMLCanvasElement>('#scena')!, root);
  if (new URLSearchParams(location.search).has('test')) window.minecodeTest = game.testApi();
  document.documentElement.dataset.ready = '1';
} catch (e) {
  console.error(e);
  const webgl = document.createElement('canvas').getContext('webgl2') !== null;
  fail(root, webgl
    ? 'Igru nije moguće pokrenuti. Osvježite stranicu, a ako se poteškoća ponovi, ažurirajte preglednik.'
    : 'Igru nije moguće pokrenuti. Vaš preglednik ili uređaj ne podržava WebGL 2 ili ga je potrebno uključiti u postavkama preglednika.');
}
