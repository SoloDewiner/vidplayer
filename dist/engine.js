// Puts a source on a <video>: a plain file directly, HLS through hls.js, DASH through dash.js.
// hls.js and dash.js are optional peer dependencies, loaded only when a source needs them. A page
// that already has `window.Hls` / `window.dashjs` (a WebView with script tags) is used as is.
import { readRanges } from './math.js';
import { attachPlain } from './plain.js';
/**
 * Downloaded HLS pieces kept by address, so the hover-preview video can decode a place the film
 * already downloaded without asking the network again (plan 155 item 5).
 */
export class FragCache {
    maxBytes;
    map = new Map();
    bytes = 0;
    onChange;
    constructor(maxBytes) {
        this.maxBytes = maxBytes;
    }
    get(key) {
        return this.map.get(key);
    }
    /** Pieces and playlists (a preview over a downloaded place asks the network for neither). */
    set(key, data) {
        const n = typeof data === 'string' ? data.length : data.byteLength;
        if (this.map.has(key) || n > this.maxBytes)
            return;
        this.map.set(key, typeof data === 'string' ? data : data.slice(0));
        this.bytes += n;
        queueMicrotask(() => this.onChange?.());
        for (const [k, v] of this.map) {
            if (this.bytes <= this.maxBytes)
                break;
            this.map.delete(k);
            this.bytes -= typeof v === 'string' ? v.length : v.byteLength;
        }
    }
}
/** hls.js fragment loader that reads and/or fills a FragCache around the stock loader. */
function cachingLoader(Hls, fc, live) {
    return class {
        inner;
        constructor(config) {
            this.inner = new Hls.DefaultConfig.loader(config);
        }
        get stats() {
            return this.inner.stats;
        }
        get context() {
            return this.inner.context;
        }
        load(ctx, cfg, cb) {
            const key = `${ctx.url}|${ctx.rangeStart ?? ''}-${ctx.rangeEnd ?? ''}`;
            const hit = fc.read ? fc.cache.get(key) : undefined;
            if (hit !== undefined) {
                const now = performance.now();
                const n = typeof hit === 'string' ? hit.length : hit.byteLength;
                const stats = {
                    aborted: false,
                    loaded: n,
                    retry: 0,
                    total: n,
                    chunkCount: 0,
                    bwEstimate: 0,
                    loading: { start: now, first: now, end: now },
                    parsing: { start: 0, end: 0 },
                    buffering: { start: 0, first: 0, end: 0 },
                };
                queueMicrotask(() => cb.onSuccess({ url: ctx.url, data: typeof hit === 'string' ? hit : hit.slice(0) }, stats, ctx, null));
                return;
            }
            // The bytes of the piece in flight, as they arrive (plan 099): hls.js only settles its own
            // stats when a piece lands, so a 20 s piece left the percent standing at one value.
            const origProgress = cb.onProgress;
            const orig = cb.onSuccess;
            cb = {
                ...cb,
                ...{
                    onProgress: (st) => {
                        live.bytes = st?.loaded ?? 0;
                        origProgress?.(st);
                    },
                },
                onSuccess: (r, st, c, net) => {
                    if (fc.write && (r.data instanceof ArrayBuffer || typeof r.data === 'string'))
                        fc.cache.set(key, r.data);
                    orig(r, st, c, net);
                },
            };
            this.inner.load(ctx, cfg, cb);
        }
        abort() {
            this.inner.abort();
        }
        destroy() {
            this.inner.destroy();
        }
    };
}
const g = globalThis;
async function loadHls() {
    if (g.Hls)
        return g.Hls;
    return (await import('hls.js')).default;
}
async function loadDash() {
    // dashjs exports the namespace, sometimes under `default` depending on the bundle.
    const mod = (g.dashjs ?? (await import('dashjs')));
    return (mod.default ?? mod);
}
export const kindOf = (s) => s.kind ?? (/\.m3u8(\?|$)/i.test(s.url) ? 'hls' : /\.mpd(\?|$)/i.test(s.url) ? 'dash' : 'file');
/** Seconds to keep loaded ahead: a fixed number, or a share of the film once its length is known. */
export function aheadSeconds(p, duration) {
    if (p?.unlimited)
        return 3600;
    if (p?.percent && Number.isFinite(duration) && duration > 0)
        return Math.max(1, (p.percent / 100) * duration);
    return Math.max(1, p?.seconds ?? 30);
}
export async function attachEngine(video, source, o) {
    const kind = kindOf(source);
    video.dataset.enginePlan = `${kind}/${o.plain ?? 'auto'}/${o.lowest ? 'lowest' : 'main'}`;
    if (kind === 'hls') {
        const Hls = await loadHls();
        if (!Hls.isSupported()) {
            video.src = source.url; // Safari plays HLS itself
            return { setLevel() { }, kick() { }, destroy() { } };
        }
        const ahead = aheadSeconds(o.prefetch, Number.NaN);
        const live = { bytes: 0 };
        const t0 = performance.now();
        let firstReq = 0;
        let firstByte = 0;
        const h = new Hls({
            enableWorker: !o.lowest,
            xhrSetup: (xhr) => {
                xhr.withCredentials = !!o.withCredentials;
            },
            // A bad network is a wait, not a failure: retry for a long time, and say what is happening.
            manifestLoadingMaxRetry: 30,
            levelLoadingMaxRetry: 30,
            fragLoadingMaxRetry: 60,
            manifestLoadingRetryDelay: 1000,
            levelLoadingRetryDelay: 1000,
            fragLoadingRetryDelay: 1000,
            manifestLoadingMaxRetryTimeout: 15_000,
            levelLoadingMaxRetryTimeout: 15_000,
            fragLoadingMaxRetryTimeout: 15_000,
            // The first piece is asked for the moment the playlist is read, and the first level is not
            // a bandwidth test that costs a second piece (plan 155 item 1).
            startFragPrefetch: true,
            testBandwidth: false,
            ...(o.fragCache ? { fLoader: cachingLoader(Hls, o.fragCache, live) } : {}),
            maxBufferLength: ahead,
            // Downloaded parts stay (plan 136): no back-buffer trimming. The look-ahead is a TIME cap:
            // hls.js raises its target to maxBufferSize / bitrate (200 MB at 2 Mbit/s = 800 s, cut to
            // maxMaxBufferLength), so a roomy maxMaxBufferLength made a paused film load 6-10 minutes
            // ahead on its own (plan 156, root cause). Both caps now equal the chosen window.
            ...(o.keepBuffered !== false && !o.lowest
                ? {
                    backBufferLength: Number.POSITIVE_INFINITY,
                    maxBufferSize: (o.bufferMaxMB ?? 200) * 1e6,
                    maxMaxBufferLength: ahead,
                }
                : { maxMaxBufferLength: ahead }),
            ...(o.lowest ? { maxBufferLength: 3, maxMaxBufferLength: 6, startLevel: 0 } : {}),
            ...o.hls,
        });
        let mediaFixes = 0;
        h.on('hlsError', (_e, data) => {
            const d = data;
            if (!d?.fatal)
                return;
            const status = d.response?.code;
            // The site said no (not a flaky link): stop and say so.
            if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
                o.onError(`This stream would not play: ${d.details ?? d.type ?? 'HLS error'} (HTTP ${status})${d.reason ? ` — ${d.reason}` : ''}`);
                return;
            }
            if (d.type === 'networkError') {
                o.onTrouble?.(d.details ?? 'network');
                h.startLoad(video.currentTime); // the watchdog keeps asking until the link is back
                return;
            }
            if (d.type === 'mediaError' && mediaFixes < 4) {
                if (mediaFixes++ === 2)
                    h.swapAudioCodec();
                h.recoverMediaError();
                return;
            }
            o.onError(`This stream would not play: ${d.details ?? d.type ?? 'HLS error'}`);
        });
        // hls.js prefixes its events ("hlsManifestParsed"); a bare "manifestParsed" never fires.
        h.on('hlsManifestParsed', () => {
            if (o.pinLevel !== undefined && o.pinLevel >= 0 && h.levels[o.pinLevel]) {
                h.currentLevel = o.pinLevel;
                return;
            }
            if (o.lowest) {
                let low = 0;
                h.levels.forEach((l, i) => {
                    if ((l.bitrate ?? 0) < (h.levels[low]?.bitrate ?? 0))
                        low = i;
                });
                h.currentLevel = low;
                return;
            }
            o.onLevels(h.levels.map((l, i) => ({
                id: `level-${i}`,
                label: l.height ? `${l.height}p` : (l.name ?? `Level ${i + 1}`),
            })), true, -1);
        });
        // A share of the film as the look-ahead needs its length, known once a level is read.
        if (o.prefetch?.percent && !o.lowest)
            h.on('hlsLevelLoaded', (_e, data) => {
                const total = data.details?.totalduration;
                if (!total)
                    return;
                const secs = aheadSeconds(o.prefetch, total);
                h.config.maxBufferLength = secs;
                h.config.maxMaxBufferLength = secs;
            });
        let cur = null;
        let bytes = 0;
        h.on('hlsFragLoading', (_e, d) => {
            cur = d.frag;
            live.bytes = 0;
            if (!firstReq) {
                firstReq = performance.now();
                o.onTiming?.('first-request', firstReq - t0);
            }
        });
        h.on('hlsFragLoaded', (_e, d) => {
            const st = d.frag.stats;
            bytes += st?.loaded ?? 0;
            if (!firstByte && st?.loading?.first && st.loading.start) {
                firstByte = performance.now();
                o.onTiming?.('first-byte', firstByte - t0);
            }
        });
        for (const ev of ['hlsFragLoaded', 'hlsFragBuffered'])
            h.on(ev, (_e, d) => {
                if (cur === d.frag)
                    cur = null;
            });
        h.attachMedia(video);
        h.loadSource(source.url);
        return {
            bytes: () => bytes,
            levelIndex: () => h.currentLevel >= 0
                ? h.currentLevel
                : (h.loadLevel ?? -1),
            inflight: () => {
                if (!cur)
                    return null;
                const loaded = Math.max(cur.stats?.loaded ?? 0, live.bytes);
                let total = cur.stats?.total ?? 0;
                if (!total) {
                    const bw = h.levels[cur.level]?.bitrate ?? 0;
                    total = (bw / 8) * cur.duration * 1.1 || 0;
                }
                const frac = total > 0 ? Math.min(0.99, loaded / total) : 0;
                return { start: cur.start, dur: cur.duration, frac };
            },
            setLevel: (i) => {
                h.currentLevel = i;
            },
            kick: () => h.startLoad(video.currentTime),
            reopen: () => {
                h.recoverMediaError();
                h.startLoad(video.currentTime);
            },
            destroy: () => h.destroy(),
        };
    }
    if (kind === 'dash') {
        const d = (await loadDash()).MediaPlayer().create();
        d.setXHRWithCredentials?.(!!o.withCredentials);
        const ahead = aheadSeconds(o.prefetch, Number.NaN);
        const streaming = {
            // A bad network is a wait: many retries, spaced out.
            retryAttempts: { MPD: 30, MediaSegment: 60, InitializationSegment: 30, other: 30 },
            retryIntervals: { MPD: 1000, MediaSegment: 1000, InitializationSegment: 1000, other: 1000 },
        };
        if (o.lowest)
            streaming.abr = { autoSwitchBitrate: { video: false } };
        else {
            streaming.buffer = {
                ...(o.keepBuffered !== false ? { bufferToKeep: 600 } : {}),
                bufferTimeAtTopQuality: ahead,
                bufferTimeAtTopQualityLongForm: ahead,
                bufferTimeDefault: Math.min(ahead, 12),
            };
        }
        d.updateSettings({ streaming, ...o.dash });
        d.initialize(video, source.url, true);
        d.on('streamInitialized', () => {
            try {
                if (o.lowest) {
                    d.setQualityFor('video', 0);
                    return;
                }
                if (o.prefetch?.percent) {
                    const secs = aheadSeconds(o.prefetch, d.duration());
                    d.updateSettings({
                        streaming: {
                            buffer: { bufferTimeAtTopQuality: secs, bufferTimeAtTopQualityLongForm: secs },
                        },
                    });
                }
                const list = d.getBitrateInfoListFor('video');
                o.onLevels(list.map((b, i) => ({
                    id: `quality-${i}`,
                    label: b.height ? `${b.height}p` : `${Math.round((b.bitrate ?? 0) / 1000)} kbps`,
                })), true, -1);
            }
            catch { }
        });
        return {
            setLevel: (i) => d.setQualityFor('video', i < 0 ? -1 : i),
            kick: () => {
                try {
                    d.seek(video.currentTime);
                }
                catch { }
            },
            destroy: () => d.reset(),
        };
    }
    // A plain file: the player owns the bytes (plan 173 step 2), so the bar's blue is what we hold.
    // A browser that refuses the codec, a file that is not ISO BMFF, or the hover preview's tiny
    // video falls back to the browser's own loading.
    if (o.plain !== 'direct' && !o.lowest) {
        const owned = await attachPlain(video, source, o).catch(() => null);
        if (owned)
            return owned;
    }
    // A plain file: the quality picked before Play, else the first. Its loading is the browser's;
    // after an outage `kick` asks for the file again at the same place.
    const qs = source.qualities ?? [];
    let cur = Math.max(0, qs.findIndex((q) => q.id === source.start));
    const urlOf = (i) => qs[i]?.url ?? source.url;
    let probing = false;
    video.src = urlOf(cur);
    if (!o.lowest && qs.length > 1)
        o.onLevels(qs, false, cur);
    // Asking for the file again drops what the browser loaded, so it is for a quality change or a
    // request that is really dead (`video.error`) only. The start place goes in the address
    // (#t=), so the film opens where it was and never flashes the beginning.
    // Owner 2026-11-13 (plan 161): a 5 s step back sent the film to 0:00 and reloaded it from the
    // start. Opening the file resets the element's playhead to 0 at once, so a second reopen before
    // the first one's metadata arrived read "0" as the place to resume. The place now lives in
    // `pendingAt` until the film is open again, and every reopen in between reuses it.
    let pendingAt = null;
    let wasPlaying = false;
    const reopen = (url) => {
        if (pendingAt === null) {
            pendingAt = video.currentTime;
            wasPlaying = !video.paused;
        }
        const at = pendingAt;
        const resume = () => {
            video.removeEventListener('loadedmetadata', resume);
            if (pendingAt === null)
                return;
            pendingAt = null;
            if (Math.abs(video.currentTime - at) > 0.5)
                video.currentTime = at;
            if (wasPlaying)
                void video.play().catch(() => { });
        };
        video.addEventListener('loadedmetadata', resume);
        video.src = `${url.split('#')[0]}#t=${at.toFixed(2)}`;
    };
    let lastFill = 0;
    return {
        setLevel: (i) => {
            if (!qs[i]?.url)
                return;
            cur = i;
            reopen(urlOf(i));
        },
        // The browser stops reading ahead once it has "enough" and then never fills a hole between two
        // parts it kept (his log 2026-11-17: ranges 0-219, 222.7-251.9, 253-274, 275.4-279.3 with the
        // network IDLE). Setting the playhead to the same place changes nothing for it; a seek INTO
        // the hole makes it ask for exactly those bytes. Under a second of film, so nothing is seen.
        fillHole: () => {
            const now = performance.now();
            if (now - lastFill < 2000 || probing)
                return false;
            const t = video.currentTime;
            const ranges = readRanges(video.buffered);
            const here = ranges.find((r) => r.start <= t + 0.25 && r.end > t);
            const end = here ? Math.max(here.end, t) : t;
            const next = ranges.find((r) => r.start > end + 0.25);
            if (!next || next.start - end > 600)
                return false;
            lastFill = now;
            video.currentTime = end + 0.04;
            return true;
        },
        // A stall without an error is the browser's own request still working or retrying: leave it.
        // The playhead has no data and the browser's own request is not delivering (a refused jump
        // is never retried by it; after a far jump it may keep loading somewhere else): ask the
        // server for one byte. Answered → the link works, so open the file again at the playhead.
        // Refused → leave everything loaded alone and try again later.
        kick: () => {
            // Owner 2026-11-16 (plan 165): opening the file again drops everything the element holds and,
            // with the link down, leaves it black at 0:00 without a length. So a dead request is
            // reopened only once the server answers; until then the element keeps its place and ranges.
            const dead = !!video.error;
            const t = video.currentTime;
            let here = false;
            for (let i = 0; i < video.buffered.length; i++)
                if (video.buffered.start(i) <= t + 0.25 && video.buffered.end(i) > t)
                    here = true;
            if (!dead && (here || video.readyState >= 3))
                return;
            if (probing)
                return;
            probing = true;
            fetch((urlOf(cur) ?? '').split('#')[0], {
                headers: { Range: 'bytes=0-0' },
                credentials: o.withCredentials ? 'include' : 'same-origin',
                cache: 'no-store',
            })
                .then((r) => {
                if (r.ok)
                    reopen(urlOf(cur));
            })
                .catch(() => { })
                .finally(() => {
                probing = false;
            });
        },
        reopen: () => reopen(urlOf(cur)),
        destroy() {
            video.removeAttribute('src');
            video.load();
        },
    };
}
