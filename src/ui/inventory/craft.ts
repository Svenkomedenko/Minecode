import { itemDef, type ICrafting, type IInventory, type Recipe, type Station } from '../../shared';
import { el, setText } from '../dom';
import { button, type UiContext } from '../context';
import { ingredientsText } from '../format';
import { glyph, type GlyphName } from '../glyphs';

export const STATION_NAMES: Readonly<Record<Station, string>> = { workstump: 'Majstorski panj', hearth: 'Olujno ognjište' };

type Filter = Recipe['category'] | 'all';
const FILTERS: readonly { value: Filter; label: string; icon: GlyphName }[] = [
  { value: 'all', label: 'Sve', icon: 'all' },
  { value: 'tools', label: 'Alat', icon: 'tools' },
  { value: 'building', label: 'Gradnja', icon: 'house' },
  { value: 'food', label: 'Hrana', icon: 'bowl' },
  { value: 'materials', label: 'Tvari', icon: 'gem' },
];

/** Redak recepta koji se otvara na dodir i pokazuje sastojke i gumbe za izradu. */
class RecipeRow {
  readonly root: HTMLLIElement;
  private readonly head: HTMLButtonElement;
  private readonly state = el('span', { class: 'mc-recipe__state', attrs: { 'aria-hidden': 'true' } }, glyph('check'));
  private readonly body = el('div', { class: 'mc-recipe__body' });
  private readonly needs: { item: number; count: number; node: HTMLElement; have: HTMLElement }[];
  private readonly station: HTMLElement | null;
  private readonly make: HTMLButtonElement[];

  constructor(readonly recipe: Recipe, icons: UiContext['icons'], onToggle: () => void, onCraft: (times: number) => void) {
    const out = itemDef(recipe.output.item);
    this.head = el('button', { class: 'mc-recipe__head', attrs: { type: 'button', 'aria-expanded': 'false' }, onClick: onToggle },
      el('img', { attrs: { alt: '', src: icons.icon(out.id), draggable: 'false' } }),
      el('span', { class: 'mc-recipe__names' },
        el('span', { class: 'mc-recipe__name' }, recipe.output.count > 1 ? `${out.name} ×${recipe.output.count}` : out.name),
        el('span', { class: 'mc-recipe__from' }, ingredientsText(recipe))),
      this.state);
    this.needs = recipe.inputs.map((input) => {
      const have = el('b');
      const node = el('li', {}, el('img', { attrs: { alt: '', src: icons.icon(input.item) } }), el('span', {}, itemDef(input.item).name), have);
      return { item: input.item, count: input.count, node, have };
    });
    this.station = recipe.station ? el('li', { class: 'mc-recipe__station' }, glyph('tools'), el('span', {}, STATION_NAMES[recipe.station]), el('b')) : null;
    this.make = [1, 5].map((times) => button({
      label: times === 1 ? 'Izradi' : `×${times}`, testid: times === 1 ? 'craft-one' : 'craft-five', kind: 'primary', onClick: () => onCraft(times),
    }));
    this.make[1]!.setAttribute('aria-label', 'Izradi pet puta');
    this.body.append(el('ul', { class: 'mc-recipe__needs' }, ...this.needs.map((n) => n.node), this.station), el('div', { class: 'mc-recipe__make' }, ...this.make));
    this.body.hidden = true;
    this.root = el('li', { class: 'mc-recipe', testid: `recipe-${recipe.id}` }, this.head, this.body);
  }

  open(on: boolean): void {
    this.body.hidden = !on;
    this.head.setAttribute('aria-expanded', String(on));
    this.root.classList.toggle('is-open', on);
  }

  /** Vraća može li se recept sada izraditi. */
  refresh(inv: IInventory, crafting: ICrafting, near: ReadonlySet<Station>): boolean {
    const can = crafting.canCraft(this.recipe);
    this.root.classList.toggle('is-ready', can);
    for (const n of this.needs) {
      const have = inv.count(n.item);
      setText(n.have, `${have}/${n.count}`);
      n.node.classList.toggle('is-missing', have < n.count);
    }
    if (this.station && this.recipe.station) {
      const here = near.has(this.recipe.station);
      setText(this.station.lastElementChild!, here ? 'blizu' : 'potreban');
      this.station.classList.toggle('is-missing', !here);
    }
    for (const b of this.make) b.disabled = !can;
    return can;
  }
}

