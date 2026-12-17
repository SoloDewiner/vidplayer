// The small built-in features: play/pause, time, quality, picture-in-picture, fullscreen, keys,
// and the loading and error notices. Each is one plugin; turn one off with `plugins: { x: false }`.
import { button, clamp, h, listen, menuRow } from '../dom.js';
import { setIcon } from '../icons.js';
import { formatTime } from '../math.js';
export const playpause = {
    name: 'playpause',
    setup(p) {
        const b = button('vp-btn vp-play', '', 'Play / pause (space)');
        // A wait held by the loader is still "playing" to the viewer: the pause button shows, and
        // pressing it ends the wait and really pauses.
        const shownPaused = () => p.video.paused && !p.holding;
        const toggle = () => {
            if (p.holding) {
                p.holding = false;
                sync();
                return;
            }
            if (p.video.paused)
                void p.video.play().catch(() => { });
            else
                p.video.pause();
        };
        const sync = () => setIcon(b, shownPaused() ? 'play' : 'pause');
        sync();
        // The little flash in the middle says what just happened; the first autoplay stays quiet.
        let touched = false;
        const flash = () => {
            if (touched && !p.holding)
                p.osd({ id: 'play', icon: shownPaused() ? 'pause' : 'play', side: 'center' });
        };
        const off = [
            p.add('controls', b, 10),
            listen(b, 'click', () => {
                touched = true;
                toggle();
            }),
            listen(p.video, 'click', () => {
                touched = true;
                toggle();
            }),
            listen(p.video, 'dblclick', () => p.keymap.get('f')?.(new KeyboardEvent('keydown'))),
            listen(p.video, 'play', () => {
                sync();
                flash();
            }),
            listen(p.video, 'pause', () => {
                sync();
                flash();
            }),
        ];
        p.shortcuts.set('Space', 'Play / pause');
        p.keymap.set(' ', (e) => {
            e.preventDefault();
            touched = true;
            toggle();
        });
        return () => {
            p.keymap.delete(' ');
            p.shortcuts.delete('Space');
            for (const f of off)
                f();
        };
    },
};
export const time = {
    name: 'time',
    setup(p) {
        const t = h('span', 'vp-time', '0:00 / 0:00');
        const sync = () => {
            const d = p.video.duration;
            t.textContent = `${formatTime(p.video.currentTime)} / ${Number.isFinite(d) ? formatTime(d) : p.knownDuration ? formatTime(p.knownDuration) : 'live'}`;
        };
        const off = [p.add('controls', t, 30)];
        for (const ev of ['timeupdate', 'durationchange', 'loadedmetadata', 'seeking'])
            off.push(listen(p.video, ev, sync));
        return () => {
            for (const f of off)
                f();
        };
    },
};
export const quality = {
    name: 'quality',
    setup(p) {
        const s = h('select', 'vp-select');
        s.setAttribute('aria-label', 'Quality');
        p.tid(s, 'quality');
        const row = menuRow('Quality', s);
        const fill = () => {
            s.replaceChildren();
            row.hidden = p.levels.length < 2;
            if (row.hidden)
                return;
            if (p.adaptive)
                s.append(new Option('Auto', '-1'));
            for (const [i, l] of p.levels.entries())
                s.append(new Option(l.label, String(i)));
            s.value = String(p.level);
        };
        fill();
        const off = [
            p.add('menu', row, 10),
            p.on('levels', fill),
            listen(s, 'change', () => p.setLevel(Number(s.value))),
        ];
        return () => {
            for (const f of off)
                f();
        };
    },
};
export const pip = {
    name: 'pip',
    setup(p) {
        const b = button('vp-btn', '', 'Picture-in-picture (p)');
        setIcon(b, 'pip');
        p.tid(b, 'pip');
        const toggle = () => {
            if (document.pictureInPictureElement)
                void document.exitPictureInPicture();
            else
                void p.video
                    .requestPictureInPicture()
                    .catch(() => p.fail('Picture-in-picture is not available here.'));
        };
        p.shortcuts.set('P', 'Picture in picture');
        p.keymap.set('p', toggle);
        const off = [p.add('controls', b, 70), listen(b, 'click', toggle)];
        return () => {
            p.keymap.delete('p');
            p.shortcuts.delete('P');
            for (const f of off)
                f();
        };
    },
};
export const fullscreen = {
    name: 'fullscreen',
    setup(p) {
        const b = button('vp-btn', '', 'Fullscreen (f)');
        p.tid(b, 'fullscreen');
        const sync = () => setIcon(b, document.fullscreenElement ? 'exitfull' : 'full');
        sync();
        const toggle = () => {
            if (document.fullscreenElement)
                void document.exitFullscreen();
            else
                void p.el.requestFullscreen().catch(() => { });
        };
        p.shortcuts.set('F', 'Fullscreen (or double-click the picture)');
        p.keymap.set('f', toggle);
        const off = [
            p.add('controls', b, 80),
            listen(b, 'click', toggle),
            listen(document, 'fullscreenchange', sync),
        ];
        return () => {
            p.keymap.delete('f');
            p.shortcuts.delete('F');
            for (const f of off)
                f();
        };
    },
};
/** Arrows seek and change volume with a popup; everything else comes from `player.keymap`. */
export const keys = {
    name: 'keys',
    setup(p, o) {
        const v = p.video;
        const step = o.seekStep ?? 5;
        const big = o.seekStepBig ?? 30;
        const vstep = o.volumeStep ?? 0.05;
        // Each press shows its own step (plan 148): 5 s stays 5 s, however fast it is repeated.
        const seekBy = (sec) => {
            const d = Number.isFinite(v.duration) ? v.duration : Number.POSITIVE_INFINITY;
            v.currentTime = clamp(v.currentTime + sec, 0, d);
            p.osd({
                id: 'seek',
                icon: sec < 0 ? 'rewind' : 'forward',
                text: `${Math.abs(sec)} s`,
                side: sec < 0 ? 'left' : 'right',
            });
        };
        const volumeBy = (delta) => {
            if (v.muted && delta > 0)
                v.muted = false;
            v.volume = clamp(Math.round((v.volume + delta) * 100) / 100, 0, 1);
            p.osd({
                id: 'volume',
                icon: v.muted || v.volume === 0 ? 'mute' : 'volume',
                text: `${Math.round(v.volume * 100)}%`,
                level: v.muted ? 0 : v.volume,
                side: 'center',
            });
        };
        p.shortcuts.set('← / →', `Back / forward ${step} s`);
        p.shortcuts.set('Shift + ← / →', `Back / forward ${big} s`);
        p.shortcuts.set('↑ / ↓', 'Volume up / down (also the mouse wheel)');
        p.keymap.set('ArrowLeft', (e) => {
            e.preventDefault();
            seekBy(-(e.shiftKey ? big : step));
        });
        p.keymap.set('ArrowRight', (e) => {
            e.preventDefault();
            seekBy(e.shiftKey ? big : step);
        });
        p.keymap.set('ArrowUp', (e) => {
            e.preventDefault();
            volumeBy(vstep);
        });
        p.keymap.set('ArrowDown', (e) => {
            e.preventDefault();
            volumeBy(-vstep);
        });
        const offs = [
            listen(window, 'keydown', (e) => {
                if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement)
                    return;
                p.keymap.get(e.key)?.(e);
            }),
            listen(p.slots.overlay.parentElement, 'wheel', (e) => {
                e.preventDefault();
                volumeBy(e.deltaY < 0 ? vstep : -vstep);
            }),
        ];
        return () => {
            for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])
                p.keymap.delete(k);
            for (const k of ['← / →', 'Shift + ← / →', '↑ / ↓'])
                p.shortcuts.delete(k);
            for (const f of offs)
                f();
        };
    },
};
/** The red error line. Loading is the ring's job (loadpercent): no second notice over it. */
export const status = {
    name: 'status',
    setup(p) {
        const err = h('div', 'vp-error');
        err.setAttribute('role', 'alert');
        err.hidden = true;
        const sync = () => {
            err.hidden = !p.error;
            err.textContent = p.error ?? '';
        };
        const off = [p.add('overlay', err), p.on('error', sync)];
        sync();
        return () => {
            for (const f of off)
                f();
        };
    },
};
