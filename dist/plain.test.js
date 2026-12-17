import { describe, expect, it } from 'vitest';
import { BoxSplitter, boxes, shiftFragment, trackTimescales } from '../src/plain.js';
/** A box with a 32-bit size and the given body parts. */
function box(type, ...parts) {
    const body = parts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(8 + body);
    new DataView(out.buffer).setUint32(0, 8 + body);
    out.set([...type].map((c) => c.charCodeAt(0)), 4);
    let at = 8;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
}
/** version + flags, then 32-bit words. */
function u32(version, ...words) {
    const out = new Uint8Array(4 + words.length * 4);
    const dv = new DataView(out.buffer);
    dv.setUint8(0, version);
    words.forEach((w, i) => {
        dv.setUint32(4 + i * 4, w);
    });
    return out;
}
const cat = (...parts) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
};
/** moov → trak → tkhd(track 1) + mdhd(timescale 15360) */
const init = box('moov', box('trak', box('tkhd', u32(0, 0, 0, 1)), box('mdia', box('mdhd', u32(0, 0, 0, 15360)))));
const fragment = (tfdt) => box('moof', box('traf', box('tfhd', u32(0, 1)), box('tfdt', cat(new Uint8Array([1, 0, 0, 0]), (() => {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setBigUint64(0, BigInt(tfdt));
    return b;
})()))));
const readTfdt = (moof) => {
    const dv = new DataView(moof.buffer, moof.byteOffset, moof.byteLength);
    const at = (p) => String.fromCharCode(moof[p + 4] ?? 0, moof[p + 5] ?? 0, moof[p + 6] ?? 0, moof[p + 7] ?? 0);
    for (let p = 8; p + 8 <= moof.length; p += dv.getUint32(p)) {
        if (at(p) !== 'traf')
            continue;
        for (let q = p + 8; q + 8 <= p + dv.getUint32(p); q += dv.getUint32(q)) {
            if (at(q) === 'tfdt')
                return Number(dv.getBigUint64(q + 12));
        }
    }
    return -1;
};
describe('the plain-file window (plan 173 step 2)', () => {
    it('reads a box list back', () => {
        const buf = cat(box('ftyp'), box('moov'), box('moof'));
        expect(boxes(buf).map((b) => b.type)).toEqual(['ftyp', 'moov', 'moof']);
    });
    it('reads each track timescale from the init segment', () => {
        expect([...trackTimescales(init)]).toEqual([[1, 15360]]);
    });
    it('moves a fragment onto the film timeline in its track timescale', () => {
        const moved = shiftFragment(fragment(0), 2.5, trackTimescales(init));
        // 2.5 s at 15360 = 38400
        expect(readTfdt(moved)).toBe(38400);
        // the original is untouched: windows are patched per append, never re-used
        expect(readTfdt(fragment(0))).toBe(0);
    });
    it('hands out the header once and whole moof+mdat pairs, even split across chunks', () => {
        const initBytes = box('ftyp', cat(init));
        const first = cat(fragment(0), box('mdat', new Uint8Array(16)));
        const second = cat(fragment(15360), box('mdat', new Uint8Array(8)));
        const stream = cat(initBytes, first, second);
        const got = [];
        const splitter = new BoxSplitter();
        splitter.onInit = (b) => got.push(`init:${b.length}`);
        splitter.onMedia = (b) => got.push(`media:${b.length}`);
        for (let i = 0; i < stream.length; i += 7)
            splitter.push(stream.subarray(i, i + 7));
        expect(got).toEqual([
            `init:${initBytes.length}`,
            `media:${first.length}`,
            `media:${second.length}`,
        ]);
    });
});
