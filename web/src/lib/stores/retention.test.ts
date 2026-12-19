import { describe, expect, it } from 'vitest';
import type { HistoryPoint } from '#lib/api/types.js';
import { activityKey, dutyHouse, dutyKey, historyKey, rollingWindow } from '#lib/cacheKeys.js';
import { parisMidnight } from '#lib/time.js';
import { VIEW } from '#lib/weather.fixture.js';
import { HistoryCache } from './history.svelte';
import { Retention, RETRY_CAP_MS, retryAt } from './retention';
import { Cache } from './roomdata.svelte';
import { WeatherStore } from './weather.svelte';

const H = 3_600_000;
const D = 86_400_000;
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('Retention', () => {
  it('drops beyond two keys per series and the least recent series beyond the cap; holds win', () => {
    const dropped: string[] = [];
    const r = new Retention((k) => dropped.push(k), { maxSeries: 2 });
    r.touch('a#1');
    r.touch('a#2');
    r.touch('a#1'); // back to the previous one: nothing leaves
    r.touch('a#3');
    expect(dropped).toEqual(['a#2']);
    r.touch('b#1');
    r.touch('c#1');
    expect(dropped).toEqual(['a#2', 'a#3', 'a#1']);
    const release = r.hold('b#1');
    r.touch('d#1');
    expect(r.retained('b#1')).toBe(true);
    expect(r.retained('c#1')).toBe(false);
    release();
    r.touch('e#1');
    expect(r.retained('b#1')).toBe(false);
    expect(r.seriesCount).toBe(2);
  });

  it('retry delays double from 30 s, are capped at 10 min, and are jittered between half and the whole delay', () => {
    expect(retryAt(0, 1, () => 1)).toBe(30_000);
    expect(retryAt(0, 1, () => 0)).toBe(15_000);
    expect(retryAt(0, 3, () => 1)).toBe(120_000);
    expect(retryAt(0, 50, () => 1)).toBe(RETRY_CAP_MS);
  });
});

/**
 * The acceptance run of CODE §3b: thirty Paris days, eight rooms on Maison (desktop: a day sparkline each), one room
 * sheet open every day on alternating ranges, every fifth read failing, a radiator moving on day 10, a weather place
 * change on day 15, then a logout with requests pending. The caches hold a documented maximum and plateau; nothing
 * is written after the logout.
 */
