import { readRanges } from './math.js';
/** How much film one window holds (owner's rule, plan 174). */
export const PIECE_SECONDS = 5;
const typeAt = (u8, p) => String.fromCharCode(u8[p + 4] ?? 0, u8[p + 5] ?? 0, u8[p + 6] ?? 0, u8[p + 7] ?? 0);
const headerOf = (u8, p) => new DataView(u8.buffer, u8.byteOffset).getUint32(p) === 1 ? 16 : 8;
/** The top-level boxes of an ISO BMFF buffer, in order. */
export function boxes(u8) {
    const out = [];
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let p = 0;
    while (p + 8 <= u8.length) {
        let size = dv.getUint32(p);
        const type = typeAt(u8, p);
        if (size === 1) {
            if (p + 16 > u8.length)
                break;
            size = Number(dv.getBigUint64(p + 8));
        }
        else if (size === 0)
            size = u8.length - p;
        if (size < 8 || p + size > u8.length)
            break;
        out.push({ type, at: p, size });
        p += size;
    }
    return out;
}
const KEEP_INIT = new Set(['ftyp', 'moov']);
/** The children of a container box, between `from` and `to`. */
function children(u8, from, to) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const out = [];
    let p = from;
    while (p + 8 <= to) {
        let size = dv.getUint32(p);
        if (size === 1)
            size = Number(dv.getBigUint64(p + 8));
        else if (size === 0)
            size = to - p;
        if (size < 8 || p + size > to)
            break;
        out.push({ type: typeAt(u8, p), head: p + headerOf(u8, p), end: p + size });
        p += size;
    }
    return out;
}
/**
 * Track id → timescale, read from the init segment (moov → trak → tkhd/mdhd). A fragment's `tfdt`
 * counts in its TRACK's timescale, not the film's, so every fragment is shifted by its own.
 */
export function trackTimescales(init) {
    const out = new Map();
    const dv = new DataView(init.buffer, init.byteOffset, init.byteLength);
    let track = 0;
    const walk = (from, to) => {
        for (const box of children(init, from, to)) {
            const version = init[box.head] ?? 0;
            if (box.type === 'trak') {
                track = 0;
                walk(box.head, box.end);
            }
            else if (box.type === 'tkhd') {
                track = dv.getUint32(box.head + (version === 1 ? 20 : 12));
            }
            else if (box.type === 'mdhd') {
                const timescale = dv.getUint32(box.head + (version === 1 ? 20 : 12));
                if (track && timescale)
                    out.set(track, timescale);
            }
            else if (box.type === 'mdia' || box.type === 'minf' || box.type === 'moov') {
                walk(box.head, box.end);
            }
        }
    };
    for (const top of boxes(init))
        if (top.type === 'moov')
            walk(top.at + headerOf(init, top.at), top.at + top.size);
    return out;
}
/**
 * Shifts every fragment's decode time by `seconds`, so a window trimmed to start at that place in
 * the film lands on the film's own timeline instead of on 0.
 */
export function shiftFragment(moof, seconds, scales) {
    const u8 = moof.slice();
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    for (const top of boxes(u8)) {
        if (top.type !== 'moof')
            continue;
        for (const traf of children(u8, top.at + headerOf(u8, top.at), top.at + top.size)) {
            if (traf.type !== 'traf')
                continue;
            let track = 0;
            let tfdt;
            for (const inner of children(u8, traf.head, traf.end)) {
                if (inner.type === 'tfhd')
                    track = dv.getUint32(inner.head + 4);
                if (inner.type === 'tfdt')
                    tfdt = inner;
            }
            const scale = scales.get(track);
            if (!tfdt || !scale)
                continue;
            const version = u8[tfdt.head] ?? 0;
            const at = tfdt.head + 4;
            const add = Math.round(seconds * scale);
            if (version === 1)
                dv.setBigUint64(at, dv.getBigUint64(at) + BigInt(add));
            else
                dv.setUint32(at, dv.getUint32(at) + add);
        }
    }
    return u8;
}
/**
 * The earliest decode time in a fragment, in seconds on the film's own timeline (it must be read
 * after `shiftFragment`, so every track's own timescale is already applied).
 */
