import type { Prefetch, Quality, Source } from './types.ts';
/**
 * Downloaded HLS pieces kept by address, so the hover-preview video can decode a place the film
 * already downloaded without asking the network again (plan 155 item 5).
 */
export declare class FragCache {
    readonly maxBytes: number;
    readonly map: Map<string, string | ArrayBuffer>;
    private bytes;
    onChange?: () => void;
    constructor(maxBytes: number);
    get(key: string): ArrayBuffer | string | undefined;
    /** Pieces and playlists (a preview over a downloaded place asks the network for neither). */
    set(key: string, data: ArrayBuffer | string): void;
}
export interface EngineOptions {
    /** HLS: keep what is downloaded (`write`) and/or serve from it before the network (`read`). */
    fragCache?: {
        cache: FragCache;
        write?: boolean;
        read?: boolean;
    };
    /** HLS: play this level index only (the hover preview matches the film's level to hit the cache). */
    pinLevel?: number;
    withCredentials?: boolean;
    hls?: Record<string, unknown>;
    dash?: Record<string, unknown>;
    /** Smallest picture, little buffering: for the hover-preview video. */
    lowest?: boolean;
    keepBuffered?: boolean;
    bufferMaxMB?: number;
    /** How far ahead of the playhead to keep loading (every kind; a plain file's window is 5 s). */
    prefetch?: Prefetch;
    /**
     * A plain file: `auto` (default) owns the bytes over MSE, so the bar's blue is what the player
     * holds; `direct` leaves playback to the browser (a small preview, or a page that refuses it).
     */
    plain?: 'auto' | 'direct';
    onLevels(levels: Quality[], adaptive: boolean, current: number): void;
    onError(message: string): void;
    /** Start timings in ms from the engine's creation: 'first-request', 'first-byte'. */
    onTiming?(what: string, ms: number): void;
    /** The engine met a network failure it is working through (not an error yet). */
    onTrouble?(why: string): void;
}
export interface Engine {
    setLevel(i: number): void;
    /** Push loading along again from the playhead after an outage; safe to call any time. */
    kick(): void;
    /** Open the source again at the playhead (a frozen playhead over "loaded" data). */
    reopen?(): void;
    /**
     * A plain file: the playhead is about to reach a hole between two loaded parts and the browser
     * is not filling it. Ask for the hole itself (owner 2026-11-17, plans 172/173). True when a
     * request was made.
     */
    fillHole?(): boolean;
    destroy(): void;
    /** The piece being downloaded right now (HLS), with the share of its bytes received so far. */
    inflight?(): {
        start: number;
        dur: number;
        frac: number;
    } | null;
    /** Bytes this engine has downloaded so far (HLS: exact; others: not known). */
    bytes?(): number;
    /** The level index in use (HLS), -1 while undecided. */
    levelIndex?(): number;
}
export declare const kindOf: (s: Source) => NonNullable<Source['kind']>;
/** Seconds to keep loaded ahead: a fixed number, or a share of the film once its length is known. */
export declare function aheadSeconds(p: Prefetch | undefined, duration: number): number;
export declare function attachEngine(video: HTMLVideoElement, source: Source, o: EngineOptions): Promise<Engine>;
