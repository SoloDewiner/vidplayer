import type { TimeRange } from './types.ts';

/** `video.buffered` as plain ranges. */
export function readRanges(b: {
  length: number;
  start(i: number): number;
  end(i: number): number;
}) {
  const out: TimeRange[] = [];
  for (let i = 0; i < b.length; i++) out.push({ start: b.start(i), end: b.end(i) });
  return out;
}

/** Sorted, touching or overlapping ranges joined (a gap under `gap` seconds is no gap). */
export function mergeRanges(ranges: TimeRange[], gap = 0.1): TimeRange[] {
  const sorted = ranges
    .filter((r) => r.end > r.start)
    .map((r) => ({ ...r }))
    .sort((a, b) => a.start - b.start);
  const out: TimeRange[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end + gap) last.end = Math.max(last.end, r.end);
    else out.push(r);
  }
  return out;
}

/**
 * How much of the window after `t` is loaded, 0 to 100. The window is `windowSec` seconds, or
 * what is left of the video if that is shorter. At the very end there is nothing left: 100.
 */
export function loadPercent(
  ranges: TimeRange[],
  t: number,
  duration: number,
  windowSec = 10,
  /** The piece in flight: its bytes count as loaded time, so the number climbs between pieces. */
  inflight?: { start: number; dur: number; frac: number } | null,
): number {
  const left = Number.isFinite(duration) ? Math.max(duration - t, 0) : windowSec;
  if (left < 0.05) return 100;
  const target = Math.min(windowSec, left);
  // Same 0.5 s tolerance as the bar: a tiny seam between two pieces is not an end of data.
  const r = mergeRanges(ranges, 0.5).find((x) => x.start <= t + 0.25 && x.end > t);
  let end = r ? r.end : t;
  if (inflight && inflight.start <= end + 0.25 && inflight.start + inflight.dur > end) {
    // The bytes of the piece in flight count as loaded time, so the number climbs between pieces.
    // The target stays the whole window (owner 2026-11-16, plan 163): 100 means a full window of
    // film ahead, never just one short piece.
    end = Math.max(end, inflight.start + inflight.dur * inflight.frac);
  }
  return Math.max(0, Math.min(100, Math.floor(((end - t) / target) * 100)));
}

/** m:ss, or h:mm:ss from an hour up; `forceHours` always gives h:mm:ss. */
export function formatTime(sec: number, forceHours = false): string {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  if (h > 0 || forceHours) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  return `${m}:${ss}`;
}
