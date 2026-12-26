import {
  B, BLOCKS_CREATURES, IS_SOLID, ITEMS, REACH, blockDef, hash3, inHeight, mulberry32,
  type BlockHit, type BlockId, type Body, type InputFrame, type PlayerDeps, type ToolStats, type Vec3,
} from '../shared';
import { castRay, groundBlock, IS_CROSS, physics } from './physics';

const ATTACK_REACH = 3.8;
const ATTACK_INTERVAL = 0.45;
const BARE_DAMAGE = 5;
/** Nakon udarca se kopanje ne nastavlja odmah, da biće koje odskoči ne ostavi rupu u zidu iza sebe. */
const DIG_AFTER_ATTACK = 0.6;
const DIG_GAP = 0.12;
const CREATIVE_GAP = 0.22;
const HIT_INTERVAL = 0.25;
const WRONG_TIER = 3;
/** Biljke i slične sitnice ne troše alat. */
const WEAR_HARDNESS = 0.25;
const PLACE_INTERVAL = 0.22;
const EAT_INTERVAL = 1;
const SWING_TIME = 0.3;
const BRIDGE_PITCH = (-25 * Math.PI) / 180;

const SOIL: ReadonlySet<BlockId> = new Set([B.MOSS_TEAL, B.MOSS_AMBER, B.MOSS_FROST, B.LOAM, B.WITHERED]);
const CAVE_SOIL: ReadonlySet<BlockId> = new Set([...SOIL, B.STORMSTONE, B.DEEPSTONE, B.ANCIENT]);

/** Kopanje, udarci, uporaba i postavljanje. */
export class Interaction {
  target: BlockHit | null = null;
  breakProgress = 0;
  private readonly dir: Vec3 = { x: 0, y: 0, z: 0 };
  private swingTime = -1;
  private primaryHeld = false;
  private secondaryHeld = false;
  private digDelay = 0;
  private attackDelay = 0;
  private hitTimer = 0;
  private placeDelay = 0;
  private eatTimer = 0;
  /** Pritisak je već potrošen na uporabu bloka; do otpuštanja se ništa ne postavlja. */
  private used = false;
  /** Držanje je započelo most: do otpuštanja se gradi samo naprijed, a ne i na upravo postavljene blokove. */
  private bridging = false;
  private digX = 0;
  private digY = 0;
  private digZ = 0;
  private digId: BlockId = B.AIR;
  private digItem = 0;
  private digSlot = 0;
  private drops = 0;

  constructor(private readonly d: PlayerDeps, private readonly body: Body, private readonly eye: Vec3) {}

  get swing(): number {
    return this.swingTime < 0 ? 0 : this.swingTime / SWING_TIME;
  }

  /** Prekida sve započeto (smrt, izbornik, premještanje). */
  cancel(): void {
    this.target = null;
    this.breakProgress = 0;
    this.digId = B.AIR;
    this.primaryHeld = this.secondaryHeld = this.used = this.bridging = false;
  }

  tick(dt: number): void {
    this.digDelay -= dt;
    this.attackDelay -= dt;
    this.placeDelay -= dt;
    if (this.swingTime >= 0) {
      this.swingTime += dt;
      if (this.swingTime >= SWING_TIME) this.swingTime = -1;
    }
  }

  update(dt: number, input: InputFrame, yaw: number, pitch: number): void {
    this.point(yaw, pitch, input.aim);
    if (input.aim) {
      // Most se gradi prema mjestu dodira, a ne prema sredini zaslona.
      yaw = Math.atan2(-this.dir.x, -this.dir.z);
      pitch = Math.asin(this.dir.y);
    }
    this.aim();

    if (input.primary) this.primary(dt, !this.primaryHeld);
    else this.stopDigging();
    this.primaryHeld = input.primary;

    // Kratak dodir bića je udarac; blok iza njega igrač nije htio dirati.
    const struck = input.secondary && input.aim && !this.secondaryHeld && this.attack(false);
    if (struck) this.used = true;
    else if (input.secondary) this.secondary(dt, !this.secondaryHeld, input.descend, yaw, pitch);
    else this.used = this.bridging = false;
    this.secondaryHeld = input.secondary;
  }

  /** Smjer pogleda, po potrebi pomaknut prema mjestu dodira. */
  private point(yaw: number, pitch: number, aim: InputFrame['aim']): void {
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const x = aim?.x ?? 0, y = aim?.y ?? 0;
    const scale = 1 / Math.hypot(1, x, y);
    this.dir.x = (-sy * cp + cy * x + sy * sp * y) * scale;
    this.dir.y = (sp + cp * y) * scale;
    this.dir.z = (-cy * cp - sy * x + cy * sp * y) * scale;
  }

