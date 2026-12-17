// The seek bar: played part, buffered ranges in their own colour, and a hover (or drag) preview
// with the exact time and, when it can, a small picture of that moment.
import { clamp, h, listen } from '../dom.ts';
import { formatTime, mergeRanges, readRanges } from '../math.ts';
import { Thumbs } from '../thumbs.ts';
import type { Plugin } from '../types.ts';

export interface SeekbarOptions {
  /** 'thumbnail' (default): picture and time; 'time': time only; 'off'. */
  preview?: 'off' | 'time' | 'thumbnail';
  /** Preview picture width in px. */
  previewWidth?: number;
  /**
   * Gaps shorter than this many seconds between buffered parts are drawn as one (default 0.25).
   * Owner 2026-11-17 (plans 172/173): a hole the film stops on must never be painted over — the
   * blue is a promise that the film plays from there, so only a seam too small to stop it merges.
   */
  gapTolerance?: number;
}

export const seekbar: Plugin<SeekbarOptions> = {
  name: 'seekbar',
  setup(p, o) {
    const v = p.video;
    const mode = o.preview ?? 'thumbnail';
    const bar = h('div', 'vp-seek');
    bar.setAttribute('role', 'slider');
    bar.setAttribute('aria-label', 'Seek');
    p.tid(bar, 'seek');
    const track = h('div', 'vp-seek-track');
    const buffered = h('div', 'vp-seek-buffered');
    const played = h('div', 'vp-seek-played');
    const thumb = h('div', 'vp-seek-thumb');
    track.append(buffered, played);
    const preview = h('div', 'vp-seek-preview');
    preview.hidden = true;
    const canvas = h('canvas', 'vp-seek-frame');
    canvas.width = o.previewWidth ?? 160;
    canvas.height = Math.round(canvas.width * 0.5625);
    const stamp = h('div', 'vp-seek-stamp');
    p.tid(stamp, 'seek-time');
    if (mode === 'thumbnail') preview.append(canvas);
    preview.append(stamp);
    bar.append(track, thumb, preview);

    const dur = () => p.length();

    const draw = () => {
      const d = dur();
      const at = d ? clamp(v.currentTime / d, 0, 1) * 100 : 0;
      played.style.width = `${at}%`;
      thumb.style.left = `${at}%`;
      bar.setAttribute('aria-valuenow', String(Math.floor(v.currentTime)));
      bar.setAttribute('aria-valuemax', String(Math.floor(d)));
      buffered.replaceChildren();
      if (!d) return;
      for (const r of mergeRanges(readRanges(v.buffered), o.gapTolerance ?? 0.25)) {
        // The part holding the playhead is "loaded here" and painted solid: the film plays from
        // it. Every other part is an island: a jump there plays, but a jump to the millimetre
        // next to it may not, so it is painted clearly fainter (owner 2026-11-17, plans 172/173 —
        // reversing plan 153's "same weight").
        const here = r.start <= v.currentTime + 0.5 && r.end >= v.currentTime;
        const seg = h(
          'i',
          here ? 'vp-seek-range vp-seek-range-here' : 'vp-seek-range vp-seek-range-far',
        );
        seg.style.left = `${(r.start / d) * 100}%`;
        seg.style.width = `${((r.end - r.start) / d) * 100}%`;
        buffered.append(seg);
      }
      buffered.dataset.ranges = String(buffered.childElementCount);
    };

    let thumbs: Thumbs | undefined;
    const thumbsFor = () => {
      thumbs ??= new Thumbs(
        p.source,
        p.options,
        canvas,
        () => clamp(dur() / 150, 1, 10),
        () => !p.recovering && (dragging || v.paused || !p.waiting),
        80,
        (t) => readRanges(v.buffered).some((r) => r.start <= t && r.end > t),
        () => {
          const level = p.levelIndex();
          return level >= 0 ? { cache: p.frags, level } : undefined;
        },
      );
      return thumbs;
    };

    const timeAt = (clientX: number) => {
      const r = bar.getBoundingClientRect();
      return clamp((clientX - r.left) / (r.width || 1), 0, 1) * dur();
    };

    const hover = (clientX: number) => {
      if (mode === 'off' || !dur()) return;
      const t = timeAt(clientX);
      preview.hidden = false;
      stamp.textContent = formatTime(t, true);
      const sr = bar.getBoundingClientRect();
      const rr = p.el.getBoundingClientRect();
      const left = clamp(
        clientX - sr.left - preview.offsetWidth / 2,
        rr.left - sr.left,
        rr.right - sr.left - preview.offsetWidth,
      );
      preview.style.left = `${left}px`;
      if (mode === 'thumbnail') thumbsFor().show(t);
    };

    let dragging = false;
    const off = [
      p.add('seek', bar, 20),
      listen(bar, 'pointermove', (e: PointerEvent) => {
        hover(e.clientX);
        if (dragging) v.currentTime = timeAt(e.clientX);
      }),
      listen(bar, 'pointerleave', () => {
        if (!dragging) preview.hidden = true;
      }),
      listen(bar, 'pointerdown', (e: PointerEvent) => {
        if (!dur()) return;
        dragging = true;
        bar.setPointerCapture(e.pointerId);
        v.currentTime = timeAt(e.clientX);
        hover(e.clientX);
      }),
      listen(bar, 'pointerup', (e: PointerEvent) => {
        dragging = false;
        if (e.pointerType !== 'mouse') preview.hidden = true;
      }),
      p.on('waiting', (on: boolean) => thumb.classList.toggle('vp-seek-thumb-busy', on)),
      p.on('source', () => {
        thumbs?.destroy();
        thumbs = undefined;
      }),
    ];
    for (const ev of [
      'timeupdate',
      'progress',
      'seeking',
      'seeked',
      'durationchange',
      'loadedmetadata',
    ])
      off.push(listen(v, ev, draw));
    off.push(listen(v, 'timeupdate', () => mode === 'thumbnail' && thumbsFor().learn(v)));
    draw();
    return () => {
      thumbs?.destroy();
      for (const f of off) f();
    };
  },
};