describe('client caches over a long session (acceptance)', () => {
  it('stay bounded, plateau, and write nothing after logout', async () => {
    const t0 = Date.UTC(2026, 10, 30, 23); // Paris midnight, 1 December 2026
    let now = t0;
    let calls = 0;
    const pending: (() => void)[] = [];
    let hold = false; // logout phase: answers wait until released
    const answer = <T>(v: T) => {
      calls++;
      if (hold) return new Promise<T>((r) => pending.push(() => r(v)));
      return calls % 5 === 0 ? Promise.reject(new Error('down')) : Promise.resolve(v);
    };
    const row: HistoryPoint = { radiator_id: 'r0', ts: 60, temperature: 20, setpoint: 19, target: 19 };
    const history = new HistoryCache(() => answer([row]), () => now, { random: () => 0.5 });
    const activity = new Cache<number>(300_000, { now: () => now, random: () => 0.5 });
    const duty = new Cache<number>(600_000, { now: () => now, random: () => 0.5 });
    const weather = new WeatherStore();
    weather.random = () => 0.5;
    weather.apply(VIEW);

    const rooms = Array.from({ length: 8 }, (_, i) => ({ id: `room${i}`, radiator_ids: [`r${i}`] }));
    const ranges = [
      { range: 'day', days: 1, step: 900 },
      { range: 'week', days: 7, step: 3600 },
      { range: 'month', days: 30, step: 21600 }
    ];
    const total = () => {
      const [h, a, d, w] = [history.sizes, activity.sizes, duty.sizes, weather.sizes];
      return {
        history: h.values,
        activity: a.values,
        duty: d.values,
        weather: w.entries,
        auxiliary: h.stamps + h.failures + h.inflight + a.stamps + a.failures + a.inflight + d.stamps + d.failures + d.inflight + w.tokens + w.failures
      };
    };
    const snapshots: Record<number, ReturnType<typeof total>> = {};

    for (let day = 0; day < 30; day++) {
      if (day === 10) rooms[1].radiator_ids = ['r1', 'r0']; // a radiator moves from room0 to room1
      if (day === 10) rooms[0].radiator_ids = [];
      if (day === 15) weather.placeChanged();
      const sheet = rooms[day % 8];
      const { range, days, step } = ranges[day % 3];
      const releases: (() => void)[] = [];
      for (let hour = 0; hour < 24; hour++) {
        now = t0 + day * D + hour * H + 7 * 60_000;
        const midnight = parisMidnight(now);
        for (const r of rooms) {
          const k = historyKey({ room: r.id, window: 'day', anchor: midnight, step: 900, radiators: r.radiator_ids });
          void history.load(k, r.radiator_ids, midnight, now, 900);
        }
        const start = range === 'day' ? midnight : now - days * D;
        const hk = historyKey({ room: sheet.id, window: range, anchor: range === 'day' ? midnight : Math.floor(now / H), step, radiators: sheet.radiator_ids });
        void history.load(hk, sheet.radiator_ids, start, now, step);
        const ak = activityKey(sheet.id, range, range === 'day' ? midnight : rollingWindow(now, days).start, now, sheet.radiator_ids);
        void activity.load(ak, () => answer(1));
        const dk = dutyKey(midnight, now, dutyHouse(rooms, () => 1000));
        if (range === 'day') void duty.load(dk, () => answer(1));
        const wk = `out|${range}#${range === 'day' ? midnight : Math.floor(now / H)}`;
        weather.hourly(wk, start, now, () => answer({ step: 3600, points: [{ ts: now / 1000, t: 5, model: 'arome_hd' }] }), now);
        releases.push(history.hold(hk), activity.hold(ak), weather.hold(wk));
        await flush();
      }
      releases.forEach((f) => f()); // the sheet closes at night
      if ([1, 6, 26, 29].includes(day)) snapshots[day + 1] = total();
    }

    // Documented maximum (CLAUDE.md « Client caches »): 2 keys × 64 series per cache (16 for weather), plus held keys.
    for (const s of Object.values(snapshots)) {
      expect(s.history).toBeLessThanOrEqual(128);
      expect(s.activity).toBeLessThanOrEqual(128);
      expect(s.duty).toBeLessThanOrEqual(128);
      expect(s.weather).toBeLessThanOrEqual(32);
    }
    // Each key carries at most a timestamp, a retry state and a request (weather: a request token and a retry).
    for (const s of Object.values(snapshots)) expect(s.auxiliary).toBeLessThanOrEqual(3 * (s.history + s.activity + s.duty) + 2 * s.weather);
    // Every combination of room and range has been opened by day 24: the values no longer grow.
    const values = ({ auxiliary: _, ...v }: (typeof snapshots)[number]) => v;
    expect(values(snapshots[30])).toEqual(values(snapshots[27]));
    // Eight Maison series and three per opened room at most: 8 × 2 day keys + 8 × 2 × 2 week/month keys.
    expect(snapshots[30].history).toBeLessThanOrEqual(48);
    // Days 2, 7 and 30 of the same workload (before CODE §3b the Maison sparklines alone kept 8 a day: 240 by day 30).
    expect([values(snapshots[2]), values(snapshots[7]), values(snapshots[30])]).toEqual([
      { history: 17, activity: 4, duty: 2, weather: 3 },
      { history: 22, activity: 14, duty: 2, weather: 6 },
      { history: 42, activity: 48, duty: 2, weather: 6 }
    ]);

    // Logout with requests pending: nothing lands afterwards.
    hold = true;
    now += 20 * 60_000;
    const midnight = parisMidnight(now);
    for (const r of rooms) void history.load(historyKey({ room: r.id, window: 'day', anchor: midnight, step: 900, radiators: r.radiator_ids }), r.radiator_ids, midnight, now, 900);
    void activity.load(activityKey('room0', 'week', 0, now, ['r9']), () => answer(1));
    void duty.load(dutyKey(midnight, now, 'x'), () => answer(1));
    weather.hourly('out|week#late', 0, now, () => answer({ step: 3600, points: [] }), now);
    expect(pending.length).toBeGreaterThan(0);
    history.reset();
    activity.reset();
    duty.reset();
    weather.reset();
    pending.forEach((f) => f());
    await flush();
    expect(history.data).toEqual({});
    expect(activity.data).toEqual({});
    expect(duty.data).toEqual({});
    expect(weather.entries).toEqual({});
    expect(history.sizes).toEqual({ values: 0, stamps: 0, inflight: 0, failures: 0, keys: 0 });
    expect(activity.sizes).toEqual({ values: 0, stamps: 0, inflight: 0, failures: 0, keys: 0 });
  });
});
