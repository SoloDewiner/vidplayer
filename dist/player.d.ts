import { FragCache } from './engine.ts';
import type { Options, OsdItem, Plugin, Quality, Slot, Source } from './types.ts';
/** Add a plugin to the library (call before `createPlayer`; later registration wins by name). */
export declare function registerPlugin(p: Plugin<never>): void;
/**
 * The picture is held while the sound plays (owner 2026-11-20, plan 179): the film is playing, the
 * playhead has moved on 0.3 s past the last frame that reached the screen, and no new frame has
 * been shown for 0.7 s. `shownAt` is 0 when the browser cannot report shown frames, and a hidden
 * page shows none by design — neither is a freeze.
 */
export declare function pictureHeld(s: {
    now: number;
    shownAt: number;
    shownT: number;
    t: number;
    paused: boolean;
    seeking: boolean;
    ended: boolean;
    visible: boolean;
    /** Frames the decoder has made now, and how many it had made at the last shown frame. */
    decoded?: number;
    shownDecoded?: number;
    /** When the decoder last made a frame: a stream with nothing to decode is not a held picture. */
    decodedAt?: number;
}): boolean;
export declare class Player {
    readonly options: Options;
    readonly el: HTMLElement;
    readonly video: HTMLVideoElement;
    readonly slots: Record<Slot, HTMLElement>;
    /** Key → action. Plugins add and remove their own; the `keys` plugin listens. */
    readonly keymap: Map<string, (e: KeyboardEvent) => void>;
    /** Shortcut label per key name, filled by the plugin that owns the key; the help panel lists it. */
    readonly shortcuts: Map<string, string>;
    levels: Quality[];
    level: number;
    /** True for HLS/DASH, where "Auto" is a choice; false for a plain file. */
    adaptive: boolean;
    error: string | undefined;
    loading: boolean;
    /** The last finite length the film reported. */
    knownDuration: number;
    /** The film's length: its own, else the last one it reported (0 if never known). */
    length(): number;
    /** Playing wants data it has not got (a stall at the edge of what is loaded). */
    waiting: boolean;
    /** The film is "playing" over data it already holds, yet the playhead has not moved for seconds. */
    frozen: boolean;
    /** The loader holds the film (element paused) while the window ahead fills; to the viewer it is still PLAYING, only stalled (owner 2026-11-16, plan 168). */
    holding: boolean;
    /** Recovery attempts since data last arrived; 0 = all well. */
    recovering: number;
    source: Source;
    private engine;
    /** Downloaded HLS pieces, shared with the hover preview. */
    readonly frags: FragCache;
    private undo;
    private handlers;
    private destroyed;
    private lastEnd;
    private lastGain;
    /** When loading last grew at the PLAYHEAD; loading somewhere else does not count (plan 148). */
    private headGain;
    private headEnd;
    private lastT;
    private moveT;
    private moveAt;
    private freezeTries;
    private freezeNext;
    /** Frames the compositor has actually shown, and where the film stood at the last one. */
    private shown;
    private shownAt;
    private shownT;
    /** Frames the decoder had made when the last frame reached the screen. */
    private shownDecoded;
    /** The decoder's frame count and when it last grew: a starved stream makes none either. */
    private decoded;
    private decodedAt;
    private heldTries;
    private heldNext;
    private nextAt;
    private watchdog;
    private offWindow;
    constructor(host: HTMLElement, source: Source, options?: Options);
    /**
     * Count the frames the COMPOSITOR shows, not the ones the decoder makes (owner 2026-11-20, plan
     * 179). `getVideoPlaybackQuality().totalVideoFrames` counts decoded frames, so a picture held
     * over a working decoder reads healthy there — which is why three rounds of fixes and two logs
     * could not see the freeze he kept reporting. `requestVideoFrameCallback` fires once per frame
     * that reaches the screen, so a stretch with no callback while the film plays is the freeze.
     */
    private watchShown;
    /** `data-testid="<prefix>-<name>"` when the host asked for test ids. */
    tid(el: HTMLElement, name: string): void;
    /** Put a control in a slot; lower `order` sits first. Returns a remover. */
    add(slot: Slot, el: HTMLElement, order?: number): () => void;
    on<T extends unknown[]>(event: string, cb: (...a: T) => void): () => void;
    emit(event: string, ...args: unknown[]): void;
    /** Flash a popup over the picture (seek, volume, play…); the `osd` plugin draws it. */
    osd(o: OsdItem): void;
    setFrozen(on: boolean): void;
    setWaiting(on: boolean): void;
    /** The link is trouble: wait for the watchdog (or the browser's online event) to push on. */
    private trouble;
    /** The piece being downloaded now and its byte progress (HLS only), else null. */
    inflight(): {
        start: number;
        dur: number;
        frac: number;
    } | null;
    /** The level index the main engine plays (HLS), -1 if unknown. */
    levelIndex(): number;
    /** Bytes the engine has downloaded (HLS), else 0. */
    bytes(): number;
    /** Ask the engine to load again from the playhead. */
    kick(now?: boolean): void;
    /**
     * Every second: if the loaded part has not grown for a while and the playhead is short of data
     * (or paused with little ahead), push loading on again, with a growing pause between tries.
     * Data arriving ends it. Loaded parts are never dropped for this (plan 137).
     */
    private watch;
    setLoading(on: boolean): void;
    fail(message: string, force?: boolean): void;
    load(source?: Source): Promise<void>;
    setLevel(i: number): void;
    destroy(): void;
    private div;
}
export declare function createPlayer(host: HTMLElement, source: Source, options?: Options): Player;
