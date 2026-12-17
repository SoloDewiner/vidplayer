export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function button(cls: string, label: string, title: string): HTMLButtonElement {
  const b = h('button', cls, label);
  b.type = 'button';
  b.title = title;
  b.setAttribute('aria-label', title);
  return b;
}

/** Listen and get the undo back, so a plugin collects its cleanups in one array. */
export function listen<E extends EventTarget>(
  target: E,
  type: string,
  cb: (e: never) => void,
  opts?: AddEventListenerOptions,
): () => void {
  target.addEventListener(type, cb as EventListener, opts);
  return () => target.removeEventListener(type, cb as EventListener, opts);
}

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** A labelled row for the settings menu (`player.add('menu', row, order)`). */
export function menuRow(label: string, control: HTMLElement): HTMLElement {
  const r = h('label', 'vp-menu-row');
  r.append(h('span', 'vp-menu-label', label), control);
  return r;
}
