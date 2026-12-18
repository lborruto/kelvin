// « Écran maison » (TABLET.md §2–§4): the pure rules of the wall display, so they are tested without a page.
import { CADENCE_MS } from './freshness';
import { parisParts } from './time';

/** The rooms in this device's order: the saved ids that still exist keep their places, a room never seen here goes
 * last (in the house's order). A room that left the house keeps its id in the saved list, so it takes its old place
 * if it comes back. `save` is the list to store when it changed (null otherwise). Reachability never reorders. */
export function wallOrder(ids: readonly string[], saved: readonly string[]): { order: string[]; save: string[] | null } {
  const known = new Set(ids);
  const placed = saved.filter((id) => known.has(id));
  const seen = new Set(saved);
  const added = ids.filter((id) => !seen.has(id));
  return { order: [...placed, ...added], save: added.length ? [...saved, ...added] : null };
}

/** The quiet night of the wall display: 22:00 to 07:00, Paris time. */
export const NIGHT_FROM_H = 22;
export const NIGHT_TO_H = 7;
export function isNight(ms: number): boolean {
  const h = parisParts(ms).hour;
  return h >= NIGHT_FROM_H || h < NIGHT_TO_H;
}

/** What the header says about the data on screen. `live`: the stream is open and Cozytouch answered within its
 * cadence · `old`: the stream is open but the last reading is older (the server is current, the radiators are not
 * proven to be) · `checking`: a loaded house waits for its fresh snapshot (back from sleep): commands wait too ·
 * `lost`: the connection to Kelvin is down. A fresh clock alone never says the radiators are current. */
export type WallFresh = 'live' | 'old' | 'checking' | 'lost';
export function wallFresh(s: { connection: 'connecting' | 'open' | 'reconnecting'; readingAt: number | null }, now: number): WallFresh {
  if (s.connection === 'reconnecting') return 'lost';
  if (s.connection === 'connecting') return 'checking';
  if (s.readingAt == null || now - s.readingAt > CADENCE_MS.cozytouch) return 'old';
  return 'live';
}

/** Seconds without a touch before the wall display counts as idle (a quiet update may then apply). */
export const WALL_IDLE_MS = 60_000;
