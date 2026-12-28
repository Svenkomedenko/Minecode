import type { Conditions, Difficulty, HudState, IGameApi, RaceResult, Screen, Settings } from '../shared/contracts';
import type { LiftData, MountainData, PisteData, RaceData } from '../shared/mountain-types';
import { h } from './dom';
import { formatDelta, formatTime } from './format';
import { icon, type IconName } from './icons';
import type { Translate } from './i18n';
import { requestTilt } from './input';
import { logo } from './logo';
import { courseProfile, courseShape, medalBadge, primary, secondary, segmented, sheet, slider, toggle } from './parts';
import { createPisteMap, PISTE_FILL } from './pistemap';

export interface ScreenContext {
  api: IGameApi;
  t: Translate;
  go(screen: Screen): void;
  back(): void;
  toast(key: string): void;
  /** Izbor koji preživi zatvaranje zaslona. */
  choice: { spawn: string | null; race: string | null; difficulty: Difficulty; ghost: boolean; helpTab: 'keyboard' | 'gamepad' | 'touch' };
  mountain: MountainData | null;
  result: { r: RaceResult; race: RaceData } | null;
  hud: HudState | null;
}

const CONDITIONS: readonly Conditions[] = ['day', 'sunset', 'night', 'snow'];

function menuItem(label: string, hint: string, onClick: () => void, first = false): HTMLElement {
  return h('button', { type: 'button', class: 'menu-item', 'data-first': first, onClick }, h('span', { class: 'menu-label' }, label), h('span', { class: 'menu-hint' }, hint));
}

function smallLink(label: string, name: IconName, onClick: () => void): HTMLElement {
  return h('button', { type: 'button', class: 'link', onClick }, h('span', { html: icon(name) }), h('span', {}, label));
}

export function mainScreen(c: ScreenContext): HTMLElement {
  const { t, api, go } = c;
  return h('section', { class: 'plane', 'aria-label': t('menu.label') },
    h('div', { class: 'plane-in' },
      h('h1', { class: 'brand', html: logo(t.lang) }),
      h('p', { class: 'tagline' }, t('app.tagline')),
      h('nav', { class: 'menu', 'aria-label': t('menu.label') },
        menuItem(t('menu.free'), t('menu.freeHint'), () => go('free'), true),
        menuItem(t('menu.races'), t('menu.racesHint'), () => go('races')),
        menuItem(t('menu.tutorial'), t('menu.tutorialHint'), () => api.startTutorial())),
      h('div', { class: 'links' },
        smallLink(t('menu.settings'), 'settings', () => go('settings')),
        smallLink(t('menu.help'), 'help', () => go('help')),
        smallLink(t('menu.credits'), 'info', () => go('credits')))),
    h('div', { class: 'lang' }, segmented(t('app.language'), [{ value: 'hr', label: 'HR' }, { value: 'en', label: 'EN' }], t.lang, (lang) => api.setSettings({ lang }))));
}

export function loadingScreen(c: ScreenContext, cancel: () => void): HTMLElement {
  const { t } = c;
  return h('section', { class: 'plane plane-loading', 'aria-label': t('loading.title'), 'aria-live': 'polite' },
    h('div', { class: 'plane-in' },
      h('div', { class: 'brand', html: logo(t.lang) }),
      h('h1', { class: 'load-title' }, t('loading.title')),
      h('p', { class: 'load-label', 'data-load-label': true }, t('loading.wait')),
      secondary(t('common.cancel'), null, cancel)));
}

function pisteFacts(t: Translate, p: PisteData): HTMLElement {
  return h('div', { class: 'facts' },
    h('div', { class: 'facts-name' }, pisteBadge(p), h('span', {}, h('b', {}, t.name(p.name)), h('small', {}, t(`piste.${p.color}`)))),
    fact(t('free.length'), `${Math.round(p.length)} m`),
    fact(t('free.drop'), `${Math.round(p.drop)} m`),
    fact(t('free.slope'), `${Math.round(p.avgSlope)}° / ${Math.round(p.maxSlope)}°`, t('free.slopeValue', { avg: Math.round(p.avgSlope), max: Math.round(p.maxSlope) })),
    p.floodlit ? h('div', { class: 'fact fact-icon', title: t('free.floodlit'), html: icon('night') }) : null);
}

