import type { Plugin } from '../types.ts';
/** How the wait is drawn: a ring that fills, a disc that fills, a square that fills, or nothing. */
export type LoaderStyle = 'ring' | 'circle' | 'square' | 'none';
export interface LoadPercentOptions {
    /** Seconds ahead of the position that count as "loaded" (the essential piece before playing). */
    windowSec?: number;
    /** Default 'square' (owner, plan 100). There is no spinning wheel in any style (owner, plan 155 item 3). */
    style?: LoaderStyle;
    /**
     * Say "Reconnecting…" under the number once a wait has outlived a few seconds (owner 2026-11-24,
     * plan 180: the drop must show a reason, not a silent 0 %). Default on; `false` draws nothing.
     */
    reconnect?: boolean;
}
export declare const loadpercent: Plugin<LoadPercentOptions>;
