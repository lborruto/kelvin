import { describe, expect, it, vi } from 'vitest';
import { Cache } from './roomdata.svelte';

describe('room data cache', () => {
  it('fetches once while fresh, again when stale; a failure keeps the last value', async () => {
    let t = 0;
    const c = new Cache<number>(1000, () => t);
    const fetch = vi.fn().mockResolvedValueOnce(1).mockRejectedValueOnce(new Error('x'));
    await c.load('k', fetch);
    await c.load('k', fetch);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(c.data.k).toEqual({ value: 1, error: false });
    t = 2000;
    await c.load('k', fetch);
    expect(c.data.k).toEqual({ value: 1, error: false });
    const g = vi.fn().mockRejectedValue(new Error('x'));
    await c.load('other', g);
    expect(c.data.other).toEqual({ value: null, error: true });
  });
  it('reset drops data and ignores answers of the previous session', async () => {
    const c = new Cache<number>(1000);
    let resolve!: (v: number) => void;
    const p = c.load('k', () => new Promise<number>((r) => (resolve = r)));
    c.reset();
    resolve(5);
    await p;
    expect(c.data.k).toBeUndefined();
  });
});

describe('room data retention and retries (CODE §3b)', () => {
  it('a failed first load is an error entry, retried after a jittered backoff; success clears it', async () => {
    let t = 0;
    const c = new Cache<number>(300_000, { now: () => t, random: () => 0 });
    const fetch = vi.fn().mockRejectedValue(new Error('x'));
    await c.load('a|s#1', fetch);
    expect(c.data['a|s#1']).toEqual({ value: null, error: true });
    t = 14_000; // random 0: half of the 30 s base
    await c.load('a|s#1', fetch);
    expect(fetch).toHaveBeenCalledTimes(1);
    t = 15_000;
    fetch.mockResolvedValue(3);
    await c.load('a|s#1', fetch);
    expect(c.data['a|s#1']).toEqual({ value: 3, error: false });
    expect(c.sizes.failures).toBe(0);
  });

  it('two keys per series, a cap on series (removed rooms), held keys kept; error entries leave with their key', async () => {
    const c = new Cache<number>(300_000, { now: () => 0, maxSeries: 3 });
    const release = c.hold('gone|day#0');
    await c.load('gone|day#0', () => Promise.reject(new Error('x')));
    for (const room of ['a', 'b', 'c', 'd']) for (let d = 0; d < 5; d++) await c.load(`${room}|day#${d}`, async () => d);
    expect(Object.keys(c.data).sort()).toEqual(['c|day#3', 'c|day#4', 'd|day#3', 'd|day#4', 'gone|day#0']);
    release();
    await c.load('e|day#0', async () => 0);
    expect(Object.keys(c.data).sort()).toEqual(['c|day#3', 'c|day#4', 'd|day#3', 'd|day#4', 'e|day#0']);
    expect(c.sizes).toEqual({ values: 5, stamps: 5, inflight: 0, failures: 0, keys: 5 });
  });

  it('a late answer for a dropped key does not bring it back', async () => {
    const c = new Cache<number>(300_000, { now: () => 0 });
    let resolve!: (v: number) => void;
    const p = c.load('a|day#0', () => new Promise<number>((r) => (resolve = r)));
    await c.load('a|day#1', async () => 1);
    await c.load('a|day#2', async () => 2);
    resolve(0);
    await p;
    expect(c.data['a|day#0']).toBeUndefined();
  });
});
