import type { HudState, IGameApi, RaceSnapshot } from '../shared/contracts';
import { device } from './device';
import { h } from './dom';
import { formatDelta, formatTime, toUnits } from './format';
import { icon } from './icons';
import type { Translate } from './i18n';
import { PISTE_FILL } from './pistemap';

const DELTA_SECONDS = 3.5;
const MISS_SECONDS = 2;

/** Upisuje tekst samo kad se promijeni; preglednik tako ne računa raspored svaki okvir. */
class Text {
  private last = '';
  constructor(readonly el: HTMLElement) {}
  set(v: string): void { if (v !== this.last) { this.last = v; this.el.textContent = v; } }
}

class Flag {
  private on: boolean | null = null;
  constructor(private readonly el: HTMLElement) {}
  set(v: boolean): void { this.changed(v); }
  /** Kao `set`, uz odgovor je li se vidljivost promijenila. */
  changed(v: boolean): boolean {
    if (v === this.on) return false;
    this.on = v;
    this.el.hidden = !v;
    return true;
  }
}

const cell = (cls: string): Text => new Text(h('span', { class: cls }));

export class Hud {
  readonly el: HTMLElement;
  private readonly speed = cell('speed-num');
  private readonly unit = cell('speed-unit');
  private readonly badge = cell('piste-badge');
  private readonly piste = cell('where-name');
  private readonly alt = cell('where-alt');
  private readonly surface = cell('where-surface');
  private readonly air = cell('air-num');
  private readonly airLabel = cell('air-label');
  private readonly rank = cell('race-rank');
  private readonly time = cell('race-time');
  private readonly gates = cell('race-gates');
  private readonly missed = cell('race-missed');
  private readonly delta = cell('race-delta');
  private readonly count = cell('count');
  private readonly promptKey = cell('key');
  private readonly promptText = cell('prompt-text');
  private readonly rideName = cell('ride-name');
  private readonly rideInfo = cell('ride-info');
  private readonly skipText = cell('');
  private readonly fallText = cell('fall-text');
  private readonly fallKey = cell('key');
  private readonly fallButton = cell('');
  private readonly stepCount = cell('step-count');
  private readonly stepTitle = cell('step-title');
  private readonly stepText = cell('step-text');
  private readonly stepKeys = cell('step-keys');
  private readonly raceBox: HTMLElement; private readonly promptBox: HTMLButtonElement; private readonly rideBox: HTMLElement;
  private readonly fallBox: HTMLElement; private readonly fallAction: HTMLButtonElement; private readonly stepBox: HTMLElement; private readonly airBox: HTMLElement;
  private readonly rideBar = h('i'); private readonly stepBar = h('i');
  private readonly fRace: Flag; private readonly fPrompt: Flag; private readonly fRide: Flag; private readonly fFall: Flag;
  private readonly fFallAction: Flag; private readonly fStep: Flag; private readonly fAir: Flag; private readonly fMissed: Flag;
  private readonly fDelta: Flag; private readonly fCount: Flag; private readonly fBadge: Flag; private readonly fSurface: Flag;
  private splits = 0; private deltaLeft = 0; private misses = 0; private missLeft = 0; private lastCount = -1; private goLeft = 0;
  private airHold = 0; private airValue = 0;
  private lastPiste: HudState['piste'] | undefined;
  private lastKind = '';
  private readonly pauseButton: HTMLButtonElement; private readonly cameraButton: HTMLButtonElement;

