import { describe, expect, it } from 'vitest';
import { activityKey, BUCKET_MS, dutyHouse, dutyKey, historyKey, radiatorSet, roomEnergyKey, rollingWindow, seriesOf } from './cacheKeys';
import { Cache } from './stores/roomdata.svelte';
import { addParisDays, parisMidnight } from './time';

const H = 3_600_000;
const D = 86_400_000;
const hk = (radiators: string[], step = 900, anchor = 0, window = 'day') => historyKey({ room: 'salon', window, anchor, step, radiators });

describe('history keys', () => {
  it('a reorder, a duplicate or a rename keeps the key; another radiator or another step does not', () => {
    expect(radiatorSet(['b', 'a', 'b'])).toBe('a,b');
    expect(hk(['a', 'b'])).toBe(hk(['b', 'a']));
    expect(hk(['a', 'b'])).toBe(hk(['a', 'b', 'a']));
    expect(hk(['a'])).not.toBe(hk(['b']));
    expect(hk(['a'])).not.toBe(hk(['a', 'b']));
    expect(hk(['a'], 900)).not.toBe(hk(['a'], 3600));
    // The room's name is not in it: a rename is the same key.
    expect(hk(['a'])).not.toContain('Salon');
  });

  it('the series is the room and the window, whatever the date, step or radiators', () => {
    expect(seriesOf(hk(['a'], 900, 1))).toBe(seriesOf(hk(['b'], 3600, 2)));
    expect(seriesOf(hk(['a'], 900, 1, 'day'))).not.toBe(seriesOf(hk(['a'], 900, 1, 'week')));
    expect(seriesOf('plain')).toBe('plain');
  });

  it('room energy and duty follow the radiators; duty also their power', () => {
    expect(roomEnergyKey('salon', 7, 0, ['a', 'b'])).toBe(roomEnergyKey('salon', 7, 1_799_999, ['b', 'a']));
    expect(roomEnergyKey('salon', 7, 0, ['a'])).not.toBe(roomEnergyKey('salon', 7, 0, ['a', 'b']));
    const rooms = [
      { id: 'salon', radiator_ids: ['b', 'a'] },
      { id: 'bureau', radiator_ids: ['c'] }
    ];
    const power = (w: number) => (id: string) => (id === 'a' ? w : 1000);
    const house = dutyHouse(rooms, power(1500));
    expect(house).toBe(dutyHouse([...rooms].reverse(), power(1500)));
    expect(house).not.toBe(dutyHouse(rooms, power(2000)));
    expect(house).not.toBe(dutyHouse([{ id: 'salon', radiator_ids: ['a'] }, { id: 'bureau', radiator_ids: ['b', 'c'] }], power(1500)));
    expect(dutyKey(0, 0, house)).toBe(dutyKey(0, 899_999, house));
    expect(dutyKey(0, 0, house)).not.toBe(dutyKey(0, 900_000, house));
  });
});

describe('activity windows (CODE §3a)', () => {
  const t0 = Date.UTC(2026, 11, 2, 23, 0); // Paris midnight, 3 December

  it('a rolling window moves both ends together, once per bucket, and never ends after now', () => {
    const a = rollingWindow(t0 + 7 * 60_000, 7);
    const b = rollingWindow(t0 + 9 * 60_000, 7);
    const c = rollingWindow(t0 + 10 * 60_000, 7);
    expect(a).toEqual(b); // same bucket: same window
    expect(c.start - a.start).toBe(BUCKET_MS); // adjacent bucket: both ends move by one bucket
    expect(c.end - a.end).toBe(BUCKET_MS);
    expect(a.end).toBeLessThanOrEqual(t0 + 7 * 60_000);
    expect(a.end - a.start).toBe(7 * D);
  });

  it('a mid-bucket mount keeps its key until the next bucket; adjacent buckets differ', () => {
    for (const range of ['day', 'week', 'month']) {
      const mount = t0 + 2 * H + 2 * 60_000 + 17_000; // 2 min 17 s into a bucket
      const k = (now: number) => activityKey('salon', range, range === 'day' ? parisMidnight(now) : 0, now, ['a']);
      expect(k(mount + 2 * 60_000)).toBe(k(mount));
      expect(k(mount + 3 * 60_000)).not.toBe(k(mount));
    }
  });

  it('switching range changes the series; coming back reuses the key', () => {
    const now = t0 + 5 * H;
    const day = activityKey('salon', 'day', parisMidnight(now), now, ['a']);
    const week = activityKey('salon', 'week', 0, now, ['a']);
    expect(seriesOf(day)).not.toBe(seriesOf(week));
    expect(activityKey('salon', 'day', parisMidnight(now), now + 60_000, ['a'])).toBe(day);
  });

  it('23- and 25-hour Paris days: today starts at Paris midnight, a rolling window keeps its exact span', () => {
    const spring = Date.UTC(2026, 2, 29, 12); // Sunday 29 March 2026, 23 h
    const autumn = Date.UTC(2026, 9, 25, 12); // Sunday 25 October 2026, 25 h
    for (const [noon, hours] of [[spring, 23], [autumn, 25]] as const) {
      const start = parisMidnight(noon);
      expect(addParisDays(start, 1) - start).toBe(hours * H);
      // Today's key holds its midnight: the whole day, before and after the change, keys on the same start.
      expect(activityKey('salon', 'day', start, start + 30 * 60_000, ['a'])).toContain(`#${start}|`);
      expect(activityKey('salon', 'day', parisMidnight(start + (hours - 1) * H), start + (hours - 1) * H, ['a'])).toContain(`#${start}|`);
      for (const days of [7, 30]) {
        const w = rollingWindow(noon, days);
        expect(w.end - w.start).toBe(days * D);
      }
    }
  });

  it('1,440 minute ticks of an open chart: 288 activity calls a day on every range (audit: 1,440 on 7 j and 30 j)', async () => {
    const out: Record<string, { calls: number; retained: number }> = {};
    for (const range of ['day', 'week', 'month'] as const) {
      let now = t0;
      const cache = new Cache<number>(300_000, () => now);
      let calls = 0;
      for (let i = 0; i < 1440; i++) {
        const start = range === 'day' ? parisMidnight(now) : rollingWindow(now, range === 'week' ? 7 : 30).start;
        await cache.load(activityKey('salon', range, start, now, ['a', 'b']), async () => (calls++, 1));
        now += 60_000;
      }
      out[range] = { calls, retained: cache.sizes.values };
    }
    expect(out).toEqual({
      day: { calls: 288, retained: 2 },
      week: { calls: 288, retained: 2 },
      month: { calls: 288, retained: 2 }
    });
  });

  it('simultaneous consumers of one key share one request', async () => {
    let resolve!: (v: number) => void;
    let calls = 0;
    const cache = new Cache<number>(300_000, () => t0);
    const fetch = () => (calls++, new Promise<number>((r) => (resolve = r)));
    const key = activityKey('salon', 'week', 0, t0, ['a']);
    const both = Promise.all([cache.load(key, fetch), cache.load(key, fetch)]);
    resolve(4);
    await both;
    expect(calls).toBe(1);
    expect(cache.data[key]).toEqual({ value: 4, error: false });
  });
});
