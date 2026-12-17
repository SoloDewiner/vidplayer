import { aheadSeconds, attachEngine, FragCache, kindOf } from './engine.js';
import { mergeRanges, readRanges } from './math.js';
/** Built-in and third-party plugins by name; `createPlayer` applies the registered ones. */
const registry = new Map();
const order = [];
/** Add a plugin to the library (call before `createPlayer`; later registration wins by name). */
export function registerPlugin(p) {
    if (!registry.has(p.name))
        order.push(p.name);
    registry.set(p.name, p);
}
const KIND_WORD = { hls: 'HLS stream', dash: 'DASH stream', file: 'file' };
/**
 * The picture is held while the sound plays (owner 2026-11-20, plan 179): the film is playing, the
 * playhead has moved on 0.3 s past the last frame that reached the screen, and no new frame has
 * been shown for 0.7 s. `shownAt` is 0 when the browser cannot report shown frames, and a hidden
 * page shows none by design — neither is a freeze.
 */
export function pictureHeld(s) {
    if (!s.shownAt || !s.visible || s.paused || s.seeking || s.ended)
        return false;
    if (s.now - s.shownAt < 700 || s.t - s.shownT < 0.3)
        return false;
    // Where the decoder can be asked: the picture is held only if it kept producing frames while
    // none reached the screen. A decoder that stopped too is a different failure.
    // A starved stream makes no frames either: nudging it only restarts its download (099, HLS at
    // 16 KB/s: every nudge was a seek, and the piece never finished).
    if (s.decodedAt !== undefined && s.now - s.decodedAt > 1000)
        return false;
    if (s.decoded !== undefined && s.shownDecoded !== undefined)
        return s.decoded - s.shownDecoded >= 3;
    return true;
}
export class Player {
    options;
    el;
    video;
    slots;
    /** Key → action. Plugins add and remove their own; the `keys` plugin listens. */
    keymap = new Map();
    /** Shortcut label per key name, filled by the plugin that owns the key; the help panel lists it. */
    shortcuts = new Map();
    levels = [];
    level = -1;
    /** True for HLS/DASH, where "Auto" is a choice; false for a plain file. */
    adaptive = false;
    error;
    loading = false;
    /** The last finite length the film reported. */
    knownDuration = 0;
    /** The film's length: its own, else the last one it reported (0 if never known). */
    length() {
        return Number.isFinite(this.video.duration) ? this.video.duration : this.knownDuration;
    }
    /** Playing wants data it has not got (a stall at the edge of what is loaded). */
    waiting = false;
    /** The film is "playing" over data it already holds, yet the playhead has not moved for seconds. */
    frozen = false;
    /** The loader holds the film (element paused) while the window ahead fills; to the viewer it is still PLAYING, only stalled (owner 2026-11-16, plan 168). */
    holding = false;
    /** Recovery attempts since data last arrived; 0 = all well. */
    recovering = 0;
    source;
    engine;
    /** Downloaded HLS pieces, shared with the hover preview. */
    frags;
    undo = [];
    handlers = new Map();
    destroyed = false;
    lastEnd = 0;
    lastGain = Date.now();
    /** When loading last grew at the PLAYHEAD; loading somewhere else does not count (plan 148). */
    headGain = Date.now();
    headEnd = -1;
    lastT = 0;
    moveT = -1;
    moveAt = Date.now();
    freezeTries = 0;
    freezeNext = 0;
    /** Frames the compositor has actually shown, and where the film stood at the last one. */
    shown = 0;
    shownAt = 0;
    shownT = 0;
    /** Frames the decoder had made when the last frame reached the screen. */
    shownDecoded = 0;
    /** The decoder's frame count and when it last grew: a starved stream makes none either. */
    decoded = 0;
    decodedAt = 0;
    heldTries = 0;
    heldNext = 0;
    nextAt = 0;
    watchdog;
    offWindow;
    constructor(host, source, options = {}) {
        this.options = options;
        this.source = source;
        this.frags = new FragCache((options.bufferMaxMB ?? 200) * 1e6);
        this.frags.onChange = () => {
            this.video.dataset.cachedKeys = [...this.frags.map.keys()]
                .map((k) => k.split('/').pop())
                .join(',');
        };
        this.el = document.createElement('div');
        this.el.className = 'vp';
        this.el.tabIndex = -1;
        this.video = document.createElement('video');
        this.video.className = 'vp-video';
        this.video.playsInline = true;
        this.video.autoplay = options.autoplay ?? true;
        if (source.poster)
            this.video.poster = source.poster;
        this.tid(this.video, 'video');
        const top = this.div('vp-top');
        const title = this.div('vp-title');
        title.dataset.order = '0';
        title.textContent = options.title ?? '';
        title.title = options.title ?? '';
        top.append(title);
        const stage = this.div('vp-stage');
        const overlay = this.div('vp-overlay');
        stage.append(this.video, overlay);
        const bottom = this.div('vp-bottom');
        const seek = this.div('vp-seekrow');
        const controls = this.div('vp-controls');
        const spacer = this.div('vp-spacer');
        spacer.dataset.order = '50';
        controls.append(spacer);
        bottom.append(seek, controls);
        const menu = this.div('vp-menu');
        menu.hidden = true;
        this.slots = { top, seek, controls, overlay, menu };
        this.el.append(stage, top, bottom, menu);
        host.append(this.el);
        // The length is remembered: a source that is re-opened reports none until its header is back,
        // and the bar must not forget where everything was (plan 165).
        this.video.addEventListener('durationchange', () => {
            if (Number.isFinite(this.video.duration) && this.video.duration > 0)
                this.knownDuration = this.video.duration;
        });
        this.video.addEventListener('loadedmetadata', () => this.setLoading(false));
        this.video.addEventListener('canplay', () => this.setLoading(false));
        this.video.addEventListener('error', () => {
            this.setLoading(false);
            const e = this.video.error;
            // A dropped connection is not the end: keep asking until it is back (plan 137).
            if (e?.code === 2 || (!navigator.onLine && e?.code === 4))
                return this.trouble();
            // hls.js/dash.js report their own reason first; this is the last word.
            this.fail(`This video would not play here${e?.message ? `: ${e.message}` : e?.code ? ` (media error ${e.code})` : ''}.`, false);
        });
        for (const ev of ['waiting', 'stalled'])
            this.video.addEventListener(ev, () => this.setWaiting(true));
        for (const ev of ['playing', 'canplay', 'seeked'])
            this.video.addEventListener(ev, () => this.video.readyState >= 3 && this.setWaiting(false));
        const online = () => this.kick(true);
        window.addEventListener('online', online);
        // Closing the window (Cmd+W): stop at once. Without this the watchdog saw a "stall" while the
        // page went away and re-opened the last seconds, so the sound looped before the window closed.
        const closing = () => {
            this.destroyed = true;
            clearInterval(this.watchdog);
            this.video.pause();
            this.video.muted = true;
        };
        window.addEventListener('pagehide', closing);
        window.addEventListener('beforeunload', closing);
        this.offWindow = () => {
            window.removeEventListener('online', online);
            window.removeEventListener('pagehide', closing);
            window.removeEventListener('beforeunload', closing);
        };
        this.watchdog = setInterval(() => this.watch(), 1000);
        this.watchShown();
        const extra = options.use ?? [];
        for (const p of [...order.map((n) => registry.get(n)), ...extra]) {
            const cfg = options.plugins?.[p.name];
            if (cfg === false)
                continue;
            const stop = p.setup(this, (cfg ?? {}));
            if (stop)
                this.undo.push(stop);
        }
        void this.load();
    }
    /**
     * Count the frames the COMPOSITOR shows, not the ones the decoder makes (owner 2026-11-20, plan
     * 179). `getVideoPlaybackQuality().totalVideoFrames` counts decoded frames, so a picture held
     * over a working decoder reads healthy there — which is why three rounds of fixes and two logs
     * could not see the freeze he kept reporting. `requestVideoFrameCallback` fires once per frame
     * that reaches the screen, so a stretch with no callback while the film plays is the freeze.
     */
    watchShown() {
        const v = this.video;
        if (!v.requestVideoFrameCallback)
            return;
        const seen = (_now, meta) => {
            if (this.destroyed)
                return;
            this.shown = meta?.presentedFrames ?? this.shown + 1;
            this.shownAt = Date.now();
            this.shownT = v.currentTime;
            this.shownDecoded = v.getVideoPlaybackQuality?.().totalVideoFrames ?? 0;
            v.dataset.presented = String(this.shown);
            if (this.heldTries) {
                this.heldTries = 0;
                this.setFrozen(false);
            }
            v.requestVideoFrameCallback?.(seen);
        };
        v.requestVideoFrameCallback(seen);
    }
    /** `data-testid="<prefix>-<name>"` when the host asked for test ids. */
    tid(el, name) {
        if (this.options.testId)
            el.dataset.testid = `${this.options.testId}-${name}`;
    }
    /** Put a control in a slot; lower `order` sits first. Returns a remover. */
    add(slot, el, order = 50) {
        el.dataset.order = String(order);
        const host = this.slots[slot];
        const next = [...host.children].find((c) => Number(c.dataset.order ?? 50) > order);
        host.insertBefore(el, next ?? null);
        return () => el.remove();
    }
    on(event, cb) {
        const set = this.handlers.get(event) ?? new Set();
        set.add(cb);
        this.handlers.set(event, set);
        return () => set.delete(cb);
    }
    emit(event, ...args) {
        for (const h of this.handlers.get(event) ?? [])
            h(...args);
    }
    /** Flash a popup over the picture (seek, volume, play…); the `osd` plugin draws it. */
    osd(o) {
        this.emit('osd', o);
    }
    setFrozen(on) {
        if (this.frozen === on)
            return;
        this.frozen = on;
        this.emit('frozen', on);
    }
    setWaiting(on) {
        if (this.waiting === on)
            return;
        this.waiting = on;
        this.emit('waiting', on);
    }
    /** The link is trouble: wait for the watchdog (or the browser's online event) to push on. */
    trouble() {
        this.lastGain = Math.min(this.lastGain, Date.now() - 5000);
        this.setWaiting(true);
        this.emit('recovering', Math.max(1, this.recovering));
    }
    /** The piece being downloaded now and its byte progress (HLS only), else null. */
    inflight() {
        return this.engine?.inflight?.() ?? null;
    }
    /** The level index the main engine plays (HLS), -1 if unknown. */
    levelIndex() {
        return this.engine?.levelIndex?.() ?? -1;
    }
    /** Bytes the engine has downloaded (HLS), else 0. */
    bytes() {
        return this.engine?.bytes?.() ?? 0;
    }
    /** Ask the engine to load again from the playhead. */
    kick(now = false) {
        if (this.destroyed || !this.engine)
            return;
        if (now)
            this.nextAt = 0;
        this.recovering++;
        this.engine.kick();
        this.emit('recovering', this.recovering);
    }
    /**
     * Every second: if the loaded part has not grown for a while and the playhead is short of data
     * (or paused with little ahead), push loading on again, with a growing pause between tries.
     * Data arriving ends it. Loaded parts are never dropped for this (plan 137).
     */
    watch() {
        const v = this.video;
        if (this.destroyed || !this.engine || this.loading)
            return;
        const ranges = mergeRanges(readRanges(v.buffered), 0.5);
        const end = ranges.reduce((s, r) => s + (r.end - r.start), 0);
        const now = Date.now();
        if (end > this.lastEnd + 0.01) {
            this.lastGain = now;
            if (this.recovering) {
                this.recovering = 0;
                this.emit('recovering', 0);
            }
        }
        this.lastEnd = end;
        const d = v.duration;
        const t = v.currentTime;
        const range = ranges.find((r) => r.start <= t + 0.25 && r.end > t);
        const ahead = range ? range.end - t : 0;
        // Owner 2026-11-17 (plans 172/173): the blue is only honest while the stretch under the
        // playhead stays whole. About to reach its end with a later part beyond a hole: ask for the
        // hole itself, because the browser never fills one on its own once it thinks it has enough.
        if (!v.paused && !v.seeking && ahead > 0 && ahead < 2 && this.engine.fillHole?.()) {
            // The bar and the log see that a hole was asked for: the film was about to meet data the
            // browser never fetches on its own (owner 2026-11-17).
            const n = Number(v.dataset.holefills ?? 0) + 1;
            v.dataset.holefills = String(n);
            this.emit('holefill', Math.round(t * 10) / 10);
        }
        if (Math.abs(t - this.lastT) > 1.5 || (range && range.end > this.headEnd + 0.01))
            this.headGain = now;
        this.lastT = t;
        this.headEnd = range ? range.end : -1;
        // Owner 2026-11-16 (plan 167): two loaded pieces with a seam under 0.5 s between them are one
        // stretch for the bar, but the browser cannot play across the seam: the film stops at its edge
        // with data right after it. Step over the seam to the start of the next piece.
        if (!v.paused && !v.seeking && !v.ended && now - this.moveAt >= 700) {
            const raw = readRanges(v.buffered);
            const here = raw.find((r) => r.start <= t + 0.25 && r.end > t - 0.01);
            const next = raw.find((r) => r.start > t && r.start - t < 1.5 && r !== here);
            if (next && (!here || here.end - t < 0.3)) {
                v.currentTime = next.start + 0.05;
                this.moveAt = now;
                return;
            }
        }
        // Owner 2026-11-20 (plan 179): the sound plays on while the PICTURE holds. The playhead keeps
        // moving, so neither this watchdog nor the loader's `waiting` can see it: the element reads
        // readyState 4, the buffer is loaded ahead, and `totalVideoFrames` keeps climbing because the
        // decoder still produces frames. What stops is the presentation. One sure cure is to move the
        // playhead: the pipeline re-primes and renders the frame at the new place.
        const decoded = v.getVideoPlaybackQuality?.().totalVideoFrames ?? 0;
        if (decoded > this.decoded) {
            this.decoded = decoded;
            this.decodedAt = now;
        }
        if (pictureHeld({
            now,
            shownAt: this.shownAt,
            shownT: this.shownT,
            t,
            paused: v.paused,
            seeking: v.seeking,
            ended: v.ended,
            visible: document.visibilityState === 'visible',
            // The decoder must still be making frames. A held picture over a WORKING decoder is the
            // defect; when decoding stops too the film is simply starved, and the rules below own that
            // (under a loaded test machine `requestVideoFrameCallback` alone fires too late).
            decoded,
            shownDecoded: this.shownDecoded,
            decodedAt: this.decodedAt,
        }) &&
            now >= this.heldNext) {
            // A window the system stops compositing (hidden behind another app, screen asleep) shows no
            // frames either, and must not be nudged for ever: three tries, then wait for frames to come
            // back. `watchShown` clears the count as soon as one does.
            if (this.heldTries >= 3) {
                this.setFrozen(true);
                return;
            }
            this.heldNext = now + 2000;
            const n = ++this.heldTries;
            v.dataset.held = String(Number(v.dataset.held ?? 0) + 1);
            this.emit('held', Math.round(t * 10) / 10);
            this.setFrozen(true);
            // The nudge is the cure; a source that has held three times in a row is opened again as well.
            if (n > 2)
                this.engine?.reopen?.();
            v.currentTime = t + 0.05;
            void v.play().catch(() => { });
            return;
        }
        // Owner 2026-11-13: the bar says "loaded here", the film is stopped on it, the middle shows no
        // wait and nothing is downloading: every other rule looks only at the edge of loaded data.
        // Playing, not seeking, over data, with the playhead still for 3 s = frozen: say so (the
        // loader shows), nudge the playhead, then open the source again at the playhead.
        if (Math.abs(t - this.moveT) > 0.01 || v.paused || v.seeking || v.ended) {
            this.moveT = t;
            this.moveAt = now;
            this.freezeTries = 0;
            this.setFrozen(false);
        }
        else if (range && ahead > 0.25 && now - this.moveAt >= 3000) {
            this.setFrozen(true);
            if (now >= this.freezeNext) {
                this.freezeNext = now + 3000;
                if (++this.freezeTries > 1)
                    this.engine.reopen?.();
                else
                    v.currentTime = t;
                void v.play().catch(() => { });
            }
            return;
        }
        const stuckHere = !range && now - this.headGain >= 5000;
        const complete = Number.isFinite(d) && ranges.some((r) => r.end >= d - 0.5 && r.start <= 0.5);
        const want = Math.min(aheadSeconds(this.options.prefetch, d), 20) - 1;
        if (complete || v.ended || ahead >= want || now < this.nextAt)
            return;
        // A later loaded part (kept from before) can make the browser stop extending the one under the
        // playhead, so the film plays into a hole while a far block keeps growing (plan 149, his log
        // 2026-11-12: «[224-330 340-534]», playhead 313, no growth). Seeking to the playhead's own
        // time, once it is within 3 s of the end of its part, makes the browser look for the first missing
        // bytes after it; nothing is dropped and the picture does not move.
        // Owner 2026-11-16 (plan 168): the same when NOTHING is loaded under the playhead (a jump
        // that landed short of data while an island sits ahead): ask for the playhead's own place again.
        const edge = range ? range.end : t;
        if ((!range || ahead < Math.min(want, 30)) &&
            now - this.headGain >= 2500 &&
            ranges.some((r) => r.start > edge + 0.25 && r.start < edge + 600)) {
            this.nextAt = now + 4000;
            this.headGain = now;
            v.currentTime = t;
            this.emit('recovering', ++this.recovering);
            return;
        }
        if (!stuckHere && now - this.lastGain < 6000)
            return;
        this.nextAt = now + Math.min(1000 * 2 ** this.recovering, 15_000);
        this.kick();
    }
    setLoading(on) {
        if (this.loading === on)
            return;
        this.loading = on;
        this.emit('loading', on);
    }
    fail(message, force = true) {
        if (this.error && !force)
            return;
        this.error = message;
        this.emit('error', message);
    }
    async load(source = this.source) {
        this.source = source;
        this.engine?.destroy();
        this.engine = undefined;
        this.levels = [];
        this.error = undefined;
        this.emit('error', undefined);
        this.setLoading(true);
        this.emit('source', source, KIND_WORD[kindOf(source)]);
        try {
            const engine = await attachEngine(this.video, source, {
                withCredentials: this.options.withCredentials,
                keepBuffered: this.options.keepBuffered,
                prefetch: this.options.prefetch,
                plain: this.options.plain,
                onTrouble: () => this.trouble(),
                bufferMaxMB: this.options.bufferMaxMB,
                hls: this.options.hls,
                dash: this.options.dash,
                onLevels: (levels, adaptive, current) => {
                    this.levels = levels;
                    this.adaptive = adaptive;
                    this.level = current;
                    this.emit('levels', levels);
                },
                onError: (m) => this.fail(m),
                fragCache: this.options.keepBuffered === false ? undefined : { cache: this.frags, write: true },
                onTiming: (what, ms) => {
                    this.video.dataset[what === 'first-byte' ? 'firstByteMs' : 'firstRequestMs'] = String(Math.round(ms));
                    this.emit('timing', what, ms);
                },
            });
            if (this.destroyed)
                engine.destroy();
            else
                this.engine = engine;
        }
        catch (e) {
            this.setLoading(false);
            this.fail(String(e).replace(/^Error: /, ''));
        }
    }
    setLevel(i) {
        this.level = i;
        this.engine?.setLevel(i);
        this.emit('level', i);
    }
    destroy() {
        this.destroyed = true;
        clearInterval(this.watchdog);
        this.offWindow?.();
        for (const u of this.undo.splice(0))
            u();
        this.engine?.destroy();
        this.el.remove();
    }
    div(cls) {
        const d = document.createElement('div');
        d.className = cls;
        return d;
    }
}
export function createPlayer(host, source, options = {}) {
    return new Player(host, source, options);
}