function liftFacts(t: Translate, l: LiftData): HTMLElement {
  const minutes = l.unloadAt / l.lineSpeed;
  return h('div', { class: 'facts' },
    h('div', { class: 'facts-name' }, h('span', { class: 'lift-badge', html: icon(l.kind) }), h('span', {}, h('b', {}, t.name(l.name)), h('small', {}, t(`lift.${l.kind}`)))),
    fact(t('free.length'), `${Math.round(l.unloadAt)} m`),
    fact(t('free.drop'), `${Math.round(l.topStation.y - l.bottomStation.y)} m`),
    fact(t('free.duration'), formatTime(t, minutes, 0)),
    fact(t('free.seats'), String(l.seats)));
}

function fact(label: string, value: string, title?: string): HTMLElement {
  return h('div', { class: 'fact', title }, h('small', {}, label), h('b', {}, value));
}

function pisteBadge(p: PisteData): HTMLElement {
  return h('span', { class: 'piste-badge', style: `--c:${PISTE_FILL[p.color]}` }, String(p.number));
}

function waiting(t: Translate): HTMLElement { return h('p', { class: 'waiting', role: 'status' }, t('loading.wait')); }

export function freeScreen(c: ScreenContext, tab: 'pistes' | 'lifts'): HTMLElement {
  const { t, api, mountain: m } = c;
  const title = t('free.title');
  if (!m) return sheet(t, 'free', title, () => c.back(), [waiting(t)]);
  if (!c.choice.spawn || !m.spawns.some((s) => s.id === c.choice.spawn)) c.choice.spawn = m.spawns[0]?.id ?? null;

  const facts = h('div', { class: 'facts-slot', 'aria-live': 'polite' });
  const list = h('div', { class: 'spawn-list' });
  const show = (id: string | null): void => {
    const spawn = m.spawns.find((s) => s.id === c.choice.spawn);
    const target = id ?? spawn?.pisteId ?? '';
    const lift = m.lifts.find((l) => l.id === target);
    const piste = m.pistes.find((p) => p.id === target);
    facts.replaceChildren(...(lift ? [liftFacts(t, lift)] : piste ? [pisteFacts(t, piste)] : []));
    map.focus(target || null);
  };
  const pick = (id: string): void => {
    c.choice.spawn = id;
    for (const b of list.querySelectorAll<HTMLElement>('[data-id]')) b.setAttribute('aria-pressed', String(b.dataset['id'] === id));
    map.select(id);
    show(null);
  };
  const map = createPisteMap(m, t, { onSpawn: (id) => { fill('pistes'); pick(id); }, onHover: show });

  const fill = (which: 'pistes' | 'lifts'): void => {
    if (which === 'pistes') {
      list.replaceChildren(...m.spawns.map((s) => {
        const p = m.pistes.find((x) => x.id === s.pisteId);
        const row = h('button', { type: 'button', class: 'row', 'data-id': s.id, 'data-first': s.id === c.choice.spawn, 'aria-pressed': String(s.id === c.choice.spawn), onClick: () => pick(s.id) },
          p ? pisteBadge(p) : null,
          h('span', { class: 'row-text' }, h('b', {}, t.name(s.name)), h('small', {}, `${p ? `${t(`piste.${p.color}`)} · ` : ''}${t('free.altitude', { m: Math.round(s.y) })}`)));
        return row;
      }));
    } else {
      list.replaceChildren(...m.lifts.map((l) => {
        const row = h('button', { type: 'button', class: 'row', onClick: () => show(l.id) },
          h('span', { class: 'lift-badge', html: icon(l.kind) }),
          h('span', { class: 'row-text' }, h('b', {}, t.name(l.name)), h('small', {}, `${t(`lift.${l.kind}`)} · ${formatTime(t, l.unloadAt / l.lineSpeed, 0)} min`)));
        row.addEventListener('focus', () => show(l.id));
        return row;
      }));
    }
  };
  fill(tab);
  pick(c.choice.spawn ?? '');
  const showTab = (v: 'pistes' | 'lifts'): void => { fill(v); show(v === 'lifts' ? m.lifts[0]?.id ?? null : null); };
  if (tab === 'lifts') showTab(tab);

  return sheet(t, 'free', title, () => c.back(), [
    h('div', { class: 'free-side' },
      segmented(t('free.map'), [{ value: 'pistes', label: t('free.tabPistes') }, { value: 'lifts', label: t('free.tabLifts') }], tab, showTab),
      list),
    h('div', { class: 'free-map' }, map.el, facts),
  ], [
    segmented(t('free.conditions'), CONDITIONS.map((v) => ({ value: v, label: t(`conditions.${v}`), icon: v })), api.getSettings().conditions, (conditions) => api.setSettings({ conditions })),
    primary(t('free.start'), () => { if (c.choice.spawn) api.startFree(c.choice.spawn); }),
  ]);
}

