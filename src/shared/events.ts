import type { BlockId } from './blocks';
import type { ItemId } from './items';
import type { CreatureKind, DamageCause, GameMode, Station } from './types';

/** Svi događaji igre. Novi se događaj dodaje isključivo ovdje (mijenja voditelj). */
export interface GameEvents {
  'chunk:loaded': { cx: number; cz: number };
  'chunk:unloaded': { cx: number; cz: number };
  /** Nakon svake promjene bloka u učitanom svijetu. */
  'block:changed': { x: number; y: number; z: number; prev: BlockId; next: BlockId };
  /** Igrač je do kraja iskopao blok. */
  'block:broken': { x: number; y: number; z: number; id: BlockId };
  'block:placed': { x: number; y: number; z: number; id: BlockId };
  /** Povremeni udarac tijekom kopanja (zvuk, čestice), oko 4 puta u sekundi. */
  'block:hit': { x: number; y: number; z: number; id: BlockId };
  /** Igrač je upotrijebio interaktivni blok. Reagiraju sustavi (sidro, svjetionik) i sučelje (postaje). */
  'block:use': { x: number; y: number; z: number; id: BlockId };
  /** Igrač je upotrijebio predmet iz ruke koji se ne postavlja (hrana). */
  'item:use': { item: ItemId; slot: number };

  'player:step': { block: BlockId; sprinting: boolean };
  'player:jump': Record<string, never>;
  /** Pad: visina u blokovima. Sustav zdravlja računa štetu. */
  'player:land': { fall: number; block: BlockId; inWater: boolean };
  'player:splash': { entering: boolean };
  /** Igrač je pao ispod VOID_Y. */
  'player:void': Record<string, never>;
  'player:damaged': { amount: number; cause: DamageCause; health: number };
  'player:healed': { amount: number; health: number };
  'player:ate': { item: ItemId };
  'player:died': { cause: DamageCause };
  'player:respawned': Record<string, never>;
  'player:attack': { hit: boolean };

  'inventory:changed': Record<string, never>;
  'inventory:selected': { slot: number };
  /** Predmet nije stao u ranac i izgubljen je. */
  'inventory:full': { item: ItemId };
  'item:gained': { item: ItemId; count: number };
  'tool:broken': { item: ItemId };
  'craft:done': { recipe: string; item: ItemId; count: number };

  'creature:hurt': { id: number; kind: CreatureKind; x: number; y: number; z: number };
  'creature:died': { id: number; kind: CreatureKind; x: number; y: number; z: number };
  'creature:attack': { id: number; kind: CreatureKind; x: number; y: number; z: number };
  'creature:voice': { id: number; kind: CreatureKind; x: number; y: number; z: number };

  'beacon:lit': { x: number; y: number; z: number; total: number };
  /** Svjetionik je upotrijebljen bez Srca svjetionika. */
  'beacon:needsCore': Record<string, never>;
  /** Upaljeno je BEACON_GOAL svjetionika. */
  'beacon:goal': { total: number };
  'spawn:set': { x: number; y: number; z: number };

  'time:nightfall': { day: number };
  'time:dawn': { day: number };

  'game:started': { mode: GameMode };
  'game:paused': { paused: boolean };
  'game:saved': { auto: boolean };
  'game:left': Record<string, never>;

  'ui:click': Record<string, never>;
  /** Otvaranje izrade uz postaju. */
  'ui:station': { station: Station };
  /** Kratka obavijest igraču, već na hrvatskom. */
  'ui:toast': { text: string; tone: 'info' | 'good' | 'bad' };
}

export type EventName = keyof GameEvents;
type Handler<K extends EventName> = (payload: GameEvents[K]) => void;

export interface IEventBus {
  /** Vraća funkciju za odjavu; pozvati je pri gašenju modula. */
  on<K extends EventName>(name: K, handler: Handler<K>): () => void;
  emit<K extends EventName>(name: K, payload: GameEvents[K]): void;
  /** Broj aktivnih pretplata, za testove curenja. */
  count(): number;
}

/** Sinkrona sabirnica. Pogreška jednog primatelja ne prekida ostale. */
export class EventBus implements IEventBus {
  private readonly handlers = new Map<EventName, Set<Handler<never>>>();

  on<K extends EventName>(name: K, handler: Handler<K>): () => void {
    let set = this.handlers.get(name);
    if (!set) this.handlers.set(name, (set = new Set()));
    const h = handler as Handler<never>;
    set.add(h);
    return () => {
      set.delete(h);
    };
  }

  emit<K extends EventName>(name: K, payload: GameEvents[K]): void {
    const set = this.handlers.get(name);
    if (!set) return;
    for (const h of [...set]) {
      try {
        (h as Handler<K>)(payload);
      } catch (e) {
        console.error(`Pogreška u obradi događaja "${name}"`, e);
      }
    }
  }

  count(): number {
    let n = 0;
    for (const s of this.handlers.values()) n += s.size;
    return n;
  }
}
