import { describe, expect, it } from 'vitest';
import { formatTime, loadPercent, mergeRanges } from '../src/math.ts';

describe('mergeRanges', () => {
  it('joins touching and overlapping ranges, keeps disjoint ones', () => {
    expect(
      mergeRanges([
        { start: 30, end: 40 },
        { start: 0, end: 10 },
        { start: 10.05, end: 20 },
        { start: 15, end: 18 },
      ]),
    ).toEqual([
      { start: 0, end: 20 },
      { start: 30, end: 40 },
    ]);
  });
  it('joins fragment-sized gaps when asked (plan 136)', () => {
    const r = [
      { start: 0, end: 9.9 },
      { start: 10.3, end: 20 },
    ];
    expect(mergeRanges(r)).toHaveLength(2);
    expect(mergeRanges(r, 0.5)).toEqual([{ start: 0, end: 20 }]);
  });
  it('drops empty ranges and does not mutate its input', () => {
    const input = [
      { start: 5, end: 5 },
      { start: 1, end: 2 },
    ];
    expect(mergeRanges(input)).toEqual([{ start: 1, end: 2 }]);
    expect(input[0]).toEqual({ start: 5, end: 5 });
  });
});

describe('loadPercent', () => {
  const r = (start: number, end: number) => [{ start, end }];
  it('is 0 with nothing loaded at the position', () => {
    expect(loadPercent([], 0, 100)).toBe(0);
    expect(loadPercent(r(0, 20), 50, 100)).toBe(0);
  });
  it('grows with the seconds loaded ahead of the position', () => {
    expect(loadPercent(r(50, 52.5), 50, 100)).toBe(25);
    expect(loadPercent(r(50, 55), 50, 100)).toBe(50);
    expect(loadPercent(r(50, 60), 50, 100)).toBe(100);
  });
  it('counts the bytes of the piece in flight, so it climbs between whole pieces', () => {
    const f = (frac: number) => ({ start: 50, dur: 2, frac });
    expect(loadPercent([], 50, 100, 5, f(0))).toBe(0);
    expect(loadPercent([], 50, 100, 5, f(0.5))).toBe(20);
    // a short piece never means 100 %: the target stays the whole window (plan 163)
    expect(loadPercent([], 50, 100, 5, f(1))).toBe(40);
    expect(loadPercent(r(50, 52), 50, 100, 5, { start: 52, dur: 2, frac: 0.5 })).toBe(60);
    // a piece far from the playhead does not count
    expect(loadPercent([], 50, 100, 5, { start: 70, dur: 2, frac: 0.9 })).toBe(0);
  });
  it('caps at 100 and uses a shorter window near the end', () => {
    expect(loadPercent(r(0, 90), 10, 100)).toBe(100);
    expect(loadPercent(r(95, 97.5), 95, 100)).toBe(50);
    expect(loadPercent([], 100, 100)).toBe(100);
  });
  it('counts a range that starts just after the position', () => {
    expect(loadPercent(r(50.2, 60), 50, 100)).toBeGreaterThan(90);
  });
  it('treats a live stream (no duration) as a full window', () => {
    expect(loadPercent(r(5, 10), 5, Number.POSITIVE_INFINITY, 10)).toBe(50);
  });
  it('honours a custom window', () => {
    expect(loadPercent(r(0, 5), 0, 100, 5)).toBe(100);
  });
});

describe('formatTime', () => {
  it('formats m:ss and h:mm:ss', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(75)).toBe('1:15');
    expect(formatTime(3725)).toBe('1:02:05');
  });
  it('always gives hours when asked, and survives bad input', () => {
    expect(formatTime(42, true)).toBe('0:00:42');
    expect(formatTime(Number.NaN)).toBe('0:00');
    expect(formatTime(-3)).toBe('0:00');
  });
});

describe('loadPercent seams (owner 2026-11-16, loader over far-ahead data)', () => {
  it('a 0.3 s seam between pieces does not cap the number at the first piece', () => {
    const r = [
      { start: 156, end: 160.4 },
      { start: 160.7, end: 245 },
    ];
    expect(loadPercent(r, 156, 720, 5)).toBe(100);
  });
});
