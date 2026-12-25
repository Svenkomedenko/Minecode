import {
  HOTBAR_SIZE, PLAYER_EYE, PLAYER_HEIGHT, PLAYER_WIDTH,
  type BlockHit, type Body, type IPlayer, type InputFrame, type PlayerDeps, type SaveState, type Vec3,
} from '../shared';
import { Interaction } from './interaction';
import { Movement } from './movement';

const MAX_PITCH = Math.PI / 2 - 0.001;
/** Nakon dugog zastoja (kartica u pozadini) igra nastavlja, a ne nadoknađuje propušteno. */
const MAX_DT = 0.25;

const IDLE: InputFrame = {
  moveX: 0, moveZ: 0, lookX: 0, lookY: 0, jump: false, sprint: false, descend: false, primary: false, secondary: false,
  toggleFly: false, openInventory: false, pause: false, hotbarSelect: null, hotbarStep: 0,
};

class Player implements IPlayer {
  readonly body: Body = {
    pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, width: PLAYER_WIDTH, height: PLAYER_HEIGHT,
    onGround: false, inWater: false, submerged: false,
  };
  readonly eye: Vec3 = { x: 0, y: PLAYER_EYE, z: 0 };
  yaw = 0;
  pitch = 0;
  frozen = false;
  private readonly movement: Movement;
  private readonly interaction: Interaction;

  constructor(private readonly d: PlayerDeps) {
    this.movement = new Movement(d.world, d.bus, this.body);
    this.interaction = new Interaction(d, this.body, this.eye);
  }

  get flying(): boolean {
    return this.movement.flying;
  }
  get sprinting(): boolean {
    return this.movement.sprinting;
  }
  get target(): BlockHit | null {
    return this.interaction.target;
  }
  get breakProgress(): number {
    return this.interaction.breakProgress;
  }
  get swing(): number {
    return this.interaction.swing;
  }

  update(dt: number, input: InputFrame): void {
    if (!(dt > 0)) return;
    const step = Math.min(dt, MAX_DT);
    this.interaction.tick(step);
    if (this.frozen) {
      this.interaction.cancel();
      this.movement.update(step, IDLE, this.yaw, this.pitch);
      this.placeEye();
      return;
    }

    // Omatanje čuva preciznost nakon dugog okretanja.
    this.yaw = Math.atan2(Math.sin(this.yaw - input.lookX), Math.cos(this.yaw - input.lookX));
    this.pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, this.pitch + input.lookY));
    this.selectSlot(input);
    if (input.toggleFly && this.d.mode === 'creative') this.movement.toggleFly();
    this.movement.update(step, input, this.yaw, this.pitch);
    this.placeEye();
    // Događaji kretanja mogu izazvati smrt ili premještanje usred okvira.
    if (this.frozen) this.interaction.cancel();
    else this.interaction.update(step, input, this.yaw, this.pitch);
  }

  teleport(pos: Vec3): void {
    this.body.pos.x = pos.x;
    this.body.pos.y = pos.y;
    this.body.pos.z = pos.z;
    this.body.onGround = this.body.inWater = this.body.submerged = false;
    this.movement.reset();
    this.interaction.cancel();
    this.placeEye();
  }

  serialize(): SaveState['player'] {
    return { pos: { ...this.body.pos }, yaw: this.yaw, pitch: this.pitch, flying: this.flying };
  }

  restore(s: SaveState['player']): void {
    this.teleport(s.pos);
    this.yaw = s.yaw;
    this.pitch = s.pitch;
    this.movement.flying = s.flying && this.d.mode === 'creative';
  }

  dispose(): void {
    this.frozen = true;
    this.interaction.cancel();
  }

  private placeEye(): void {
    const { pos } = this.body;
    this.eye.x = pos.x;
    this.eye.y = pos.y + PLAYER_EYE;
    this.eye.z = pos.z;
  }

  private selectSlot(input: InputFrame): void {
    const { inventory } = this.d;
    let slot = input.hotbarSelect ?? inventory.selected;
    slot = (((slot + input.hotbarStep) % HOTBAR_SIZE) + HOTBAR_SIZE) % HOTBAR_SIZE;
    if (slot !== inventory.selected) inventory.select(slot);
  }
}

export function createPlayer(d: PlayerDeps): IPlayer {
  return new Player(d);
}
