/** Mali pomoćnici za DOM; tekst uvijek ide kroz čvorove, nikad kroz HTML. */

type Child = Node | string | null;

export interface ElProps {
  class?: string;
  testid?: string;
  attrs?: Readonly<Record<string, string>>;
  onClick?: () => void;
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: ElProps = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.class) node.className = props.class;
  if (props.testid) node.dataset.testid = props.testid;
  if (props.attrs) for (const [k, v] of Object.entries(props.attrs)) node.setAttribute(k, v);
  if (props.onClick) node.addEventListener('click', props.onClick);
  for (const c of children) if (c !== null) node.append(c);
  return node;
}

/** Samo za nepromjenjive oznake iz izvornog koda (ikone, logotip), nikad za tekst igrača. */
export function fromMarkup(markup: string): Element {
  const t = document.createElement('template');
  t.innerHTML = markup;
  return t.content.firstElementChild!;
}

export function setText(node: Element, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/** Skuplja sve što se mora osloboditi pri gašenju. */
export class Cleanup {
  private readonly tasks: (() => void)[] = [];

  add(task: () => void): void {
    this.tasks.push(task);
  }

  listen<E extends Event>(target: EventTarget, type: string, handler: (e: E) => void, options?: AddEventListenerOptions): void {
    const h = handler as EventListener;
    target.addEventListener(type, h, options);
    this.tasks.push(() => target.removeEventListener(type, h, options));
  }

  dispose(): void {
    for (const t of this.tasks.splice(0).reverse()) t();
  }
}
