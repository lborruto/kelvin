import type { Alert, AlertSummary } from './api/types';

/** What the user must fix: a bad alert, never an offline radiator (switched off at the mains is normal here). */
export const mustFix = (a: Alert): boolean => a.severity === 'bad' && a.kind !== 'radiator_unreachable';

/** The nav's alert dot on Maison (direction-2 §6): how many alerts are active and whether the dot is red.
 * Red only for what the user must fix: an offline radiator (`radiator_unreachable`) is never red, whatever
 * its backend severity, so the dot reads the list when it is loaded and stays muted otherwise. */
export function navAlerts(summary: AlertSummary, list: Alert[] | null): { count: number; bad: boolean } {
  const count = summary.active;
  const bad = count > 0 && !!list?.some(mustFix);
  return { count, bad };
}

/** How urgent an alert is, lowest first: what must be fixed, then an offline radiator (a room that will not answer
 * −/+), then a warning (a grid signal, a price), then the rest. */
export function alertRank(a: Alert): number {
  if (mustFix(a)) return 0;
  if (a.kind === 'radiator_unreachable') return 1;
  return a.severity === 'warn' || a.severity === 'bad' ? 2 : 3;
}

/** The alerts most urgent first, the newest first among equals (Maison's summary line shows the first). */
export function byPriority(list: Alert[]): Alert[] {
  return [...list].sort((a, b) => alertRank(a) - alertRank(b) || b.first_seen - a.first_seen || b.id - a.id);
}