export function fragmentStart(moof, scales) {
    const dv = new DataView(moof.buffer, moof.byteOffset, moof.byteLength);
    let best = Number.POSITIVE_INFINITY;
    for (const top of boxes(moof)) {
        if (top.type !== 'moof')
            continue;
        for (const traf of children(moof, top.at + headerOf(moof, top.at), top.at + top.size)) {
            if (traf.type !== 'traf')
                continue;
            let track = 0;
            let tfdt;
            for (const inner of children(moof, traf.head, traf.end)) {
                if (inner.type === 'tfhd')
                    track = dv.getUint32(inner.head + 4);
                if (inner.type === 'tfdt')
                    tfdt = inner;
            }
            const scale = scales.get(track);
            if (!tfdt || !scale)
                continue;
            const at = tfdt.head + 4;
            const t = (moof[tfdt.head] ?? 0) === 1 ? Number(dv.getBigUint64(at)) : dv.getUint32(at);
            best = Math.min(best, t / scale);
        }
    }
    return Number.isFinite(best) ? best : null;
}
/** Collects a box stream; emits the file header once, then whole moof+mdat pairs. */
export class BoxSplitter {
    onInit = () => { };
    onMedia = () => { };
    pending = new Uint8Array(0);
    moof = null;
    push(chunk) {
        const joined = new Uint8Array(this.pending.length + chunk.length);
        joined.set(this.pending, 0);
        joined.set(chunk, this.pending.length);
        this.pending = joined;
        for (;;) {
            const first = boxes(this.pending)[0];
            if (!first || first.at + first.size > this.pending.length)
                return;
            const bytes = this.pending.slice(0, first.size);
            this.pending = this.pending.slice(first.size);
            if (KEEP_INIT.has(first.type))
                this.onInit(bytes);
            else if (first.type === 'moof')
                this.moof = bytes;
            else if (first.type === 'mdat' && this.moof) {
                const pair = new Uint8Array(this.moof.length + bytes.length);
                pair.set(this.moof, 0);
                pair.set(bytes, this.moof.length);
                this.moof = null;
                this.onMedia(pair);
            }
        }
    }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** A request that has not moved a byte for this long is treated as dead (owner 2026-11-24, plan 180). */
export const STALL_MS = 15_000;
/**
 * `fetch` for the film's own reads: every request is aborted after `stallMs` without a byte, so a
 * socket that died with the link throws instead of parking for ever.
 *
 * That throw is the whole point. Mediabunny retries a failed read on its own and never gives up
 * (it only stops for a suspected CORS error), but a request that hangs never fails, so it was never
 * retried: his log showed one window parked for eight minutes while the watchdog's kicks did
 * nothing (plan 180). The timer restarts on every chunk, so a slow-but-alive link is left alone.
 */
export function stallingFetch(stallMs = STALL_MS) {
    return (input, init) => {
        const ctl = new AbortController();
        let timer;
        const arm = () => {
            clearTimeout(timer);
            timer = setTimeout(() => ctl.abort(new DOMException(`no bytes for ${stallMs} ms`, 'TimeoutError')), stallMs);
        };
        const done = () => {
            clearTimeout(timer);
            timer = undefined;
        };
        arm();
        return fetch(input, { ...init, signal: ctl.signal }).then((res) => {
            if (!res.body) {
                done();
                return res;
            }
            const reader = res.body.getReader();
            const body = new ReadableStream({
                async pull(c) {
                    try {
                        const { value, done: end } = await reader.read();
                        if (end) {
                            done();
                            c.close();
                            return;
                        }
                        arm();
                        c.enqueue(value);
                    }
                    catch (e) {
                        done();
                        c.error(e);
                    }
                },
                cancel(reason) {
                    done();
                    return reader.cancel(reason);
                },
            });
            // A wrapped body is a new Response: keep the two fields the reader looks at.
            const out = new Response(body, {
                status: res.status,
                statusText: res.statusText,
                headers: res.headers,
            });
            Object.defineProperty(out, 'url', { value: res.url });
            Object.defineProperty(out, 'redirected', { value: res.redirected });
            return out;
        }, (e) => {
            done();
            throw e;
        });
    };
}
/**
 * The plain-file engine over MSE. Resolves to null when the film cannot be owned (no MediaSource,
 * a codec the browser refuses, a file that is not ISO BMFF): the caller then plays it the
 * browser's way.
 */
export async function attachPlain(video, source, o) {
    const tell = (key, value) => {
        video.dataset[key] = String(value);
    };
    const mb = await import('mediabunny').catch(() => null);
    if (!mb || typeof MediaSource === 'undefined') {
        tell('plainWhy', 'no mediabunny or MediaSource');
        return null;
    }
    const { ALL_FORMATS, EncodedAudioPacketSource, EncodedPacketSink, EncodedVideoPacketSource, Input, Mp4OutputFormat, Output, StreamTarget, UrlSource, } = mb;
    const qualities = source.qualities ?? [];
    let level = Math.max(0, qualities.findIndex((q) => q.id === source.start));
    const urlAt = (i) => qualities[i]?.url ?? source.url;
    let disposed = false;
    let input = null;
    let ms = null;
    let sb = null;
    let srcUrl = '';
    let gen = 0;
    let running = false;
    let inited = false;
    let chain = Promise.resolve();
    let piece = null;
    let current = null;
    let bytesIn = 0;
    let wake = null;
    const closeInput = () => {
        if (input)
            input.dispose();
        input = null;
    };
    const signal = () => {
        wake?.();
        wake = null;
    };
    const ranges = () => readRanges(video.buffered);
    const aheadNow = () => {
        const t = video.currentTime;
        const r = ranges().find((x) => x.start <= t + 0.25 && x.end > t);
        return r ? r.end - t : 0;
    };
    const wantAhead = () => {
        const p = o.prefetch;
        const d = Number.isFinite(video.duration) ? video.duration : 0;
        if (p?.unlimited)
            return 120;
        if (p?.percent && d > 0)
            return Math.max(1, (p.percent / 100) * d);
        return Math.max(1, p?.seconds ?? 60);
    };
    const waitUpdate = () => new Promise((r) => {
        if (!sb)
            return r();
        const once = () => {
            sb?.removeEventListener('updateend', once);
            sb?.removeEventListener('error', once);
            r();
        };
        sb.addEventListener('updateend', once, { once: true });
        // A refused append (a full buffer) fires `error`, not `updateend`: without this the wait
        // would never end and every later append would queue behind it (plan 184).
        sb.addEventListener('error', once, { once: true });
    });
    /** One append at a time; a full buffer drops what is far behind the playhead and retries. */
    const append = (u8) => {
        // The buffer this append belongs to: a quality change opens a new one and the old is dropped.
        const target = sb;
        chain = chain.then(async () => {
            for (let attempt = 0;; attempt++) {
                if (disposed || !sb || sb !== target || !ms || ms.readyState === 'closed')
                    return;
                if (sb.updating)
                    await waitUpdate();
                try {
                    sb.appendBuffer(u8);
                    await waitUpdate();
                    return;
                }
                catch (e) {
                    tell('plainError', String(e).slice(0, 200));
                    const t = video.currentTime;
                    if (attempt > 0 || t < 2)
                        throw e;
                    sb.remove(0, Math.max(0, t - 60));
                    await waitUpdate();
                }
            }
        });
        return chain;
    };
    /**
     * Drop a stretch the buffer holds from `from` to `to`, queued with the appends so it lands before
     * the window that replaces it. Only ever used to take back the tail of a window that stopped
     * inside a GOP (plan 184): appending that GOP again on top of film Chrome already holds makes it
     * drop the buffer and wait for a keyframe behind the playhead (plan 177).
     */
    const trim = (from, to) => {
        const target = sb;
        chain = chain.then(async () => {
            if (disposed || !sb || sb !== target || !ms || ms.readyState === 'closed')
                return;
            if (sb.updating)
                await waitUpdate();
            try {
                sb.remove(from, to);
                tell('plainTrims', Number(video.dataset.plainTrims ?? 0) + 1);
                await waitUpdate();
            }
            catch { }
        });
        return chain;
    };
    /**
     * Fill the film between two keyframes with the film's own packets.
     *
     * Two defects came from the `Conversion` path (owner 2026-11-19/20, plans 177/178). It trimmed the
     * window at a keyframe boundary, so a continued window always began at the keyframe BEFORE the
     * held end and handed Chrome a whole GOP of film it already held — Chrome drops its buffer there
     * and decodes again from a keyframe behind the playhead: the sound plays on and the picture waits.
     * And a window trimmed mid-GOP had its video expanded back to that keyframe while its audio began
     * at the trim, which the muxer normalises per track, so the picture landed `keyframe distance`
     * LATE against the sound — the out-of-step sound he saw after a few seeks.
     *
     * So a window is now exactly one stretch between two keyframes: it starts at the keyframe at or
     * before the held end, never hands Chrome film it already holds twice (the partial GOP a stopped
     * window left behind is taken back first, plan 184), and every packet keeps its own film
     * timestamp, so the two tracks cannot drift apart. Windows tile, so the buffer is one contiguous
     * stretch and a seek only ever starts a window at a keyframe.
     */
    const runPiece = async (t, span, held) => {
        if (!input)
            return;
        const myGen = gen;
        const vTrack = await input.getPrimaryVideoTrack();
        if (!vTrack)
            return;
        const vSink = new EncodedPacketSink(vTrack);
        const aTrack = await input.getPrimaryAudioTrack().catch(() => null);
        const aSink = aTrack ? new EncodedPacketSink(aTrack) : null;
        // The keyframe at or before `at`; and the first keyframe at or after it. `meta` reads only its
        // TIMESTAMP: `getKeyPacket`/`getNextKeyPacket` otherwise download the packet's own bytes, and
        // the window's far keyframe can be a whole look-ahead away (owner 2026-12-02, plan 183: his log
        // shows the bar staying empty 9 s after a seek while that useless read ran, then the film
        // landing in one lump).
        //
        // A lookup that fails returns null instead of the film's FIRST keyframe: that fallback put a
        // window back at 0:00 whenever one read of the far keyframe hiccuped (plan 184).
        const keyAt = async (at, after, meta = false) => {
            const opt = meta ? { metadataOnly: true } : undefined;
            const k = await vSink.getKeyPacket(Math.max(0, at), opt).catch(() => null);
            if (!k)
                return at <= 0 ? await vSink.getFirstKeyPacket(opt).catch(() => null) : null;
            if (!after) {
                // A keyframe sitting exactly at `at` can map one tick BELOW its own timestamp, so
                // `getKeyPacket` answers with the one before it. Take that one when it is a frame away: a
                // window that continues from a boundary must start ON it, not on the GOP before it (which
                // would re-append held film, plan 184).
                //
                // The peek is metadata-only and so is the fetch until it qualifies: asking for the keyframe
                // after a seek target with its bytes would download a whole GOP the window never plays
                // (player-183 red on main).
                const peek = await vSink.getNextKeyPacket(k, { metadataOnly: true }).catch(() => null);
                if (peek && peek.timestamp <= at + 0.05) {
                    // Past the boundary by a hair, so its own bytes are fetched: this is the packet the pump
                    // starts from, not an extra read.
                    const real = await vSink.getKeyPacket(peek.timestamp + 0.001).catch(() => null);
                    if (real && Math.abs(real.timestamp - peek.timestamp) < 0.02)
                        return real;
                }
                return k;
            }
            // A hair of tolerance in this direction too: a keyframe exactly at `at` must not be skipped.
            if (k.timestamp >= at - 0.02)
                return k;
            return await vSink.getNextKeyPacket(k, opt).catch(() => null);
        };
        const pieceAt = performance.now();
        const total = Number.isFinite(video.duration) ? video.duration : t + span;
        // A window always starts on a keyframe: a fresh one at the keyframe at or before the place
        // asked for, a continued one at the keyframe at or before the held end.
        //
        // It used to continue at the keyframe AT OR AFTER the held end. When a window stopped inside a
        // GOP (the film was cancelled mid-window, or its last fragment ended short), that started the
        // next window one whole GOP later: the film between the two places was never fetched again, the
        // bar showed a hole with a stretch beyond it, and the loop asked for that same far window over
        // and over (his log: 5.2 s missing, 334 windows in 5 s, plan 184). The partial GOP is taken
        // back and appended again instead.
        const startKey = await keyAt(t, false);
        if (!startKey)
            return;
        const start = Math.max(0, startKey.timestamp);
        const heal = held && t - start > 0.05;
        let nextKey = null;
        if (heal) {
            nextKey = await keyAt(t, true, true);
            if (!nextKey)
                return;
            // Only when the film really continues there: the last packet before that keyframe has to
            // reach the held end (a frame that starts 40 ms earlier still covers it). A film whose own
            // timeline jumps has nothing to heal, and taking its tail back would only make it flicker.
            const last = await vSink
                .getPacket(nextKey.timestamp - 0.02, { metadataOnly: true })
                .catch(() => null);
            if (!last || last.timestamp + (last.duration ?? 0) < t - 0.02)
                return;
        }
        // A window always reaches PIECE_SECONDS past the held end, so the loop cannot ask again and
        // again for a stretch that adds nothing (owner 2026-11-19, plan 177) — and it ends on the next
        // keyframe, so the window after it can start exactly where this one stops. A healed tail is
        // exactly the rest of its GOP: stopping at the next keyframe keeps film already held further
        // on from being handed over a second time.
        const wanted = heal ? t : Math.max(start + span, t + PIECE_SECONDS);
        const endKey = heal ? nextKey : await keyAt(wanted, true, true);
        // Where the piece started and how long its opening reads took: the bar is empty until the pump
        // appends its first fragment, so this is the number that names a dead stretch (plan 183).
        tell('plainLook', Math.round(performance.now() - pieceAt));
        let end;
        if (endKey && endKey.timestamp > start + 0.1)
            end = Math.min(endKey.timestamp, total);
        else {
            // No keyframe at or after `wanted`. Either the picture really ends there (a film whose video
            // track is shorter than its length) or the lookup failed. Only the first is a place to stop
            // at: the window then runs to the film's end, handing over its last GOP instead of guessing a
            // cut inside it. A failed lookup asks again later instead of cutting the window mid-GOP.
            const videoEnd = await vTrack.computeDuration().catch(() => Number.POSITIVE_INFINITY);
            if (wanted < videoEnd - 0.05)
                return;
            end = total;
        }
        if (end <= start + 0.1)
            return;
        if (heal)
            await trim(start, t);
        // `asked from` : `start` : `end`, on the film's own timeline. A continued window reads
        // `t == start` — anything else is held film handed to Chrome a second time.
        tell('plainWindow', `${t.toFixed(2)}:${start.toFixed(2)}:${end.toFixed(2)}${heal ? ':heal' : ''}`);
        piece = { start: t, dur: Math.min(PIECE_SECONDS, end - t) || PIECE_SECONDS };
        const vCodec = await vTrack.getCodec().catch(() => null);
        const aCodec = aTrack ? await aTrack.getCodec().catch(() => null) : null;
        if (!vCodec || (aTrack && !aCodec)) {
            tell('plainError', 'no codec');
            return;
        }
        const splitter = new BoxSplitter();
        let firstAt = 0;
        splitter.onInit = (init) => {
            // ftyp and moov are two appends, and only the first window's are handed over: every window's
            // muxer writes the same header, and appending it again makes Chrome re-initialise the buffer.
            if (inited)
                return;
            if (boxes(init)[0]?.type === 'moov')
                inited = true;
            void append(init);
        };
        splitter.onMedia = (pair) => {
            tell('plainAppends', Number(video.dataset.plainAppends ?? 0) + 1);
            if (!firstAt) {
                firstAt = performance.now();
                tell('plainFirst', Math.round(firstAt - pieceAt));
            }
            bytesIn += pair.length;
            void append(pair);
        };
        const output = new Output({
            format: new Mp4OutputFormat({ fastStart: 'fragmented', minimumFragmentDuration: 0.5 }),
            target: new StreamTarget(new WritableStream({
                write(chunk) {
                    splitter.push(chunk.data);
                },
            }, { highWaterMark: 1 }), { chunkSize: 1 << 20 }),
        });
        const vSource = new EncodedVideoPacketSource(vCodec);
        const vMeta = {
            decoderConfig: (await vTrack.getDecoderConfig().catch(() => null)) ?? undefined,
            rotation: await vTrack.getRotation().catch(() => 0),
        };
        output.addVideoTrack(vSource, vMeta);
        const aSource = aCodec ? new EncodedAudioPacketSource(aCodec) : null;
        const aMeta = {
            decoderConfig: (await aTrack?.getDecoderConfig().catch(() => null)) ?? undefined,
        };
        if (aSource)
            output.addAudioTrack(aSource, aMeta);
        tell('plainPieces', Number(video.dataset.plainPieces ?? 0) + 1);
        let stopped = false;
        current = {
            cancel: () => {
                stopped = true;
                void output.cancel().catch(() => { });
            },
        };
        // The muxer's own handle (mediabunny's HLS muxer uses it too): one forced cut right after the
        // window's keyframe, so the first frames reach Chrome at once instead of after a whole GOP has
        // been remuxed. Any other cut would split a B-frame group and the muxer's timestamps go
        // backwards (`assert(delta >= 0)`), so every later fragment is cut at a keyframe as usual.
        const muxer = output._muxer;
        let fed = Number.NEGATIVE_INFINITY;
        // True once the picture has no more packets to feed: the sound must then stop waiting for it.
        // A film whose video track ends before its sound (a broken tail, a short last GOP) left the
        // window waiting for a picture that never came, so it never finished and the loader stopped for
        // good — his "a piece is loaded and the film locks" (owner 2026-12-03, plan 184).
        let videoDone = false;
        try {
            await output.start();
            const pumpVideo = async () => {
                try {
                    const first = startKey ?? (await vSink.getPacket(start).catch(() => null));
                    if (!first)
                        return;
                    let opened = false;
                    for await (const p of vSink.packets(first)) {
                        if (stopped || myGen !== gen)
                            return;
                        if (p.timestamp >= end)
                            break;
                        await vSource.add(p, vMeta);
                        fed = Math.max(fed, p.timestamp);
                        if (!opened) {
                            opened = true;
                            await muxer.forceFragmentFinalization();
                        }
                    }
                }
                finally {
                    videoDone = true;
                }
            };
            const pumpAudio = async () => {
                if (!aSink || !aSource)
                    return;
                const first = await aSink.getPacket(start).catch(() => null);
                if (!first)
                    return;
                for await (const p of aSink.packets(first)) {
                    if (stopped || myGen !== gen)
                        return;
                    if (p.timestamp >= end)
                        break;
                    // Stay within a second of the picture, so a fragment never carries seconds of sound
                    // without film.
                    while (!stopped &&
                        myGen === gen &&
                        !videoDone &&
                        fed < p.timestamp - 1 &&
                        fed < end - 0.5)
                        await sleep(20);
                    if (stopped || myGen !== gen)
                        return;
                    await aSource.add(p, aMeta);
                }
            };
            await Promise.all([pumpVideo(), pumpAudio()]);
            if (myGen === gen && !stopped)
                await output.finalize().catch(() => { });
        }
        catch (e) {
            const at = e?.stack?.split('\n').slice(1, 3).join(' | ') ?? '';
            tell('plainError', `${String(e).slice(0, 80)} @ ${at}`.slice(0, 400));
        }
        current = null;
        // The loop reads `video.buffered` to find where the film ends; appends are queued, so without
        // this wait a busy page hands it a stale edge and the next window starts a fragment behind the
        // one already in flight (measured under a loaded suite: seven 6 s re-appends on a film that
        // reads clean on its own).
        if (myGen === gen)
            await Promise.race([chain.catch(() => { }), sleep(5000)]);
        if (myGen !== gen)
            return;
        signal();
    };
    /** The loop: keep the window ahead of the playhead, one window after another. */
    const loop = async () => {
        if (running)
            return;
        running = true;
        // A place the windows cannot advance past (the film itself has nothing there, or a window keeps
        // coming back empty) must not be asked for again and again: his log shows 334 windows in 5 s
        // while the bar never moved, and every one re-appended the same far stretch (plan 184).
        let stuckAt = -1;
        const aheadEnd = () => {
            const t = video.currentTime;
            const r = ranges().find((x) => x.start <= t + 0.25 && x.end > t);
            return r ? r.end : 0;
        };
        while (!disposed) {
            const myGen = gen;
            try {
                const total = Number.isFinite(video.duration) ? video.duration : 0;
                const whole = total > 0 && ranges().some((r) => r.start <= 0.5 && r.end >= total - 0.5);
                if (whole || aheadNow() >= Math.min(wantAhead(), 120)) {
                    await new Promise((r) => {
                        wake = r;
                        setTimeout(r, 1000);
                    });
                    wake = null;
                    continue;
                }
                const t = video.currentTime;
                const r = ranges().find((x) => x.start <= t + 0.25 && x.end > t);
                const from = r ? r.end : t;
                if (total > 0 && from >= total - 0.2) {
                    await sleep(500);
                    continue;
                }
                if (Math.abs(from - stuckAt) < 0.05) {
                    await sleep(500);
                    continue;
                }
                // One conversion fills the whole window in one go (the muxer writes 0.5 s fragments).
                // `held`: the window continues film the buffer already has (plan 177).
                const before = aheadEnd();
                await runPiece(from, Math.max(PIECE_SECONDS, Math.min(wantAhead(), 120) - (from - t)), !!r);
                stuckAt = aheadEnd() > before + 0.01 ? -1 : from;
            }
            catch (e) {
                tell('plainError', String(e).slice(0, 120));
                await sleep(1000);
            }
            if (myGen !== gen)
                continue;
            await sleep(150);
        }
        running = false;
    };
    /** Build (or rebuild) the MediaSource for one url. */
    const open = async (url) => {
        // Owned playback reads the film in ranges; a server that ignores Range would make every
        // window a download from the start, which is worse than the browser's own loading. A server
        // that answers `Access-Control-Allow-Origin: *` refuses a request that carries cookies, so the
        // probe finds which mode it accepts and the reader keeps it.
        const tryRange = (credentials) => fetch(url, {
            headers: { Range: 'bytes=0-1' },
            credentials,
            cache: 'no-store',
            signal: AbortSignal.timeout(STALL_MS),
        })
            .then((r) => r.status === 206)
            .catch(() => false);
        let creds = o.withCredentials ? 'include' : 'same-origin';
        if (!(await tryRange(creds))) {
            if (await tryRange('omit'))
                creds = 'omit';
            else {
                tell('plainWhy', 'no ranged reads (CORS or no Range support)');
                return false;
            }
        }
        input?.dispose();
        input = new Input({
            source: new UrlSource(url, {
                requestInit: { credentials: creds },
                // A dead socket must fail, not hang: the retry that fixes an outage is mediabunny's own,
                // and it only runs for a request that throws (owner 2026-11-24, plan 180).
                fetchFn: stallingFetch(),
                // The read cache holds the index and the window in flight; the film itself lives in the
                // source buffer, so a big cache here would hold every byte twice.
                maxCacheSize: Math.min(64e6, (o.bufferMaxMB ?? 200) * 1e6),
                parallelism: 2,
            }),
            formats: ALL_FORMATS,
        });
        const track = await input.getPrimaryVideoTrack().catch(() => null);
        if (!track) {
            tell('plainWhy', 'no video track');
            return false;
        }
        const duration = await input.computeDuration().catch(() => Number.NaN);
        // We own ISO BMFF films only: an MP4/MOV input is remuxed to MP4 (fragmented) whose codec
        // string is the input's own. Anything else (WebM, MKV, a codec MP4 cannot hold) is left to
        // the browser rather than being silently mangled.
        const inputMime = await input.getMimeType().catch(() => '');
        if (!/^video\/(mp4|quicktime)\b/i.test(inputMime)) {
            tell('plainWhy', `container ${inputMime || 'unknown'}`);
            return false;
        }
        const mime = inputMime.replace(/^video\/[^;]+/i, 'video/mp4');
        if (!MediaSource.isTypeSupported(mime)) {
            tell('plainWhy', `codec ${mime}`);
            return false;
        }
        inited = false;
        if (srcUrl)
            URL.revokeObjectURL(srcUrl);
        ms = new MediaSource();
        srcUrl = URL.createObjectURL(ms);
        // A paused element with `preload: metadata` never builds its media pipeline, so appends done
        // before Play would not show in `buffered` and the bar would sit empty while the film loads.
        video.preload = 'auto';
        video.src = srcUrl;
        await new Promise((r) => ms?.addEventListener('sourceopen', () => r(), { once: true }));
        if (disposed)
            return false;
        sb = ms.addSourceBuffer(mime);
        if (Number.isFinite(duration) && duration > 0) {
            try {
                ms.duration = duration;
            }
            catch { }
        }
        o.onLevels(qualities, false, level);
        return true;
    };
    if (!(await open(urlAt(level)))) {
        closeInput();
        return null;
    }
    const onSeek = () => {
        gen++;
        piece = null;
        // The window in flight belongs to the old place: cancel it so the new place is fetched now.
        current?.cancel();
        current = null;
        signal();
    };
    video.addEventListener('seeking', onSeek);
    void loop();
    return {
        setLevel(i) {
            if (!qualities[i]?.url || i === level)
                return;
            const keep = video.currentTime;
            level = i;
            gen++;
            piece = null;
            void open(urlAt(i)).then((ok) => {
                if (!ok) {
                    o.onError('This file would not open in its other quality.');
                    return;
                }
                video.currentTime = keep;
                signal();
            });
        },
        kick() {
            signal();
            if (!running)
                void loop();
        },
        destroy() {
            disposed = true;
            gen++;
            current?.cancel();
            current = null;
            signal();
            video.removeEventListener('seeking', onSeek);
            closeInput();
            try {
                if (ms?.readyState === 'open')
                    ms.endOfStream();
            }
            catch { }
            if (srcUrl)
                URL.revokeObjectURL(srcUrl);
            video.removeAttribute('src');
            video.load();
        },
        inflight() {
            if (!piece)
                return null;
            let end = piece.start;
            for (let i = 0; i < video.buffered.length; i++)
                if (video.buffered.start(i) <= piece.start + 0.3 && video.buffered.end(i) > end)
                    end = video.buffered.end(i);
            return {
                start: piece.start,
                dur: piece.dur,
                frac: Math.max(0, Math.min(1, (end - piece.start) / piece.dur)),
            };
        },
        bytes: () => bytesIn,
    };
}
