import {
  B, type GameMode, type ICrafting, type IEventBus, type IPlayer, type Recipe, type Station,
} from '../shared';
import type { Inventory } from './inventory';
import type { Landmarks } from './landmarks';
import { RECIPES } from './recipes';

const STATION_RANGE = 4;
const REFRESH = 0.5;

export class Crafting implements ICrafting {
  readonly recipes = RECIPES;
  private readonly stations = new Set<Station>();
  private player: IPlayer | null = null;
  private timer = 0;

  constructor(
    private readonly inventory: Inventory,
    private readonly landmarks: Landmarks,
    private readonly bus: IEventBus,
    private readonly mode: GameMode,
  ) {}

  attach(player: IPlayer): void {
    this.player = player;
    this.refresh();
  }

  update(dt: number): void {
    this.timer -= dt;
    if (this.timer <= 0) this.refresh();
  }

  nearbyStations(): ReadonlySet<Station> {
    // Ranac zaustavlja igru, pa se popis inače ne bi osvježio nakon upravo postavljene postaje.
    this.refresh();
    return this.stations;
  }

  canCraft(recipe: Recipe): boolean {
    if (this.mode === 'creative') return true;
    if (recipe.station && !this.stations.has(recipe.station)) return false;
    return recipe.inputs.every((i) => this.inventory.count(i.item) >= i.count);
  }

  craft(recipe: Recipe): boolean {
    // Igra može stajati (otvoren ranac), a postaja je možda u međuvremenu postavljena ili uklonjena.
    this.refresh();
    if (!this.canCraft(recipe)) return false;
    const result = this.inventory.exchange(this.mode === 'creative' ? [] : recipe.inputs, recipe.output);
    if (result === 'full') this.bus.emit('ui:toast', { text: 'U rancu nema mjesta za izrađeni predmet.', tone: 'bad' });
    if (result !== 'ok') return false;
    this.bus.emit('craft:done', { recipe: recipe.id, item: recipe.output.item, count: recipe.output.count });
    return true;
  }

  private refresh(): void {
    this.timer = REFRESH;
    if (!this.player) return;
    const { x, y, z } = this.player.body.pos;
    this.check('workstump', B.WORKSTUMP, x, y + 1, z);
    this.check('hearth', B.HEARTH, x, y + 1, z);
  }

  private check(station: Station, block: typeof B.WORKSTUMP | typeof B.HEARTH, x: number, y: number, z: number): void {
    // Pola bloka više jer se mjeri do sredine bloka, a domet vrijedi do njegova ruba.
    if (this.landmarks.near(block, x, y, z, STATION_RANGE + 0.5)) this.stations.add(station);
    else this.stations.delete(station);
  }
}
