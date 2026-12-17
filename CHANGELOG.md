# Changelog

## 0.6.19 — the held-picture nudge keeps plan 179's timing (plan 184)
- 0.6.14 shortened it to 0.5 s and 1 s apart; with the link cut a nudge can be in flight when a
  check reads `seeking`, so `player-172` (a jump inside held HLS data) went red. The real fix for a
  starved stream is 0.6.17's rule (the decoder must be making frames), so the timing goes back to
  0.7 s and 2 s.

## 0.6.18 — the boundary keyframe is peeked at, not downloaded (plan 184)
- 0.6.16's boundary check asked for the keyframe AFTER the seek target with its bytes, so a fresh
  window downloaded a whole GOP it never played (`player-183` red on `main`: one read at 45.8 MB of
  a 61 MB film before the first append). The peek is metadata-only now; only a keyframe that
  qualifies as the window's own boundary is fetched, with its bytes, because the pump starts there.

## 0.6.17 — a held picture is nudged only while the decoder is making frames (plan 184)
- `pictureHeld` compares the decoder's frame count with the count at the last shown frame, so a
  STARVED stream (nothing to decode, `readyState` 1 at a hole) also looked like a held picture: the
  nudge fired every second, and each nudge is a seek that restarts the loader. HLS at 16 KB/s never
  finished a piece that way (099 went red on `main`). The decoder must have made a frame in the last
  second.

## 0.6.16 — a window that continues starts ON its boundary (plan 184)
- `getKeyPacket` can answer with the keyframe BEFORE the one that sits exactly at a timestamp (a
  tick of rounding), so a continued window started a GOP early and re-appended held film. 0.6.15's
  heal then refused the window as "the film has nothing there" (it compared the last packet's START
  against the held end, one frame short), and the loader stopped for good — 177b, 180, 181 and 099
  went red on `main`. The keyframe at the boundary is now taken, and the heal compares the packet's
  END.
- `plainWindow` carries `:heal` when a window had to take a partial GOP back, so the log tells a
  healed window from a normal one.

## 0.6.15 — a film whose picture ends before its length still loads (plan 184)
- When no keyframe is found at or after the window's reach, the window now runs to the film's end
  if its VIDEO track ends there (`computeDuration`), and only asks again later when the lookup was
  the thing that failed. 0.6.14 refused the window in both cases, which left a mirrored film (video
  to 20 s, length 60 s) with nothing loaded at all.

## 0.6.14 — the film never leaves itself a hole, and never asks for one twice (plan 184)
- A continued window now starts at the keyframe **at or before** the held end, and takes back the
  partial GOP first (`sb.remove`). Starting at the keyframe *after* it skipped a whole GOP whenever
  the buffer's edge sat a hair past a keyframe: his bar showed the film held to 1:56, a 5.2 s hole,
  and a stretch beyond it, which nothing ever filled.
- A keyframe lookup that fails returns nothing instead of the film's FIRST keyframe: one hiccuped
  read used to put the window back at 0:00. A window's end is never guessed mid-GOP either.
- The loop no longer asks again and again for a place that cannot advance: his log has 334 windows
  in 5 s and 1849 appends while the bar never moved, every one re-appending film Chrome already
  held (which is what makes the picture hold).
- A window whose sound outlasts its picture no longer waits for a frame that will never come: it
  finished only when a seek cancelled it, so the loader stopped for good near a short video tail.
- The "picture is held" nudge is quicker: 0.5 s instead of 0.7 s, then 1 s apart instead of 2.

## 0.6.13 — a fresh window starts handing film over at once (plan 183)
- The far end of a window is now found by its keyframe's TIMESTAMP only (`metadataOnly`). It used
  to download that keyframe's bytes, and the far keyframe is a whole look-ahead away: his log shows
  the bar empty for 9 s after a seek while that read ran with nothing to append, playback dead
  16.3 s, then the film landing in one lump. Owner 2026-12-02: "a few seconds downloaded, then a
  pause, it is empty, then it carries on".
- A window cancelled by a seek no longer waits out the queued appends of the window it replaced, so
  the new place starts loading at once instead of up to 5 s later.