  constructor(private readonly t: Translate, private readonly api: IGameApi) {
    this.raceBox = h('div', { class: 'race' },
      h('div', { class: 'race-plate' }, this.rank.el, this.time.el, h('span', { class: 'race-gatebox' }, h('span', { html: icon('gate') }), this.gates.el)),
      h('div', { class: 'race-notes' }, this.delta.el, this.missed.el));
    this.stepBox = h('div', { class: 'step', role: 'status' },
      h('div', { class: 'step-head' }, this.stepTitle.el, this.stepCount.el), this.stepText.el, this.stepKeys.el, h('span', { class: 'bar' }, this.stepBar));
    this.promptBox = h('button', { type: 'button', class: 'prompt', onClick: () => api.boardLift() }, this.promptKey.el, this.promptText.el);
    this.rideBox = h('div', { class: 'ride' }, h('div', { class: 'ride-info-row' }, this.rideName.el, this.rideInfo.el), h('span', { class: 'bar' }, this.rideBar),
      h('button', { type: 'button', class: 'btn btn-hud', onClick: () => api.skipLift() }, this.skipText.el, h('span', { class: 'btn-ico', html: icon('skip') })));
    this.fallAction = h('button', { type: 'button', class: 'btn btn-primary', onClick: () => api.recover() }, this.fallButton.el, this.fallKey.el);
    this.fallBox = h('div', { class: 'fall' }, this.fallText.el, this.fallAction);
    this.airBox = h('div', { class: 'air' }, this.air.el, this.airLabel.el);
    this.pauseButton = h('button', { type: 'button', class: 'hud-btn', onClick: () => api.pause(), html: icon('pause') });
    this.cameraButton = h('button', { type: 'button', class: 'hud-btn hud-camera', onClick: () => api.setSettings({ camera: api.getSettings().camera === 'first' ? 'third' : 'first' }), html: icon('camera') });
    this.el = h('div', { class: 'hud', hidden: true },
      h('div', { class: 'speed' }, this.speed.el, this.unit.el),
      h('div', { class: 'where' }, this.badge.el, h('div', {}, this.piste.el, h('div', { class: 'where-sub' }, this.alt.el, this.surface.el))),
      h('div', { class: 'hud-top' }, this.raceBox, this.stepBox),
      h('div', { class: 'hud-tools' }, this.cameraButton, this.pauseButton),
      this.count.el,
      h('div', { class: 'hud-low' }, this.airBox, this.promptBox, this.rideBox, this.fallBox));
    this.fRace = new Flag(this.raceBox); this.fPrompt = new Flag(this.promptBox); this.fRide = new Flag(this.rideBox); this.fFall = new Flag(this.fallBox);
    this.fFallAction = new Flag(this.fallAction); this.fStep = new Flag(this.stepBox); this.fAir = new Flag(this.airBox); this.fMissed = new Flag(this.missed.el);
    this.fDelta = new Flag(this.delta.el); this.fCount = new Flag(this.count.el); this.fBadge = new Flag(this.badge.el); this.fSurface = new Flag(this.surface.el);
    for (const b of [this.pauseButton, this.cameraButton, this.promptBox, this.fallAction]) b.tabIndex = -1;
    this.labels();
  }

  /** Tekst koji se u vožnji ne mijenja: nakon promjene jezika. */
  labels(): void {
    const { t } = this;
    this.lastPiste = undefined;
    this.pauseButton.setAttribute('aria-label', t('hud.pause'));
    this.cameraButton.setAttribute('aria-label', t('hud.camera'));
    this.airLabel.set(t('hud.air'));
    this.fallButton.set(t('hud.recover'));
    this.skipText.set(t('lift.skip'));
  }

  reset(): void {
    this.splits = 0; this.deltaLeft = 0; this.misses = 0; this.missLeft = 0; this.lastCount = -1; this.goLeft = 0; this.airHold = 0;
  }

