import { describe, expect, it } from 'vitest';
import { attachEngine } from '../src/engine.ts';

// Plan 161 (downloader-extension): a 5 s step back sent the film to 0:00. Opening a source resets
// the element's playhead to 0 at once, so a second reopen before the first one's metadata arrived
// resumed at 0.
function fakeVideo() {
  const l = new Map<string, Set<() => void>>();
  const v = {
    currentTime: 0,
    paused: false,
    error: null,
    dataset: {} as Record<string, string>,
    readyState: 4,
    buffered: { length: 0, start: () => 0, end: () => 0 },
    _src: '',
    get src() {
      return v._src;
    },
    set src(x: string) {
      v._src = x;
      v.currentTime = 0; // what the browser does when a source is opened
    },
    addEventListener: (n: string, f: () => void) => {
      if (!l.has(n)) l.set(n, new Set());
      l.get(n)?.add(f);
    },
    removeEventListener: (n: string, f: () => void) => l.get(n)?.delete(f),
    play: () => Promise.resolve(),
    emit: (n: string) => {
      for (const f of [...(l.get(n) ?? [])]) f();
    },
  };
  return v;
}

describe('engine.reopen', () => {
  it('a second reopen before the film is open again resumes at the first place, not 0', async () => {
    const v = fakeVideo();
    const e = await attachEngine(
      v as unknown as HTMLVideoElement,
      { url: 'https://x.test/film.mp4', kind: 'file' } as never,
      { onLevels() {} } as never,
    );
    v.currentTime = 85; // the viewer stepped back to 1:25
    e.reopen?.();
    expect(v.src).toContain('#t=85.00');
    e.reopen?.(); // the playhead now reads 0: the browser has not delivered metadata yet
    expect(v.src).toContain('#t=85.00');
    v.emit('loadedmetadata');
    expect(v.currentTime).toBe(85);
  });
});
