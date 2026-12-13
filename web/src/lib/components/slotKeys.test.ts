import { describe, expect, it } from 'vitest';
import { slotKeys } from './slotKeys.js';

const a = { start: 360, end: 480 };
const b = { start: 720, end: 840 };
const c = { start: 1020, end: 1380 };

describe('slotKeys', () => {
  it('a period dragged or another day of the same count keeps its keys', () => {
    const keys = slotKeys();
    const first = keys([a, c]);
    expect(new Set(first).size).toBe(2);
    expect(keys([{ start: 390, end: 510 }, c])).toEqual(first);
    expect(keys([b, { start: 1200, end: 1260 }])).toEqual(first);
  });

  it('one added in the middle is the only new key; one removed takes only its key away', () => {
    const keys = slotKeys();
    const [ka, kc] = keys([a, c]);
    const added = keys([a, b, c]);
    expect(added[0]).toBe(ka);
    expect(added[2]).toBe(kc);
    expect([ka, kc]).not.toContain(added[1]);
    expect(keys([b, c])).toEqual([added[1], kc]);
    expect(keys([b])).toEqual([added[1]]);
    expect(keys([])).toEqual([]);
  });

  it('a different day with another count goes by position: the tail arrives or leaves', () => {
    const keys = slotKeys();
    const one = keys([a]);
    const three = keys([{ start: 0, end: 60 }, b, c]);
    expect(three[0]).toBe(one[0]);
    expect(new Set(three).size).toBe(3);
    expect(keys([c])).toEqual([three[0]]);
  });
});
