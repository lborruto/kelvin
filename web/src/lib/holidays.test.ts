import { afterEach, describe, expect, it } from 'vitest';
import type { HolidayPeriod, HolidaysView } from './api/types';
import { fmtIsoDayShort, fmtIsoWeekdayShort } from './format';
import { chipValue, holidayFromUsual, isRunning, lastDay, periodRange, roomKind, settingsState, shortName, stateLine, storedWeek } from './holidays';
import { setLocale } from './i18n';
import { lastEnd, type Week } from './program';

const NOEL: HolidayPeriod = { name: 'Vacances de Noël', start: '2026-12-19', end: '2027-01-04' };
const HIVER: HolidayPeriod = { name: "Vacances d'Hiver", start: '2027-02-06', end: '2027-02-22' };
const view = (over: Partial<HolidaysView> = {}): HolidaysView => ({ enabled: true, current: null, next: NOEL, switched: [], programmed: [], ...over });
const week = (over: Partial<Week> = {}): Week => ({
  monday: [{ start: 375, end: 480 }, { start: 1050, end: 1350 }],
  tuesday: [{ start: 375, end: 480 }],
  wednesday: [],
  thursday: [{ start: 375, end: 480 }],
  friday: [{ start: 375, end: 480 }],
  saturday: [{ start: 510, end: 1365 }],
  sunday: [{ start: 540, end: 1380 }],
  ...over
});

afterEach(() => setLocale('fr'));

describe('holiday dates', () => {
  it('formats an ISO day, with and without its weekday, in both languages', () => {
    expect(fmtIsoDayShort('2026-12-19')).toBe('19 déc.');
    expect(fmtIsoWeekdayShort('2026-12-19')).toBe('sam. 19 déc.');
    expect(fmtIsoWeekdayShort('2027-11-01')).toBe('lun. 1er nov.');
    setLocale('en');
    expect(fmtIsoDayShort('2026-12-19')).toBe('19 Dec');
    expect(fmtIsoWeekdayShort('2026-12-19')).toBe('Sat 19 Dec');
  });

  it('a period reads from its first to its LAST holiday day (the day before school resumes)', () => {
    expect(lastDay(NOEL)).toBe('2027-01-03');
    expect(periodRange(NOEL)).toBe('du sam. 19 déc. au dim. 3 janv.');
    expect(periodRange(NOEL, false)).toBe('du 19 déc. au 3 janv.');
    setLocale('en');
    expect(periodRange(NOEL)).toBe('Sat 19 Dec to Sun 3 Jan');
  });

  it('a holiday beginning in a later year says its year; this year’s does not', () => {
    expect(periodRange(NOEL, true, '2026-12-13')).toBe('du sam. 19 déc. au dim. 3 janv.');
    expect(periodRange(HIVER, true, '2026-12-13')).toBe('du sam. 6 févr. au dim. 21 févr. 2027');
    expect(periodRange(HIVER, true, '2027-01-10')).toBe('du sam. 6 févr. au dim. 21 févr.');
  });

  it('running: from the first day to the day before school resumes', () => {
    expect(isRunning(NOEL, '2026-12-18')).toBe(false);
    expect(isRunning(NOEL, '2026-12-19')).toBe(true);
    expect(isRunning(NOEL, '2027-01-03')).toBe(true);
    expect(isRunning(NOEL, '2027-01-04')).toBe(false);
  });

  it('the short name drops « Vacances de… », whatever the article or the apostrophe', () => {
    expect(shortName('Vacances de Noël')).toBe('Noël');
    expect(shortName("Vacances d'Hiver")).toBe('Hiver');
    expect(shortName('Vacances d’Été')).toBe('Été');
    expect(shortName('Vacances de la Toussaint')).toBe('Toussaint');
    expect(shortName('Pont de l’Ascension')).toBe('Pont de l’Ascension');
  });
});

describe('a room’s programmes', () => {
  it('follows its first radiator: the programme in force and whether a holiday one exists', () => {
    expect(roomKind(view({ switched: ['a'], programmed: ['a', 'b'] }), ['a', 'b'])).toEqual({ on: 'holiday', hasHoliday: true });
    expect(roomKind(view({ switched: ['b'], programmed: ['b'] }), ['a', 'b'])).toEqual({ on: 'usual', hasHoliday: false });
    expect(roomKind(null, ['a'])).toEqual({ on: 'usual', hasHoliday: false });
    expect(roomKind(view({ switched: ['a'] }), [])).toEqual({ on: 'usual', hasHoliday: false });
  });

  it('the kept programme of the first radiator that has an entry; null when there is none', () => {
    const p = { monday: [{ start: '06:15', end: '08:00' }], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [], sunday: [] };
    const room = { b: { on: 'usual' as const, holiday: p, usual: null } };
    expect(storedWeek(room, ['a', 'b'], 'holiday')?.monday).toEqual([{ start: 375, end: 480 }]);
    expect(storedWeek(room, ['a', 'b'], 'usual')).toBeNull();
    expect(storedWeek(undefined, ['a'], 'holiday')).toBeNull();
  });
});

