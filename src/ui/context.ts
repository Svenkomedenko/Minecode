import type { IEventBus, IGameApi, IIconProvider, ScreenName } from '../shared';
import { el } from './dom';
import { glyph, type GlyphName } from './glyphs';

export type Tone = 'info' | 'good' | 'bad';

/** Ono što zasloni smiju tražiti od upravitelja sučelja. */
export interface UiContext {
  readonly api: IGameApi;
  readonly bus: IEventBus;
  readonly icons: IIconProvider;
  go(screen: ScreenName): void;
  /** Povratak s postavki ili pomoći na zaslon s kojeg su otvorene. */
  back(): void;
  toast(text: string, tone: Tone): void;
  /** Ponovno čita postavke i primjenjuje ih na dodirni sloj i HUD. */
  settingsChanged(): void;
  /** Pokreće ili učitava svijet uz zaslon učitavanja; pri pogrešci vraća na `from` i daje false. */
  launch(from: ScreenName, failure: string, task: () => Promise<void>): Promise<boolean>;
}

export interface Screen {
  readonly root: HTMLElement;
  enter?(): void;
  leave?(): void;
}

export interface ButtonOptions {
  label: string;
  testid: string;
  icon?: GlyphName;
  kind?: 'primary' | 'danger' | 'quiet';
  /** Prikazuje se samo ikona, a oznaka ostaje za čitače zaslona. */
  iconOnly?: boolean;
  onClick: () => void;
}

export function button(o: ButtonOptions): HTMLButtonElement {
  const b = el('button', {
    class: `mc-btn${o.kind ? ` mc-btn--${o.kind}` : ''}${o.iconOnly ? ' mc-btn--icon' : ''}`,
    testid: o.testid,
    attrs: o.iconOnly ? { type: 'button', 'aria-label': o.label, title: o.label } : { type: 'button' },
    onClick: o.onClick,
  });
  if (o.icon) b.append(glyph(o.icon));
  if (!o.iconOnly) b.append(el('span', { class: 'mc-btn__label' }, o.label));
  return b;
}

/** Stranica dnevnika: zaglavlje s povratkom i pomični sadržaj. */
export function logPage(o: { testid: string; title: string; onBack: () => void; body: Node[]; actions?: Node[] }): HTMLElement {
  return el('section', { class: 'mc-screen mc-screen--page', testid: o.testid, attrs: { 'aria-label': o.title } },
    el('div', { class: 'mc-log' },
      el('header', { class: 'mc-log__head' },
        button({ label: 'Natrag', testid: 'btn-back', icon: 'back', iconOnly: true, kind: 'quiet', onClick: o.onBack }),
        el('h1', { class: 'mc-title' }, o.title),
        ...(o.actions ?? [])),
      el('div', { class: 'mc-log__body mc-scroll' }, ...o.body)));
}

export function errorText(prefix: string, e: unknown): string {
  const detail = e instanceof Error && e.message ? ` (${e.message})` : '';
  return `${prefix}${detail}`;
}

/** Gumb za izlaz u izbornik; ako spremanje ne uspije, nudi i izlaz bez spremanja. */
export function quitButtons(ctx: UiContext, screen: () => HTMLElement, label: string, testid: string): { nodes: Node[]; reset: () => void } {
  const leave = (discard: boolean): Promise<boolean> => runTask(ctx, screen(), 'Spremanje nije uspjelo, igra je i dalje otvorena.', async () => {
    await ctx.api.quitToMenu({ discard });
    ctx.go('menu');
  });
  const force = button({ label: 'Izađi bez spremanja', testid: `${testid}-discard`, icon: 'door', kind: 'danger', onClick: () => void leave(true) });
  force.hidden = true;
  const quit = button({
    label, testid, icon: 'door',
    onClick: () => void leave(false).then((ok) => {
      force.hidden = ok;
    }),
  });
  return { nodes: [quit, force], reset: () => { force.hidden = true; } };
}

/** Izvodi radnju igre uz zaključan zaslon; pogrešku prikazuje i uvijek otključava. */
export async function runTask(ctx: UiContext, screen: HTMLElement, failure: string, task: () => Promise<void>): Promise<boolean> {
  if (screen.getAttribute('aria-busy') === 'true') return false;
  screen.setAttribute('aria-busy', 'true');
  try {
    await task();
    return true;
  } catch (e) {
    ctx.toast(errorText(failure, e), 'bad');
    return false;
  } finally {
    screen.removeAttribute('aria-busy');
  }
}