export function racesScreen(c: ScreenContext): HTMLElement {
  const { t, api, mountain: m } = c;
  const title = t('races.title');
  if (!m) return sheet(t, 'races', title, () => c.back(), [waiting(t)]);
  if (!m.races.some((r) => r.id === c.choice.race)) c.choice.race = m.races[0]?.id ?? null;
  const records = api.records();
  const ghostSlot = h('div', { class: 'ghost-slot' });
  const drawGhost = (): void => {
    const has = c.choice.race !== null && records[c.choice.race] !== undefined;
    ghostSlot.replaceChildren(toggle(t('races.ghost'), has && c.choice.ghost, (v) => { c.choice.ghost = v; }, has ? undefined : t('races.ghostNone'), !has));
  };
  drawGhost();
  const cards = h('div', { class: 'cards' });
  for (const race of m.races) {
    const best = records[race.id];
    const shape = courseShape(race);
    const on = race.id === c.choice.race;
    const card = h('button', {
      type: 'button', class: `card card-${race.kind}`, 'aria-pressed': String(on), 'data-first': on,
      onClick: () => {
        // Drugi pritisak na već odabranu utrku kreće odmah, kao dvostruki klik.
        if (c.choice.race === race.id && card.dataset['armed']) { start(); return; }
        c.choice.race = race.id;
        for (const b of cards.children) { b.setAttribute('aria-pressed', String(b === card)); if (b instanceof HTMLElement) delete b.dataset['armed']; }
        card.dataset['armed'] = '1';
        drawGhost();
      },
    },
    h('span', { class: 'card-head' }, h('b', {}, t(`races.${race.kind}`)), h('small', {}, t.name(race.name))),
    h('span', { class: 'card-profile', html: courseProfile(race) }),
    h('span', { class: 'card-facts' },
      h('span', {}, h('small', {}, t('races.gates')), h('b', {}, String(race.gates.length))),
      h('span', {}, h('small', {}, t('races.length')), h('b', {}, `${Math.round(shape.length)} m`)),
      h('span', {}, h('small', {}, t('races.drop')), h('b', {}, `${Math.round(shape.drop)} m`))),
    h('span', { class: 'card-best' },
      best ? medalBadge(t, best.medal) : null,
      h('span', {}, h('small', {}, best ? t('races.best') : t('races.noBest')), best ? h('b', {}, formatTime(t, best.time)) : null)),
    h('span', { class: 'card-medals', role: 'group', 'aria-label': t('races.medals') },
      ...(['gold', 'silver', 'bronze'] as const).map((k) => h('span', {}, medalBadge(t, k), formatTime(t, race.medals[k], 1)))));
    cards.append(card);
  }
  const start = (): void => { if (c.choice.race) api.startRace(c.choice.race, c.choice.difficulty, c.choice.ghost && records[c.choice.race] !== undefined); };
  return sheet(t, 'races', title, () => c.back(), [cards], [
    h('div', { class: 'labelled' }, h('small', {}, t('races.difficulty')),
      segmented(t('races.difficulty'), (['easy', 'medium', 'hard'] as const).map((v) => ({ value: v, label: t(`races.${v}`) })), c.choice.difficulty, (v) => { c.choice.difficulty = v; })),
    ghostSlot,
    primary(t('races.start'), start),
  ]);
}

