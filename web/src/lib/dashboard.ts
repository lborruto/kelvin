/**
 * Maison, the dashboard at « / » (Tableau spec §4): the words and figures its cards and widgets show,
 * as pure functions of the house, so the screen only lays them out. Messages are read when called (i18n).
 */
import type { GridView, Override, Radiator, WeekProgram } from './api/types';
import { capsOf } from './capabilities';
import { addDays } from './energy';
import { fmtTemp, fmtTempShort, fmtTime } from './format';
import { stripLines } from './grid';
import { m } from './i18n';
import { daySegs, fromMin, nextChange, type Seg } from './program';
import type { RoomStatus, Tone } from './status';
import { parisParts } from './time';

/** One room as the summaries count it. */
export interface RoomFacts {
  reading: number | null;
  offline: boolean;
  heating: boolean;
  /** Kelvin drives at least one radiator of the room. */
  controllable: boolean;
  /** Its status (`roomStatus`) is « Arrêt ». */
  off: boolean;
}

export interface Climate {
  /** The lowest and highest reading of the rooms that answer; null when none has one. */
  lo: number | null;
  hi: number | null;
  heating: number;
  offline: number;
  allOff: boolean;
}

/** Every room Kelvin drives and that answers is off (at least one): the « Tout est éteint » state. */
function isAllOff(rooms: RoomFacts[]): boolean {
  const driven = rooms.filter((r) => r.controllable && !r.offline);
  return driven.length > 0 && driven.every((r) => r.off);
}

export function climate(rooms: RoomFacts[]): Climate {
  const temps = rooms.filter((r) => !r.offline && r.reading != null).map((r) => r.reading as number);
  return {
    lo: temps.length ? Math.min(...temps) : null,
    hi: temps.length ? Math.max(...temps) : null,
    heating: rooms.filter((r) => r.heating && !r.offline).length,
    offline: rooms.filter((r) => r.offline).length,
    allOff: isAllOff(rooms)
  };
}

/** The rooms' readings as one figure: « 19,1–19,6° », « 20,0° »; null with no reading. */
export function climateRange(c: Climate): string | null {
  if (c.lo == null || c.hi == null) return null;
  return c.lo === c.hi ? fmtTempShort(c.hi) : m.maison.climateRange(fmtTemp(c.lo, false), fmtTempShort(c.hi));
}

/** The status line of a tile: `lead` (in its tone) then `rest`, short on the phone tile. */
export interface TileLine {
  lead: string;
  tone: Tone;
  rest: string;
}

/** What a room's card says: « En chauffe · Confort jusqu’à 23:00 », « Confort jusqu’à 23:30 ». Absence is cool with its
 * temperature, a boost warm with its end. */
export function tileLine(status: RoomStatus, heating: boolean, override: Override | undefined, program: WeekProgram | null, now: number): TileLine {
  const prog = status.kind === 'comfort' || status.kind === 'eco';
  if (status.kind === 'away' && override?.kind === 'away' && !override.restoring)
    return { lead: status.lead, tone: 'cool', rest: fmtTemp(override.temperature) };
  if (status.kind === 'boost' && override?.kind === 'boost' && !override.restoring) return { lead: status.lead, tone: 'warm', rest: status.rest };
  if (prog) return heating ? { lead: m.room.heatingNow, tone: 'warm', rest: status.rest } : { lead: status.rest, tone: 'tx', rest: '' };
  if (heating && status.kind !== 'off' && status.kind !== 'window') return { lead: m.room.heatingNow, tone: 'warm', rest: status.text };
  return { lead: status.lead, tone: status.tone, rest: status.rest };
}

/** The next programme change as « → Éco 23:00 » (null without a programme or a change). */
export function nextLevelText(program: WeekProgram | null, now: number): string | null {
  const c = program ? nextChange(program, now) : null;
  if (!c) return null;
  return m.maison.arrowLevel(c.to === 'comfort' ? m.level.comfort : m.level.eco, fmtTime(c.atMs));
}

/** The Réseau line of « Maintenant »: today's EcoWatt when it is orange or red, with its hours; null when the grid asks
 * nothing today (« Rien à signaler »). Tomorrow's signal is « Demain »'s. */
