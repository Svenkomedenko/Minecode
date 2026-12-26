import { DAY_LENGTH, NIGHT_END, NIGHT_START, type IClock, type IEventBus } from '../shared';

/** Novi svijet počinje ujutro, da igrač ima gotovo cijeli dan za prvo sklonište. */
const FIRST_MORNING = 0.03;

const nightAt = (time: number): boolean => time >= NIGHT_START && time < NIGHT_END;

export class Clock implements IClock {
  time = FIRST_MORNING;
  day = 1;

  constructor(private readonly bus: IEventBus) {}

  get isNight(): boolean {
    return nightAt(this.time);
  }

  /** Novi dan počinje svanućem (NIGHT_END), kada ga igrač i doživljava, a ne prijelazom ciklusa preko nule. */
  update(dt: number): void {
    const wasNight = this.isNight;
    this.time = (this.time + dt / DAY_LENGTH) % 1;
    if (this.isNight === wasNight) return;
    if (wasNight) {
      this.day++;
      this.bus.emit('time:dawn', { day: this.day });
    } else {
      this.bus.emit('time:nightfall', { day: this.day });
    }
  }

  restore(time: unknown, day: unknown): void {
    if (typeof time === 'number' && time >= 0 && time < 1) this.time = time;
    if (typeof day === 'number' && Number.isInteger(day) && day >= 1) this.day = day;
  }
}
