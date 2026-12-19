import { describe, expect, it, vi } from 'vitest';
import { FORECAST } from '#lib/weatherModel.fixture.js';
import { DashboardEnergy } from './dashboardEnergy.svelte';

const api = vi.hoisted(() => ({ settings: vi.fn(), energyReport: vi.fn(), energyDay: vi.fn(), weatherCostForecast: vi.fn() }));
vi.mock('#lib/api/client.js', () => ({ api }));
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('DashboardEnergy: tomorrow’s forecast (Plan 15)', () => {
  it('asked with a weather place only; a new forecast refetches at most every 10 minutes', async () => {
    for (const f of Object.values(api)) f.mockReset().mockResolvedValue({});
    api.weatherCostForecast.mockResolvedValue(FORECAST);
    const clock = { t: 1_000_000 };
    const e = new DashboardEnergy(() => clock.t);
    e.load('2026-10-18');
    expect(api.weatherCostForecast).not.toHaveBeenCalled();
    e.loadForecast();
    e.loadForecast(); // in flight: once
    await flush();
    expect(api.weatherCostForecast).toHaveBeenCalledTimes(1);
    expect(e.forecast).toEqual(FORECAST);
    e.refreshForecast(100); // the first value is the reference
    clock.t += 60_000;
    e.refreshForecast(200);
    expect(api.weatherCostForecast).toHaveBeenCalledTimes(1);
    clock.t += 600_000;
    e.refreshForecast(300);
    expect(api.weatherCostForecast).toHaveBeenCalledTimes(2);
    await flush();
    api.weatherCostForecast.mockRejectedValueOnce(new Error('x'));
    e.loadForecast(true);
    await flush();
    expect(e.forecast).toEqual(FORECAST); // a failed refresh keeps the line
    e.clearForecast();
    expect(e.forecast).toBeUndefined();
  });
});

describe('DashboardEnergy: each part answers on its own (FRONTEND §1.1)', () => {
  it('a failed part with nothing to show says so; its retry asks it alone', async () => {
    for (const f of Object.values(api)) f.mockReset().mockResolvedValue({});
    api.settings.mockResolvedValue({ tariff: { kind: 'base' } });
    api.energyReport.mockRejectedValueOnce(new Error('x')); // the month
    const e = new DashboardEnergy(() => 1_000_000);
    e.load('2026-10-18');
    await flush();
    expect(e.tariff).toEqual({ kind: 'base' });
    expect(e.month).toBeNull();
    expect(e.failed.month).toBe(true);
    expect(e.failed.tariff).toBe(false);
    const calls = { settings: api.settings.mock.calls.length, report: api.energyReport.mock.calls.length };
    api.energyReport.mockResolvedValue({ linky: true });
    e.retry('month');
    expect(e.month).toBeUndefined(); // back to its skeleton
    await flush();
    expect(e.month).toEqual({ linky: true });
    expect(e.failed.month).toBe(false);
    expect(api.settings.mock.calls.length).toBe(calls.settings);
    expect(api.energyReport.mock.calls.length).toBe(calls.report + 1);
  });

  it('a failed refresh keeps the figures and says nothing', async () => {
    for (const f of Object.values(api)) f.mockReset().mockResolvedValue({ linky: true });
    const clock = { t: 1_000_000 };
    const e = new DashboardEnergy(() => clock.t);
    e.load('2026-10-18');
    await flush();
    api.energyReport.mockRejectedValue(new Error('x'));
    clock.t += 1_800_000;
    e.load('2026-10-18');
    await flush();
    expect(e.month).toEqual({ linky: true });
    expect(e.failed.month).toBe(false);
  });

  it('watch asks again once the figures are 30 min old, on its own single timer', async () => {
    vi.useFakeTimers();
    try {
      for (const f of Object.values(api)) f.mockReset().mockResolvedValue({});
      const clock = { t: 1_000_000 };
      const e = new DashboardEnergy(() => clock.t);
      e.load('2026-10-18');
      await vi.advanceTimersByTimeAsync(0);
      const stop = e.watch(() => '2026-10-18', () => false);
      const n = api.settings.mock.calls.length;
      clock.t += 60_000;
      await vi.advanceTimersByTimeAsync(60_000);
      expect(api.settings.mock.calls.length).toBe(n); // fresh: nothing
      clock.t += 1_740_000;
      await vi.advanceTimersByTimeAsync(1_740_000);
      expect(api.settings.mock.calls.length).toBe(n + 1);
      stop();
      clock.t += 1_800_000;
      await vi.advanceTimersByTimeAsync(1_800_000);
      expect(api.settings.mock.calls.length).toBe(n + 1);
    } finally {
      vi.useRealTimers();
    }
  });
});