function setting(label: string, control: HTMLElement): HTMLElement {
  return h('div', { class: 'setting' }, h('span', { class: 'setting-label' }, label), control);
}

export function settingsScreen(c: ScreenContext): HTMLElement {
  const { t, api } = c;
  const s = api.getSettings();
  const set = (patch: Partial<Settings>): void => api.setSettings(patch);
  const percent = (v: number): string => `${Math.round(v * 100)} %`;
  const touchSeg = segmented(t('settings.touchSteer'), [{ value: 'buttons', label: t('settings.touchPad') }, { value: 'tilt', label: t('settings.touchTilt') }], s.touchSteer, (v) => {
    set({ touchSteer: v });
    if (v !== 'tilt') return;
    void requestTilt().then((ok) => {
      if (ok) return;
      set({ touchSteer: 'buttons' });
      [...touchSeg.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === 0)));
      c.toast('settings.tiltDenied');
    });
  });
  const danger = h('div', { class: 'danger' });
  const drawDanger = (asking: boolean): void => {
    danger.replaceChildren(...(asking
      ? [h('p', {}, h('b', {}, t('settings.clearConfirm')), ' ', t('settings.clearHint')),
        secondary(t('settings.clearYes'), 'trash', () => { api.clearRecords(); drawDanger(false); c.toast('settings.cleared'); danger.querySelector('button')?.focus(); }),
        secondary(t('common.cancel'), null, () => { drawDanger(false); danger.querySelector('button')?.focus(); })]
      : [secondary(t('settings.clearRecords'), 'trash', () => { drawDanger(true); danger.querySelectorAll('button')[1]?.focus(); })]));
  };
  drawDanger(false);

  return sheet(t, 'settings', t('settings.title'), () => c.back(), [
    h('div', { class: 'groups' },
      h('section', { class: 'group' }, h('h2', {}, t('settings.game')),
        setting(t('settings.lang'), segmented(t('settings.lang'), [{ value: 'hr', label: 'Hrvatski' }, { value: 'en', label: 'English' }], s.lang, (lang) => set({ lang }))),
        setting(t('settings.camera'), segmented(t('settings.camera'), [{ value: 'third', label: t('settings.cameraThird') }, { value: 'first', label: t('settings.cameraFirst') }], s.camera, (camera) => set({ camera }))),
        setting(t('settings.units'), segmented(t('settings.units'), [{ value: 'kmh', label: 'km/h' }, { value: 'mph', label: 'mph' }], s.units, (units) => set({ units }))),
        setting(t('settings.touchSteer'), touchSeg),
        toggle(t('settings.assist'), s.assist, (assist) => set({ assist }), t('settings.assistHint')),
        toggle(t('settings.invertY'), s.invertY, (invertY) => set({ invertY }))),
      h('section', { class: 'group' }, h('h2', {}, t('settings.picture')),
        setting(t('settings.conditions'), segmented(t('settings.conditions'), CONDITIONS.map((v) => ({ value: v, label: t(`conditions.${v}`) })), s.conditions, (conditions) => set({ conditions }))),
        setting(t('settings.quality'), segmented(t('settings.quality'), (['auto', 'low', 'medium', 'high'] as const).map((v) => ({ value: v, label: t(`settings.${v}`) })), s.quality, (quality) => set({ quality }))),
        slider(t('settings.fov'), 55, 100, 1, s.fov, (v) => `${v}°`, (fov) => set({ fov })),
        toggle(t('settings.reducedMotion'), s.reducedMotion, (reducedMotion) => set({ reducedMotion }), t('settings.reducedMotionHint'))),
      h('section', { class: 'group' }, h('h2', {}, t('settings.sound')),
        slider(t('settings.master'), 0, 1, 0.05, s.master, percent, (master) => set({ master })),
        slider(t('settings.effects'), 0, 1, 0.05, s.effects, percent, (effects) => set({ effects })),
        toggle(t('settings.musicOn'), s.musicOn, (musicOn) => set({ musicOn })),
        slider(t('settings.music'), 0, 1, 0.05, s.music, percent, (music) => set({ music }))),
      h('section', { class: 'group' }, h('h2', {}, t('settings.data')), danger)),
  ]);
}

