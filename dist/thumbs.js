// Hover-preview frames. A second, hidden <video> on the same source (lowest quality, little
// buffering) seeks to the hovered time and the frame is drawn on a small canvas. Frames are
// cached by time bucket, so moving back over a place is instant.
import { attachEngine, kindOf } from './engine.js';
/**
 * The same address with a tag the site ignores. The browser keeps ONE loaded-parts map per exact
 * address, so a second <video> on the real one painted fake "loaded" scraps on the main bar and
 * pulled bandwidth to places nobody plays (plan 148); on a tagged copy it has its own map. A site
 * that refuses the copy (signed address) leaves the picture off, never the film.
 */
const tagged = (u) => {
    const [base = u, hash = ''] = u.split('#');
    return `${base}${base.includes('?') ? '&' : '?'}vgthumb=1${hash ? `#${hash}` : ''}`;
};
export class Thumbs {
    source;
    options;
    canvas;
    step;
    canLoad;
    maxCache;
    downloaded;
    frags;
    video = document.createElement('video');
    engine;
    cache = new Map();
    want = -1;
    timer;
    ready;
    dead = false;
    idle;
    /** The tagged copy was refused: pictures stay off, the time still shows. */
    refused = false;
    constructor(source, options, canvas, step, canLoad = () => true, maxCache = 80, 
    /** Is this time already downloaded by the film itself? (plan 155 item 5) */
    downloaded = () => false, 
    /** HLS: the film's downloaded pieces and level, so a downloaded place costs no network. */
    frags = () => undefined) {
        this.source = source;
        this.options = options;
        this.canvas = canvas;
        this.step = step;
        this.canLoad = canLoad;
        this.maxCache = maxCache;
        this.downloaded = downloaded;
        this.frags = frags;
        this.video.muted = true;
        this.video.preload = 'auto';
        this.video.playsInline = true;
        this.video.addEventListener('seeked', () => void this.grab());
        this.video.addEventListener('error', () => {
            if (kindOf(this.source) === 'file')
                this.refused = true;
            this.canvas.style.display = 'none';
            this.canvas.parentElement?.classList.remove('vp-seek-preview-wait');
        });
    }
    pinned;
    fromCache = false;
    start(fromCache = false) {
        // A film that already downloaded this place is decoded from its own pieces: that needs the
        // film's level. A different mode than the one running means a fresh preview video.
        const f = fromCache ? this.frags() : undefined;
        const pin = f && f.level >= 0 ? f.level : undefined;
        if (this.ready && (this.fromCache !== !!pin || this.pinned !== pin))
            this.release();
        this.fromCache = !!pin;
        this.pinned = pin;
        const src = kindOf(this.source) === 'file'
            ? {
                ...this.source,
                url: tagged(this.source.url),
                qualities: this.source.qualities?.map((q) => q.url ? { ...q, url: tagged(q.url) } : q),
            }
            : this.source;
        this.ready ??= attachEngine(this.video, src, {
            lowest: pin === undefined,
            ...(pin !== undefined && f
                ? { pinLevel: pin, fragCache: { cache: f.cache, read: true } }
                : {}),
            withCredentials: this.options.withCredentials,
            // From the film's own pieces only: one piece at the hovered place, never reading on.
            hls: pin !== undefined
                ? { ...this.options.hls, maxBufferLength: 1, maxMaxBufferLength: 1 }
                : this.options.hls,
            dash: this.options.dash,
            onLevels() { },
            onError() { },
        }).then((e) => {
            if (this.dead)
                e.destroy();
            else
                this.engine = e;
        });
        return this.ready;
    }
    /** Show the frame nearest to `t`; false until it is known (the canvas keeps the last frame). */
    show(t) {
        const step = this.step();
        const bucket = Math.round(t / step);
        this.want = bucket;
        const hit = this.cache.get(bucket);
        if (hit) {
            this.canvas.style.display = '';
            this.draw(hit);
            return;
        }
        if (this.refused) {
            this.canvas.style.display = 'none';
            this.canvas.parentElement?.classList.remove('vp-seek-preview-wait');
            return;
        }
        this.canvas.style.display = '';
        const have = this.downloaded(t);
        const near = have ? this.nearest(bucket) : undefined;
        // A place the film already downloaded never shows a spinner: the nearest known picture stands
        // in at once while the exact one is decoded from the film's own pieces (HLS), no network.
        if (near)
            this.draw(near);
        else if (have)
            this.quiet();
        else
            this.blank();
        clearTimeout(this.timer);
        clearTimeout(this.idle);
        // The film itself comes first: while it waits for data no second download starts, and the
        // second one is let go a few seconds after the mouse leaves (cached frames stay).
        this.idle = setTimeout(() => this.release(), 4000);
        const cached = have && !!this.frags();
        // A downloaded place of a plain file or DASH has no local pieces to decode: nothing to ask for.
        if (have && !cached)
            return;
        if (!have && !this.canLoad())
            return;
        this.timer = setTimeout(() => {
            void this.start(cached).then(() => {
                if (this.dead || this.want !== bucket)
                    return;
                this.video.currentTime = Math.min(bucket * step, this.video.duration || bucket * step);
            });
        }, 70);
    }
    async grab() {
        const v = this.video;
        if (this.dead || !v.videoWidth)
            return;
        const bucket = Math.round(v.currentTime / this.step());
        try {
            const bmp = await createImageBitmap(v);
            this.cache.set(bucket, bmp);
            if (this.cache.size > this.maxCache) {
                const first = this.cache.keys().next().value;
                this.cache.get(first)?.close();
                this.cache.delete(first);
            }
            if (bucket === this.want)
                this.draw(bmp);
        }
        catch { }
    }
    /**
     * Frames of what the film itself shows are kept as it plays (plan 148): hovering a place already
     * watched draws the picture from there, with nothing downloaded.
     */
    learn(main) {
        if (this.dead || main.seeking || main.readyState < 2 || !main.videoWidth)
            return;
        const bucket = Math.round(main.currentTime / this.step());
        if (this.cache.has(bucket))
            return;
        this.cache.set(bucket, undefined); // claim the slot so one frame is taken per bucket
        createImageBitmap(main).then((bmp) => {
            if (this.dead)
                return bmp.close();
            this.cache.set(bucket, bmp);
        }, () => this.cache.delete(bucket));
    }
    release() {
        this.engine?.destroy();
        this.engine = undefined;
        this.ready = undefined;
    }
    /** The cached picture closest to `bucket`, within ~20 buckets. */
    nearest(bucket) {
        let best;
        let bd = 21;
        for (const [b, bmp] of this.cache) {
            if (!bmp)
                continue;
            const d = Math.abs(b - bucket);
            if (d < bd) {
                bd = d;
                best = bmp;
            }
        }
        return best;
    }
    /** Waiting on local data: black, no spinner. */
    quiet() {
        const c = this.canvas;
        c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
        delete c.dataset.frame;
        c.parentElement?.classList.remove('vp-seek-preview-wait');
    }
    blank() {
        const c = this.canvas;
        c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
        delete c.dataset.frame;
        c.parentElement?.classList.add('vp-seek-preview-wait');
    }
    draw(bmp) {
        this.canvas.parentElement?.classList.remove('vp-seek-preview-wait');
        const c = this.canvas;
        c.height = Math.round((c.width * bmp.height) / bmp.width) || c.height;
        c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height);
        c.dataset.frame = String(this.want);
    }
    destroy() {
        this.dead = true;
        clearTimeout(this.timer);
        clearTimeout(this.idle);
        this.engine?.destroy();
        for (const b of this.cache.values())
            b.close();
        this.cache.clear();
    }
}
