// A ring in the middle of the picture while the first seconds after opening, after a jump or at a
// stall are still loading: it fills 0 to 100 for the next few seconds of film. Only the ring and
// its number; nothing is shown for a jump to a place that is already loaded.
import { h, listen } from '../dom.js';
import { loadPercent, mergeRanges, readRanges } from '../math.js';
const R = 30;
// A disc is a thick stroke on a small radius: same dash maths as the ring.
const R_DISC = 15;
const NS = 'http://www.w3.org/2000/svg';
function circle(cls, r) {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('class', cls);
    c.setAttribute('cx', '36');
    c.setAttribute('cy', '36');
    c.setAttribute('r', String(r));
    return c;
}
export const loadpercent = {
    name: 'loadpercent',
    setup(p, o) {
        const v = p.video;
        const el = h('div', 'vp-loader');
        p.tid(el, 'load-percent');
        el.hidden = true;
        const style = o.style ?? 'square';
        el.dataset.style = style;
        el.classList.add(`vp-loader-${style}`);
        const disc = style === 'circle';
        const r = disc ? R_DISC : R;
        const C = 2 * Math.PI * r;
        const svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('viewBox', '0 0 72 72');
        svg.setAttribute('class', disc ? 'vp-ring vp-disc' : 'vp-ring');
        const fill = circle('vp-ring-fill', r);
        fill.style.strokeDasharray = String(C);
        fill.style.strokeDashoffset = String(C);
        if (disc)
            fill.setAttribute('stroke-width', String(R_DISC * 2));
        // The square: a translucent block that rises from the bottom as the percent grows.
        const rise = h('div', 'vp-square-fill');
        svg.append(circle('vp-ring-track', r), fill);
        const num = h('div', 'vp-loader-num');
        const face = h('div', 'vp-loader-face');
        if (style === 'square')
            face.append(rise, num);
        else
            face.append(svg, num);
        // The link gave out and the player is retrying: a wait the viewer can see needs a reason
        // (owner 2026-11-24, plan 180). Shown only while the loader is, and only after the wait has
        // lasted, so an ordinary short stall never flashes words.
        const why = h('div', 'vp-loader-sub');
        el.append(face);
        if (o.reconnect !== false)
            el.append(why);
        // The rule (owner, plan 146): the ring shows only while the film is NOT playing and the spot
        // we stand on has no data yet (an open, a jump, a stall at the edge of what is loaded).
        // Playing, paused by him, or a spot that is loaded: nothing is drawn.
        let hideTimer;
        let shown = false;
        let lastT = v.currentTime;
        let movedAt = 0;
        let waitSince = 0;
        let holding = false;
        let holdSince = 0;
        let lastEnd = -1;
        let lastGrow = 0;
        let noHold = false;
        // Owner 2026-11-16 (plan 168): a wait is NOT a pause to the viewer. The element is paused to
        // hold the film (never slowed: slow motion was rejected), but p.holding keeps the play button
        // and the state "playing"; the browser keeps loading because the hold is released after 3 s
        // without growth (see aheadOk).
        const release = () => {
            if (!holding)
                return;
            const resume = p.holding;
            holding = false;
            p.holding = false;
            holdSince = 0;
            if (resume)
                void v.play().catch(() => { });
        };
        const hide = () => {
            waitSince = 0;
            release();
            if (!shown)
                return;
            el.classList.add('vp-loader-out');
            clearTimeout(hideTimer);
            hideTimer = setTimeout(() => {
                el.hidden = true;
                shown = false;
                el.classList.remove('vp-loader-done', 'vp-loader-out');
            }, 160);
        };
        // One wait = one climb (owner, plan 148): the number starts at 0 for each wall, never goes
        // down, never jumps, and the ring leaves once it has reached 100.
        let level = 0;
        let shownPct = 0;
        let finishing = false;
        const paint = () => {
            el.dataset.percent = String(shownPct);
            num.textContent = `${shownPct}%`;
            fill.style.strokeDashoffset = String(C * (1 - shownPct / 100));
            rise.style.height = `${shownPct}%`;
        };
        const tick = () => {
            if (el.classList.contains('vp-loader-out'))
                return;
            const now = performance.now();
            if (v.currentTime !== lastT) {
                lastT = v.currentTime;
                movedAt = now;
            }
            if (holding && !p.holding) {
                holding = false; // he pressed pause during the wait: honour it
                holdSince = 0;
                noHold = true;
            }
            const playing = !v.paused && !v.seeking && now - movedAt < 700;
            const settled = !p.waiting;
            const pausedByHim = v.paused && !v.seeking && v.readyState >= 1 && !holding;
            const hasData = v.readyState >= 3 && !v.seeking && !p.recovering;
            // A jump into a part that is already downloaded is not a wait: no ring, no delay (plan 157).
            const here = settled &&
                readRanges(v.buffered).some((r) => r.start <= v.currentTime + 0.1 && r.end > v.currentTime + 1);
            const frozen = p.frozen;
            // Owner 2026-11-16 (plan 163/164): the number is a full window ahead (5 s), the film waits
            // for it, and a wait the bar shows (p.waiting) is a wait the centre shows too.
            const need = Math.min(o.windowSec ?? 5, Number.isFinite(v.duration) ? v.duration - v.currentTime : 5) -
                0.05;
            const rng = mergeRanges(readRanges(v.buffered), 0.5).find((r) => r.start <= v.currentTime + 0.25 && r.end > v.currentTime);
            const stalledHold = holding && now - lastGrow > 3000;
            if (stalledHold)
                noHold = true;
            const aheadOk = need <= 0 ||
                (rng ? rng.end - v.currentTime >= need : false) ||
                (holdSince > 0 && now - holdSince > 30_000) ||
                // Owner 2026-11-16 (plan 168): a PAUSED element makes the browser stop loading a plain
                // file, so holding for the window can wait for ever (47 % pinned). If the loaded part
                // under the playhead has not grown for 3 s while held, let the film play: a playing
                // element keeps loading, and a real dry spot shows the loader again.
                stalledHold;
            const endNow = rng ? rng.end : -1;
            if (endNow !== lastEnd || !holding) {
                lastEnd = endNow;
                lastGrow = now;
            }
            if (pausedByHim && !finishing)
                return hide();
            if (!shown) {
                if (!frozen && (playing || pausedByHim || hasData || here))
                    return hide();
                if (!frozen && !v.seeking && v.readyState > 0 && v.currentTime > 0) {
                    // A stall draws its ring only after it has lasted a moment.
                    waitSince ||= now;
                    if (now - waitSince < 800)
                        return;
                }
                level = 0;
                shownPct = 0;
                finishing = false;
                noHold = false;
            }
            else if (!frozen && (playing || hasData || here) && aheadOk)
                finishing = true;
            // Hold the film while the window ahead fills; let it go when the window is there.
            if (shown && !finishing && !frozen && !noHold && !v.paused && !v.seeking && !aheadOk) {
                if (!holding)
                    holdSince = now;
                holding = true;
                p.holding = true;
                v.pause();
            }
            if (holding && (finishing || aheadOk))
                release();
            clearTimeout(hideTimer);
            shown = true;
            el.hidden = false;
            el.classList.remove('vp-loader-out', 'vp-loader-done');
            const pct = loadPercent(readRanges(v.buffered), v.currentTime, v.duration, o.windowSec ?? 5, p.inflight());
            level = finishing ? 100 : Math.max(level, pct);
            if (shownPct < level)
                shownPct = Math.min(level, shownPct + (finishing ? 100 : 4));
            paint();
            // A wait that outlives a few seconds with the player recovering from a dead link says so.
            // Nothing is said while the wait is young, and nothing once data is moving again.
            why.textContent =
                p.recovering > 0 && waitSince > 0 && now - waitSince > 3000 ? 'Reconnecting…' : '';
            if (finishing && shownPct >= 100) {
                finishing = false;
                hide();
            }
        };
        const begin = tick;
        const iv = setInterval(tick, 100);
        const off = [
            p.add('overlay', el, 40),
            listen(v, 'loadstart', begin),
            listen(v, 'seeking', begin),
            // Running dry at the edge of what is loaded counts as a new wait: ring and all.
            listen(v, 'waiting', begin),
            listen(v, 'stalled', begin),
            p.on('recovering', (n) => {
                if (n > 0)
                    begin();
            }),
            listen(v, 'progress', tick),
            listen(v, 'timeupdate', tick),
            listen(v, 'canplay', tick),
            p.on('source', begin),
            p.on('frozen', begin),
        ];
        return () => {
            clearInterval(iv);
            clearTimeout(hideTimer);
            for (const f of off)
                f();
        };
    },
};