  private aim(): void {
    this.target = physics.raycast(this.d.world, this.eye, this.dir, REACH);
  }

  private startSwing(): void {
    if (this.swingTime < 0) this.swingTime = 0;
  }

  private heldTool(): ToolStats | undefined {
    const held = this.d.inventory.held();
    return held ? ITEMS.get(held.item)?.tool : undefined;
  }

  // -------------------------------------------------------------- udarac i kopanje

  private primary(dt: number, pressed: boolean): void {
    if (this.attack(pressed)) {
      this.stopDigging();
      return;
    }
    if (this.d.mode === 'creative') this.digInstantly(pressed);
    else this.dig(dt);
  }

  /** true ako je na nišanu biće, pa se blok iza njega ne kopa. */
  private attack(pressed: boolean): boolean {
    const { world, creatures, inventory, bus, mode } = this.d;
    const tool = this.heldTool();
    // Prednost koplja je domet.
    const reach = tool?.kind === 'spear' ? REACH : ATTACK_REACH;
    const wall = this.target && IS_CROSS[this.target.id] === 1 ? castRay(world, this.eye, this.dir, reach, true) : this.target;
    const found = creatures.raycast(this.eye, this.dir, Math.min(reach, wall?.distance ?? reach));
    if (!found) {
      if (pressed && !this.target) {
        this.startSwing();
        bus.emit('player:attack', { hit: false });
      }
      return false;
    }
    if (this.attackDelay <= 0) {
      this.attackDelay = ATTACK_INTERVAL;
      this.digDelay = DIG_AFTER_ATTACK;
      this.startSwing();
      creatures.hit(found.creature.id, tool?.damage ?? BARE_DAMAGE, this.dir);
      if (tool && mode === 'survival') inventory.wearHeld(1);
      bus.emit('player:attack', { hit: true });
    }
    return true;
  }

  private stopDigging(): void {
    this.breakProgress = 0;
    this.digId = B.AIR;
  }

  private digInstantly(pressed: boolean): void {
    const t = this.target;
    if (!t || !Number.isFinite(blockDef(t.id).hardness)) return;
    if (this.digDelay > 0 && !pressed) return;
    this.digDelay = CREATIVE_GAP;
    this.startSwing();
    this.breakBlock(t.x, t.y, t.z, t.id, false);
    this.aim();
  }

  private dig(dt: number): void {
    const t = this.target;
    const def = t && blockDef(t.id);
    if (!def || !Number.isFinite(def.hardness) || this.digDelay > 0) {
      this.stopDigging();
      return;
    }
    const { inventory, bus } = this.d;
    const item = inventory.held()?.item ?? 0;
    if (
      t.x !== this.digX || t.y !== this.digY || t.z !== this.digZ || t.id !== this.digId
      || item !== this.digItem || inventory.selected !== this.digSlot
    ) {
      this.breakProgress = 0;
      this.hitTimer = 0;
      this.digX = t.x;
      this.digY = t.y;
      this.digZ = t.z;
      this.digId = t.id;
      this.digItem = item;
      this.digSlot = inventory.selected;
    }
    const tool = this.heldTool();
    const suited = tool !== undefined && tool.kind === def.tool;
    const yields = (suited ? tool.tier : 0) >= def.minTier;
    const time = (def.hardness / (suited ? tool.speed : 1)) * (yields ? 1 : WRONG_TIER);

    this.startSwing();
    this.hitTimer -= dt;
    if (this.hitTimer <= 0) {
      this.hitTimer += HIT_INTERVAL;
      bus.emit('block:hit', { x: t.x, y: t.y, z: t.z, id: t.id });
    }
    this.breakProgress = time > 0 ? Math.min(1, this.breakProgress + dt / time) : 1;
    if (this.breakProgress < 1 - 1e-9) return;
    this.stopDigging();
    this.digDelay = DIG_GAP;
    if (!this.breakBlock(t.x, t.y, t.z, t.id, yields)) return;
    if (tool && def.hardness > WEAR_HARDNESS) inventory.wearHeld(1);
    this.aim();
  }

  private breakBlock(x: number, y: number, z: number, id: BlockId, yields: boolean): boolean {
    const { world, bus } = this.d;
    if (!world.setBlock(x, y, z, B.AIR)) return false;
    bus.emit('block:broken', { x, y, z, id });
    if (yields) this.collect(x, y, z, id);
    // Biljka bez tla ne može lebdjeti.
    const above = world.getBlock(x, y + 1, z);
    if (IS_CROSS[above] === 1) this.breakBlock(x, y + 1, z, above, this.d.mode === 'survival');
    return true;
  }

