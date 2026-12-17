// Mute button and a small volume slider that opens on hover.
import { button, h, listen } from '../dom.js';
import { setIcon } from '../icons.js';
export const volume = {
    name: 'volume',
    setup(p) {
        const v = p.video;
        const wrap = h('div', 'vp-volume');
        const b = button('vp-btn', '', 'Mute');
        const r = h('input', 'vp-range');
        r.type = 'range';
        r.min = '0';
        r.max = '1';
        r.step = '0.05';
        r.setAttribute('aria-label', 'Volume');
        p.tid(r, 'volume');
        wrap.append(b, r);
        const sync = () => {
            const level = v.muted ? 0 : v.volume;
            r.value = String(level);
            r.style.setProperty('--vp-level', `${level * 100}%`);
            setIcon(b, level === 0 ? 'mute' : 'volume');
        };
        sync();
        p.shortcuts.set('M', 'Mute / unmute');
        p.keymap.set('m', () => {
            v.muted = !v.muted;
        });
        const off = [
            p.add('controls', wrap, 40),
            listen(b, 'click', () => {
                v.muted = !v.muted;
            }),
            listen(r, 'input', () => {
                v.muted = false;
                v.volume = Number(r.value);
            }),
            listen(v, 'volumechange', sync),
        ];
        return () => {
            p.keymap.delete('m');
            p.shortcuts.delete('M');
            for (const f of off)
                f();
        };
    },
};
