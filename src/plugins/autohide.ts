// While playing, the bars and the cursor fade after a few seconds without activity, and come
// back at the next mouse move, key or touch. They stay while paused, hovered or in use.
import { listen } from '../dom.ts';
import type { Plugin } from '../types.ts';

export interface AutoHideOptions {
  /** Idle time in ms before hiding; 0 turns it off. */
  delay?: number;
}

export const autohide: Plugin<AutoHideOptions> = {
  name: 'autohide',
  setup(p, o) {
    const ms = o.delay ?? 3000;
    if (ms <= 0) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const busy = () =>
      p.video.paused ||
      p.video.ended ||
      p.el.classList.contains('vp-menu-open') ||
      !!p.el.querySelector('.vp-top:hover, .vp-bottom:hover') ||
      (p.el.contains(document.activeElement as Node) &&
        document.activeElement instanceof HTMLSelectElement);
    const hide = () => {
      if (busy()) {
        t = setTimeout(hide, 500);
        return;
      }
      p.el.classList.add('vp-idle');
    };
    const wake = () => {
      p.el.classList.remove('vp-idle');
      clearTimeout(t);
      t = setTimeout(hide, ms);
    };
    const off = [
      listen(p.el, 'pointermove', wake),
      listen(p.el, 'pointerdown', wake),
      listen(p.el, 'touchstart', wake, { passive: true }),
      listen(window, 'keydown', wake),
      listen(p.video, 'play', wake),
      listen(p.video, 'pause', wake),
    ];
    wake();
    return () => {
      clearTimeout(t);
      for (const f of off) f();
    };
  },
};
