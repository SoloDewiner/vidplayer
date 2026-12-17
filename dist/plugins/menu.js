// The settings button: a panel with the player's choices (quality, speed) and whatever other
// plugins add with `player.add('menu', menuRow('Label', control), order)`.
import { button, h, listen, menuRow } from '../dom.js';
import { setIcon } from '../icons.js';
export const menu = {
    name: 'menu',
    setup(p) {
        const panel = p.slots.menu;
        const b = button('vp-btn', '', 'Settings');
        setIcon(b, 'gear');
        p.tid(b, 'settings');
        const set = (open) => {
            panel.hidden = !open;
            p.el.classList.toggle('vp-menu-open', open);
            b.classList.toggle('vp-btn-on', open);
        };
        const off = [
            p.add('controls', b, 60),
            listen(b, 'click', (e) => {
                e.stopPropagation();
                set(!!panel.hidden);
            }),
            // A click anywhere else, or Escape, closes it.
            listen(p.el, 'click', (e) => {
                if (!panel.hidden && !panel.contains(e.target))
                    set(false);
            }),
            listen(window, 'keydown', (e) => {
                if (e.key === 'Escape' && !panel.hidden)
                    set(false);
            }),
        ];
        return () => {
            for (const f of off)
                f();
        };
    },
};
/** Playback speed in the menu. */
export const speed = {
    name: 'speed',
    setup(p) {
        const s = h('select', 'vp-select');
        s.setAttribute('aria-label', 'Speed');
        p.tid(s, 'speed');
        for (const r of [0.5, 0.75, 1, 1.25, 1.5, 2])
            s.append(new Option(r === 1 ? 'Normal' : `${r}×`, String(r)));
        s.value = '1';
        const off = [
            p.add('menu', menuRow('Speed', s), 20),
            listen(s, 'change', () => {
                p.video.playbackRate = Number(s.value);
            }),
            listen(p.video, 'ratechange', () => {
                s.value = String(p.video.playbackRate);
            }),
        ];
        return () => {
            for (const f of off)
                f();
        };
    },
};
