import type { TimeRange } from './types.ts';
/** `video.buffered` as plain ranges. */
export declare function readRanges(b: {
    length: number;
    start(i: number): number;
    end(i: number): number;
}): TimeRange[];
/** Sorted, touching or overlapping ranges joined (a gap under `gap` seconds is no gap). */
export declare function mergeRanges(ranges: TimeRange[], gap?: number): TimeRange[];
/**
 * How much of the window after `t` is loaded, 0 to 100. The window is `windowSec` seconds, or
 * what is left of the video if that is shorter. At the very end there is nothing left: 100.
 */
export declare function loadPercent(ranges: TimeRange[], t: number, duration: number, windowSec?: number, 
/** The piece in flight: its bytes count as loaded time, so the number climbs between pieces. */
inflight?: {
    start: number;
    dur: number;
    frac: number;
} | null): number;
/** m:ss, or h:mm:ss from an hour up; `forceHours` always gives h:mm:ss. */
export declare function formatTime(sec: number, forceHours?: boolean): string;
