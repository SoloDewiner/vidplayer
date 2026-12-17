import { registerPlugin } from '../player.ts';
import { autohide } from './autohide.ts';
import { fullscreen, keys, pip, playpause, quality, status, time } from './basic.ts';
import { help } from './help.ts';
import { loadpercent } from './loadpercent.ts';
import { menu, speed } from './menu.ts';
import { osd } from './osd.ts';
import { screenshot } from './screenshot.ts';
import { seekbar } from './seekbar.ts';
import { stats } from './stats.ts';
import { volume } from './volume.ts';

for (const p of [
  status,
  playpause,
  volume,
  seekbar,
  time,
  loadpercent,
  stats,
  quality,
  speed,
  menu,
  help,
  screenshot,
  pip,
  fullscreen,
  osd,
  keys,
  autohide,
])
  registerPlugin(p as never);
