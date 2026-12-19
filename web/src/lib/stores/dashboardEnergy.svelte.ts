import { api } from '#lib/api/client.js';
import type { EnergyDay, EnergyReport, Tariff, WeatherCostForecastView } from '#lib/api/types.js';
import { addDays } from '#lib/energy.js';
import { monthSpan } from '#lib/dashboard.js';

export type Part = 'tariff' | 'month' | 'yesterday' | 'curve';
const PARTS: Part[] = ['tariff', 'month', 'yesterday', 'curve'];
/** Supplementary figures older than this are asked again (a new Paris day asks the month at once). */
const STALE_MS = 1_800_000;
/** A failed part is asked again after 30 s, doubling to at most 30 min, each wait ±25 % so parts and tabs spread. */
const RETRY_BASE_MS = 30_000;
const RETRY_CAP_MS = STALE_MS;

/** One part's bookkeeping: the period it holds (`key`), its last success and attempt, its failures in a row. */
interface Slot {
  key: string;
  /** The Paris day of the last success (the month is asked again on a new day: Linky measured one more). */
  okDay: string;
  okAt: number | null;
  triedAt: number | null;
  fails: number;
  retryAt: number;
  /** The request in flight (its token), 0 when none. */
  busy: number;
  /** Yesterday's report or curve answered complete: nothing more to ask for that day. */
  done: boolean;
}
const slot = (key = ''): Slot => ({ key, okDay: '', okAt: null, triedAt: null, fails: 0, retryAt: 0, busy: 0, done: false });
const flags = (v: boolean): Record<Part, boolean> => ({ tariff: v, month: v, yesterday: v, curve: v });

/** The period a part answers for on `todayIso`: the tariff in force has none, the month report its `YYYY-MM`,
 * yesterday's report and curve the day (CODE §1: a figure is shown only under the period it was asked for). */
function keyOf(part: Part, todayIso: string): string {
  return part === 'tariff' ? 'now' : part === 'month' ? todayIso.slice(0, 7) : todayIso;
}

/** What Maison's energy column reads (Tableau §5: existing endpoints only): the tariff in force (`/api/settings`,
 * the « Maintenant » card), this month's report with last month's bucket and the projection (`/api/energy`,
 * group month, the bill widget and its chip), and yesterday (its report for kWh and €, its curve for the bars).
 * `undefined` while a load has not answered, `null` when it failed (or, for the tariff, none is set): the widget
 * says « — », never 0. Each part answers on its own: the rooms never wait for it (FRONTEND §1.1), a part that
 * failed with nothing to show says so in its own place (`failed`) with « Réessayer » (`retry`).
 *
 * Every part is bound to its period (CODE §1): `get(part, todayIso)` gives a value only when it answers for that
 * day's period, so December's bill never sits under January's title, even for the frame before `load` runs. On a new
 * period the old value goes at once (back to the skeleton) and an answer for an older period is dropped. A failed
 * refresh of the same period keeps the last good value, with its age (`okAt`, `stale`), never zero. The last success
 * (`okAt`) and the last attempt are kept apart; a failed part is asked again with a capped, jittered backoff. A part
 * fresh or in flight is never asked again; the month and the tariff refresh every 30 min, yesterday's report and curve
 * only until they answer complete. While Maison is open (`watch`), one timer is armed for the next part due, and a
 * return to the tab checks too: no fixed tick asking every endpoint. With a weather place, tomorrow's heating cost
 * (`/api/energy/weather/forecast`, Plan 15) too, and again on a new forecast at most every 10 min (spec §8.5). */
export class DashboardEnergy {
  tariff = $state<Tariff | null | undefined>(undefined);
  month = $state<EnergyReport | null | undefined>(undefined);
  yesterday = $state<EnergyReport | null | undefined>(undefined);
  curve = $state<EnergyDay | null | undefined>(undefined);
  /** The period each value answers for (`keyOf`): read through `get`. */
  keys = $state<Record<Part, string>>({ tariff: '', month: '', yesterday: '', curve: '' });
  /** A part whose last load failed with nothing to show: its place says so, with « Réessayer ». */
  failed = $state<Record<Part, boolean>>(flags(false));
  /** A part showing its last good value while its refresh failed: the widget says how old it is (`okAt`). */
  stale = $state<Record<Part, boolean>>(flags(false));
  /** When each part last answered (epoch ms), not when it was last asked. */
  okAt = $state<Record<Part, number | null>>({ tariff: null, month: null, yesterday: null, curve: null });
  /** Plan 15: tomorrow's forecast with the house model; `undefined` while loading or without a weather place. */
  forecast = $state<WeatherCostForecastView | null | undefined>(undefined);
  #slots: Record<Part, Slot> = { tariff: slot(), month: slot(), yesterday: slot(), curve: slot() };
  #today = '';
  #weatherOn = false;
  #token = 0;
  #forecastGen = 0;
  #forecastBusy = false;
  #fetched: number | null = null;
  #forecastAt = 0;
  #now: () => number;
  #random: () => number;
  /** While watched: re-arms the single timer after each answer. */
  #arm: (() => void) | null = null;

  constructor(now: () => number = () => Date.now(), random: () => number = Math.random) {
    this.#now = now;
    this.#random = random;
  }

  /** Both answers (tariff and month) are in. */
  get answered(): boolean {
    return this.tariff !== undefined && this.month !== undefined;
  }

  /** The part's value if it answers for `todayIso`'s period, else `undefined` (the skeleton). */
  get<K extends Part>(part: K, todayIso: string): DashboardEnergy[K] | undefined {
    return this.keys[part] === keyOf(part, todayIso) ? this[part] : undefined;
  }

