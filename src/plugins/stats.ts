// Live numbers over the picture: download speed right now and what this player has downloaded.
// Off by default; the corner is the host's choice (plan 155 item 7). HLS bytes are exact; a plain
// file or DASH shows the loaded seconds instead, as the browser does not tell us its bytes.
import { h } from '../dom.ts';
import { formatTime, mergeRanges, readRanges } from '../math.ts';
import type { Plugin } from '../types.ts';

export type StatsPosition = 'off' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface StatsOptions {
  position?: StatsPosition;
}

const mb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${(n / 1e6).toFixed(1)} MB`);

export const stats: Plugin<StatsOptions> = {
  name: 'stats',
  setup(p, o) {
    const pos = o.position ?? 'off';
    if (pos === 'off') return;
    const el = h('div', `vp-stats vp-stats-${pos}`);
    p.tid(el, 'stats');
    el.setAttribute('aria-live', 'off');
    const off = p.add('overlay', el, 60);
    let lastBytes = 0;
    let lastAt = performance.now();
    let speed = 0;
    const iv = setInterval(() => {
      const now = performance.now();
      const b = p.bytes();
      if (b > 0 || lastBytes > 0) {
        const inst = ((b - lastBytes) * 1000) / Math.max(1, now - lastAt);
        speed = speed * 0.5 + inst * 0.5; // light smoothing, still live
        lastBytes = b;
        lastAt = now;
        el.textContent = `↓ ${mb(Math.max(0, speed))}/s · ${mb(b)}`;
        return;
      }
      const loaded = mergeRanges(readRanges(p.video.buffered)).reduce(
        (s, r) => s + (r.end - r.start),
        0,
      );
      el.textContent = `loaded ${formatTime(loaded)}`;
    }, 500);
    return () => {
      clearInterval(iv);
      off();
    };
  },
};
