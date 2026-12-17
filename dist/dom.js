export function h(tag, cls, text) {
    const e = document.createElement(tag);
    e.className = cls;
    if (text !== undefined)
        e.textContent = text;
    return e;
}
export function button(cls, label, title) {
    const b = h('button', cls, label);
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-label', title);
    return b;
}
/** Listen and get the undo back, so a plugin collects its cleanups in one array. */
export function listen(target, type, cb, opts) {
    target.addEventListener(type, cb, opts);
    return () => target.removeEventListener(type, cb, opts);
}
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
/** A labelled row for the settings menu (`player.add('menu', row, order)`). */
export function menuRow(label, control) {
    const r = h('label', 'vp-menu-row');
    r.append(h('span', 'vp-menu-label', label), control);
    return r;
}
