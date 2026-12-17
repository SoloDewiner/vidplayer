import './plugins/index.ts';

export { menuRow } from './dom.ts';
export { formatTime, loadPercent, mergeRanges, readRanges } from './math.ts';
export { createPlayer, Player, registerPlugin } from './player.ts';
export type {
  Options,
  OsdItem,
  Plugin,
  Prefetch,
  Quality,
  Slot,
  Source,
  SourceKind,
  TimeRange,
} from './types.ts';
