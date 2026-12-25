import { itemDef, type IIconProvider } from '../../shared';
import { el, setText, type Cleanup } from '../dom';
import type { Tone } from '../context';

interface Entry {
  node: HTMLElement;
  timer: ReturnType<typeof setTimeout>;
  count: number;
}

/** Popis kratkotrajnih redaka; isti ključ osvježava postojeći umjesto da se gomila. */
class Feed {
  readonly entries = new Map<string, Entry>();

  constructor(readonly root: HTMLElement, private readonly limit: number, private readonly ms: number, cleanup: Cleanup) {
    cleanup.add(() => this.clear());
  }

  put(key: string, make: () => HTMLElement, add: number): Entry {
    let e = this.entries.get(key);
    if (e) {
      clearTimeout(e.timer);
      e.count += add;
      e.timer = setTimeout(() => this.drop(key), this.ms);
      return e;
    }
    e = { node: make(), count: add, timer: setTimeout(() => this.drop(key), this.ms) };
    this.entries.set(key, e);
    this.root.append(e.node);
    if (this.entries.size > this.limit) this.drop(this.entries.keys().next().value!);
    return e;
  }

  private drop(key: string): void {
    const e = this.entries.get(key);
    if (!e) return;
    clearTimeout(e.timer);
    e.node.remove();
    this.entries.delete(key);
  }

  clear(): void {
    for (const k of [...this.entries.keys()]) this.drop(k);
  }
}

export class Toasts {
  readonly root = el('div', { class: 'mc-toasts', testid: 'toasts', attrs: { role: 'status', 'aria-live': 'polite' } });
  private readonly feed: Feed;

  constructor(cleanup: Cleanup) {
    this.feed = new Feed(this.root, 3, 4200, cleanup);
  }

  show(text: string, tone: Tone): void {
    this.feed.put(`${tone}:${text}`, () => el('p', { class: `mc-toast mc-toast--${tone}`, testid: 'toast' }, text), 1);
  }

  clear(): void {
    this.feed.clear();
  }
}

export class GainedFeed {
  readonly root = el('ul', { class: 'mc-gained', testid: 'gained' });
  private readonly feed: Feed;

  constructor(private readonly icons: IIconProvider, cleanup: Cleanup) {
    this.feed = new Feed(this.root, 4, 2600, cleanup);
  }

  show(item: number, count: number): void {
    const def = itemDef(item);
    const e = this.feed.put(String(item), () => el('li', {}, el('img', { attrs: { alt: '', src: this.icons.icon(item) } }), el('span', {})), count);
    setText(e.node.lastElementChild!, `+${e.count} ${def.name}`);
  }

  clear(): void {
    this.feed.clear();
  }
}