type Control = readonly [keys: readonly string[], text: string];

function controlList(t: Translate, rows: readonly Control[]): HTMLElement {
  return h('dl', { class: 'controls' }, ...rows.map(([keys, text]) => h('div', {},
    h('dt', {}, ...keys.map((k) => h('kbd', {}, k.startsWith('help.') ? t(k) : k))), h('dd', {}, t(text)))));
}

const CONTROLS: Record<'keyboard' | 'gamepad', readonly Control[]> = {
  keyboard: [
    [['A', 'D'], 'help.steer'], [['W'], 'help.tuck'], [['S'], 'help.wedge'], [['Shift'], 'help.edge'], [['Q'], 'help.hockey'],
    [['help.keySpace'], 'help.jump'], [['F'], 'help.pole'], [['E'], 'help.interact'], [['Enter'], 'help.recover'],
    [['help.keyMouse'], 'help.look'], [['V'], 'help.lookBack'], [['C'], 'help.camera'], [['R'], 'help.restart'], [['Esc'], 'help.pause'],
  ],
  gamepad: [
    [['help.padLeft'], 'help.steer'], [['RT'], 'help.tuck'], [['LT'], 'help.wedge'], [['RB'], 'help.edge'], [['B'], 'help.hockey'],
    [['A'], 'help.jump'], [['X'], 'help.pole'], [['X'], 'help.interact'], [['A'], 'help.recover'], [['help.padRight'], 'help.look'],
    [['R3'], 'help.lookBack'], [['Y'], 'help.camera'], [['Back'], 'help.restart'], [['Start'], 'help.pause'],
  ],
};

export function helpScreen(c: ScreenContext): HTMLElement {
  const { t } = c;
  const slot = h('div', { class: 'help-controls' });
  const fill = (tab: ScreenContext['choice']['helpTab']): void => {
    c.choice.helpTab = tab;
    slot.replaceChildren(tab === 'touch'
      ? h('ul', { class: 'touch-help' }, ...(['touchLeft', 'touchEdge', 'touchTuck', 'touchBrake', 'touchJump', 'touchLook', 'touchTilt'] as const).map((k) => h('li', {}, t(`help.${k}`))))
      : controlList(t, CONTROLS[tab]));
  };
  fill(c.choice.helpTab);
  const tips = (['Wedge', 'Parallel', 'Carve', 'Ice', 'Jump', 'Rules'] as const)
    .map((k) => h('article', { class: 'tip' }, h('h3', {}, t(`help.tip${k}Title`)), h('p', {}, t(`help.tip${k}`))));
  return sheet(t, 'help', t('help.title'), () => c.back(), [
    h('div', { class: 'help-grid' },
      h('section', {},
        segmented(t('pause.help'), (['keyboard', 'gamepad', 'touch'] as const).map((v) => ({ value: v, label: t(`help.${v}`) })), c.choice.helpTab, fill), slot),
      h('section', { class: 'tips' }, h('h2', {}, t('help.technique')), ...tips)),
  ]);
}

export function creditsScreen(c: ScreenContext): HTMLElement {
  const { t } = c;
  return sheet(t, 'credits', t('credits.title'), () => c.back(), [
    h('div', { class: 'credits' },
      h('div', { class: 'credits-lead' }, h('div', { class: 'brand', html: logo(t.lang) }), h('p', {}, t('credits.lead'))),
      h('dl', {}, ...(['mountain', 'tech', 'fonts', 'assets'] as const).map((k) => h('div', {}, h('dt', {}, t(`credits.${k}`)), h('dd', {}, t(`credits.${k}Text`)))))),
  ]);
}

