import type { Plugin } from '../types.ts';
export declare const playpause: Plugin;
export declare const time: Plugin;
export declare const quality: Plugin;
export declare const pip: Plugin;
export declare const fullscreen: Plugin;
export interface KeysOptions {
    /** Seconds for Left/Right; Shift+Left/Right moves `seekStepBig`. */
    seekStep?: number;
    seekStepBig?: number;
    /** Volume change per Up/Down key or wheel notch, 0–1. */
    volumeStep?: number;
}
/** Arrows seek and change volume with a popup; everything else comes from `player.keymap`. */
export declare const keys: Plugin<KeysOptions>;
/** The red error line. Loading is the ring's job (loadpercent): no second notice over it. */
export declare const status: Plugin;
