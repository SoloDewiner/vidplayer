import type { Plugin } from '../types.ts';
export type StatsPosition = 'off' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export interface StatsOptions {
    position?: StatsPosition;
}
export declare const stats: Plugin<StatsOptions>;
