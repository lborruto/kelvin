import { beforeEach, describe, expect, it } from 'vitest';
import type { GridView, Override, Radiator, WeekProgram } from './api/types';
import { applyLocale } from './i18n';
import {
  freshnessText,
  houseFreshness,
  houseScope,
  climate, climateRange, ecowattTomorrow, gridToday, gridTodayText, monthSpan, nextLevelText, segsText,
  tileLine, todaySegs, type RoomFacts
} from './dashboard';
import type { RoomStatus } from './status';

const NB = ' ';
// Friday 16 October 2026, 18:42 Paris (summer time: UTC+2).
const NOW = Date.parse('2026-10-16T18:42:00+02:00');
const week = (slots: { start: string; end: string }[]): WeekProgram =>
  Object.fromEntries(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((d) => [d, slots])) as WeekProgram;
const PROG = week([{ start: '06:30', end: '08:00' }, { start: '17:00', end: '23:00' }]);
const st = (kind: RoomStatus['kind'], extra: Partial<RoomStatus> = {}): RoomStatus =>
  ({ kind, lead: 'Programme', rest: 'Confort jusqu’à 23:00', text: 'Programme · Confort jusqu’à 23:00', tone: 'tx', target: 20, pending: false, ...extra }) as RoomStatus;
const facts = (extra: Partial<RoomFacts> = {}): RoomFacts => ({ reading: 19.6, offline: false, heating: false, controllable: true, off: false, ...extra });
const rad = (extra: Partial<Radiator>): Radiator => ({ id: 'a', name: 'R', temperature: 19.5, working_rate: 0, reachable: true, ...extra }) as Radiator;

beforeEach(() => applyLocale('fr'));

describe('climate (beside « Pièces »)', () => {
  it('the range of the rooms that answer and how many heat', () => {
    const c = climate([facts({ reading: 19.6, heating: true }), facts({ reading: 19.1 }), facts({ reading: 15, offline: true })]);
    expect(c).toMatchObject({ lo: 19.1, hi: 19.6, heating: 1, offline: 1, allOff: false });
    expect(climateRange(c)).toBe('19,1–19,6°');
  });
  it('« tout éteint » when every room Kelvin drives and that answers is off', () => {
    const rooms = [facts({ off: true, reading: 19.4 }), facts({ off: true, reading: 19 }), facts({ offline: true }), facts({ controllable: false, reading: 19.2 })];
    expect(climate(rooms).allOff).toBe(true);
    expect(climate([facts({ off: true }), facts()]).allOff).toBe(false);
    expect(climate([facts({ offline: true, off: true })]).allOff).toBe(false);
  });
  it('no reading is no figure, never 0; one reading is one figure', () => {
    expect(climateRange(climate([facts({ reading: null })]))).toBeNull();
    expect(climateRange(climate([facts({ reading: 20 })]))).toBe('20,0°');
  });
  it('in English', () => {
    applyLocale('en');
    expect(climateRange(climate([facts({ reading: 19.6, heating: true }), facts({ reading: 19.1 })]))).toBe('19.1–19.6°');
  });
});

describe('tileLine (what a room tile says)', () => {
  it('Programme heating: « En chauffe · Confort jusqu’à 23:00 »; idle: « Confort jusqu’à 23:00 »; heat colour only while heating', () => {
    expect(tileLine(st('comfort'), true, undefined, PROG, NOW)).toEqual({ lead: 'En chauffe', tone: 'warm', rest: 'Confort jusqu’à 23:00' });
    expect(tileLine(st('comfort'), false, undefined, PROG, NOW)).toEqual({ lead: 'Confort jusqu’à 23:00', tone: 'tx', rest: '' });
  });
  it('absence: cool with its temperature; boost: warm with its end', () => {
    const away: Override = { id: 'o', kind: 'away', room_id: null, radiator_ids: ['a'], temperature: 12, ends_at: NOW / 1000 + 3600, restoring: false };
    expect(tileLine(st('away', { lead: 'Absence', tone: 'cool' }), false, away, PROG, NOW)).toEqual({ lead: 'Absence', tone: 'cool', rest: `12,0${NB}°C` });
    const boost: Override = { ...away, kind: 'boost', temperature: 22, ends_at: Date.parse('2026-10-16T20:42:00+02:00') / 1000 };
    expect(tileLine(st('boost', { lead: 'Chauffe temporaire', rest: 'jusqu’à 20:42', tone: 'warm' }), true, boost, PROG, NOW)).toEqual({ lead: 'Chauffe temporaire', tone: 'warm', rest: 'jusqu’à 20:42' });
  });
  it('off and window never take the heat colour', () => {
    expect(tileLine(st('off', { lead: 'Arrêt', rest: '', tone: 'muted' }), true, undefined, PROG, NOW)).toEqual({ lead: 'Arrêt', tone: 'muted', rest: '' });
    expect(tileLine(st('window', { lead: 'Fenêtre ouverte', rest: '', tone: 'bad' }), true, undefined, PROG, NOW).tone).toBe('bad');
  });
});

