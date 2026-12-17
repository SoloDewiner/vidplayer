import type { Engine, EngineOptions } from './engine.ts';
import type { Source } from './types.ts';
/** How much film one window holds (owner's rule, plan 174). */
export declare const PIECE_SECONDS = 5;
export interface Box {
    type: string;
    /** Offset of the box inside its buffer. */
    at: number;
    /** Total box length, header included. */
    size: number;
}
/** The top-level boxes of an ISO BMFF buffer, in order. */
export declare function boxes(u8: Uint8Array): Box[];
/**
 * Track id → timescale, read from the init segment (moov → trak → tkhd/mdhd). A fragment's `tfdt`
 * counts in its TRACK's timescale, not the film's, so every fragment is shifted by its own.
 */
export declare function trackTimescales(init: Uint8Array): Map<number, number>;
/**
 * Shifts every fragment's decode time by `seconds`, so a window trimmed to start at that place in
 * the film lands on the film's own timeline instead of on 0.
 */
export declare function shiftFragment(moof: Uint8Array, seconds: number, scales: Map<number, number>): Uint8Array<ArrayBuffer>;
/**
 * The earliest decode time in a fragment, in seconds on the film's own timeline (it must be read
 * after `shiftFragment`, so every track's own timescale is already applied).
 */
export declare function fragmentStart(moof: Uint8Array, scales: Map<number, number>): number | null;
/** Collects a box stream; emits the file header once, then whole moof+mdat pairs. */
export declare class BoxSplitter {
    onInit: (b: Uint8Array) => void;
    onMedia: (b: Uint8Array) => void;
    private pending;
    private moof;
    push(chunk: Uint8Array): void;
}
export interface PlainOptions extends EngineOptions {
}
/** A request that has not moved a byte for this long is treated as dead (owner 2026-11-24, plan 180). */
export declare const STALL_MS = 15000;
/**
 * `fetch` for the film's own reads: every request is aborted after `stallMs` without a byte, so a
 * socket that died with the link throws instead of parking for ever.
 *
 * That throw is the whole point. Mediabunny retries a failed read on its own and never gives up
 * (it only stops for a suspected CORS error), but a request that hangs never fails, so it was never
 * retried: his log showed one window parked for eight minutes while the watchdog's kicks did
 * nothing (plan 180). The timer restarts on every chunk, so a slow-but-alive link is left alone.
 */
export declare function stallingFetch(stallMs?: number): typeof fetch;
/**
 * The plain-file engine over MSE. Resolves to null when the film cannot be owned (no MediaSource,
 * a codec the browser refuses, a file that is not ISO BMFF): the caller then plays it the
 * browser's way.
 */
export declare function attachPlain(video: HTMLVideoElement, source: Source, o: PlainOptions): Promise<Engine | null>;