export function gridToday(view: GridView | null, todayIso: string): { level: 2 | 3; hours: string | null } | null {
  const e = stripLines(view, todayIso)?.ecowatt.find((x) => x.when === 'today');
  return e ? { level: e.level, hours: e.hours } : null;
}

/** « EcoWatt orange · 18:00–20:00 », « Rien à signaler ». */
export function gridTodayText(g: ReturnType<typeof gridToday>): string {
  return g ? [m.maison.ecowatt(g.level), g.hours].filter(Boolean).join(' · ') : m.maison.gridCalm;
}

/** Tomorrow's EcoWatt day (any level) from the grid view; null when it is not published. */
export function ecowattTomorrow(view: GridView | null, todayIso: string): { level: number; hours: string | null } | null {
  const d = view?.ecowatt.days.find((x) => x.date === addDays(todayIso, 1));
  if (!d) return null;
  const hours = d.hours?.length ? d.hours.map((r) => `${r.start}–${r.end}`).join(', ') : null;
  return { level: d.level, hours };
}

/** The month the bill widget describes: the previous month's start, this month's span, today's day and the month's length. */
export function monthSpan(todayIso: string): { prevFrom: string; from: string; to: string; day: number; days: number } {
  const from = `${todayIso.slice(0, 7)}-01`;
  const next = addDays(from, 32).slice(0, 7) + '-01';
  const prevFrom = addDays(from, -1).slice(0, 7) + '-01';
  const days = Math.round((Date.parse(next) - Date.parse(from)) / 86_400_000);
  return { prevFrom, from, to: next, day: Number(todayIso.slice(8, 10)), days };
}

/** Today's comfort periods of a programme (minutes of the day). */
export function todaySegs(program: WeekProgram | null, now: number): Seg[] {
  return program ? daySegs(program, parisParts(now).weekday) : [];
}

/** « 06:30–08:00, 17:00–23:00 ». */
export function segsText(segs: Seg[]): string {
  return segs.map((s) => `${fromMin(s.start)}–${fromMin(s.end)}`).join(', ');
}

/** The rooms a house command changes (TABLET §3: a shared screen previews the scope before sending): `rooms`, those
 * with a radiator that answers, takes the command and is not already there; `offline`, those whose radiators that take
 * it are all unreachable. In the house's order, by name. */
export interface HouseScope {
  rooms: string[];
  offline: string[];
}

export function houseScope(entries: { name: string; rads: Radiator[] }[], kind: 'off' | 'program'): HouseScope {
  const takes = (r: Radiator) => {
    const c = capsOf(r);
    return kind === 'off' ? c.modes.includes('off') || c.levels.includes('off') : c.modes.includes('program');
  };
  const out: HouseScope = { rooms: [], offline: [] };
  for (const { name, rads } of entries) {
    const able = rads.filter(takes);
    if (!able.length) continue;
    const live = able.filter((r) => r.reachable !== false);
    if (!live.length) out.offline.push(name);
    else if (live.some((r) => r.mode !== kind)) out.rooms.push(name);
  }
  return out;
}

/** The alert summary's line when no alert is active (FRONTEND §1.2, TABLET §4): how current the house is. The live
 * stream and the last radiator reading are two things: a stream refreshing after a sleep shows the reading it has
 * (« Actualisation… · relevé de 18:08 ») until the snapshot answers. */
export type HouseFreshness = 'ok' | 'refreshing' | 'offline' | 'cozytouch';

export function houseFreshness(connection: 'connecting' | 'open' | 'reconnecting', cozytouchConnected: boolean): HouseFreshness {
  if (connection === 'reconnecting') return 'offline';
  if (connection === 'connecting') return 'refreshing';
  return cozytouchConnected ? 'ok' : 'cozytouch';
}

export function freshnessText(f: HouseFreshness, reading: string | null): string {
  if (f === 'refreshing') return m.maison.statusRefreshing(reading);
  if (f === 'offline') return m.maison.statusOffline(reading);
  if (f === 'cozytouch') return m.maison.statusCozytouch(reading);
  return m.maison.statusOk(reading);
}
