import type { Plugin } from '../types.ts';
export interface OsdOptions {
    /** How long a popup stays, ms. */
    hold?: number;
}
export declare const osd: Plugin<OsdOptions>;