describe('programme words', () => {
  it('the next change, today’s periods and their words', () => {
    expect(nextLevelText(PROG, NOW)).toBe('→ Éco 23:00');
    expect(nextLevelText(null, NOW)).toBeNull();
    expect(segsText(todaySegs(PROG, NOW))).toBe('06:30–08:00, 17:00–23:00');
  });
});

describe('grid signals', () => {
  const view = (extra: Partial<GridView> = {}): GridView => ({
    tempo: null,
    ecowatt: { days: [{ date: '2026-10-17', level: 2, hours: [{ start: '18:00', end: '20:00', level: 2 }] }], fetched_at: 1 },
    source: 'MED',
    ...extra
  });
  it('« Réseau » says today’s EcoWatt with its hours; tomorrow’s is « Demain »’s, so « Rien à signaler » today', () => {
    const today = view({ ecowatt: { days: [{ date: '2026-10-16', level: 3, hours: [{ start: '08:00', end: '10:00', level: 3 }] }], fetched_at: 1 } });
    expect(gridTodayText(gridToday(today, '2026-10-16'))).toBe('EcoWatt rouge · 08:00–10:00');
    expect(gridTodayText(gridToday(view(), '2026-10-16'))).toBe('Rien à signaler');
    expect(gridTodayText(gridToday(null, '2026-10-16'))).toBe('Rien à signaler');
  });
  it('tomorrow’s EcoWatt with its hours; null when not published', () => {
    expect(ecowattTomorrow(view(), '2026-10-16')).toEqual({ level: 2, hours: '18:00–20:00' });
    expect(ecowattTomorrow(view(), '2026-10-17')).toBeNull();
  });
});

describe('monthSpan', () => {
  it('this month, last month and how far into it', () => {
    expect(monthSpan('2026-10-16')).toEqual({ prevFrom: '2026-09-01', from: '2026-10-01', to: '2026-11-01', day: 16, days: 31 });
    expect(monthSpan('2027-01-01')).toEqual({ prevFrom: '2026-12-01', from: '2027-01-01', to: '2027-02-01', day: 1, days: 31 });
    expect(monthSpan('2028-02-10').days).toBe(29);
  });
});

describe('houseScope', () => {
  const rad = (id: string, mode: string, extra: Partial<Radiator> = {}): Radiator =>
    ({ id, mode, reachable: true, capabilities: { modes: ['program', 'manual', 'off'], levels: [] }, ...extra }) as unknown as Radiator;
  it('names the rooms the command changes, and apart those that would not answer', () => {
    const entries = [
      { name: 'Salon', rads: [rad('a', 'manual')] },
      { name: 'Chambre 1', rads: [rad('b', 'program')] },
      { name: 'Chambre 2', rads: [rad('c', 'manual', { reachable: false })] },
      { name: 'Bureau', rads: [rad('d', 'off')] }
    ];
    expect(houseScope(entries, 'program')).toEqual({ rooms: ['Salon', 'Bureau'], offline: ['Chambre 2'] });
    expect(houseScope(entries, 'off')).toEqual({ rooms: ['Salon', 'Chambre 1'], offline: ['Chambre 2'] });
  });
  it('leaves out a room whose radiators cannot take the command', () => {
    const ro = rad('e', 'manual', { capabilities: { modes: [], levels: [] } } as never);
    expect(houseScope([{ name: 'Cave', rads: [ro] }], 'program')).toEqual({ rooms: [], offline: [] });
  });
});

describe('house freshness', () => {
  it('tells the live stream from the last reading', () => {
    expect(houseFreshness('open', true)).toBe('ok');
    expect(houseFreshness('open', false)).toBe('cozytouch');
    expect(houseFreshness('connecting', true)).toBe('refreshing');
    expect(houseFreshness('reconnecting', true)).toBe('offline');
    expect(freshnessText('ok', '18:53')).toBe('Aucune alerte · relevé à 18:53');
    expect(freshnessText('refreshing', '18:08')).toBe('Actualisation… · relevé de 18:08');
    expect(freshnessText('offline', null)).toBe('Hors connexion');
  });
});