/** A promise the test answers when it chooses. */
function deferred<T = unknown>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const p = new Promise<T>((ok, ko) => ((resolve = ok), (reject = ko)));
  return { p, resolve, reject };
}
const dec = { linky: true, tariff: true, last_day: '2026-12-30', period: { from: '2026-12-01', eur: 42 } };
const jan = { linky: true, tariff: true, last_day: null, period: { from: '2027-01-01', eur: 3.1 } };

describe('DashboardEnergy: every bill bound to its period (CODE §1)', () => {
  const monthCalls = () => api.energyReport.mock.calls.filter((c) => c[2] === 'month');

  it('Dec 31 → Jan 1: €42 never shows as January’s, through a delayed, failed then recovered January', async () => {
    vi.useFakeTimers();
    try {
      for (const f of Object.values(api)) f.mockReset().mockResolvedValue({});
      api.energyReport.mockImplementation((_f: string, _t: string, g: string) => Promise.resolve(g === 'month' ? dec : {}));
      // 31 December 2026, 23:50 in Paris.
      const clock = { t: Date.parse('2026-12-31T22:50:00Z') };
      const e = new DashboardEnergy(() => clock.t, () => 0.5);
      const stop = e.watch(() => '2027-01-01');
      e.load('2026-12-31');
      await vi.advanceTimersByTimeAsync(0);
      expect(e.get('month', '2026-12-31')).toEqual(dec);
      // Midnight: January is asked and held.
      clock.t = Date.parse('2026-12-31T23:00:30Z');
      const j1 = deferred();
      api.energyReport.mockImplementation((_f: string, _t: string, g: string) => (g === 'month' ? j1.p : Promise.resolve({})));
      // The frame before load runs: the title is January, December's report is not January's.
      expect(e.get('month', '2027-01-01')).toBeUndefined();
      e.load('2027-01-01');
      expect(e.month).toBeUndefined(); // the old value went at once: a skeleton
      expect(monthCalls().at(-1)!.slice(0, 2)).toEqual(['2026-12-01', '2027-02-01']);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(e.get('month', '2027-01-01')).toBeUndefined();
      j1.reject(new Error('down'));
      await vi.advanceTimersByTimeAsync(0);
      expect(e.month).toBeNull(); // nothing for January: it says so, never €42 nor 0
      expect(e.failed.month).toBe(true);
      expect(e.okAt.month).toBeNull();
      // The backoff asks again by itself (30 s ±25 %), without navigating.
      api.energyReport.mockImplementation((_f: string, _t: string, g: string) => Promise.resolve(g === 'month' ? jan : {}));
      const before = monthCalls().length;
      clock.t += 30_000;
      await vi.advanceTimersByTimeAsync(30_000);
      expect(monthCalls().length).toBe(before + 1);
      expect(e.get('month', '2027-01-01')).toEqual(jan);
      expect(e.failed.month).toBe(false);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a late December answer after January succeeded is dropped', async () => {
    for (const f of Object.values(api)) f.mockReset().mockResolvedValue({});
    const d = deferred();
    api.energyReport.mockImplementation((_f: string, _t: string, g: string) => (g === 'month' ? d.p : Promise.resolve({})));
    const e = new DashboardEnergy(() => 1_000_000);
    e.load('2026-12-31');
    api.energyReport.mockImplementation((_f: string, _t: string, g: string) => Promise.resolve(g === 'month' ? jan : {}));
    e.load('2027-01-01');
    await flush();
    expect(e.month).toEqual(jan);
    d.resolve(dec);
    await flush();
    expect(e.month).toEqual(jan);
    expect(e.keys.month).toBe('2027-01');
    // Its failure would be dropped too.
    expect(e.failed.month).toBe(false);
  });

  it('a failed same-period refresh keeps the last good value with its age; last success apart from last attempt', async () => {
    for (const f of Object.values(api)) f.mockReset().mockResolvedValue({});
    api.energyReport.mockImplementation((_f: string, _t: string, g: string) => Promise.resolve(g === 'month' ? dec : {}));
    const clock = { t: 1_000_000 };
    const e = new DashboardEnergy(() => clock.t);
    e.load('2026-12-18');
    await flush();
    expect(e.okAt.month).toBe(1_000_000);
    api.energyReport.mockRejectedValue(new Error('x'));
    clock.t += 1_800_000;
    e.load('2026-12-18');
    await flush();
    expect(e.month).toEqual(dec);
    expect(e.stale.month).toBe(true);
    expect(e.failed.month).toBe(false);
    expect(e.okAt.month).toBe(1_000_000); // the attempt did not move it
    // The next day in the same month (its retry wait over): still the month's last good value while it is asked.
    const n = monthCalls().length;
    clock.t += 60_000;
    e.load('2026-12-19');
    expect(monthCalls().length).toBe(n + 1);
    expect(e.get('month', '2026-12-19')).toEqual(dec);
  });

  it('fresh and in-flight parts are not asked again; a failed part waits for its capped backoff', async () => {
    for (const f of Object.values(api)) f.mockReset().mockResolvedValue({});
    const tariff = deferred();
    api.settings.mockReturnValue(tariff.p);
    const clock = { t: 1_000_000 };
    const e = new DashboardEnergy(() => clock.t, () => 0.5);
    e.load('2026-12-18');
    e.load('2026-12-18');
    expect(api.settings).toHaveBeenCalledTimes(1); // in flight
    expect(api.energyReport).toHaveBeenCalledTimes(2); // month and yesterday, once each
    await flush();
    e.load('2026-12-18');
    expect(api.energyReport).toHaveBeenCalledTimes(2); // fresh
    tariff.reject(new Error('x'));
    await flush();
    const waits: number[] = [];
    for (let i = 0; i < 8; i++) {
      const at = clock.t;
      const calls = api.settings.mock.calls.length;
      while (api.settings.mock.calls.length === calls) {
        clock.t += 1_000;
        e.load('2026-12-18');
      }
      waits.push(clock.t - at);
      await flush();
    }
    // 30 s doubling, never above 30 min.
    expect(waits.slice(0, 4)).toEqual([30_000, 60_000, 120_000, 240_000]);
    expect(Math.max(...waits)).toBe(1_800_000);
  });

  it('the month and the tariff refresh on their own; yesterday’s complete report and curve are not asked again', async () => {
    for (const f of Object.values(api)) f.mockReset();
    api.settings.mockResolvedValue({ tariff: null });
    api.energyReport.mockImplementation((_f: string, _t: string, g: string) =>
      Promise.resolve(g === 'month' ? dec : { last_day: '2026-12-17' })
    );
    api.energyDay.mockResolvedValue({ complete: true, intervals: [] });
    const clock = { t: 1_000_000 };
    const e = new DashboardEnergy(() => clock.t);
    e.load('2026-12-18');
    await flush();
    clock.t += 1_800_000;
    e.load('2026-12-18');
    expect(api.settings).toHaveBeenCalledTimes(2);
    expect(monthCalls()).toHaveLength(2);
    expect(api.energyDay).toHaveBeenCalledTimes(1);
    expect(api.energyReport.mock.calls.filter((c) => c[2] === 'day')).toHaveLength(1);
  });

  it('a same-day wake after expiry: one request per due part, however many checks fire', async () => {
    vi.useFakeTimers();
    try {
      for (const f of Object.values(api)) f.mockReset();
      api.settings.mockResolvedValue({ tariff: null });
      api.energyReport.mockImplementation((_f: string, _t: string, g: string) =>
        Promise.resolve(g === 'month' ? dec : { last_day: '2026-12-17' })
      );
      api.energyDay.mockResolvedValue({ complete: false, intervals: [] }); // still due
      const clock = { t: 1_000_000 };
      const e = new DashboardEnergy(() => clock.t);
      const stop = e.watch(() => '2026-12-18');
      e.load('2026-12-18');
      await vi.advanceTimersByTimeAsync(0);
      const count = () => [api.settings, api.energyReport, api.energyDay].map((f) => f.mock.calls.length);
      const [s0, r0, d0] = count();
      // Asleep for 3 h: on wake the late timer, the return to the tab and Maison's own load all check.
      clock.t += 3 * 3_600_000;
      for (const f of Object.values(api)) f.mockImplementation(() => new Promise(() => {})); // held in flight
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(1_000);
      e.load('2026-12-18');
      const [s1, r1, d1] = count();
      expect([s1 - s0, r1 - r0, d1 - d0]).toEqual([1, 1, 1]); // tariff, month, curve; yesterday is complete
      stop();
    } finally {
      vi.useRealTimers();
    }
  });
});