  update(dt: number, s: HudState): void {
    const { t, api } = this;
    const units = api.getSettings().units;
    this.speed.set(String(Math.round(toUnits(s.speed, units))));
    this.unit.set(units === 'mph' ? t('hud.mph') : t('hud.kmh'));

    if (s.piste !== this.lastPiste) {
      this.lastPiste = s.piste;
      this.fBadge.set(s.piste !== null);
      if (s.piste) { this.badge.set(String(s.piste.number)); this.badge.el.style.setProperty('--c', PISTE_FILL[s.piste.color]); }
      this.piste.set(s.piste ? t.name(s.piste.name) : t('piste.off'));
    }
    this.alt.set(`${Math.round(s.altitude)} m`);
    // Uređena staza je očekivano stanje; ispisuje se samo podloga na koju treba paziti.
    this.fSurface.set(s.surface !== 'groomed');
    this.surface.set(t(`surface.${s.surface}`));
    this.surface.el.dataset['kind'] = s.surface;

    this.race(dt, s.race);

    const ride = s.ride;
    this.fPrompt.set(s.liftPrompt !== null && ride === null);
    if (s.liftPrompt) {
      this.promptKey.set(device.last === 'touch' ? '' : device.last === 'gamepad' ? 'X' : 'E');
      this.promptText.set(t('lift.enter', LIFT_VARS(t.name(s.liftPrompt.lift.name))));
    }
    if (this.fRide.changed(ride !== null)) this.el.toggleAttribute('data-ride', ride !== null);
    if (ride) {
      if (ride.lift) this.rideName.set(t.name(ride.lift.name));
      this.rideInfo.set(ride.phase === 'riding' ? t('lift.riding', LIFT_VARS(formatTime(t, Math.ceil(ride.remaining), 0)))
        : ride.phase === 'boarding' ? t('lift.boarding') : ride.phase === 'unloading' ? t('lift.unloading') : t('lift.queue'));
      this.rideBar.style.transform = `scaleX(${ride.progress})`;
    }

    const fallen = s.mode === 'fallen';
    this.fFall.set(fallen);
    if (fallen) {
      this.fallText.set(t('hud.fallen'));
      this.fallKey.set(device.last === 'touch' ? '' : device.last === 'gamepad' ? 'A' : 'Enter');
      this.fFallAction.set(s.canRecover);
    }

    if (s.mode === 'air' && s.airTime > 0.45) { this.airHold = 1.4; this.airValue = s.airTime; } else this.airHold -= dt;
    this.fAir.set(this.airHold > 0 && !fallen);
    if (this.airHold > 0) this.air.set(`${t.num(this.airValue, 1)} s`);

    const step = s.tutorial;
    this.fStep.set(step !== null);
    if (step) {
      this.stepCount.set(`${step.step}/${step.total}`);
      this.stepTitle.set(t(`${step.textKey}.title`));
      this.stepText.set(t(step.textKey));
      this.stepKeys.set(t(`${step.textKey}.${device.last}`));
      this.stepBar.style.transform = `scaleX(${step.progress})`;
    }

    const kind = s.race ? 'race' : step ? 'tutorial' : 'free';
    if (kind !== this.lastKind) { this.lastKind = kind; this.el.dataset['kind'] = kind; }
  }

  private race(dt: number, r: RaceSnapshot | null): void {
    const { t } = this;
    this.fRace.set(r !== null);
    this.goLeft -= dt;
    if (!r) { this.fCount.set(false); return; }
    const running = r.phase !== 'countdown';
    this.time.set(formatTime(t, r.elapsed, running && r.phase === 'running' ? 1 : 2));
    this.rank.set(`${r.rank}/${r.opponents.length + 1}`);
    this.gates.set(`${Math.min(r.player.nextGate, r.race.gates.length)}/${r.race.gates.length}`);

    if (r.player.splits.length !== this.splits) {
      this.splits = r.player.splits.length;
      this.deltaLeft = this.splits > 0 && r.splitDelta !== null ? DELTA_SECONDS : 0;
      if (r.splitDelta !== null) {
        this.delta.set(formatDelta(t, r.splitDelta));
        this.delta.el.dataset['sign'] = r.splitDelta <= 0 ? 'faster' : 'slower';
      }
    }
    this.deltaLeft -= dt;
    this.fDelta.set(this.deltaLeft > 0);

    if (r.player.missed !== this.misses) { this.missLeft = r.player.missed > this.misses ? MISS_SECONDS : 0; this.misses = r.player.missed; }
    this.missLeft -= dt;
    this.fMissed.set(this.misses > 0);
    if (this.misses > 0) this.missed.set(t('race.missed', MISS_VARS(this.misses)));
    this.missed.el.classList.toggle('flash', this.missLeft > 0);

    const n = r.phase === 'countdown' ? Math.ceil(r.countdown) : 0;
    if (n !== this.lastCount) {
      if (n === 0 && this.lastCount > 0) this.goLeft = 1;
      this.lastCount = n;
      // Ponovno pokretanje animacije brojke traži novi raspored elementa.
      this.count.el.classList.remove('tick');
      void this.count.el.offsetWidth;
      this.count.el.classList.add('tick');
    }
    const shown = n > 0 && n <= 5;
    this.fCount.set(shown || this.goLeft > 0);
    this.count.set(shown ? String(n) : t('race.go'));
    this.count.el.classList.toggle('go', !shown);
  }
}

const nameVars = { name: '', time: '' };
/** Jedan ponovno korišten objekt za nazive, da ispis svaki okvir ne stvara smeće. */
const LIFT_VARS = (v: string): typeof nameVars => { nameVars.name = v; nameVars.time = v; return nameVars; };
const missVars = { n: 0 };
const MISS_VARS = (n: number): typeof missVars => { missVars.n = n; return missVars; };
