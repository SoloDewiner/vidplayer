// Screenshot button (owner, plan 101): captures the frame on screen, shows it in a small panel
// with Cancel / Copy / Share / Save. Key: s.
import { button, h, listen } from '../dom.js';
import { setIcon } from '../icons.js';
const toBlob = (c) => new Promise((res) => c.toBlob((b) => res(b), 'image/png'));
export const screenshot = {
    name: 'screenshot',
    setup(p) {
        const v = p.video;
        const b = button('vp-btn', '', 'Screenshot (s)');
        setIcon(b, 'camera');
        p.tid(b, 'screenshot');
        let panel;
        let url = '';
        const close = () => {
            panel?.remove();
            panel = undefined;
            if (url)
                URL.revokeObjectURL(url);
            url = '';
        };
        const name = () => `${(p.options.title || 'frame').replace(/[^\w.-]+/g, '_').slice(0, 60)}-${Math.floor(v.currentTime)}s.png`;
        const take = async () => {
            if (!v.videoWidth)
                return p.fail('Nothing to capture yet.', false);
            const c = document.createElement('canvas');
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            let blob = null;
            try {
                c.getContext('2d')?.drawImage(v, 0, 0);
                blob = await toBlob(c);
            }
            catch { }
            if (!blob)
                return p.fail('This site does not allow capturing its picture.', false);
            close();
            const png = blob;
            url = URL.createObjectURL(png);
            const img = h('img', 'vp-shot-img');
            img.src = url;
            img.alt = 'Screenshot preview';
            const row = h('div', 'vp-shot-row');
            const mk = (label, id, fn) => {
                const x = button('', label, label);
                p.tid(x, `shot-${id}`);
                x.addEventListener('click', () => void fn());
                row.append(x);
            };
            mk('Cancel', 'cancel', close);
            mk('Copy', 'copy', async () => {
                try {
                    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
                    p.osd({ id: 'shot', text: 'Copied', side: 'center' });
                }
                catch {
                    p.fail('Copy is not allowed here; use Save.', false);
                }
            });
            if (typeof navigator.share === 'function')
                mk('Share', 'share', async () => {
                    try {
                        await navigator.share({ files: [new File([png], name(), { type: 'image/png' })] });
                    }
                    catch { }
                });
            mk('Save', 'save', () => {
                const a = document.createElement('a');
                a.href = url;
                a.download = name();
                a.click();
                close();
            });
            panel = h('div', 'vp-shot');
            p.tid(panel, 'shot');
            panel.append(img, row);
            p.add('overlay', panel, 60);
        };
        p.shortcuts.set('S', 'Screenshot');
        p.keymap.set('s', () => void take());
        const off = [p.add('controls', b, 65), listen(b, 'click', () => void take())];
        return () => {
            close();
            p.keymap.delete('s');
            p.shortcuts.delete('S');
            for (const f of off)
                f();
        };
    },
};
