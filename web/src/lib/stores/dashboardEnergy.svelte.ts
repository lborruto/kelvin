import { api } from '#lib/api/client.js';
import type { EnergyDay, EnergyReport, Tariff, WeatherCostForecastView } from '#lib/api/types.js';
import { addDays } from '#lib/energy.js';
import { monthSpan } from '#lib/dashboard.js';

type Part = 'tariff' | 'month' | 'yesterday' | 'curve';
const PARTS: Part[] = ['tariff', 'month', 'yesterday', 'curve'];
/** Supplementary figures older than this are asked again (the Paris day turning asks at once). */
const STALE_MS = 1_800_000;
/** How often an open Maison checks whether they are stale (a wall tablet stays open for days). */
const TICK_MS = 300_000;

/** What Maison's energy column reads (Tableau §5: existing endpoints only): the tariff in force (`/api/settings`,
 * the « Maintenant » card), this month's report with last month's bucket and the projection (`/api/energy`,
 * group month, the bill widget and its chip), and yesterday (its report for kWh and €, its curve for the bars).
 * `undefined` while a load has not answered, `null` when it failed (or, for the tariff, none is set): the widget
 * says « — », never 0. Each part answers on its own: the rooms never wait for it (FRONTEND §1.1), a part that
 * failed with nothing to show says so in its own place (`failed`) with « Réessayer » (`retry`), and a failed
 * refresh keeps the figures on screen. Loaded again when the Paris day turns and, while Maison is open (`watch`),
 * once they are 30 min old: on a timer and on return to the tab, never reloading the house. With a weather place,
 * tomorrow's heating cost (`/api/energy/weather/forecast`, Plan 15) too, and again on a new forecast at most every
 * 10 min (spec §8.5). */
export class DashboardEnergy {
  tariff = $state<Tariff | null | undefined>(undefined);
  month = $state<EnergyReport | null | undefined>(undefined);
  yesterday = $state<EnergyReport | null | undefined>(undefined);
  curve = $state<EnergyDay | null | undefined>(undefined);
  /** A part whose last load failed with nothing to show: its place says so, with « Réessayer ». */
  failed = $state<Record<Part, boolean>>({ tariff: false, month: false, yesterday: false, curve: false });
  /** Plan 15: tomorrow's forecast with the house model; `undefined` while loading or without a weather place. */
  forecast = $state<WeatherCostForecastView | null | undefined>(undefined);
  #key = '';
  #forecastGen = 0;
  #forecastBusy = false;
  #fetched: number | null = null;
  #forecastAt = 0;
  #at = 0;
  #gen = 0;
  #now: () => number;

  constructor(now: () => number = () => Date.now()) {
    this.#now = now;
  }

  /** Both answers (tariff and month) are in. */
  get answered(): boolean {
    return this.tariff !== undefined && this.month !== undefined;
  }

  load(todayIso: string, weatherOn = false): void {
    const t = this.#now();
    if (this.#key === todayIso && t - this.#at < STALE_MS) return;
    const fresh = this.#key !== todayIso;
    this.#key = todayIso;
    this.#at = t;
    const gen = ++this.#gen;
    // A refresh keeps the figures on screen; a new day starts from « loading » for the day-bound ones.
    if (fresh) {
      this.yesterday = undefined;
      this.curve = undefined;
    }
    for (const k of PARTS) this.#part(k, gen);
    if (weatherOn) this.loadForecast(true);
  }

  /** Ask one part again (its « Réessayer »): back to its skeleton, nothing else reloads. */
  retry(part: Part): void {
    if (!this.#key) return;
    this.failed[part] = false;
    this[part] = undefined;
    this.#part(part, this.#gen);
  }

  /** Keep the figures fresh while Maison is open: every 5 min and on return to the tab, `load` (which asks only once
   * they are 30 min old or the day turned). Returns the stop. */
  watch(todayIso: () => string, weatherOn: () => boolean = () => false, tickMs = TICK_MS): () => void {
    const check = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (this.#key) this.load(todayIso(), weatherOn());
    };
    const timer = setInterval(check, tickMs);
    const onVis = () => check();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(timer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis);
    };
  }

  #part(k: Part, gen: number): void {
    const s = monthSpan(this.#key);
    const y = addDays(this.#key, -1);
    const req: Promise<unknown> =
      k === 'tariff'
        ? api.settings().then((v) => v.tariff)
        : k === 'month'
          ? api.energyReport(s.prevFrom, s.to, 'month', { from: s.from, to: s.to })
          : k === 'yesterday'
            ? api.energyReport(y, this.#key, 'day')
            : api.energyDay(y);
    req.then(
      (v) => {
        if (gen !== this.#gen) return;
        (this as unknown as Record<Part, unknown>)[k] = v;
        this.failed[k] = false;
      },
      () => {
        if (gen !== this.#gen) return;
        const had = this[k] != null;
        if (!had) this[k] = null;
        this.failed[k] = !had;
      }
    );
  }

  /** Tomorrow's forecast: once (again with `force`); a failed refresh keeps the answer on screen. */
  loadForecast(force = false): void {
    if (this.#forecastBusy || (!force && this.forecast !== undefined)) return;
    this.#forecastBusy = true;
    this.#forecastAt = this.#now();
    const gen = this.#forecastGen;
    const done = (v: WeatherCostForecastView | null | undefined) => {
      if (gen !== this.#forecastGen) return;
      this.#forecastBusy = false;
      this.forecast = v;
    };
    api.weatherCostForecast().then(done, () => done(this.forecast ?? null));
  }

  /** The `weather` SSE payload's `fetched_at` moved: a new forecast, asked again at most every 10 minutes. The first
   *  value only sets the reference. */
  refreshForecast(fetchedAt: number | null): void {
    if (fetchedAt == null || fetchedAt === this.#fetched) return;
    const first = this.#fetched == null;
    this.#fetched = fetchedAt;
    if (first || this.forecast === undefined || this.#now() - this.#forecastAt < 600_000) return;
    this.loadForecast(true);
  }

  /** The weather place went: no forecast line any more. */
  clearForecast(): void {
    this.#forecastGen++;
    this.#forecastBusy = false;
    this.#fetched = null;
    this.forecast = undefined;
  }

  reset(): void {
    this.#gen++;
    this.#key = '';
    this.#at = 0;
    this.tariff = undefined;
    this.month = undefined;
    this.yesterday = undefined;
    this.curve = undefined;
    this.failed = { tariff: false, month: false, yesterday: false, curve: false };
    this.clearForecast();
  }
}

export const dashboardEnergy = new DashboardEnergy();
