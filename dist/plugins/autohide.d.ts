import type { Plugin } from '../types.ts';
export interface AutoHideOptions {
    /** Idle time in ms before hiding; 0 turns it off. */
    delay?: number;
}
export declare const autohide: Plugin<AutoHideOptions>;
