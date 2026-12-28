import type { Lang } from '../shared/contracts';
import { device } from './device';
import { h } from './dom';
import { textIn } from './i18n';
import { icon } from './icons';
import { approach } from './input-map';

const PAD_RADIUS = 72;
/** Pomak gumba za plug prema dolje nakon kojeg plug postaje bočno zaustavljanje. */
const HOCKEY_SWIPE = 30;

interface TouchHost {
  look(dx: number, dy: number): void;
  lang(): Lang;
  tilt(): boolean;
}

type ButtonName = 'tuck' | 'brake' | 'jump';

/** Upravljanje dodirom: plutajuća podloga lijevo, tri velika gumba desno, pogled na ostatku zaslona. */
export class TouchLayer {
  steer = 0; tuck = 0; wedge = 0; brake = 0;
  jump = false;
  looking = false;
  private readonly el: HTMLElement;
  private readonly pad: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly buttons: Record<ButtonName, HTMLElement>;
  private readonly down: Record<ButtonName, number> = { tuck: -1, brake: -1, jump: -1 };
  private brakeY = 0; private hockey = false;
  private padId = -1; private padX = 0; private padY = 0; private padTarget = 0;
  private lookId = -1; private lookX = 0; private lookY = 0;
  private visible = false;
  private readonly sync = (): void => {
    this.el.hidden = !(this.visible && device.last === 'touch');
    if (this.el.hidden) { this.release(); return; }
    for (const name of ['tuck', 'brake', 'jump'] as const) {
      const label = this.buttons[name].querySelector('b');
      if (label) label.textContent = textIn(this.host.lang(), `touch.${name}`);
    }
  };

  constructor(root: HTMLElement, private readonly host: TouchHost) {
    this.knob = h('div', { class: 'pad-knob' });
    this.pad = h('div', { class: 'pad' }, h('div', { class: 'pad-track' }), this.knob);
    this.buttons = { tuck: this.button('tuck'), brake: this.button('brake'), jump: this.button('jump') };
    this.el = h('div', { class: 'touch', hidden: true, 'aria-hidden': 'true' },
      this.pad, h('div', { class: 'touch-buttons' }, this.buttons.jump, this.buttons.brake, this.buttons.tuck));
    this.el.addEventListener('pointerdown', this.onDown);
    this.el.addEventListener('pointermove', this.onMove);
    this.el.addEventListener('pointerup', this.onUp);
    this.el.addEventListener('pointercancel', this.onUp);
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    root.append(this.el);
    device.listeners.add(this.sync);
  }

  setVisible(on: boolean): void { this.visible = on; this.sync(); }

  update(dt: number): void {
    // Otpuštanje podloge ispravlja skije postupno, a pomak prsta prati se izravno.
    this.steer = this.padId >= 0 ? this.padTarget : approach(this.steer, 0, dt);
    this.tuck = approach(this.tuck, this.down.tuck >= 0 ? 1 : 0, dt);
    this.wedge = approach(this.wedge, this.down.brake >= 0 && !this.hockey ? 1 : 0, dt);
    this.brake = approach(this.brake, this.down.brake >= 0 && this.hockey ? 1 : 0, dt);
    this.jump = this.down.jump >= 0;
  }

  release(): void {
    this.steer = this.tuck = this.wedge = this.brake = this.padTarget = 0;
    this.jump = this.hockey = this.looking = false;
    this.padId = this.lookId = -1;
    for (const name of ['tuck', 'brake', 'jump'] as const) this.setButton(name, -1);
    this.pad.classList.remove('on');
  }

  dispose(): void {
    device.listeners.delete(this.sync);
    this.el.remove();
  }

  private button(name: ButtonName): HTMLElement {
    return h('div', { class: `touch-btn touch-${name}`, 'data-btn': name, html: `${icon(name)}<b></b>` });
  }

  private setButton(name: ButtonName, id: number): void {
    this.down[name] = id;
    this.buttons[name].classList.toggle('on', id >= 0);
    if (name === 'brake') this.buttons.brake.classList.toggle('hockey', id >= 0 && this.hockey);
  }

  private readonly onDown = (e: PointerEvent): void => {
    e.preventDefault();
    this.el.setPointerCapture?.(e.pointerId);
    const name = (e.target as Element).closest<HTMLElement>('[data-btn]')?.dataset['btn'] as ButtonName | undefined;
    if (name) {
      this.hockey = name === 'brake' ? false : this.hockey;
      if (name === 'brake') this.brakeY = e.clientY;
      this.setButton(name, e.pointerId);
      return;
    }
    const lower = e.clientY > this.el.clientHeight * 0.3;
    if (this.padId < 0 && lower && e.clientX < this.el.clientWidth * 0.5 && !this.host.tilt()) {
      this.padId = e.pointerId; this.padX = e.clientX; this.padY = e.clientY;
      this.pad.style.transform = `translate(${this.padX}px,${this.padY}px)`;
      this.pad.classList.add('on');
      this.movePad(e.clientX);
      return;
    }
    if (this.lookId < 0) { this.lookId = e.pointerId; this.lookX = e.clientX; this.lookY = e.clientY; this.looking = true; }
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (e.pointerId === this.padId) this.movePad(e.clientX);
    else if (e.pointerId === this.lookId) {
      this.host.look(e.clientX - this.lookX, e.clientY - this.lookY);
      this.lookX = e.clientX; this.lookY = e.clientY;
    } else if (e.pointerId === this.down.brake) {
      this.hockey = e.clientY - this.brakeY > HOCKEY_SWIPE;
      this.setButton('brake', e.pointerId);
    }
  };

  private readonly onUp = (e: PointerEvent): void => {
    if (e.pointerId === this.padId) { this.padId = -1; this.pad.classList.remove('on'); }
    if (e.pointerId === this.lookId) { this.lookId = -1; this.looking = false; }
    for (const name of ['tuck', 'brake', 'jump'] as const) if (this.down[name] === e.pointerId) this.setButton(name, -1);
  };

  private movePad(x: number): void {
    let d = x - this.padX;
    // Podloga klizi za prstom pa je smjer uvijek moguće odmah promijeniti.
    if (Math.abs(d) > PAD_RADIUS) {
      this.padX = x - Math.sign(d) * PAD_RADIUS;
      d = Math.sign(d) * PAD_RADIUS;
      this.pad.style.transform = `translate(${this.padX}px,${this.padY}px)`;
    }
    const v = d / PAD_RADIUS;
    this.padTarget = Math.abs(v) < 0.06 ? 0 : Math.sign(v) * ((Math.abs(v) - 0.06) / 0.94) ** 1.25;
    this.knob.style.transform = `translateX(${d}px)`;
  }
}
