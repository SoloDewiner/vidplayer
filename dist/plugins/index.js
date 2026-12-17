import { registerPlugin } from '../player.js';
import { autohide } from './autohide.js';
import { fullscreen, keys, pip, playpause, quality, status, time } from './basic.js';
import { help } from './help.js';
import { loadpercent } from './loadpercent.js';
import { menu, speed } from './menu.js';
import { osd } from './osd.js';
import { screenshot } from './screenshot.js';
import { seekbar } from './seekbar.js';
import { stats } from './stats.js';
import { volume } from './volume.js';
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
    registerPlugin(p);