  private collect(x: number, y: number, z: number, id: BlockId): void {
    // Brojač sprječava da isto mjesto uvijek daje isti plijen.
    const rng = mulberry32(hash3(this.d.world.seed ^ ++this.drops, x, y, z));
    for (const drop of blockDef(id).drops) {
      if (rng() >= drop.chance) continue;
      this.d.inventory.add(drop.item, drop.min + Math.floor(rng() * (drop.max - drop.min + 1)));
    }
  }

  // -------------------------------------------------------------- uporaba i postavljanje

  private secondary(dt: number, pressed: boolean, careful: boolean, yaw: number, pitch: number): void {
    const { inventory, bus } = this.d;
    if (pressed) {
      this.eatTimer = EAT_INTERVAL;
      this.placeDelay = 0;
    }
    if (this.used) return;
    const t = this.target;
    // Oprezan hod omogućuje gradnju uz postaju umjesto njezine uporabe.
    if (t && !this.bridging && !careful && blockDef(t.id).interactive) {
      if (!pressed) return;
      this.used = true;
      this.startSwing();
      bus.emit('block:use', { x: t.x, y: t.y, z: t.z, id: t.id });
      return;
    }
    const held = inventory.held();
    const item = held ? ITEMS.get(held.item) : undefined;
    if (!item) return;
    if (item.food) {
      this.eatTimer -= dt;
      if (!pressed && this.eatTimer > 0) return;
      this.eatTimer = EAT_INTERVAL;
      bus.emit('item:use', { item: item.id, slot: inventory.selected });
    } else if (item.block !== undefined && this.placeDelay <= 0 && this.place(item.block, yaw, pitch)) {
      this.placeDelay = PLACE_INTERVAL;
      this.startSwing();
      this.aim();
    }
  }

  private place(id: BlockId, yaw: number, pitch: number): boolean {
    const t = this.target;
    if (!t || this.bridging) {
      if (!this.body.onGround || pitch >= BRIDGE_PITCH || !this.placeAhead(id, yaw)) return false;
      this.bridging = true;
      return true;
    }
    if (blockDef(t.id).replaceable) return this.placeAt(t.x, t.y, t.z, id);
    return this.placeAt(t.x + t.nx, t.y + t.ny, t.z + t.nz, id);
  }

  /**
   * Pomoć pri gradnji mosta: bočnu stranicu bloka pod nogama teško je naciljati prstom,
   * pa pogled prema dolje u prazninu postavlja blok ispred onoga na kojem igrač stoji.
   */
  private placeAhead(id: BlockId, yaw: number): boolean {
    if (groundBlock(this.d.world, this.body) === B.AIR) return false;
    const { x, y, z } = this.body.pos;
    const lx = -Math.sin(yaw);
    const lz = -Math.cos(yaw);
    const alongX = Math.abs(lx) > Math.abs(lz);
    const step = Math.sign(alongX ? lx : lz);
    const by = Math.floor(y - 0.01);
    const h = this.body.width / 2 - 1e-3;
    // Oslonac je najdalji čvrsti blok pod nogama u smjeru pogleda; sredina tijela smije visjeti preko ruba.
    for (let off = 1; off >= -1; off--)
      for (let side = 0; side <= 2; side++) {
        const across = side === 0 ? 0 : side === 1 ? h : -h;
        const sx = Math.floor(x + (alongX ? off * step * h : across));
        const sz = Math.floor(z + (alongX ? across : off * step * h));
        if (IS_SOLID[this.d.world.getBlock(sx, by, sz)] === 1)
          return this.placeAt(sx + (alongX ? step : 0), by, sz + (alongX ? 0 : step), id);
      }
    return false;
  }

  private placeAt(x: number, y: number, z: number, id: BlockId): boolean {
    const { world, inventory, creatures, bus, mode } = this.d;
    if (!inHeight(y) || !world.isLoaded(x, z)) return false;
    const old = world.getBlock(x, y, z);
    if (old === id || !blockDef(old).replaceable) return false;
    if (IS_CROSS[id] === 1 && !(id === B.GLOWCAP ? CAVE_SOIL : SOIL).has(world.getBlock(x, y - 1, z))) return false;
    if (IS_SOLID[id] === 1 && physics.overlapsBlock(this.body, x, y, z)) return false;
    if (BLOCKS_CREATURES[id] === 1)
      for (const c of creatures.list) if (physics.overlapsBlock(c.body, x, y, z)) return false;
    if (!world.setBlock(x, y, z, id)) return false;
    if (mode === 'survival') inventory.removeAt(inventory.selected, 1);
    bus.emit('block:placed', { x, y, z, id });
    return true;
  }
}
