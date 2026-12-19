import { api } from '#lib/api/client.js';
import type { WeatherHourly, WeatherView } from '#lib/api/types.js';
import { Retention, retryAt } from './retention.js';

/** `at`: when the answer was asked (epoch ms); a refresh keeps the old points on screen until it lands. */
export type HourlyEntry = { status: 'loading' | 'ok' | 'error'; points: { t: number; v: number }[]; at: number };

/** A chart window is asked again after this long (the forecast job publishes once an hour, at :17), and the new
 *  request ends at the new now: a window opened hours later never stops at its first answer. */
export const HOURLY_MAX_AGE_MS = 10 * 60_000;

/** At most this many chart-window series (a range of a room sheet, an Énergie day) are kept, two windows each. */
export const WEATHER_MAX_SERIES = 16;

/** The outdoor temperature (Plan 14, spec §7): the snapshot and the SSE `weather` event keep `view` current;
 * `undefined` until the first snapshot, `null` when no place is set (every weather UI is then absent). */
export class WeatherStore {
  view = $state<WeatherView | null | undefined>(undefined);
  entries = $state<Record<string, HourlyEntry>>({});
  /** Plan 15: bumped (reactively) with each place change, so answers about the previous place can be dropped. */
  place = $state(0);
  /** Bumped when the place changes or goes: an answer for the previous place is dropped. */
  #generation = 0;
  /** The request each key waits for: an older one completing late writes nothing. */
  #token = new Map<string, number>();
  #seq = 0;
  #failures = new Map<string, { n: number; until: number }>();
  #keep = new Retention((k) => this.#drop(k), { maxSeries: WEATHER_MAX_SERIES });
  random: () => number = Math.random;

  get on(): boolean {
    return this.view != null;
  }

  apply(v: WeatherView | null | undefined): void {
    if (v === undefined) return;
    const was = this.on;
    this.view = v;
    if (was && v == null) this.placeChanged(); // the place was removed: its hours are gone
  }

  /** Another place (Réglages › Météo saved or removed one): every cached window is another place's. */
  placeChanged(): void {
    this.#generation++;
    this.place++;
    this.entries = {};
    this.#token.clear();
    this.#failures.clear();
    this.#keep.clear();
  }

  /** Past hours for a chart window (epoch ms in, points in ms), one request per key while fresh; called again
   *  (every minute by the room sheet), an entry older than `HOURLY_MAX_AGE_MS` is asked again up to `end`. A failed
   *  window is asked again only after a capped, jittered backoff (`retryAt`). Keys follow `#lib/cacheKeys`
   *  (`<series>#<variant>`): the current and previous window per series are kept, at most `WEATHER_MAX_SERIES`
   *  series; a late answer for a dropped window, an older place or a superseded request writes nothing. */
  hourly(
    key: string,
    start: number,
    end: number,
    fetcher: (s: number, e: number) => Promise<WeatherHourly> = api.weatherHourly,
    now: number = Date.now()
  ): HourlyEntry | undefined {
    if (!this.on) return undefined;
    this.#keep.touch(key);
    const cur = this.entries[key];
    if (cur?.status === 'loading') return cur;
    const failed = this.#failures.get(key);
    if (cur?.status === 'error' && failed && now < failed.until) return cur;
    if (cur?.status === 'ok' && now - cur.at <= HOURLY_MAX_AGE_MS) return cur;
    const gen = this.#generation;
    const token = ++this.#seq;
    this.#token.set(key, token);
    const current = () => gen === this.#generation && this.#token.get(key) === token && this.#keep.retained(key);
    this.entries[key] = { status: 'loading', points: cur?.points ?? [], at: now };
    fetcher(Math.floor(start / 1000), Math.ceil(end / 1000)).then(
      (r) => {
        if (!current()) return;
        this.#failures.delete(key);
        this.entries[key] = { status: 'ok', points: r.points.map((p) => ({ t: p.ts * 1000, v: p.t })), at: now };
      },
      () => {
        if (!current()) return;
        const n = (this.#failures.get(key)?.n ?? 0) + 1;
        this.#failures.set(key, { n, until: retryAt(now, n, this.random) });
        this.entries[key] = { status: 'error', points: cur?.points ?? [], at: now };
      }
    );
    return this.entries[key];
  }

  /** Keep `key` while a mounted reader shows it; returns the release (an `$effect` cleanup). */
  hold(key: string): () => void {
    return this.#keep.hold(key);
  }

  get sizes(): { entries: number; tokens: number; failures: number; keys: number } {
    return { entries: Object.keys(this.entries).length, tokens: this.#token.size, failures: this.#failures.size, keys: this.#keep.size };
  }

  #drop(key: string): void {
    if (key in this.entries) delete this.entries[key];
    this.#token.delete(key);
    this.#failures.delete(key);
  }

  reset(): void {
    this.view = undefined;
    this.placeChanged();
  }
}

export const weather = new WeatherStore();
