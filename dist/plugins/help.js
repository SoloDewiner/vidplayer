// The help button: a panel listing every keyboard shortcut the loaded plugins registered
// (`player.shortcuts`), so the list can never drift from what the keys do.
import { button, h, listen } from '../dom.js';
import { setIcon } from '../icons.js';
export const help = {
    name: 'help',
    setup(p) {
        const panel = h('div', 'vp-help');
        panel.hidden = true;
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', 'Keyboard shortcuts');
        p.tid(panel, 'help-panel');
        const b = button('vp-btn', '', 'Keyboard shortcuts (?)');
        setIcon(b, 'help');
        p.tid(b, 'help');
        const fill = () => {
            const title = h('div', 'vp-help-title');
            title.textContent = 'Keyboard shortcuts';
            const rows = [...p.shortcuts].map(([k, label]) => {
                const row = h('div', 'vp-help-row');
                const key = h('kbd', 'vp-kbd');
                key.textContent = k;
                const text = h('span', 'vp-menu-label');
                text.textContent = label;
                row.append(key, text);
                return row;
            });
            panel.replaceChildren(title, ...rows);
        };
        const set = (open) => {
            if (open)
                fill();
            panel.hidden = !open;
            b.classList.toggle('vp-btn-on', open);
        };
        p.el.append(panel);
        p.shortcuts.set('?', 'Show this list');
        p.keymap.set('?', () => set(!!panel.hidden));
        const off = [
            p.add('controls', b, 58),
            listen(b, 'click', (e) => {
                e.stopPropagation();
                set(!!panel.hidden);
            }),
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
            p.keymap.delete('?');
            p.shortcuts.delete('?');
            panel.remove();
            for (const f of off)
                f();
        };
    },
};