- Two new dataset fields for the log: `plainLook` (ms of a window's opening reads) and `plainFirst`
  (ms until its first fragment reached the buffer) — the dead stretch, named.

## 0.6.12 — a dead link fails instead of hanging, and the film carries on (plan 180)
- Every read of a plain file now runs under a stall guard (`stallingFetch`, 15 s without a byte):
  a socket killed by a dropped link throws instead of parking for ever. Mediabunny retries a failed
  read on its own and never gives up, so the window resumes by itself when the connection is back.
  His log had one window parked for eight minutes with `plainError` never set and 26 recovery kicks
  unable to move it, because a hung request never fails and so was never retried.
- The loader says "Reconnecting…" under the number once a wait has outlasted 3 s with the player
  recovering (option `reconnect`, default on; extension setting `playback.reconnectHint`).

## 0.6.11 — a held picture needs a working decoder (plan 179)
- 0.6.10 nudged whenever no frame reached the screen, which on a loaded test machine (frames
  arriving late for reasons of their own) cancelled windows in flight and made `player-180` red
  with overlapping appends. A hold now also requires the decoder to have made at least 3 frames
  since the last shown one: the picture held over a working decoder is the defect, a pipeline that
  stopped is the ordinary stall the other rules own.

## 0.6.10 — the picture that holds while the sound plays is seen, and let go (plan 179)
- The player counts the frames the COMPOSITOR shows (`requestVideoFrameCallback`) beside the ones
  the decoder makes. `getVideoPlaybackQuality().totalVideoFrames` counts decoded frames, so a held
  picture over a working decoder reads healthy in the log — that is why two rounds of diagnostics
  never showed the freeze the owner kept reporting. `video.dataset.presented` carries the shown
  count and `video.dataset.held` the number of holds seen.
- No new frame for 0.7 s while the film plays and the playhead moves 0.3 s past the last shown one
  = the picture is held: the watchdog nudges the playhead 50 ms (which makes the media pipeline
  re-prime and render the frame at the new place), shows the loader, and emits `held`. A third
  hold in a row re-opens the source instead.

## 0.6.9 — a window never re-appends held film, and the sound stays in step (plan 178)
- A window is no longer a `Conversion` trimmed at a keyframe boundary. It is the stretch between two
  keyframes, pumped packet by packet into the muxer: it starts exactly where the previous window
  ended (a keyframe), so Chrome is never handed a fragment it already holds. 0.6.6-0.6.8 re-appended
  up to a whole GOP every window — Chrome drops its buffer there and decodes again from a keyframe
  behind the playhead, so the picture held while the sound played on.
- One fragment is cut early, right after the window's keyframe, so the first frames reach Chrome at
  once instead of after a whole GOP is remuxed; later fragments are cut at keyframes as before (a
  cut inside a B-frame group sends the muxer's timestamps backwards).
- Fix (0.6.8 regression, his report 2026-11-20): with a window trimmed mid-GOP, the muxer expanded
  the video back to the keyframe while the audio began at the trim, then normalised each track to
  its own first packet — so the picture landed `keyframe distance` late against the sound. That is
  the out-of-step sound he saw after seeking back and forth.
- `shiftFragment`, `fragmentStart` and `trackTimescales` stay exported and tested, but the engine no
  longer rewrites timestamps: the packets already carry their place on the film.

## 0.6.6 — the picture stops freezing while the sound plays (plan 177)
- A window always reaches `PIECE_SECONDS` past the held end. Before, when the keyframe it had to
  start at sat far enough back, the window ended inside film already loaded: the loop asked again
  within a fraction of a second and re-appended the same stretch several times a second (the
  owner's log showed 60 appends and no growth between 2 s and 8 s).
- Fragments a continued window would repeat are dropped (`plainSkipped`), so Chrome is never handed
  video it already holds and never re-decodes from a keyframe behind the playhead — which is what
  froze the picture for seconds while the sound ran on.
- `fragmentStart(moof, scales)`: a fragment's place on the film's own timeline, exported and tested.

## 0.6.5 — the release carries its own build
- `dist/` rebuilt and committed: every release before this one shipped the OLD bundle, so the
  extension ran 0.5.25 code while the source said 0.6.x (plans 168 and 173 both lost a day to it).
- HLS: the loader percent climbs with the bytes of the piece in flight as they arrive (plan 099),
  not when a whole piece lands.
- `video.dataset.enginePlan` names the path (`file/auto/main`) beside `plainWhy`.

## 0.6.4 — the engine says why it did not take the film
- `video.dataset.plainWhy` names the reason a plain film was left to the browser (container, codec,
  no ranged reads, no video track), so the diagnostics log answers it without a debugger.

## 0.6.3 — own a film only when the server allows it
- The engine probes one ranged request before taking a plain film: a server that ignores `Range`
  keeps the browser's own loading, and the mode the server accepts (`include` vs `omit`) is found
  once and kept for every read (a `Access-Control-Allow-Origin: *` server refuses cookies).
- The read cache is capped at 64 MB: the film itself lives in the source buffer.

## 0.6.2 — a toggle control in the menu
- `.vp-check`: the settings-menu checkbox (the extension's autoplay row rides on it, plan 169).

## 0.6.1 — own ISO BMFF films only
- The plain engine takes an MP4/MOV input and remuxes it to MP4; anything else (WebM, MKV, a codec
  MP4 cannot hold) is played by the browser instead of being fed to a source buffer with the wrong
  container.

## 0.6.0 — the player owns a plain file (downloader-extension plans 172, 173 step 2, 174–176)
- A plain MP4/MOV is no longer left to the browser. The player fetches it itself, remuxes each
  window (5 s from a keyframe) to fragmented MP4 and appends it to a `MediaSource`, as hls.js does
  for HLS. `video.buffered` is then exactly what the player holds: the bar's blue means "the film
  plays from here", a hole cannot appear between two pieces, and a seek into blue plays with the
  link cut.
- Windows grow contiguously from the playhead, one at a time, so a far island can never fill while
  the near stretch is empty.
- The loader percent is the window held ahead, never a shorter piece: 100 % still means 5 s.
- Falls back to the browser's own loading when the film cannot be owned (no MediaSource, a codec
  the browser refuses, a file that is not ISO BMFF), and `plain: 'direct'` forces that path.

## 0.5.25 — revert of the 0.5.21-0.5.24 loader experiments
- The loader state-machine edits from this session traded one gate spec for another (099 / 131 / 155 / 172 cycle) and are withdrawn: `src/` is exactly 0.5.20 again. The defects they targeted are planned properly in downloader-extension plans 174-176 (one loading model), not patched further here.

## 0.5.24 (downloader-extension plans 172, 175, 176)
- A jump is a new request: the retry backoff is reset on every seek, so the place he jumped to is asked for at once instead of after up to 15 s of nothing.
- A playhead standing on held data is never held for the look-ahead window: a place the bar paints as loaded plays the moment he lands on it, online or with the link cut.

## 0.5.23 (downloader-extension plans 164, 174–176)
- Fix: with a moving picture the loader now FINISHES its climb on that tick (100 -> out) instead of vanishing; an open still reads 0..100, and a wait that could not be released no longer sits at one value over playing video.
- Fix (0.5.22 regression): the watchdog no longer stands down for the whole of a seek, so a jump that starts while a plain file is held is still pushed along and the seek completes.

## 0.5.22 (downloader-extension plans 174–176)
- Fix: a jump into unloaded film kept the last place's climb on screen (41 % sitting there for 5 s). A jump starts a new wait at 0 %.
- Fix: a playhead standing on nothing is fetched at once — the watchdog now kicks after 1.5 s instead of 5 s, so loading starts where the film is, not a moment later.

## 0.5.21 (downloader-extension plans 172–176)
- Fix: the loader could stay on over a moving picture, pinned at one value (gate: 41 % for 19 s, and the same shape as his "loading again although it was downloaded"). It now leaves the moment the film is really playing and no hold is engaged — a wait is never a companion.

## 0.5.20 (downloader-extension plans 172, 173)
- A hole the film is about to reach is asked for, counted on `video.dataset.holefills` and emitted as `holefill` so the diagnostics log shows it (the plain-file fix of 0.5.19 becomes provable).

## 0.5.19 (downloader-extension plans 172, 173)
- The blue bar no longer promises more than it can: the stretch under the playhead is painted solid, every other loaded part is clearly fainter (plan 153's "same weight" is reversed), and a gap under 0.25 s — instead of 0.5 s — is merged away, so a hole the film stops on is never painted over.
- Fix: a loaded part is often an island with a hole in front of it, and the browser stops reading ahead once it thinks it has enough, so the hole is never filled and the film goes to loading "as if nothing had been downloaded". A plain file within 2 s of the end of its stretch now asks for the hole itself (a seek of under a second into it makes the browser request exactly those bytes).

## 0.5.16 (downloader-extension plan 168)
- Fix: the loader paused the film to wait for 5 s ahead, but a paused element makes the browser stop loading a plain file, so it pinned at ~47%. After 3 s without growth under the playhead it now lets the film play (playing keeps loading).

## 0.5.15 (downloader-extension plan 168)
- Fix: after a jump that landed short of data with a loaded island further ahead, nothing was loaded right after the playhead and the loader waited forever. The player now asks for the playhead's own place again (before, only when some data already sat under it).

## 0.5.14 (downloader-extension plan 167)
- Fix: the film stopped for good at a seam (under 0.5 s) between two loaded pieces, loader stuck at 100%, with data right after it. The playhead now steps over the seam.

## 0.5.13 (downloader-extension plan 167)
- Fix: the loader stayed on (89%) and held the film although a large part ahead was downloaded: it treated a seam of up to 0.5 s between two loaded pieces as the end of data, while the bar draws across it. Loader and percent now use the bar's 0.5 s tolerance.

## 0.5.12 (downloader-extension plans 100, 101)
- Loader default is now the translucent filling square (lighter, picture stays visible).
- New `screenshot` plugin: camera button (key s), preview panel with Cancel / Copy / Share / Save.
- Same code as tag v0.5.11, whose package.json still said 0.5.10; use v0.5.12.

## 0.5.9
- Rebuild: the v0.5.8 tag shipped the `reopen` fix in `src/` only, with a stale `dist/`; consumers never received it. Same code, `dist/` rebuilt.

## 0.5.8 (downloader-extension plan 161)
- Fix: a step back could send the film to 0:00 and reload it from the start. `reopen` read the element's playhead, which is 0 right after the source is opened, so a second reopen before the first one's metadata arrived resumed at 0. The resume place is now kept until the film is open again.

## 0.5.7 (downloader-extension plan 159)
- Fix: playing over "loaded" data with the playhead still for 3 s was invisible (bar says loaded, no loader, nothing downloading). Now `player.frozen` + `frozen` event: the loader shows, the playhead is nudged, then the source is opened again at the playhead (`engine.reopen`).

## 0.5.6
- Piece/playlist cache goes through hls.js `loader` (pLoader/fLoader were not applied to playlists).

## 0.5.4
- `data-cached-keys` on the video lists what the piece cache holds (debug evidence).

## 0.5.3
- Jump into an already downloaded part: the loader is never shown (it flashed 84% over loaded film).

## 0.5.2
- Hover preview over a downloaded place reads one piece only (no read-ahead into pieces the film never downloaded).

## 0.5.1
- FragCache also holds playlists, so a preview over a downloaded place makes no request at all.

## 0.5.0 (downloader-extension plans 155, 156)
- Fix (156, root cause): hls.js raises its look-ahead to maxBufferSize / bitrate, cut only by maxMaxBufferLength (was 600), so a paused film loaded 6-10 min ahead. maxMaxBufferLength now equals the window; `prefetch.unlimited` is the explicit no-cap choice.
- HLS starts at once: `startFragPrefetch`, no bandwidth-test piece. `data-first-request-ms` / `data-first-byte-ms` on the video, `timing` event.
- Loader: `plugins.loadpercent.style` = ring | circle (disc) | square | none; the spinning wheel is gone; the ring leaves at once at 100.
- Seek bar: kept parts elsewhere are drawn at full weight (they looked erased).
- Hover preview: a downloaded place never shows a spinner; the nearest known picture stands in, and HLS decodes the exact one from the film's own downloaded pieces (`FragCache`), zero network.
- `stats` plugin: live speed and bytes, corner chosen by `plugins.stats.position` (default off).


## 0.4.26
- The percent measures the piece in flight (0 to 100 as its bytes arrive), not a 5 s window of later pieces.
## 0.4.25
- HLS: the loader percent follows the bytes of the piece being downloaded (hls.js fragment stats), so it climbs through a wait instead of sitting at 0 and jumping to 100 when a whole piece lands. New `Player.inflight()`, `loadPercent(..., inflight)`.## 0.4.20
- Plain file that stops loading (a refused jump, a link that dropped and came back, loading that went on somewhere else): when the playhead has no data for 5 s the player asks the server for one byte; if it answers, the file is opened again at the playhead; if not, what is loaded is left alone and it tries later.

## 0.4.19
- Plain file: the hover preview never opens a second <video> on the file (it filled the main bar with scrap loaded parts that stall when jumped to, and downloaded places nobody plays). Pictures come from frames the film has shown; elsewhere the time alone. HLS and DASH keep the picture preview.

## 0.4.18
- Preview: no longer stuck on loading while the film waits — it loads when the viewer holds the bar or has paused (only an outage holds it back). Frames of watched places are reused.
- Ring tick back to 200 ms (100 ms starved the recovery proof).

## 0.4.14
- The preview waits for the film again while the bar is held (a second download of the same file during a wait wiped what was loaded).

## 0.4.13
- The far-jump re-ask of 0.4.10–0.4.12 is withdrawn (it broke slow-link and outage proofs).
- Ring (plan 148): look-ahead window 5 s; one wait = one climb from 0 that never falls or jumps, fades once at 100 and starts again from 0 at the next wall.
- Seek keys: every press shows its own step (5 s stays 5 s), no adding up.
- Hover preview: frames of watched places are kept and reused (nothing downloaded); the preview no longer waits for the film while the bar is held.

## 0.4.12
- The re-ask needs loading to have grown since the jump (data from before the jump never counts), so an outage right after a jump drops nothing.

## 0.4.11
- The far-jump re-ask happens only when loading is growing somewhere else; in an outage nothing is dropped.

## 0.4.10
- A far jump in a plain file: when the playhead has no data and the browser keeps loading somewhere else (its old request), the watchdog no longer counts that as progress; after 3 s it asks for the file again at the playhead.

## 0.4.9
- The ring follows one rule: shown only while the film is not playing and the spot under the playhead has no data. Paused by the viewer, playing, or loaded: never (it used to spin at 100 % on pause and stay after resume).

## 0.4.8
- The ring never shows while the playhead is moving, however little is loaded ahead; a stall draws it only after 0.8 s of standing still (a seek or an open at once).

## 0.4.7
- The ring hides as soon as the film can play (it used to stay up, stuck at 81 %, while the film already played).
- Closing the window stops the sound at once (the watchdog no longer re-opens the last seconds on the way out).

## 0.4.6
- Volume sits with the buttons on the right, so its slider opening never moves the time numbers.

## 0.4.5
- Volume and seek popups no longer jump while they animate (the pop used `transform`, which moved them off their place).

## 0.4.4
- No second notice over the ring (the «Loading …» text is gone); the ring shows only its number; no flash when a jump lands on loaded film.
- The hover-preview video never competes with playback: it does not start while the film waits for data and is released 4 s after the mouse leaves (cached frames stay).
- Loader smaller and faster.

## 0.4.3
- A plain file's loaded data is no longer thrown away on a stall: the watchdog only re-requests a dead request (`video.error`), and then opens at the same time with `#t=` (no flash of the beginning). Quality changes use the same.
- The loader no longer prints «Reconnecting… (try n)».

## 0.4.2
- Hover preview: black with a spinner while the frame for a new time loads; never the previous scene. Loaded frames stay cached by position.

## 0.4.1
- The speed pill goes away when the ring completes.

## 0.4.0
- Loader: a ring in the middle that fills 0–100, the load speed («1.8×»), «Reconnecting… (try n)»; the thumb on the bar spins while waiting.
- Settings menu (gear): quality, speed, and rows from other plugins (`menuRow`, slot `menu`).
- Motion: side waves and running chevrons for seeks, bigger volume card, icon pop on every swap, springy menu.

## 0.3.1
- The spinner and badge styles of 0.3.0 were missing from the stylesheet.

## 0.3.0
- Outages: long retries in hls.js/dash.js, network errors are waited out (no fatal stop), a watchdog restarts loading from the playhead with backoff, `online` retries at once, a dropped plain-file request is re-requested at the same time. Loaded parts stay.
- The load percent shows after every stall (not only open and seek), with a spinner and «reconnecting…».
- `prefetch` option: seconds or percent of the film kept loaded ahead (HLS and DASH).

## 0.2.0
- Controls redesigned: SVG icons, one floating bottom bar (seek row + buttons, fullscreen included), glass title strip, playhead thumb, volume slider, fade-out when idle (`autohide`).
- Arrow keys: ±5 s, Shift ±30 s, Up/Down volume ±5 %, mouse wheel volume; animated popups (`osd` plugin, `player.osd()`).
- Buffered bar: gaps under 0.5 s drawn as one (`gapTolerance`); `keepBuffered` keeps downloaded parts (hls.js no back-buffer trim, dash.js bufferToKeep).
- Slot `seek` added; host buttons now go to `controls` (order 60+), not `top`.

## 0.1.1
- Title stays first in the top bar.

## 0.1.0
- Core `createPlayer`, sources file / HLS / DASH (hls.js and dash.js lazy optional peers).
- Plugin and slot system; built-ins: playpause, seekbar, time, loadpercent, quality, pip, fullscreen, keys, status.
- Seek bar: buffered ranges, hover/drag preview with h:mm:ss and a picture (cached, lowest-quality second video).
- Load percent after open and every seek.
- React wrapper `vidplayer/react`, IIFE bundle for WebViews.
