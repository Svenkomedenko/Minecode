import { itemDef, type IIconProvider, type ItemStack } from '../../shared';
import { el, setText } from '../dom';

/** Jedno mjesto ranca ili trake; DOM se mijenja samo kad se sadržaj promijeni. */
export class SlotView {
  readonly root: HTMLButtonElement;
  private readonly img = el('img', { class: 'mc-slot__icon', attrs: { alt: '', draggable: 'false' } });
  private readonly count = el('span', { class: 'mc-slot__count' });
  private readonly wear = el('span', { class: 'mc-slot__wear' });
  private item = -1;
  private amount = -1;
  private life = -1;

  constructor(readonly index: number, testid: string, private readonly icons: IIconProvider, private readonly place: string) {
    this.root = el('button', { class: 'mc-slot', testid, attrs: { type: 'button', 'data-slot': String(index) } }, this.img, this.count, this.wear);
    this.set(null);
  }

  set(stack: ItemStack | null): void {
    const item = stack?.item ?? 0;
    const amount = stack?.count ?? 0;
    const def = stack ? itemDef(stack.item) : null;
    const max = def?.tool?.durability ?? 0;
    const life = max > 0 ? Math.round(((stack?.durability ?? max) / max) * 100) : 100;
    if (item === this.item && amount === this.amount && life === this.life) return;
    this.root.classList.toggle('is-empty', !def);
    this.root.setAttribute('aria-label', def ? `${this.place}: ${def.name}${amount > 1 ? `, ${amount}` : ''}` : `${this.place}: prazno`);
    if (item !== this.item) {
      this.img.hidden = !def;
      if (def) this.img.src = this.icons.icon(item);
      else this.img.removeAttribute('src');
    }
    setText(this.count, amount > 1 ? String(amount) : '');
    this.wear.hidden = life >= 100;
    this.wear.style.setProperty('--life', `${life}%`);
    this.wear.classList.toggle('is-low', life < 25);
    this.item = item;
    this.amount = amount;
    this.life = life;
  }
}
