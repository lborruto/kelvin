import type { RoomActivity, RoomEnergy, RoomsDuty } from '#lib/api/types.js';
import { Retention, retryAt } from './retention.js';

export interface Entry<T> {
  value: T | null;
  error: boolean;
}

export interface CacheOptions {
  now?: () => number;
  random?: () => number;
  perSeries?: number;
  maxSeries?: number;
}

/** A keyed cache of read-only room figures (keys from `#lib/cacheKeys`): one fetch per key while fresh, none in
 * flight twice, and nothing from a previous session written after a reset (logout). A failed refresh keeps the last
 * value; a failed first load is an error entry (the UI shows « — »). A failed key is asked again only after a
 * capped, jittered backoff (`retryAt`), never on every tick. Bounded by `Retention`: the current and previous key
 * per series, at most `maxSeries` series, held keys kept; a late answer for a dropped key writes nothing. */
export class Cache<T> {
  data = $state<Record<string, Entry<T>>>({});
  #stamp = new Map<string, number>();
  #inflight = new Map<string, Promise<void>>();
  #failures = new Map<string, { n: number; until: number }>();
  #gen = 0;
  #maxAgeMs: number;
  #now: () => number;
  #random: () => number;
  #keep: Retention;

  constructor(maxAgeMs: number, opts: CacheOptions | (() => number) = {}) {
    const o = typeof opts === 'function' ? { now: opts } : opts;
    this.#maxAgeMs = maxAgeMs;
    this.#now = o.now ?? (() => Date.now());
    this.#random = o.random ?? Math.random;
    this.#keep = new Retention((k) => this.#drop(k), o);
  }

  reset(): void {
    this.#gen++;
    this.data = {};
    this.#stamp.clear();
    this.#inflight.clear();
    this.#failures.clear();
    this.#keep.clear();
  }

  /** Keep `key` while a mounted reader shows it; returns the release (an `$effect` cleanup). */
  hold(key: string): () => void {
    return this.#keep.hold(key);
  }

  /** Retained keys and auxiliary map sizes: the documented bound (CLAUDE.md « Client caches »). */
  get sizes(): { values: number; stamps: number; inflight: number; failures: number; keys: number } {
    return {
      values: Object.keys(this.data).length,
      stamps: this.#stamp.size,
      inflight: this.#inflight.size,
      failures: this.#failures.size,
      keys: this.#keep.size
    };
  }

  load(key: string, fetch: () => Promise<T>): Promise<void> {
    this.#keep.touch(key);
    const at = this.#stamp.get(key);
    const now = this.#now();
    if (at !== undefined && now - at < this.#maxAgeMs) return Promise.resolve();
    const running = this.#inflight.get(key);
    if (running) return running;
    const failed = this.#failures.get(key);
    if (failed && now < failed.until) return Promise.resolve();
    const gen = this.#gen;
    // Only the request this map holds for the key may write it: a dropped key or a newer request wins.
    const current = () => gen === this.#gen && this.#inflight.get(key) === p && this.#keep.retained(key);
    const p: Promise<void> = fetch()
      .then((value) => {
        if (!current()) return;
        this.data[key] = { value, error: false };
        this.#stamp.set(key, this.#now());
        this.#failures.delete(key);
      })
      .catch(() => {
        if (!current()) return;
        const n = (this.#failures.get(key)?.n ?? 0) + 1;
        this.#failures.set(key, { n, until: retryAt(this.#now(), n, this.#random) });
        if (!this.data[key]) this.data[key] = { value: null, error: true };
      })
      .finally(() => {
        if (this.#inflight.get(key) === p) this.#inflight.delete(key);
      });
    this.#inflight.set(key, p);
    return p;
  }

  #drop(key: string): void {
    if (key in this.data) delete this.data[key];
    this.#stamp.delete(key);
    this.#inflight.delete(key);
    this.#failures.delete(key);
  }
}

export const roomEnergy = new Cache<RoomEnergy>(300_000);
export const roomActivity = new Cache<RoomActivity>(300_000);
export const roomsDuty = new Cache<RoomsDuty>(600_000);

export function resetRoomData(): void {
  roomEnergy.reset();
  roomActivity.reset();
  roomsDuty.reset();
}
