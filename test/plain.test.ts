import { afterEach, describe, expect, it } from 'vitest';
import {
  BoxSplitter,
  boxes,
  fragmentStart,
  shiftFragment,
  stallingFetch,
  trackTimescales,
} from '../src/plain.ts';

/** A box with a 32-bit size and the given body parts. */
function box(type: string, ...parts: Uint8Array[]): Uint8Array {
  const body = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(8 + body);
  new DataView(out.buffer).setUint32(0, 8 + body);
  out.set(
    [...type].map((c) => c.charCodeAt(0)),
    4,
  );
  let at = 8;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** version + flags, then 32-bit words. */
function u32(version: number, ...words: number[]): Uint8Array {
  const out = new Uint8Array(4 + words.length * 4);
  const dv = new DataView(out.buffer);
  dv.setUint8(0, version);
  words.forEach((w, i) => {
    dv.setUint32(4 + i * 4, w);
  });
  return out;
}

const cat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/** moov → trak → tkhd(track 1) + mdhd(timescale 15360) */
const init = box(
  'moov',
  box('trak', box('tkhd', u32(0, 0, 0, 1)), box('mdia', box('mdhd', u32(0, 0, 0, 15360)))),
);

const fragment = (tfdt: number) =>
  box(
    'moof',
    box(
      'traf',
      box('tfhd', u32(0, 1)),
      box(
        'tfdt',
        cat(
          new Uint8Array([1, 0, 0, 0]),
          (() => {
            const b = new Uint8Array(8);
            new DataView(b.buffer).setBigUint64(0, BigInt(tfdt));
            return b;
          })(),
        ),
      ),
    ),
  );

const readTfdt = (moof: Uint8Array) => {
  const dv = new DataView(moof.buffer, moof.byteOffset, moof.byteLength);
  const at = (p: number) =>
    String.fromCharCode(moof[p + 4] ?? 0, moof[p + 5] ?? 0, moof[p + 6] ?? 0, moof[p + 7] ?? 0);
  for (let p = 8; p + 8 <= moof.length; p += dv.getUint32(p)) {
    if (at(p) !== 'traf') continue;
    for (let q = p + 8; q + 8 <= p + dv.getUint32(p); q += dv.getUint32(q)) {
      if (at(q) === 'tfdt') return Number(dv.getBigUint64(q + 12));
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

  it('reads a fragment’s place on the film, so held film is never appended twice', () => {
    // A window trimmed to 2.5 s writes its fragment at 0; it belongs at 2.5 s on the film.
    expect(
      fragmentStart(shiftFragment(fragment(0), 2.5, trackTimescales(init)), trackTimescales(init)),
    ).toBe(2.5);
    // Two tracks in one fragment: the earliest of them wins, in its own timescale.
    const scales = trackTimescales(init);
    scales.set(2, 48000);
    const two = box(
      'moof',
      box(
        'traf',
        box('tfhd', u32(0, 1)),
        box(
          'tfdt',
          cat(
            new Uint8Array([1, 0, 0, 0]),
            (() => {
              const b = new Uint8Array(8);
              new DataView(b.buffer).setBigUint64(0, 38400n);
              return b;
            })(),
          ),
        ),
      ),
      box(
        'traf',
        box('tfhd', u32(0, 2)),
        box(
          'tfdt',
          cat(
            new Uint8Array([1, 0, 0, 0]),
            (() => {
              const b = new Uint8Array(8);
              new DataView(b.buffer).setBigUint64(0, 24000n);
              return b;
            })(),
          ),
        ),
      ),
    );
    expect(fragmentStart(two, scales)).toBe(0.5);
  });

  it('hands out the header once and whole moof+mdat pairs, even split across chunks', () => {
    const initBytes = box('ftyp', cat(init));
    const first = cat(fragment(0), box('mdat', new Uint8Array(16)));
    const second = cat(fragment(15360), box('mdat', new Uint8Array(8)));
    const stream = cat(initBytes, first, second);
    const got: string[] = [];
    const splitter = new BoxSplitter();
    splitter.onInit = (b) => got.push(`init:${b.length}`);
    splitter.onMedia = (b) => got.push(`media:${b.length}`);
    for (let i = 0; i < stream.length; i += 7) splitter.push(stream.subarray(i, i + 7));
    expect(got).toEqual([
      `init:${initBytes.length}`,
      `media:${first.length}`,
      `media:${second.length}`,
    ]);
  });
});

describe('stallingFetch (plan 180)', () => {
  const orig = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = orig;
  });

  /** A stand-in server: `open` decides the response, honouring the abort signal. */
  const serve = (open: (signal: AbortSignal) => Promise<Response>) => {
    globalThis.fetch = ((_input: unknown, init?: RequestInit) => {
      const signal = init?.signal;
      if (!signal) throw new Error('the guard must always pass a signal');
      return Promise.race([
        open(signal),
        new Promise<Response>((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
        ),
      ]);
    }) as typeof fetch;
  };

  it('aborts a body that stops sending, so the read fails instead of parking', async () => {
    serve(async (signal) => {
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(new Uint8Array([1]));
          // and then nothing: a socket the link took away, which only the abort ends
          signal.addEventListener('abort', () => c.error(signal.reason), { once: true });
        },
      });
      return new Response(body, { status: 206 });
    });
    const res = await stallingFetch(40)('https://x.test/f.mp4');
    const reader = res.body?.getReader();
    expect((await reader?.read())?.value).toEqual(new Uint8Array([1]));
    await expect(reader?.read()).rejects.toBeTruthy();
  });

  it('leaves a slow but alive body alone: the timer restarts on every chunk', async () => {
    serve(async () => {
      let sent = 0;
      const body = new ReadableStream<Uint8Array>({
        async pull(c) {
          await new Promise((r) => setTimeout(r, 10));
          sent++;
          c.enqueue(new Uint8Array([7]));
          if (sent >= 6) c.close();
        },
      });
      return new Response(body, { status: 206 });
    });
    const res = await stallingFetch(60)('https://x.test/f.mp4');
    const reader = res.body?.getReader();
    let n = 0;
    for (;;) {
      const { value, done } = (await reader?.read()) ?? { done: true };
      if (done) break;
      if (value) n += value.length;
    }
    expect(n).toBe(6);
  });

  it('aborts a connection that never answers', async () => {
    serve(
      async (signal) =>
        new Promise<Response>((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
    );
    await expect(stallingFetch(40)('https://x.test/f.mp4')).rejects.toBeTruthy();
  });

  it('keeps the status and the url readable by the caller', async () => {
    serve(async () => new Response(new Uint8Array([1, 2]), { status: 206 }));
    const res = await stallingFetch()('https://x.test/f.mp4');
    expect(res.status).toBe(206);
    expect((await res.arrayBuffer()).byteLength).toBe(2);
  });
});