export class CraftPanel {
  readonly root: HTMLElement;
  /** Prekidač stoji u zaglavlju zaslona, da popisu na mobitelu ostane više visine. */
  readonly filterToggle: HTMLElement;
  private readonly list = el('ul', { class: 'mc-recipes mc-scroll', testid: 'recipe-list' });
  private readonly status = el('p', { class: 'mc-craft__status', testid: 'craft-status', attrs: { role: 'status' } });
  private readonly empty = el('p', { class: 'mc-note' }, 'Ovdje zasad nema ničega. Skupite još materijala.');
  private readonly tabs: { value: Filter; node: HTMLButtonElement }[];
  private readonly only = el('input', { class: 'mc-switch', testid: 'filter-craftable', attrs: { type: 'checkbox', role: 'switch' } });
  private rows: RecipeRow[] = [];
  private filter: Filter = 'all';
  private opened: RecipeRow | null = null;
  private source: { inventory: IInventory; crafting: ICrafting } | null = null;

  constructor(private readonly ctx: UiContext) {
    this.tabs = FILTERS.map((f) => ({
      value: f.value,
      node: el('button', {
        class: 'mc-tab', testid: `craft-tab-${f.value}`, attrs: { type: 'button', 'aria-label': f.label, title: f.label },
        onClick: () => {
          this.filter = f.value;
          this.refresh();
        },
      }, glyph(f.icon)),
    }));
    this.only.addEventListener('change', () => this.refresh());
    this.filterToggle = el('label', { class: 'mc-craft__only' }, el('span', {}, 'Izvedivo'), this.only);
    this.only.setAttribute('aria-label', 'Prikaži samo izvedive recepte');
    this.root = el('div', { class: 'mc-craft' },
      el('div', { class: 'mc-tabs', attrs: { role: 'group', 'aria-label': 'Vrste recepata' } }, ...this.tabs.map((t) => t.node)),
      this.status, this.list);
  }

  attach(source: { inventory: IInventory; crafting: ICrafting } | null): void {
    this.source = source;
    this.opened = null;
    this.rows = (source?.crafting.recipes ?? []).map((r) => {
      const row: RecipeRow = new RecipeRow(r, this.ctx.icons, () => this.toggle(row), (n) => this.craft(r, n));
      return row;
    });
    this.list.replaceChildren(...this.rows.map((r) => r.root), this.empty);
  }

  /** Priprema popis pri otvaranju; recepti istaknute postaje dolaze prvi. */
  open(station: Station | null): void {
    setText(this.status, station ? `Istaknuto: ${STATION_NAMES[station]}` : '');
    if (station) {
      this.filter = 'all';
      this.only.checked = false;
    }
    const here = (r: RecipeRow): boolean => station !== null && r.recipe.station === station;
    for (const r of this.rows) r.root.classList.toggle('is-station', here(r));
    this.list.replaceChildren(...[...this.rows.filter(here), ...this.rows.filter((r) => !here(r))].map((r) => r.root), this.empty);
    this.list.scrollTop = 0;
    this.toggle(null);
  }

  refresh(): void {
    if (!this.source) return;
    const { inventory, crafting } = this.source;
    const near = crafting.nearbyStations();
    let shown = 0;
    for (const row of this.rows) {
      const can = row.refresh(inventory, crafting, near);
      // Otvoreni recept ostaje vidljiv i kad ponestane sastojaka, da popis ne poskoči pod prstom.
      const visible = (this.filter === 'all' || row.recipe.category === this.filter) && (!this.only.checked || can || row === this.opened);
      row.root.hidden = !visible;
      if (visible) shown++;
    }
    this.empty.hidden = shown > 0;
    for (const t of this.tabs) t.node.setAttribute('aria-pressed', String(t.value === this.filter));
  }

  private toggle(row: RecipeRow | null): void {
    const next = row === this.opened ? null : row;
    this.opened?.open(false);
    this.opened = next;
    next?.open(true);
    this.refresh();
    next?.root.scrollIntoView({ block: 'nearest' });
  }

  private craft(recipe: Recipe, times: number): void {
    if (!this.source) return;
    let made = 0;
    while (made < times && this.source.crafting.craft(recipe)) made++;
    const name = itemDef(recipe.output.item).name;
    setText(this.status, made > 0 ? `Izrađeno: ${made * recipe.output.count} × ${name}` : `Izrada nije uspjela: ${name}`);
    this.refresh();
  }
}
