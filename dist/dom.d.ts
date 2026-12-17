export declare function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K];
export declare function button(cls: string, label: string, title: string): HTMLButtonElement;
/** Listen and get the undo back, so a plugin collects its cleanups in one array. */
export declare function listen<E extends EventTarget>(target: E, type: string, cb: (e: never) => void, opts?: AddEventListenerOptions): () => void;
export declare const clamp: (n: number, lo: number, hi: number) => number;
/** A labelled row for the settings menu (`player.add('menu', row, order)`). */
export declare function menuRow(label: string, control: HTMLElement): HTMLElement;
