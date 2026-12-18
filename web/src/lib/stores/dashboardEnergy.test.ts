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

  it('watch asks again once the figures are 30 min old, on its own timer', async () => {
    vi.useFakeTimers();
    try {
      for (const f of Object.values(api)) f.mockReset().mockResolvedValue({});
      const clock = { t: 1_000_000 };
      const e = new DashboardEnergy(() => clock.t);
      e.load('2026-10-18');
      const stop = e.watch(() => '2026-10-18', () => false, 1000);
      const n = api.settings.mock.calls.length;
      clock.t += 60_000;
      vi.advanceTimersByTime(1000);
      expect(api.settings.mock.calls.length).toBe(n); // fresh: nothing
      clock.t += 1_800_000;
      vi.advanceTimersByTime(1000);
      expect(api.settings.mock.calls.length).toBe(n + 1);
      stop();
      clock.t += 1_800_000;
      vi.advanceTimersByTime(5000);
      expect(api.settings.mock.calls.length).toBe(n + 1);
    } finally {
      vi.useRealTimers();
    }
  });
});