  /** Asks every part due on `todayIso` (a new period, stale, or a failure whose wait is over); the others not. */
  load(todayIso: string, weatherOn = false): void {
    const t = this.#now();
    const newDay = this.#today !== todayIso;
    this.#today = todayIso;
    this.#weatherOn = weatherOn;
    for (const k of PARTS) {
      if (this.#slots[k].key !== keyOf(k, todayIso)) this.#enter(k, todayIso);
      if (this.#due(k, t)) this.#part(k);
    }
    if (weatherOn && (newDay || t - this.#forecastAt >= STALE_MS)) this.loadForecast(true);
    this.#arm?.();
  }

  /** Ask one part again (its « Réessayer »): back to its skeleton, nothing else reloads. */
  retry(part: Part): void {
    if (!this.#today) return;
    this.failed[part] = false;
    this.stale[part] = false;
    this[part] = undefined;
    this.#slots[part].fails = 0;
    this.#part(part);
  }

  /** Keep the figures fresh while Maison is open: one timer for the next part due (a stale figure, a failure's
   * retry) and a check on return to the tab; a hidden tab asks nothing. Returns the stop. */
  watch(todayIso: () => string, weatherOn: () => boolean = () => false): () => void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
    const check = () => {
      if (hidden()) return;
      if (this.#today) this.load(todayIso(), weatherOn());
    };
    const arm = () => {
      clearTimeout(timer);
      timer = undefined;
      const next = this.#nextDue();
      if (next == null) return;
      // At least a second apart: a clock behind the timers never spins.
      timer = setTimeout(check, Math.max(1000, next - this.#now()));
    };
    this.#arm = arm;
    const onVis = () => check();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
    arm();
    return () => {
      clearTimeout(timer);
      if (this.#arm === arm) this.#arm = null;
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis);
    };
  }

  /** A new period for the part: its old value goes at once (never under the new title), its request in flight
   * (for the old period) will be dropped. */
  #enter(k: Part, todayIso: string): void {
    this.#slots[k] = slot(keyOf(k, todayIso));
    this.keys[k] = this.#slots[k].key;
    this[k] = undefined;
    this.failed[k] = false;
    this.stale[k] = false;
    this.okAt[k] = null;
  }

  #due(k: Part, t: number): boolean {
    const s = this.#slots[k];
    if (s.busy) return false;
    if (s.fails) return t >= s.retryAt;
    if (s.okAt == null) return true;
    if (s.done) return false;
    if (k === 'month' && s.okDay !== this.#today) return true;
    return t - s.okAt >= STALE_MS;
  }

  /** When the next part falls due (epoch ms), or null when none will (all done or in flight). */
  #nextDue(): number | null {
    let next: number | null = null;
    for (const k of PARTS) {
      const s = this.#slots[k];
      if (!s.key || s.busy || (s.done && !s.fails)) continue;
      const at = s.fails ? s.retryAt : s.okAt == null ? this.#now() : s.okAt + STALE_MS;
      if (next == null || at < next) next = at;
    }
    return next;
  }

  #part(k: Part): void {
    const s = this.#slots[k];
    const day = this.#today;
    const span = monthSpan(day);
    const y = addDays(day, -1);
    const token = ++this.#token;
    s.busy = token;
    s.triedAt = this.#now();
    const req: Promise<unknown> =
      k === 'tariff'
        ? api.settings().then((v) => v.tariff)
        : k === 'month'
          ? api.energyReport(span.prevFrom, span.to, 'month', { from: span.from, to: span.to })
          : k === 'yesterday'
            ? api.energyReport(y, day, 'day')
            : api.energyDay(y);
    // Only the slot's own latest request may answer: a reset, a new period or a retry since retires it.
    const mine = () => this.#slots[k] === s && s.busy === token;
    req.then(
      (v) => {
        if (!mine()) return;
        const t = this.#now();
        s.busy = 0;
        s.fails = 0;
        s.okAt = t;
        s.okDay = day;
        s.done =
          k === 'yesterday'
            ? !!(v as EnergyReport | null)?.last_day && (v as EnergyReport).last_day! >= y
            : k === 'curve'
              ? !!(v as EnergyDay | null)?.complete
              : false;
        (this as unknown as Record<Part, unknown>)[k] = v;
        this.okAt[k] = t;
        this.failed[k] = false;
        this.stale[k] = false;
        this.#arm?.();
      },
      () => {
        if (!mine()) return;
        s.busy = 0;
        s.fails += 1;
        const wait = Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** (s.fails - 1));
        s.retryAt = this.#now() + wait * (0.75 + this.#random() * 0.5);
        // The same period's last good value stays, with its age; with none, the part says it failed.
        const had = this[k] != null;
        if (!had) this[k] = null;
        this.failed[k] = !had;
        this.stale[k] = had;
        this.#arm?.();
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
    this.#slots = { tariff: slot(), month: slot(), yesterday: slot(), curve: slot() };
    this.#today = '';
    this.#forecastAt = 0;
    this.tariff = undefined;
    this.month = undefined;
    this.yesterday = undefined;
    this.curve = undefined;
    this.keys = { tariff: '', month: '', yesterday: '', curve: '' };
    this.failed = flags(false);
    this.stale = flags(false);
    this.okAt = { tariff: null, month: null, yesterday: null, curve: null };
    this.clearForecast();
    this.#arm?.();
  }
}

export const dashboardEnergy = new DashboardEnergy();
