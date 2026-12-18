/**
 * One Confort period edited across the days that hold it (Programme's period sheet on a phone). A period is the
 * same on several days when its start and end are equal there; the sheet edits it on every day it applies to at
 * once, adds it to a day (when that day has room) or takes it off one. Every function returns a new week, or null
 * when one of the days could not take the change (the caller keeps the week as it was and says why). Locked days
 * are never passed in: the caller offers only the days it may edit.
 */
import { DAYS, type Day, type DayLock } from '#lib/api/types.js';
import { DEFAULT_STEP, lastEnd, validateDay, type Seg, type Week } from '#lib/program.js';

export const samePeriod = (a: Seg, b: Seg) => a.start === b.start && a.end === b.end;
const sorted = (segs: Seg[]) => [...segs].sort((a, b) => a.start - b.start);

/** The days that hold exactly this period, in week order, locked days left out. */
export function daysWith(week: Week, seg: Seg, locks: Partial<Record<Day, DayLock>> = {}): Day[] {
  return DAYS.filter((d) => !locks[d] && week[d].some((s) => samePeriod(s, seg)));
}

/** A period the editor may make: on the step, at least one step long, ending one step before midnight at the latest. */
export function validPeriod(seg: Seg, step: number = DEFAULT_STEP): boolean {
  return (
    seg.start >= 0 && seg.end <= lastEnd(step) && seg.end - seg.start >= step && seg.start % step === 0 && seg.end % step === 0
  );
}

/** A move from `from` to `to` the editor may make: an edge that changes lands on the step (an edge it keeps may be a
 * time the radiator holds off the step, 22:45), the end one step before midnight at the latest unless kept. */
function validMove(from: Seg, to: Seg, step: number): boolean {
  const onStep = (e: 'start' | 'end') => to[e] === from[e] || to[e] % step === 0;
  return to.start >= 0 && (to.end === from.end || to.end <= lastEnd(step)) && to.end - to.start >= step && onStep('start') && onStep('end');
}

/** `from` becomes `to` on every day of `days`; null when a day lacks `from` or would overlap a neighbour. */
export function setPeriod(week: Week, days: Day[], from: Seg, to: Seg, step: number = DEFAULT_STEP): Week | null {
  if (!validMove(from, to, step)) return null;
  const next = { ...week };
  for (const d of days) {
    const i = week[d].findIndex((s) => samePeriod(s, from));
    if (i < 0) return null;
    const segs = sorted(week[d].map((s, j) => (j === i ? { ...to } : s)));
    if (validateDay(segs)) return null;
    next[d] = segs;
  }
  return next;
}

/** `from` back to `to` on one day, whatever the step (`to` is the time the day held when the sheet opened, which the
 * radiator may keep off the step); null when the day lacks `from` or would overlap a neighbour. */
export function restorePeriod(week: Week, day: Day, from: Seg, to: Seg): Week | null {
  if (samePeriod(from, to)) return week;
  const i = week[day].findIndex((s) => samePeriod(s, from));
  if (i < 0) return null;
  const segs = sorted(week[day].map((s, j) => (j === i ? { ...to } : s)));
  if (validateDay(segs)) return null;
  return { ...week, [day]: segs };
}

/** The days as runs of consecutive days in week order (« lun. à ven. », « mer. »): the period sheet's scope line. */
export function dayRuns(days: Day[]): Day[][] {
  const runs: Day[][] = [];
  for (const d of DAYS.filter((x) => days.includes(x))) {
    const last = runs.at(-1);
    if (last && DAYS.indexOf(d) === DAYS.indexOf(last.at(-1)!) + 1) last.push(d);
    else runs.push([d]);
  }
  return runs;
}

/** The period added to `day`: unchanged when the day already holds it; null when it is full or would overlap. */
export function addPeriod(week: Week, day: Day, seg: Seg): Week | null {
  if (week[day].some((s) => samePeriod(s, seg))) return week;
  if (week[day].length >= 3) return null;
  const segs = sorted([...week[day], { ...seg }]);
  if (validateDay(segs)) return null;
  return { ...week, [day]: segs };
}

/** The period taken off every day of `days`. */
export function dropPeriod(week: Week, days: Day[], seg: Seg): Week {
  const next = { ...week };
  for (const d of days) next[d] = week[d].filter((s) => !samePeriod(s, seg));
  return next;
}

/** A first free period for « Ajouter une plage »: two hours at a usual time if it fits, else any free step. */
export function firstFree(segs: Seg[], step: number = DEFAULT_STEP): Seg | null {
  if (segs.length >= 3) return null;
  for (const at of [420, 1080, 720, 0, 60, 180, 300, 540, 840, 960, 1200, 1320]) {
    const start = Math.round(at / step) * step;
    if (segs.some((s) => start >= s.start && start < s.end)) continue;
    const next = segs.filter((s) => s.start > start).sort((a, b) => a.start - b.start)[0];
    const end = Math.min(start + 120, next ? next.start : lastEnd(step));
    if (end - start >= step) return { start, end };
  }
  return null;
}

/** The day read as an agenda: Éco stretches between the Confort periods, each with its start and end. */
export interface Stretch {
  level: 'eco' | 'comfort';
  start: number;
  end: number;
  /** The period's index in the day, for a Confort stretch. */
  i?: number;
}
export function stretches(segs: Seg[]): Stretch[] {
  const out: Stretch[] = [];
  let at = 0;
  sorted(segs).forEach((s, i) => {
    if (s.start > at) out.push({ level: 'eco', start: at, end: s.start });
    out.push({ level: 'comfort', start: s.start, end: s.end, i });
    at = Math.max(at, s.end);
  });
  if (at < 1440) out.push({ level: 'eco', start: at, end: 1440 });
  return out;
}
