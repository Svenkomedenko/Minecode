import { B, ITEMS, itemDef, type IInventory, type ItemDef } from '../../shared';
import { el, setText } from '../dom';
import type { UiContext } from '../context';
import { glyph, type GlyphName } from '../glyphs';

type Group = 'building' | 'nature' | 'tools' | 'food' | 'materials';
const GROUPS: readonly { value: Group; label: string; icon: GlyphName }[] = [
  { value: 'building', label: 'Gradnja', icon: 'house' },
  { value: 'nature', label: 'Priroda', icon: 'leaf' },
  { value: 'tools', label: 'Alat', icon: 'tools' },
  { value: 'food', label: 'Hrana', icon: 'bowl' },
  { value: 'materials', label: 'Tvari', icon: 'gem' },
];

const CRAFTED: ReadonlySet<number> = new Set([
  B.PLANKS, B.STONE_TILES, B.CLAY_BRICKS, B.SKYGLASS, B.LANTERN, B.WORKSTUMP, B.HEARTH, B.ANCHOR, B.CURTAIN, B.THATCH,
  B.THUNDER_PLATE, B.ANCIENT, B.WOVEN_TEAL, B.WOVEN_CORAL,
]);

function groupOf(d: ItemDef): Group {
  if (d.kind === 'block') return CRAFTED.has(d.id) ? 'building' : 'nature';
  return d.kind === 'tool' ? 'tools' : d.kind === 'food' ? 'food' : 'materials';
}

/** Paleta kreativnog načina: dodir stavlja punu hrpu u odabrano mjesto trake. */
export class PalettePanel {
  readonly root: HTMLElement;
  private readonly status = el('p', { class: 'mc-craft__status', testid: 'palette-status', attrs: { role: 'status' } });
  private readonly items: { group: Group; node: HTMLElement }[];
  private readonly tabs: { value: Group; node: HTMLElement }[];
  private inventory: IInventory | null = null;

  constructor(ctx: UiContext) {
    this.items = [...ITEMS.values()].map((d) => ({
      group: groupOf(d),
      node: el('button', {
        class: 'mc-slot', testid: `palette-${d.key}`, attrs: { type: 'button', 'aria-label': d.name, title: d.name },
        onClick: () => this.take(d),
      }, el('img', { class: 'mc-slot__icon', attrs: { alt: '', src: ctx.icons.icon(d.id), draggable: 'false' } })),
    }));
    this.tabs = GROUPS.map((g) => ({
      value: g.value,
      node: el('button', {
        class: 'mc-tab', testid: `palette-tab-${g.value}`, attrs: { type: 'button', 'aria-label': g.label, title: g.label },
        onClick: () => this.show(g.value),
      }, glyph(g.icon)),
    }));
    this.root = el('div', { class: 'mc-craft' },
      el('div', { class: 'mc-tabs', attrs: { role: 'group', 'aria-label': 'Vrste predmeta' } }, ...this.tabs.map((t) => t.node)),
      this.status,
      el('div', { class: 'mc-palette mc-scroll', testid: 'palette' }, ...this.items.map((i) => i.node)));
    this.show('building');
  }

  attach(inventory: IInventory | null): void {
    this.inventory = inventory;
    setText(this.status, '');
  }

  private show(group: Group): void {
    for (const i of this.items) i.node.hidden = i.group !== group;
    for (const t of this.tabs) t.node.setAttribute('aria-pressed', String(t.value === group));
  }

  private take(d: ItemDef): void {
    const inv = this.inventory;
    if (!inv) return;
    const stack = { item: d.id, count: d.maxStack };
    inv.setSlot(inv.selected, d.tool ? { ...stack, durability: d.tool.durability } : stack);
    setText(this.status, `${itemDef(d.id).name}: mjesto ${inv.selected + 1} u traci`);
  }
}
