import {
  ITEMS, MAX_FOOD, MAX_HEALTH, type DamageCause, type GameMode, type IEventBus, type IPlayer, type IVitals, type ItemId,
} from '../shared';
import type { Inventory } from './inventory';
import { toAmount } from './save';

/** Puna sitost traje oko 15 minuta mirovanja. */
const HUNGER_IDLE = MAX_FOOD / 900;
const HUNGER_SPRINT = 0.2;
const HUNGER_JUMP = 0.06;
const HUNGER_DIG = 0.03;
const HUNGER_ATTACK = 0.05;
const WELL_FED = 60;
const HUNGRY = 20;
/** Razmak obnove i štete od gladi. */
const TICK = 2;
const STARVE_FLOOR = 10;
const SAFE_FALL = 4;
const FALL_DAMAGE = 6.5;
const BREATH = 15;
const DROWN_DAMAGE = 7;
const HIT_GRACE = 0.7;
const RESPAWN_GRACE = 4;
const RESPAWN_FOOD = 60;
const DEATH_TOLL = 20;

export class Vitals implements IVitals {
  health = MAX_HEALTH;
  food = MAX_FOOD;
  air = 1;
  dead = false;
  /** Preostalo vrijeme neranjivosti na bića. */
  private grace = 0;
  private tick = TICK;
  private drownIn = 1;
  private player: IPlayer | null = null;
  private readonly offs: (() => void)[];

  constructor(
    private readonly bus: IEventBus,
    private readonly inventory: Inventory,
    private readonly mode: GameMode,
    private readonly isWarm: (x: number, y: number, z: number) => boolean,
  ) {
    this.offs = [
      bus.on('player:jump', () => this.tire(HUNGER_JUMP)),
      bus.on('player:attack', () => this.tire(HUNGER_ATTACK)),
      bus.on('block:hit', () => this.tire(HUNGER_DIG)),
      bus.on('player:land', (e) => {
        if (!e.inWater && e.fall > SAFE_FALL) this.damage((e.fall - SAFE_FALL) * FALL_DAMAGE, 'fall');
      }),
      bus.on('item:use', (e) => this.eat(e.item, e.slot)),
    ];
  }

  attach(player: IPlayer): void {
    this.player = player;
  }

  damage(amount: number, cause: DamageCause): void {
    if (this.mode === 'creative' || this.dead || !(amount > 0)) return;
    if (cause === 'creature') {
      if (this.grace > 0) return;
      this.grace = HIT_GRACE;
    }
    const before = this.health;
    this.health = Math.max(0, before - amount);
    this.dead = this.health === 0;
    if (this.dead && this.player) this.player.frozen = true;
    this.bus.emit('player:damaged', { amount: before - this.health, cause, health: this.health });
    if (this.dead) this.bus.emit('player:died', { cause });
  }

  heal(amount: number): void {
    if (this.dead || !(amount > 0) || this.health >= MAX_HEALTH) return;
    const before = this.health;
    this.health = Math.min(MAX_HEALTH, before + amount);
    this.bus.emit('player:healed', { amount: this.health - before, health: this.health });
  }

  /** Povratak u život: ranac ostaje, a plaća se dijelom sitosti. */
  revive(): void {
    this.food = Math.max(RESPAWN_FOOD, this.food - DEATH_TOLL);
    this.dead = false;
    this.health = MAX_HEALTH;
    this.air = 1;
    this.grace = RESPAWN_GRACE;
    if (this.player) this.player.frozen = false;
  }

  update(dt: number): void {
    this.grace = Math.max(0, this.grace - dt);
    if (this.mode === 'creative' || this.dead || !this.player) return;
    this.breathe(dt, this.player.body.submerged);
    this.tire(dt * (HUNGER_IDLE + (this.player.sprinting ? HUNGER_SPRINT : 0)));
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick += TICK;
    const { x, y, z } = this.player.body.pos;
    if (this.food === 0) this.damage(Math.min(1, this.health - STARVE_FLOOR), 'hunger');
    this.heal((this.food > WELL_FED ? 1 : 0) + (this.isWarm(x, y, z) ? 2 : 0));
  }

  restore(health: unknown, food: unknown): void {
    this.health = toAmount(health, MAX_HEALTH, MAX_HEALTH);
    this.food = toAmount(food, MAX_FOOD, MAX_FOOD);
    this.dead = this.health === 0;
  }

  dispose(): void {
    for (const off of this.offs) off();
  }

  private breathe(dt: number, submerged: boolean): void {
    if (!submerged) {
      this.air = Math.min(1, this.air + dt / 3);
      this.drownIn = 1;
      return;
    }
    this.air = Math.max(0, this.air - dt / BREATH);
    if (this.air > 0) return;
    this.drownIn -= dt;
    if (this.drownIn > 0) return;
    this.drownIn += 1;
    this.damage(DROWN_DAMAGE, 'drown');
  }

  private tire(amount: number): void {
    if (this.mode === 'creative' || this.dead) return;
    const before = this.food;
    this.food = Math.max(0, before - amount);
    if (before >= HUNGRY && this.food < HUNGRY) {
      this.bus.emit('ui:toast', { text: 'Gladni ste. Pojedite nešto prije nego što Vas snaga napusti.', tone: 'bad' });
    }
  }

  private eat(item: ItemId, slot: number): void {
    const meal = ITEMS.get(item)?.food;
    if (!meal || this.mode === 'creative' || this.dead) return;
    // Lagani gubitak sitosti bi inače trajno dopuštao jelo; zalogaj mora imati smisla.
    const useful = this.food <= MAX_FOOD - 1 || (meal.health > 0 && this.health < MAX_HEALTH);
    if (!useful) {
      this.bus.emit('ui:toast', { text: 'Trenutačno niste gladni.', tone: 'info' });
      return;
    }
    if (this.inventory.slots[slot]?.item !== item || !this.inventory.removeAt(slot, 1)) return;
    this.food = Math.min(MAX_FOOD, this.food + meal.food);
    this.heal(meal.health);
    this.bus.emit('player:ate', { item });
  }
}
