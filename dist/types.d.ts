import type { Player } from './player.ts';
export type SourceKind = 'file' | 'hls' | 'dash';
/** One choice in the quality menu. A plain file carries its own url; a manifest does not. */
export interface Quality {
    id: string;
    label: string;
    url?: string;
}
export interface Source {
    url: string;
    kind?: SourceKind;
    /** Plain file offered in several qualities; `start` is the id that opens first. */
    qualities?: Quality[];
    start?: string;
    poster?: string;
}
/** Where a control lives: the top bar, the bottom control bar, or over the picture. */
export type Slot = 'top' | 'seek' | 'controls' | 'overlay' | 'menu';
export interface Plugin<O = Record<string, unknown>> {
    name: string;
    /** Wire the feature to the player. Return a function to undo it. */
    setup(player: Player, options: O): void | (() => void);
}
/** How far ahead of the playhead to keep loading: a number of seconds, or a share of the film. */
export interface Prefetch {
    seconds?: number;
    /** 1–100; wins over `seconds` once the film's length is known. */
    percent?: number;
    /** Load as far as the engine likes (an explicit choice; the default is a window). */
    unlimited?: boolean;
}
export interface Options {
    title?: string;
    autoplay?: boolean;
    /** Sent with every manifest/segment request (cookie-gated sites). */
    withCredentials?: boolean;
    /** Raw hls.js / dash.js settings, merged over the library's defaults. */
    hls?: Record<string, unknown>;
    dash?: Record<string, unknown>;
    /** Per-feature switch or settings: `false` turns a built-in off, an object configures it. */
    plugins?: Record<string, false | Record<string, unknown>>;
    /** Extra plugins for this instance, on top of the built-ins. */
    use?: Plugin<never>[];
    /** Look-ahead (HLS and DASH; default 30 s). A plain file is loaded as the browser decides. */
    prefetch?: Prefetch;
    /** Keep downloaded parts in the buffer (no eviction behind the playhead). Default true. */
    keepBuffered?: boolean;
    /** Upper bound for what the engine may hold, in MB (default 200). */
    bufferMaxMB?: number;
    /**
     * A plain file: `auto` (default) makes the player the owner of the bytes over MSE — the bar's
     * blue then equals what is held and plays offline; `direct` leaves loading to the browser.
     */
    plain?: 'auto' | 'direct';
    /** Prefix for `data-testid` on the video and built-in controls (e.g. `player`). */
    testId?: string;
}
export interface TimeRange {
    start: number;
    end: number;
}
/** One on-screen popup. Same `id` updates the one showing instead of stacking a new one. */
export interface OsdItem {
    id: string;
    icon?: 'rewind' | 'forward' | 'volume' | 'mute' | 'play' | 'pause';
    text?: string;
    /** 0–1: draws a level bar (volume). */
    level?: number;
    side?: 'left' | 'center' | 'right';
}
