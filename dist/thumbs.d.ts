import { type FragCache } from './engine.ts';
import type { Options, Source } from './types.ts';
export declare class Thumbs {
    private source;
    private options;
    private canvas;
    private step;
    private canLoad;
    private maxCache;
    /** Is this time already downloaded by the film itself? (plan 155 item 5) */
    private downloaded;
    /** HLS: the film's downloaded pieces and level, so a downloaded place costs no network. */
    private frags;
    private video;
    private engine;
    private cache;
    private want;
    private timer;
    private ready;
    private dead;
    private idle;
    /** The tagged copy was refused: pictures stay off, the time still shows. */
    private refused;
    constructor(source: Source, options: Options, canvas: HTMLCanvasElement, step: () => number, canLoad?: () => boolean, maxCache?: number, 
    /** Is this time already downloaded by the film itself? (plan 155 item 5) */
    downloaded?: (t: number) => boolean, 
    /** HLS: the film's downloaded pieces and level, so a downloaded place costs no network. */
    frags?: () => {
        cache: FragCache;
        level: number;
    } | undefined);
    private pinned;
    private fromCache;
    private start;
    /** Show the frame nearest to `t`; false until it is known (the canvas keeps the last frame). */
    show(t: number): void;
    private grab;
    /**
     * Frames of what the film itself shows are kept as it plays (plan 148): hovering a place already
     * watched draws the picture from there, with nothing downloaded.
     */
    learn(main: HTMLVideoElement): void;
    private release;
    /** The cached picture closest to `bucket`, within ~20 buckets. */
    private nearest;
    /** Waiting on local data: black, no spinner. */
    private quiet;
    private blank;
    private draw;
    destroy(): void;
}