describe('a first holiday programme from the usual one', () => {
  it('Monday to Friday take Saturday’s periods; the weekend stays', () => {
    const h = holidayFromUsual(week());
    for (const d of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const) expect(h[d]).toEqual([{ start: 510, end: 1365 }]);
    expect(h.sunday).toEqual([{ start: 540, end: 1380 }]);
  });

  it('the usual week is not touched, and the days do not share their periods', () => {
    const usual = week();
    const h = holidayFromUsual(usual);
    h.monday[0].end = 600;
    expect(usual.saturday).toEqual([{ start: 510, end: 1365 }]);
    expect(h.tuesday).toEqual([{ start: 510, end: 1365 }]);
  });

  it('a locked Saturday is no model: Sunday then; both locked, each day keeps its own', () => {
    expect(holidayFromUsual(week(), { saturday: 'unrecognised' }).monday).toEqual([{ start: 540, end: 1380 }]);
    const own = holidayFromUsual(week(), { saturday: 'unrecognised', sunday: 'midnight' });
    expect(own.monday).toEqual(week().monday);
    expect(own.wednesday).toEqual([]);
  });

  it('a period ending at midnight is cut to the editor’s last end, and one emptied by the cut is dropped', () => {
    const h = holidayFromUsual(week({ saturday: [{ start: 600, end: 1440 }, { start: lastEnd(15), end: 1440 }] }), {}, 15);
    expect(h.monday).toEqual([{ start: 600, end: lastEnd(15) }]);
  });
});

describe('the line under « Habituel | Vacances »', () => {
  const usual = { on: 'usual' as const, hasHoliday: false };
  const ready = { on: 'usual' as const, hasHoliday: true };
  const onHoliday = { on: 'holiday' as const, hasHoliday: true };

  it('no holiday running: the next one, and that the holiday programme will apply by itself when there is one', () => {
    expect(stateLine(view(), ready)).toBe('Prochaines vacances : Noël, du 19 déc. au 3 janv. Le programme vacances s’appliquera tout seul.');
    expect(stateLine(view(), usual)).toBe('Prochaines vacances : Noël, du 19 déc. au 3 janv.');
  });

  it('during a holiday: until its last day, and the day the usual programme comes back', () => {
    const v = view({ current: NOEL, next: HIVER, switched: ['a'], programmed: ['a'] });
    expect(stateLine(v, onHoliday)).toBe('Vacances de Noël jusqu’au dim. 3 janv. Le programme habituel reviendra tout seul le lun. 4 janv.');
    expect(stateLine(v, ready)).toBe('Vacances de Noël jusqu’au dim. 3 janv. Le programme vacances arrive sur les radiateurs.');
    expect(stateLine(v, usual)).toBe('Vacances de Noël jusqu’au dim. 3 janv. Sans programme vacances, cette pièce garde son programme habituel.');
  });

  it('a holiday just over, and a calendar not received yet', () => {
    expect(stateLine(view({ switched: ['a'] }), onHoliday)).toBe('Les vacances sont finies. Le programme habituel revient sur les radiateurs.');
    expect(stateLine(view({ next: null }), usual)).toBe('Kelvin n’a pas encore reçu le calendrier scolaire.');
  });

  it('reads in English, never with two full stops', () => {
    setLocale('en');
    expect(stateLine(view(), ready)).toBe('Next holidays: Noël, 19 Dec to 3 Jan. The holiday schedule will take over by itself.');
    const v = view({ current: NOEL, switched: ['a'], programmed: ['a'] });
    expect(stateLine(v, onHoliday)).toBe('Vacances de Noël until Sun 3 Jan. The usual schedule comes back by itself on Mon 4 Jan.');
  });
});

describe('Maison’s chip and Réglages’ state', () => {
  it('the chip shows only while a holiday runs and a radiator follows its holiday programme', () => {
    expect(chipValue(view({ current: NOEL, switched: ['a'] }))).toBe('programme vacances jusqu’au 3 janv.');
    expect(chipValue(view({ current: NOEL }))).toBeNull();
    expect(chipValue(view({ switched: ['a'] }))).toBeNull();
    expect(chipValue(view({ enabled: false, current: NOEL, switched: ['a'] }))).toBeNull();
    expect(chipValue(null)).toBeNull();
    expect(chipValue(undefined)).toBeNull();
  });

  it('Réglages says the zone and the holiday running or coming, « Désactivées » without a zone', () => {
    const s = { zone: 'Zone A', zones: ['Zone A'], periods: [NOEL, HIVER], fetched_at: 1, source: 'simulateur' };
    expect(settingsState(undefined, '2026-12-13')).toBeNull();
    expect(settingsState({ ...s, zone: null, periods: [] }, '2026-12-13')).toBe('Désactivées');
    expect(settingsState({ ...s, periods: [] }, '2026-12-13')).toBe('Zone A · calendrier en cours de récupération');
    expect(settingsState(s, '2026-12-13')).toBe('Zone A · prochaines vacances le sam. 19 déc.');
    expect(settingsState(s, '2026-12-25')).toBe('Zone A · Vacances de Noël en cours');
  });
});
