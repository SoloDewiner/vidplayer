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
export declare const seekbar: Plugin<SeekbarOptions>;
