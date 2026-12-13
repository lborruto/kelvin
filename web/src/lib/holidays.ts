// School holidays (Réglages › Vacances scolaires, Programme's « Habituel | Vacances », Maison's chip): the words
// and the small rules shared by the screens. A period's `end` is the day school resumes (exclusive): the last
// holiday day is end − 1.
import { DAYS, type Day, type DayLock, type HolidayPeriod, type HolidayRoom, type HolidaySettings, type HolidaysView, type ProgramKind } from './api/types';
import { addDays } from './energy';
import { fmtIsoDayShort, fmtIsoWeekdayShort } from './format';
import { m } from './i18n';
import { DEFAULT_STEP, fromWeekProgram, lastEnd, type Seg, type Week } from './program';

/** The real calendar's source name (`settings.source`); the simulator says its own. */
export const OFFICIAL_SOURCE = 'data.education.gouv.fr';
export const DATASET_URL = 'https://data.education.gouv.fr/explore/dataset/fr-en-calendrier-scolaire/';

/** The last day of the holiday (the day before school resumes). */
export const lastDay = (p: HolidayPeriod): string => addDays(p.end, -1);

/** « Vacances de Noël » → « Noël », « Vacances d'Été » → « Été »: the name inside « Prochaines vacances : … ».
 * A name of another shape (« Pont de l'Ascension ») stays whole. */
export function shortName(name: string): string {
  const cut = name.trim().replace(/^vacances\s+(?:de\s+la\s+|de\s+l[’']\s*|des\s+|du\s+|de\s+|d[’']\s*)/i, ''); // i18n-ignore: the calendar's French names (data)
  return cut || name;
}

/** « du sam. 19 déc. au dim. 3 janv. » (`weekday`), « du 19 déc. au 3 janv. »: first to last holiday day.
 * With `today`, a holiday that begins in a later year says its year (« … au dim. 21 févr. 2027 »): the list in
 * Réglages runs over more than twelve months, and two « Noël » must not read as the same one. */
export function periodRange(p: HolidayPeriod, weekday = true, today?: string): string {
  const f = weekday ? fmtIsoWeekdayShort : fmtIsoDayShort;
  const last = lastDay(p);
  const year = today && p.start.slice(0, 4) !== today.slice(0, 4) ? ` ${last.slice(0, 4)}` : '';
  return m.holidays.range(f(p.start), f(last) + year);
}

/** An abbreviated month ends with its own full stop (« 3 janv. »): the sentence's is not written twice. */
const tidy = (s: string): string => s.replace(/\.{2,}/g, '.');

/** A room's programmes as the snapshot says them: the one its radiators run and whether it has a holiday one.
 * A room whose radiators differ follows its first radiator (the page's mixed-room convention). */
export interface RoomKind {
  on: ProgramKind;
  hasHoliday: boolean;
}
export function roomKind(view: HolidaysView | null | undefined, radiatorIds: string[]): RoomKind {
  const first = radiatorIds[0];
  return {
    on: first !== undefined && !!view?.switched.includes(first) ? 'holiday' : 'usual',
    hasHoliday: first !== undefined && !!view?.programmed.includes(first)
  };
}

/** The programme Kelvin keeps for a room (`which`), as the editor's week; null when there is none. */
export function storedWeek(room: HolidayRoom | undefined, radiatorIds: string[], which: ProgramKind): Week | null {
  const id = radiatorIds.find((i) => room?.[i]);
  const p = id === undefined ? null : room![id][which];
  return p ? fromWeekProgram(p) : null;
}

const WEEKDAYS: Day[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

/** A first holiday programme from the usual one: Monday to Friday take Saturday's periods (children at home,
 * like a weekend), the weekend stays. A locked Saturday is no model: Sunday's then, else each day keeps its own.
 * Every period ends by the editor's last end (a midnight end is cut one step short). */
export function holidayFromUsual(usual: Week, locks: Partial<Record<Day, DayLock>> = {}, step: number = DEFAULT_STEP): Week {
  const clean = (segs: Seg[]): Seg[] =>
    segs
      .map((s) => ({ start: s.start, end: Math.min(s.end, lastEnd(step)) }))
      .filter((s) => s.end > s.start)
      .slice(0, 3);
  const model: Day | null = !locks.saturday ? 'saturday' : !locks.sunday ? 'sunday' : null;
  return Object.fromEntries(DAYS.map((d) => [d, clean(usual[model && WEEKDAYS.includes(d) ? model : d] ?? [])])) as Week;
}

/** The line under « Habituel | Vacances »: what the calendar says and what will happen to this room by itself. */
export function stateLine(view: HolidaysView, room: RoomKind): string {
  return tidy(rawLine(view, room));
}
function rawLine(view: HolidaysView, room: RoomKind): string {
  const cur = view.current;
  if (cur) {
    const until = fmtIsoWeekdayShort(lastDay(cur));
    if (room.on === 'holiday') return m.holidays.running(cur.name, until, fmtIsoWeekdayShort(cur.end));
    return room.hasHoliday ? m.holidays.starting(cur.name, until) : m.holidays.runningNone(cur.name, until);
  }
  if (room.on === 'holiday') return m.holidays.ending;
  if (!view.next) return m.holidays.noCalendar;
  const next = m.holidays.next(shortName(view.next.name), periodRange(view.next, false));
  return room.hasHoliday ? `${next} ${m.holidays.willApply}` : next;
}

/** Maison's chip: « programme vacances jusqu’au 3 janv. » while a holiday runs and a radiator follows it; else null. */
export function chipValue(view: HolidaysView | null | undefined): string | null {
  if (!view?.enabled || !view.current || !view.switched.length) return null;
  return m.holidays.chipValue(fmtIsoDayShort(lastDay(view.current)));
}

/** A period is running on `today` (ISO, Paris). */
export const isRunning = (p: HolidayPeriod, today: string): boolean => p.start <= today && today < p.end;

/** Réglages: the state under the title and on the overview card. `null` while loading. */
export function settingsState(s: HolidaySettings | null | undefined, today: string): string | null {
  if (!s) return null;
  if (!s.zone) return m.holidays.off;
  const p = s.periods[0];
  if (!p) return m.holidays.stateWaiting(s.zone);
  return isRunning(p, today) ? m.holidays.stateRunning(s.zone, p.name) : m.holidays.stateNext(s.zone, fmtIsoWeekdayShort(p.start));
}
