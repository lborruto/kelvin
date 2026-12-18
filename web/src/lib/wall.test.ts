import { describe, expect, it } from 'vitest';
import { isNight, wallFresh, wallOrder } from './wall';

const paris = (iso: string) => Date.parse(iso); // the instants below are written in UTC, Paris = UTC+1 in winter

describe('wall display order', () => {
  it('seeds the order from the house on first use', () => {
    expect(wallOrder(['a', 'b', 'c'], [])).toEqual({ order: ['a', 'b', 'c'], save: ['a', 'b', 'c'] });
  });
  it('keeps the saved places and adds a new room last', () => {
    expect(wallOrder(['a', 'b', 'c', 'd'], ['c', 'a', 'b'])).toEqual({ order: ['c', 'a', 'b', 'd'], save: ['c', 'a', 'b', 'd'] });
  });
  it('never changes when nothing is new, and keeps a room that left so it comes back to its place', () => {
    expect(wallOrder(['a', 'c'], ['c', 'b', 'a'])).toEqual({ order: ['c', 'a'], save: null });
    expect(wallOrder(['a', 'b', 'c'], ['c', 'b', 'a']).order).toEqual(['c', 'b', 'a']);
  });
});

describe('wall display night', () => {
  it('runs from 22:00 to 07:00 Paris time', () => {
    expect(isNight(paris('2026-12-18T20:59:00Z'))).toBe(false); // 21:59
    expect(isNight(paris('2026-12-18T21:00:00Z'))).toBe(true); // 22:00
    expect(isNight(paris('2026-12-19T05:59:00Z'))).toBe(true); // 06:59
    expect(isNight(paris('2026-12-19T06:00:00Z'))).toBe(false); // 07:00
  });
});

describe('wall display freshness', () => {
  const now = 10_000_000;
  it('says live only with an open stream and a reading within its cadence', () => {
    expect(wallFresh({ connection: 'open', readingAt: now - 60_000 }, now)).toBe('live');
    expect(wallFresh({ connection: 'open', readingAt: now - 16 * 60_000 }, now)).toBe('old');
    expect(wallFresh({ connection: 'open', readingAt: null }, now)).toBe('old');
  });
  it('checks after a wake and says when the connection is lost', () => {
    expect(wallFresh({ connection: 'connecting', readingAt: now }, now)).toBe('checking');
    expect(wallFresh({ connection: 'reconnecting', readingAt: now }, now)).toBe('lost');
  });
});
