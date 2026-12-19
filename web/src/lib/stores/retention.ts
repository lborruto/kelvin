import { seriesOf } from '#lib/cacheKeys.js';

/**
 * Which keys a read-only cache keeps over a long session (CODE §3b): a wall tablet can go weeks without a reload,
 * and a time-to-live only says when to ask again, never what to forget.
 *
 * - Per series (`#lib/cacheKeys` `seriesOf`: a room and a range), the current key and the previous one (quick
 *   navigation back); older keys are dropped.
 * - At most `maxSeries` series (a removed room, a range not opened for a while): the least recently used series go
 *   first.
 * - A key a mounted reader holds (`hold`) is never dropped, whatever its age.
 *
 * Dropping a key calls `drop(key)`, which removes its value, its timestamps, its in-flight request and its retry
 * state together. A request completing for a key that is no longer retained writes nothing (`retained`).
 */
export class Retention {
  #series = new Map<string, string[]>();
  #holds = new Map<string, number>();
  #drop: (key: string) => void;
  readonly perSeries: number;
  readonly maxSeries: number;

  constructor(drop: (key: string) => void, opts: { perSeries?: number; maxSeries?: number } = {}) {
    this.#drop = drop;
    this.perSeries = opts.perSeries ?? 2;
    this.maxSeries = opts.maxSeries ?? 64;
  }

  /** The key is the series' current one: it moves to the front and the series becomes the most recent. */
  touch(key: string): void {
    const s = seriesOf(key);
    const keys = (this.#series.get(s) ?? []).filter((k) => k !== key);
    keys.unshift(key);
    this.#series.delete(s);
    this.#series.set(s, keys);
    this.#prune(s);
    this.#pruneSeries(s);
  }

  retained(key: string): boolean {
    return this.#series.get(seriesOf(key))?.includes(key) ?? false;
  }

  /** A mounted reader shows this key: it is kept until the returned release is called (an `$effect` cleanup). */
  hold(key: string): () => void {
    this.#holds.set(key, (this.#holds.get(key) ?? 0) + 1);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const n = (this.#holds.get(key) ?? 1) - 1;
      if (n > 0) this.#holds.set(key, n);
      else this.#holds.delete(key);
      if (this.#series.has(seriesOf(key))) this.#prune(seriesOf(key));
      this.#pruneSeries();
    };
  }

  /** Every retained key (tests and the documented maximum). */
  get size(): number {
    let n = 0;
    for (const keys of this.#series.values()) n += keys.length;
    return n;
  }

  get seriesCount(): number {
    return this.#series.size;
  }

  /** Logout: forget every key (holds stay with their readers). */
  clear(): void {
    this.#series.clear();
  }

  #held(key: string): boolean {
    return (this.#holds.get(key) ?? 0) > 0;
  }

  #prune(s: string): void {
    const keys = this.#series.get(s);
    if (!keys) return;
    const keep: string[] = [];
    const gone: string[] = [];
    keys.forEach((k, i) => (i < this.perSeries || this.#held(k) ? keep : gone).push(k));
    if (!gone.length) return;
    this.#series.set(s, keep);
    for (const k of gone) this.#drop(k);
  }

  #pruneSeries(current?: string): void {
    if (this.#series.size <= this.maxSeries) return;
    for (const [s, keys] of this.#series) {
      if (this.#series.size <= this.maxSeries) break;
      if (s === current || keys.some((k) => this.#held(k))) continue;
      this.#series.delete(s);
      for (const k of keys) this.#drop(k);
    }
  }
}

/** The first retry waits this long after a failed background read; each further failure doubles it. */
export const RETRY_BASE_MS = 30_000;
/** The longest wait between two tries of a failing read. */
export const RETRY_CAP_MS = 10 * 60_000;

/**
 * When a failed background read may be asked again: capped exponential backoff with jitter (between half and the
 * whole delay), so readers ticking every minute, or several tablets, do not retry in step. Never used for heating
 * writes: a command is sent once (`#lib/send`).
 */
export function retryAt(now: number, failures: number, random: () => number = Math.random): number {
  const d = Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** Math.max(0, failures - 1));
  return now + Math.round(d * (0.5 + random() * 0.5));
}