export function pauseScreen(c: ScreenContext): HTMLElement {
  const { t, api, go, mountain: m, hud } = c;
  const row = (label: string, name: IconName, onClick: () => void, first = false): HTMLElement =>
    h('button', { type: 'button', class: 'menu-item menu-item-small', 'data-first': first, onClick }, h('span', { html: icon(name) }), h('span', { class: 'menu-label' }, label));
  let mapBox: HTMLElement | null = null;
  if (m && hud) {
    const map = createPisteMap(m, t);
    map.setPlayer(hud.mapX * 1536, hud.mapZ * 1536, hud.heading);
    mapBox = h('div', { class: 'pause-map' }, map.el);
  }
  return h('section', { class: 'plane-wrap', 'aria-label': t('pause.title') },
    h('div', { class: 'plane plane-pause' }, h('div', { class: 'plane-in' },
      h('h1', { class: 'plane-title' }, t('pause.title')),
      h('nav', { class: 'menu' },
        row(t('pause.resume'), 'play', () => api.resume(), true),
        row(t('pause.restart'), 'restart', () => api.restart()),
        row(t('pause.settings'), 'settings', () => go('settings')),
        row(t('pause.help'), 'help', () => go('help')),
        row(t('pause.menu'), 'home', () => api.toMenu())))),
    mapBox);
}

export function resultsScreen(c: ScreenContext): HTMLElement {
  const { t, api, go, result } = c;
  if (!result) return h('section', {});
  const { r, race } = result;
  const order = ['gold', 'silver', 'bronze'] as const;
  const next = r.medal === 'gold' ? null : r.medal === 'silver' ? 'gold' : r.medal === 'bronze' ? 'silver' : 'bronze';
  const delta = r.previousBest === null ? null : r.time - r.previousBest;
  const rows = r.standings.map((s, i) => h('tr', { class: s.player ? 'you' : '' },
    h('td', {}, String(i + 1)), h('td', {}, s.player ? t('results.you') : s.name),
    h('td', { class: 'num' }, formatTime(t, s.time)), h('td', { class: 'num gap' }, i === 0 ? '' : formatDelta(t, s.time - (r.standings[0]?.time ?? s.time)))));
  return h('section', { class: 'plane-wrap results', 'aria-label': t('results.title') },
    h('div', { class: 'plane plane-ink' }, h('div', { class: 'plane-in' },
      h('p', { class: 'result-race' }, `${t(`races.${race.kind}`)} · ${t.name(race.name)}`),
      h('h1', { class: 'result-time', 'aria-label': `${t('results.time')} ${formatTime(t, r.time)}` }, formatTime(t, r.time)),
      h('div', { class: 'result-medal' }, medalBadge(t, r.medal), h('span', {}, h('b', {}, t(`medal.${r.medal ?? 'none'}`)), h('small', {}, t('results.place', { n: r.rank })))),
      r.record ? h('p', { class: 'result-record' }, t('results.record')) : null,
      delta === null ? null : h('p', { class: 'result-line' }, `${t('results.vsBest')}: `, h('b', {}, formatDelta(t, delta))),
      next ? h('p', { class: 'result-line' }, t('results.next', { medal: t(`medal.${next}`).toLowerCase(), time: t.num(Math.max(0.01, r.time - race.medals[next]), 2) })) : null,
      h('div', { class: 'result-actions' },
        primary(t('results.retry'), () => api.restart(), true),
        h('button', { type: 'button', class: 'btn btn-ghost', onClick: () => { api.toMenu(); go('races'); } }, h('span', {}, t('results.races'))),
        h('button', { type: 'button', class: 'btn btn-ghost', onClick: () => api.toMenu() }, h('span', {}, t('pause.menu')))))),
    h('div', { class: 'boards', 'data-scroll': true },
      h('div', { class: 'board' }, h('h2', {}, t('results.standings')), h('table', {}, h('tbody', {}, ...rows))),
      h('div', { class: 'board board-side' },
        h('h2', {}, t('results.splits')),
        h('table', {}, h('tbody', {}, ...r.splits.map((v, i) => h('tr', {}, h('td', {}, String(i + 1)), h('td', { class: 'num' }, formatTime(t, v)))),
          h('tr', { class: r.missed ? 'bad' : '' }, h('td', {}, t('results.missed')), h('td', { class: 'num' }, String(r.missed))))),
        h('h2', {}, t('races.medals')),
        h('div', { class: 'medal-times' }, ...order.map((k) => h('span', {}, medalBadge(t, k), formatTime(t, race.medals[k], 1)))))));
}
