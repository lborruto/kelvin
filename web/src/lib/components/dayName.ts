/**
 * A programme day said as a sentence (« Lundi, aujourd’hui, 06:15–08:00 et 17:30–22:30, 7 h 15 confort, modifié,
 * … »): the accessible name of a day in the week agenda (desktop) and in the phone's day strip, after what the
 * button shows (WCAG 2.5.3: the name starts with the visible words).
 */
import type { Day, DayLock } from '#lib/api/types.js';
import { m } from '#lib/i18n/index.js';
import { comfortMinutes, fmtDuration, slotTimes, type Week } from '#lib/program.js';

export interface DayFacts {
  week: Week;
  today: Day;
  changed: Day[];
  locks: Partial<Record<Day, DayLock>>;
}

export const lockText = (l: DayLock) => (l === 'midnight' ? m.program.lockedMidnight : m.program.lockedUnrecognised);

/** The day in full, then today, its periods and comfort total (none for an unrecognised day), edited, the lock. */
export function daySentence(d: Day, f: DayFacts, withEdited = true): string {
  const lock = f.locks[d];
  const segs = f.week[d];
  const parts = [m.days[d]];
  if (d === f.today) parts.push(m.program.todayTag);
  if (lock !== 'unrecognised') {
    parts.push(segs.length ? m.program.list(slotTimes(segs)) : m.program.allEco);
    if (segs.length) parts.push(m.program.comfortFor(fmtDuration(comfortMinutes(segs))));
  }
  if (f.changed.includes(d) && withEdited) parts.push(m.program.edited);
  if (lock) parts.push(lockText(lock));
  return parts.join(', ');
}

/** A day button's name: what it shows (« L modifié »), then the sentence in brackets. */
export function dayButtonName(d: Day, shown: string, f: DayFacts): string {
  return `${shown} (${daySentence(d, f, false)})`;
}
