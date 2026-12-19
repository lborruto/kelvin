import { describe, expect, it, vi } from 'vitest';
import type { HistoryPoint } from '#lib/api/types.js';
import { historyKey } from '#lib/cacheKeys.js';
import { averageByTs, HistoryCache } from './history.svelte';

describe('history', () => {
  it('averages radiators per timestamp and converts to ms', () => {
    expect(
      averageByTs([
        { radiator_id: 'a', ts: 100, temperature: 20, setpoint: 17, target: 20 },
        { radiator_id: 'b', ts: 100, temperature: 22, setpoint: 17, target: 20 },
        { radiator_id: 'a', ts: 200, temperature: null, setpoint: null, target: null }
      ])
    ).toMatchObject([
      { t: 100_000, v: 21, s: 17 },
      { t: 200_000, v: null, s: null }
    ]);
  });

  it('keeps the bucket range, the rate, the levels and each radiator, and no setpoint for a radiator that was off', () => {
    const [p] = averageByTs([
      { radiator_id: 'a', ts: 100, temperature: 19, setpoint: 20, target: 20, temperature_min: 18.5, temperature_max: 19.5,
        working_rate: 60, modes: ['program'], levels: ['comfort'] },
      { radiator_id: 'b', ts: 100, temperature: 21, setpoint: 0, target: null, temperature_min: 20, temperature_max: 22,
        working_rate: null, modes: ['off'], levels: [] }
    ]);
    expect(p).toMatchObject({ v: 20, s: 20, lo: 18.5, hi: 22, rate: 60, modes: ['off', 'program'], levels: ['comfort'] });
    expect(p.rads!.map((r) => [r.id, r.v, r.s])).toEqual([['a', 19, 20], ['b', 21, null]]);
  });

  it('caches per key and dedupes in-flight loads', async () => {
    const fetcher = vi.fn().mockResolvedValue([{ radiator_id: 'a', ts: 1, temperature: 20, setpoint: 17, target: 20 }]);
    let now = 0;
    const cache = new HistoryCache(fetcher, () => now);
    await Promise.all([cache.load('k', ['a'], 0, 1000, 900), cache.load('k', ['a'], 0, 1000, 900)]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(['a'], 0, 1, 900);
    expect(cache.data.k).toHaveLength(1);
    now = 299_000;
    await cache.load('k', ['a'], 0, 1000, 900);
    expect(fetcher).toHaveBeenCalledTimes(1);
    now = 301_000;
    await cache.load('k', ['a'], 0, 1000, 900);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

it('a fetch still in flight at reset() never writes into the new session', async () => {
  let resolve!: (rows: HistoryPoint[]) => void;
  const fetcher = vi
    .fn<() => Promise<HistoryPoint[]>>()
    .mockImplementationOnce(() => new Promise<HistoryPoint[]>((r) => (resolve = r)))
    .mockResolvedValue([]);
  const cache = new HistoryCache(fetcher, () => 1_000);
  const p = cache.load('k', ['a'], 0, 3_600_000, 300);
  cache.reset();
  resolve([{ radiator_id: 'a', ts: 60, temperature: 20, setpoint: 19, target: 19 }]);
  await p;
  expect(cache.data).toEqual({});
  await cache.load('k', ['a'], 0, 3_600_000, 300);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

describe('history follows the radiators (CODE §2)', () => {
  type Rows = HistoryPoint[];
  const reading = (id: string, temperature: number): Rows => [{ radiator_id: id, ts: 60, temperature, setpoint: 19, target: 19 }];
  const deferred = () => {
    const calls: { ids: string[]; step: number; resolve: (r: Rows) => void; reject: (e: Error) => void }[] = [];
    const fetcher = vi.fn((ids: string[], _s: number, _e: number, step: number) => new Promise<Rows>((resolve, reject) => calls.push({ ids, step, resolve, reject })));
    return { calls, fetcher };
  };
  const key = (radiators: string[], window = 'day', step = 900) => historyKey({ room: 'salon', window, anchor: 0, step, radiators });

  it('A → B within the freshness interval loads B at once', async () => {
    const { calls, fetcher } = deferred();
    let now = 0;
    const cache = new HistoryCache(fetcher, () => now);
    const pa = cache.load(key(['A']), ['A'], 0, 3_600_000, 900);
    calls[0].resolve(reading('A', 18));
    await pa;
    now = 60_000;
    const pb = cache.load(key(['B']), ['B'], 0, 3_600_000, 900);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(calls[1].ids).toEqual(['B']);
    calls[1].resolve(reading('B', 22));
    await pb;
    expect(cache.data[key(['B'])][0].v).toBe(22);
  });

  it('A → B while A is still pending: B is its own request, and A resolving last changes neither chart nor last reading', async () => {
    const { calls, fetcher } = deferred();
    const cache = new HistoryCache(fetcher, () => 0);
    const chartA = cache.load(key(['A']), ['A'], 0, 3_600_000, 900);
    const lastA = cache.load(key(['A'], 'last'), ['A'], 0, 3_600_000, 900);
    const chartB = cache.load(key(['B']), ['B'], 0, 3_600_000, 900);
    const lastB = cache.load(key(['B'], 'last'), ['B'], 0, 3_600_000, 900);
    expect(calls.map((c) => c.ids)).toEqual([['A'], ['A'], ['B'], ['B']]);
    calls[2].resolve(reading('B', 22));
    calls[3].resolve(reading('B', 22));
    await Promise.all([chartB, lastB]);
    calls[0].resolve(reading('A', 18));
    calls[1].resolve(reading('A', 18));
    await Promise.all([chartA, lastA]);
    expect(cache.data[key(['B'])][0].v).toBe(22);
    expect(cache.data[key(['B'], 'last')][0].v).toBe(22);
  });

  it('a reorder or a rename reuses the cache; only a step change asks again', async () => {
    const fetcher = vi.fn().mockResolvedValue(reading('A', 20));
    const cache = new HistoryCache(fetcher, () => 0);
    await cache.load(key(['A', 'B']), ['A', 'B'], 0, 3_600_000, 900);
    await cache.load(key(['B', 'A']), ['B', 'A'], 0, 3_600_000, 900); // reorder (a rename changes no id)
    expect(fetcher).toHaveBeenCalledTimes(1);
    await cache.load(key(['A', 'B'], 'day', 300), ['A', 'B'], 0, 3_600_000, 300);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('Maison and its sheet share one request for the same room, day and step', async () => {
    const { calls, fetcher } = deferred();
    const cache = new HistoryCache(fetcher, () => 0);
    const maison = cache.load(key(['B', 'A']), ['B', 'A'], 0, 3_600_000, 900);
    const sheet = cache.load(key(['A', 'B']), ['A', 'B'], 0, 3_600_000, 900);
    expect(fetcher).toHaveBeenCalledTimes(1);
    calls[0].resolve(reading('A', 20));
    await Promise.all([maison, sheet]);
  });
});

describe('history retention (CODE §3b)', () => {
  const key = (anchor: number, room = 'salon', window = 'day') => historyKey({ room, window, anchor, step: 900, radiators: ['a'] });
  const rows = [{ radiator_id: 'a', ts: 60, temperature: 20, setpoint: 19, target: 19 }];

  it('keeps the current and the previous key of a series; values, stamps and requests go together', async () => {
    const cache = new HistoryCache(vi.fn().mockResolvedValue(rows), () => 0);
    for (let d = 0; d < 30; d++) await cache.load(key(d), ['a'], 0, 1, 900);
    expect(Object.keys(cache.data)).toEqual([key(28), key(29)]);
    expect(cache.sizes).toEqual({ values: 2, stamps: 2, inflight: 0, failures: 0, keys: 2 });
  });

  it('a held key survives, a late answer for a dropped key is not written, and never removes a newer request', async () => {
    const resolvers: ((r: HistoryPoint[]) => void)[] = [];
    const fetcher = vi.fn(() => new Promise<HistoryPoint[]>((r) => resolvers.push(r)));
    const cache = new HistoryCache(fetcher, () => 0);
    const release = cache.hold(key(0));
    const old = cache.load(key(0), ['a'], 0, 1, 900); // request 0
    const dropped = cache.load(key(1), ['a'], 0, 1, 900); // request 1
    cache.load(key(2), ['a'], 0, 1, 900); // request 2
    cache.load(key(3), ['a'], 0, 1, 900); // request 3: key 1 leaves (key 0 is held)
    resolvers[1](rows);
    await dropped;
    expect(cache.data[key(1)]).toBeUndefined();
    expect(cache.sizes.keys).toBe(3);
    release(); // the reader closed: key 0 leaves with its request
    expect(cache.sizes.inflight).toBe(2);
    const again = cache.load(key(0), ['a'], 0, 1, 900); // asked again: a new request (4)
    expect(fetcher).toHaveBeenCalledTimes(5);
    resolvers[0]([{ ...rows[0], temperature: 1 }]); // the old one lands late
    await old;
    expect(cache.data[key(0)]).toBeUndefined();
    expect(cache.sizes.inflight).toBe(2); // keys 3 and 0: the newer request for key 0 is still awaited (key 2 left)
    resolvers[4](rows);
    await again;
    expect(cache.data[key(0)][0].v).toBe(20);
  });

  it('a failing read is retried with a capped, jittered backoff, not on every tick', async () => {
    let now = 0;
    const fetcher = vi.fn().mockRejectedValue(new Error('down'));
    const cache = new HistoryCache(fetcher, () => now, { random: () => 1 });
    for (let i = 0; i < 60; i++) {
      await cache.load(key(0), ['a'], 0, 1, 900);
      now += 60_000;
    }
    // Tries at 0, 1, 2, 4, 8, 16, 26, 36, 46, 56 min (30 s doubling, capped at 10 min) instead of 60.
    expect(fetcher).toHaveBeenCalledTimes(10);
    fetcher.mockResolvedValue(rows);
    now += 10 * 60_000;
    await cache.load(key(0), ['a'], 0, 1, 900);
    expect(cache.data[key(0)]).toHaveLength(1);
    expect(cache.sizes.failures).toBe(0);
  });
});
