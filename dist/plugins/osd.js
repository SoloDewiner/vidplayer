// On-screen popups: "‹‹ 5 s", "30 s ››", the volume level, the play/pause flash. A popup with the
// same id is updated and kept longer, so a held key adds up in one place. The pop uses the
// `scale` property, never `transform`: the popups are placed with a transform, and animating that
// one makes them jump off their place for the length of the animation.
import { h } from '../dom.js';
import { icon } from '../icons.js';
export const osd = {
    name: 'osd',
    setup(p, o) {
        const hold = o.hold ?? 800;
        const layer = h('div', 'vp-osd');
        const items = new Map();
        // A soft wave on the side that moved, like a double-tap: restarts on every press.
        const ripple = (side) => {
            const r = h('div', `vp-ripple vp-ripple-${side}`);
            layer.append(r);
            setTimeout(() => r.remove(), 650);
        };
        const show = (it) => {
            if (it.side === 'left' || it.side === 'right')
                ripple(it.side);
            let cur = items.get(it.id);
            const fresh = !cur;
            if (!cur) {
                cur = { el: h('div', 'vp-osd-item'), t: undefined };
                items.set(it.id, cur);
                layer.append(cur.el);
            }
            const { el } = cur;
            clearTimeout(cur.t);
            el.className = `vp-osd-item vp-osd-${it.side ?? 'center'}`;
            el.dataset.osd = it.id;
            el.replaceChildren();
            if (it.icon)
                el.append(icon(it.icon));
            if (it.text)
                el.append(h('span', 'vp-osd-text', it.text));
            if (it.level !== undefined) {
                const bar = h('div', 'vp-osd-level');
                const fill = h('i', 'vp-osd-fill');
                fill.style.width = `${Math.round(it.level * 100)}%`;
                bar.append(fill);
                el.append(bar);
            }
            el.animate(fresh
                ? [
                    { opacity: 0, scale: '0.85' },
                    { opacity: 1, scale: '1' },
                ]
                : [{ scale: '1.06' }, { scale: '1' }], { duration: 160, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
            const id = it.id;
            cur.t = setTimeout(() => {
                el.classList.add('vp-osd-out');
                setTimeout(() => {
                    el.remove();
                    if (items.get(id)?.el === el)
                        items.delete(id);
                }, 260);
            }, hold);
        };
        const off = [p.add('overlay', layer, 90), p.on('osd', show)];
        return () => {
            for (const { t } of items.values())
                clearTimeout(t);
            for (const f of off)
                f();
        };
    },
};
