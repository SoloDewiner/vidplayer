import { describe, expect, it } from 'vitest';
import { pictureHeld } from '../src/player.ts';

// Plan 179 (downloader-extension): the sound plays on while the picture holds. Every other rule in
// the player reads the playhead, which keeps moving, so only the frames the screen shows can tell.
const base = {
  now: 10_000,
  shownAt: 9_000,
  shownT: 100,
  t: 100.5,
  paused: false,
  seeking: false,
  ended: false,
  visible: true,
};

describe('pictureHeld', () => {
  it('held: a second with no shown frame while the playhead moved on', () => {
    expect(pictureHeld(base)).toBe(true);
  });

  it('not held: frames are reaching the screen', () => {
    expect(pictureHeld({ ...base, shownAt: 9_800 })).toBe(false);
  });

  it('not held: the playhead has not moved past the last shown frame', () => {
    expect(pictureHeld({ ...base, shownT: 100.4, t: 100.5 })).toBe(false);
  });

  it('not held: a paused film shows no frames either', () => {
    expect(pictureHeld({ ...base, paused: true })).toBe(false);
  });

  it('not held: a seek owns the picture until it lands', () => {
    expect(pictureHeld({ ...base, seeking: true })).toBe(false);
  });

  it('not held: a hidden page is not composited, so it shows nothing by design', () => {
    expect(pictureHeld({ ...base, visible: false })).toBe(false);
  });

  it('not held: shown frames are unknown (no requestVideoFrameCallback)', () => {
    expect(pictureHeld({ ...base, shownAt: 0 })).toBe(false);
  });

  it('held: the decoder kept making frames while none reached the screen', () => {
    expect(pictureHeld({ ...base, decoded: 2_500, shownDecoded: 2_470 })).toBe(true);
  });

  it('not held: the decoder stopped too, so the film is starved and another rule owns it', () => {
    expect(pictureHeld({ ...base, decoded: 2_471, shownDecoded: 2_470 })).toBe(false);
  });
});
