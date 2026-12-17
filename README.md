# vidplayer

Modular video player for the web (and Android WebViews): plain file, HLS, DASH. Every feature is a
plugin; controls live in slots; one repo, many projects.

Built-in features: icon control bar that hides when idle, play/pause, volume, arrow-key seek and volume with popups, seek bar with **buffered ranges** and **hover preview** (picture +
exact h:mm:ss), **load percent** (0–100 after open and after every seek), quality menu, picture-in-picture,
fullscreen, keys, loading/error notices.

## Use

```ts
import { createPlayer } from 'vidplayer';
import 'vidplayer/style.css';

const player = createPlayer(document.getElementById('host')!, {
  url: 'https://example.com/master.m3u8', // kind is guessed: .m3u8 → hls, .mpd → dash, else file
  poster: '…',
}, { title: 'My video', withCredentials: false });
```

React (or preact/compat): `import { VidPlayer } from 'vidplayer/react'` →
`<VidPlayer source={source} options={options} onReady={(p) => …} />`.

WebView / script tag: load `dist/vidplayer.iife.js` and `vidplayer.css` (plus the hls.js / dash.js
UMD script tags if you play those); the API is on `window.vidplayer`.

`hls.js` and `dashjs` are **optional peer dependencies**, imported lazily only for a source that needs them.

## Install in a project (git dependency pinned to a tag)

```json
"vidplayer": "github:SoloDewiner/vidplayer#v0.6.19"
```

`dist/` is committed, so nothing builds on install. A project upgrades by changing the tag
(pull, never push). Tags are `vMAJOR.MINOR.PATCH`; see CHANGELOG.

## Options

`title`, `autoplay` (default true), `withCredentials`, `prefetch` (`{ seconds }` or `{ percent }` kept loaded ahead of the playhead; HLS and DASH, default 30 s; a plain file is the browser's), `keepBuffered` (default true: downloaded parts are not evicted) and `bufferMaxMB` (200), `hls` / `dash` (raw engine settings),
`testId` (prefix for `data-testid`), `plugins`, `use`.

Every built-in is switchable and configurable per instance:

```ts
{ plugins: { quality: false, seekbar: { preview: 'time' }, loadpercent: { windowSec: 5 } } }
```

| plugin | options |
|---|---|
| `seekbar` | `preview: 'thumbnail' (default) \| 'time' \| 'off'`, `previewWidth`, `gapTolerance` (s, default 0.5) |
| `keys` | `seekStep` (5 s), `seekStepBig` (30 s, with Shift), `volumeStep` (0.05) |
| `autohide` | `delay` ms (3000; 0 = never) |
| `osd` | `hold` ms (800); `player.osd({ id, icon, text, level, side })` shows a popup |
| `loadpercent` | `windowSec` (default 5) |
| `status`, `playpause`, `volume`, `time`, `quality`, `speed`, `menu`, `pip`, `fullscreen` | `false` to disable |

## Add a plugin and a button

A plugin is `{ name, setup(player, options) }`; `setup` returns an undo function. Controls go in a
slot (`'menu'` rows in the settings panel: `menuRow('Label', control)`, `'top'` title strip, `'seek'` row above the buttons, `'controls'` button row, `'overlay'` over the picture) with an order number (lower first). Keys go in `player.keymap`.

```ts
import { createPlayer, type Plugin } from 'vidplayer';

const speed: Plugin = {
  name: 'speed',
  setup(player) {
    const b = document.createElement('button');
    b.className = 'vp-btn';
    b.textContent = '2×';
    b.onclick = () => { player.video.playbackRate = player.video.playbackRate === 2 ? 1 : 2; };
    const remove = player.add('controls', b, 65);
    player.keymap.set('s', b.click.bind(b));
    return () => { player.keymap.delete('s'); remove(); };
  },
};

createPlayer(host, source, { use: [speed], plugins: { speed: {} } });
```

To make a plugin part of the library for every instance: `registerPlugin(speed)` before `createPlayer`.

`Player` API: `video`, `el`, `slots`, `keymap`, `levels`, `level`, `setLevel(i)`, `load(source)`,
`on(event, cb)` (`loading`, `error`, `levels`, `level`, `source`), `fail(message)`, `destroy()`.

## Bad networks

Loading is a wait, not a failure. hls.js and dash.js retry for minutes with spacing; a watchdog
(every second) notices when the loaded part has stopped growing while the playhead is short of data
and asks the engine to load on again from the playhead (HLS `startLoad`, DASH `seek`, a plain file is left to the browser unless its request is dead, then asked for again with the start place in the address, so it never restarts from the beginning), with a growing pause between tries (1, 2, 4 … 15 s). The browser's
`online` event retries at once. Nothing already loaded is dropped. A refusal from the site (403, 404)
is a real error and stops. `player.recovering` is the attempt count (0 = fine); event `recovering`.
A ring in the middle of the picture fills 0 to 100 after open, every jump and every stall, with the load speed («1.8×», seconds of film per second) under it.

## Theme

CSS tokens on `.vp`: `--vp-bg --vp-fg --vp-muted --vp-border --vp-played --vp-buffered --vp-track --vp-danger`.

## Develop

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

`dist/` is committed so consumers do not build on install. Bump the version, commit the rebuilt `dist/`
and tag `vMAJOR.MINOR.PATCH` for each release.
