/**
 * The keys of every read-only room cache (history, activity, room energy, duty), built in one place so Maison, the
 * room sheet and the offline last reading ask, store and share the same entries (CODE §2).
 *
 * A key is `<series>#<variant>`. The series is the logical line a reader follows (a room and a range): the caches
 * keep its current and previous variant only (`#lib/stores/retention`). The variant holds everything the answer
 * depends on: the window, the sample step and the radiators the server reads, as a sorted copy of the unique ids,
 * so a radiator moved into or out of the room is a new key (asked at once), while a rename or a reorder of the same
 * radiators keeps the key (and the cache). Duty also depends on each radiator's power (its weighting). Weather
 * follows the place only and keeps its own keys (`weather.placeChanged`).
 */

/** Activity samples are 5-minute: one window per 5 minutes of now. */
export const BUCKET_MS = 300_000;

/** The radiators an answer was read from: unique ids, sorted (a reorder or a duplicate is the same set). */
export function radiatorSet(ids: readonly string[]): string {
  return [...new Set(ids)].sort().join(',');
}

/** The series of a key (the part before `#`; a key without one is its own series). */
export function seriesOf(key: string): string {
  const i = key.indexOf('#');
  return i < 0 ? key : key.slice(0, i);
}

export interface HistoryKeyParts {
  room: string;
  /** The logical window: `day`, `week`, `month` (the chart's ranges) or `last` (the offline last reading). */
  window: string;
  /** What dates the window: Paris midnight for a day, the bucket of now for a rolling window. */
  anchor: number;
  /** Seconds per sample. */
  step: number;
  radiators: readonly string[];
}

/** A room's history: Maison's sparkline, the room chart and the offline last reading all use it. */
export function historyKey(p: HistoryKeyParts): string {
  return `h|${p.room}|${p.window}#${p.anchor}|${p.step}|${radiatorSet(p.radiators)}`;
}

/**
 * A rolling window of a fixed duration ending at the 5-minute bucket of now: the start is derived from the same
 * bucket, so both ends move together, once per bucket, and the span stays exactly `days` × 24 h (also across a
 * 23- or 25-hour Paris day). The end is never after now.
 */
export function rollingWindow(now: number, days: number, bucketMs = BUCKET_MS): { start: number; end: number; anchor: number } {
  const anchor = Math.floor(now / bucketMs);
  const end = anchor * bucketMs;
  return { start: end - days * 86_400_000, end, anchor };
}

/**
 * Window-open and presence runs of a room. Today keeps Paris midnight as its start and asks up to now; a rolling
 * range comes from `rollingWindow`. Either way the key changes once per 5-minute bucket, never per tick.
 */
export function activityKey(room: string, range: string, start: number, now: number, radiators: readonly string[]): string {
  const anchor = range === 'day' ? `${start}|${Math.floor(now / BUCKET_MS)}` : String(Math.floor(now / BUCKET_MS));
  return `a|${room}|${range}#${anchor}|${radiatorSet(radiators)}`;
}

/** A room's energy over `days` local days (today included), asked again each half-hour. */
export function roomEnergyKey(room: string, days: number, now: number, radiators: readonly string[]): string {
  return `e|${room}|${days}#${Math.floor(now / 1_800_000)}|${radiatorSet(radiators)}`;
}

/** The house's rooms as the duty answer weighs them: each room's radiators and their power. */
export function dutyHouse(rooms: readonly { id: string; radiator_ids: readonly string[] }[], power: (id: string) => number | null | undefined): string {
  return [...rooms]
    .map((r) => `${r.id}:${[...new Set(r.radiator_ids)].sort().map((id) => `${id}@${power(id) ?? ''}`).join(',')}`)
    .sort()
    .join(';');
}

/** Today's share of time heating for every room (one answer for the house), asked again each quarter-hour. */
export function dutyKey(midnight: number, now: number, house: string): string {
  return `d|today#${midnight}|${Math.floor(now / 900_000)}|${house}`;
}
