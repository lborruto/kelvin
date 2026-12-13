import type {
  Alert,
  CommandResult,
  Day,
  DryerAction,
  EnergyBucket,
  EnergyDay,
  EnergyGroup,
  EnergyReport,
  HistoryPoint,
  HolidayPrograms,
  HolidayRoom,
  HolidaySettings,
  LinkyStatus,
  McpAuditRow,
  McpCreated,
  McpTokenList,
  Me,
  PilotLevel,
  ProgramKind,
  ServerList,
  RoomActivity,
  RoomEnergy,
  SessionInfo,
  RoomsDuty,
  SetpointKind,
  SettableMode,
  SettingsView,
  SetupView,
  Snapshot,
  StatusView,
  SyncStatus,
  TariffDoc,
  TempoPrices,
  WeatherCost,
  WeatherCostForecastView,
  WeatherHourly,
  WeatherLocationBody,
  WeatherPlace,
  WeatherSettings,
  WeatherView,
  WeekProgram
} from './types';
import { sendStarted } from '#lib/busy.js';
import type { ApiParams } from '#lib/i18n/index.js';
import type { Base } from '#lib/program.js';

export class ApiError extends Error {
  status: number;
  code: string | null;
  params: ApiParams;
  /** `message` is the backend's French `detail` (or ''), kept as a fallback; the UI shows
   * errorText(e), which translates `code`. */
  constructor(status: number, message: string, code: string | null = null, params: ApiParams = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.params = params;
    this.name = 'ApiError';
  }
}

let onLoginRequired: (() => void) | null = null;

/** Called on every 401 `login_required` (no session, or Kelvin awaiting its Cozytouch login). */
export function setLoginRequiredHandler(fn: (() => void) | null): void {
  onLoginRequired = fn;
}

const enc = encodeURIComponent;

/** A read with no answer after this long is over: its caller gets `network` and its busy flag ends. */
const TIMEOUT_MS = 20_000;
/** A write waits for Overkiz inside the backend (30 s a call there, an override start reads its radiators first):
 * ending it sooner would report `network` for a command that went through. */
const WRITE_MS = 90_000;
/** The login and the calls that wait on a third party (Cozytouch, MyElectricalData, Open-Meteo) or build a long report. */
const SLOW_MS = 60_000;
/** Browsers refuse a keepalive request once the bodies in flight pass 64 KiB: a larger body goes without it. */
const KEEPALIVE_MAX = 16 * 1024;

async function call<T>(
  method: string,
  path: string,
  body?: unknown,
  timeoutMs = method === 'GET' ? TIMEOUT_MS : WRITE_MS
): Promise<T> {
  const headers: Record<string, string> = {};
  if (method !== 'GET') headers['X-Kelvin'] = '1';
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const payload = body === undefined ? undefined : JSON.stringify(body);
  // A timer rather than `AbortSignal.timeout`: it covers the body too, and older phones have no `timeout`.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  // A write in flight: the page is not reloaded for a new version until it is over.
  const done = method === 'GET' ? null : sendStarted();
  try {
    let res: Response;
    try {
      res = await fetch(`/api${path}`, {
        method,
        headers,
        body: payload,
        signal: ctl.signal,
        // A command sent while the page goes away (a waiting setpoint flushed on `pagehide`) still leaves.
        keepalive: method !== 'GET' && (payload?.length ?? 0) <= KEEPALIVE_MAX
      });
    } catch {
      throw new ApiError(0, '', 'network');
    }
    if (!res.ok) {
      let detail = '';
      let code: string | null = null;
      let params: ApiParams = {};
      try {
        const data = await res.json();
        if (typeof data?.detail === 'string') detail = data.detail;
        if (typeof data?.code === 'string') code = data.code;
        if (data?.params && typeof data.params === 'object') params = data.params;
      } catch {
        /* body was not JSON */
      }
      // A 503 carries Kelvin's own message (Cozytouch or MyElectricalData unreachable); other 5xx
      // details are internal and never shown.
      if (res.status >= 500 && res.status !== 503) [detail, code, params] = ['', 'server', {}];
      else if (!code && !detail) code = 'unexpected';
      if (res.status === 401 && code === 'login_required') onLoginRequired?.();
      throw new ApiError(res.status, detail, code, params);
    }
    if (res.status === 204) return undefined as T;
    try {
      return (await res.json()) as T;
    } catch (e) {
      // The answer started and stalled: the same as no answer.
      if (ctl.signal.aborted) throw new ApiError(0, '', 'network');
      throw e;
    }
  } finally {
    clearTimeout(timer);
    done?.();
  }
}

const cmd = (method: string, path: string, body?: unknown) => call<CommandResult>(method, path, body);

export interface ProgramOpts {
  base?: Base;
  force?: boolean;
  /** Days to leave as each radiator reported them (a locked day): never written, never emptied. */
  keep?: Day[];
}
const programOpts = (o: ProgramOpts) => ({
  ...(o.base ? { base: o.base } : {}),
  ...(o.force ? { force: true } : {}),
  ...(o.keep?.length ? { keep: o.keep } : {})
});

export const api = {
  me: () => call<Me>('GET', '/auth/me'),
  status: () => call<StatusView>('GET', '/status'),
  login: (email: string, password: string, server?: string) =>
    call<Me>('POST', '/auth/login', server ? { email, password, server } : { email, password }, SLOW_MS),
  servers: () => call<ServerList>('GET', '/auth/servers'),
  logout: () => call<Me>('POST', '/auth/logout'),
  house: () => call<Snapshot>('GET', '/house'),

  roomMode: (roomId: string, mode: SettableMode) => cmd('POST', `/rooms/${enc(roomId)}/mode`, { mode }),
  roomSetpoint: (roomId: string, kind: SetpointKind, value: number) =>
    cmd('POST', `/rooms/${enc(roomId)}/setpoint`, { kind, value }),
  roomProgram: (roomId: string, week: WeekProgram, opts: ProgramOpts = {}) =>
    cmd('PUT', `/rooms/${enc(roomId)}/program`, { ...week, ...programOpts(opts) }),
  alerts: (state: 'active' | 'all' = 'active') => call<Alert[]>('GET', `/alerts?state=${state}`),
  dismissAlert: (id: number) => call<void>('POST', `/alerts/${id}/dismiss`),
  sessions: () => call<SessionInfo[]>('GET', '/sessions'),
  revokeSession: (id: string) => call<void>('DELETE', `/sessions/${enc(id)}`),
  revokeOtherSessions: () => call<{ revoked: number }>('POST', '/sessions/revoke-others'),
  mcpTokens: () => call<McpTokenList>('GET', '/mcp/tokens'),
  createMcpToken: (name: string) => call<McpCreated>('POST', '/mcp/tokens', { name }),
  revokeMcpToken: (id: string) => call<void>('DELETE', `/mcp/tokens/${enc(id)}`),
  mcpAudit: (limit = 10) => call<McpAuditRow[]>('GET', `/mcp/audit?limit=${limit}`),
  roomEnergy: (roomId: string, days: number) => call<RoomEnergy>('GET', `/rooms/${enc(roomId)}/energy?days=${days}`),
  roomActivity: (roomId: string, start: number, end: number) =>
    call<RoomActivity>('GET', `/rooms/${enc(roomId)}/activity?start=${start}&end=${end}`),
  /** Each room's share of time heating over the last 24 h, or since `since` (epoch s: local midnight). */
  roomsDuty: (since?: number) => call<RoomsDuty>('GET', since == null ? '/rooms/duty' : `/rooms/duty?since=${since}`),
  roomBoost: (roomId: string, temperature: number, durationMin: number) =>
    cmd('POST', `/rooms/${enc(roomId)}/boost`, { temperature, duration_min: durationMin }),

  radiatorMode: (id: string, mode: SettableMode) => cmd('POST', `/radiators/${enc(id)}/mode`, { mode }),
  radiatorSetpoint: (id: string, kind: SetpointKind, value: number) =>
    cmd('POST', `/radiators/${enc(id)}/setpoint`, { kind, value }),
  radiatorProgram: (id: string, week: WeekProgram, opts: ProgramOpts = {}) =>
    cmd('PUT', `/radiators/${enc(id)}/program`, { ...week, ...programOpts(opts) }),
  radiatorFeatures: (
    id: string,
    patch: { window_detection?: boolean; presence_detection?: boolean; name?: string }
  ) => cmd('PATCH', `/radiators/${enc(id)}/features`, patch),
  radiatorLight: (id: string, on: boolean, intensity?: number) =>
    cmd('POST', `/radiators/${enc(id)}/light`, intensity === undefined ? { on } : { on, intensity }),
  identify: (id: string) => cmd('POST', `/radiators/${enc(id)}/identify`),
  setupDevices: () => call<SetupView>('GET', '/setup/devices'),
  createRoom: (label: string) => cmd('POST', '/setup/rooms', { label }),
  renameRoom: (id: string, label: string) => cmd('PATCH', `/setup/rooms/${enc(id)}`, { label }),
  deleteRoom: (id: string) => cmd('DELETE', `/setup/rooms/${enc(id)}`),
  moveRadiator: (id: string, roomId: string) => cmd('POST', `/radiators/${enc(id)}/move`, { room_id: roomId }),
  renameRadiator: (id: string, name: string) => cmd('PATCH', `/radiators/${enc(id)}/features`, { name }),
  tidyDevice: (deviceId: string) => cmd('POST', `/setup/devices/${enc(deviceId)}/tidy`),
  syncSetup: () => call<{ sync: SyncStatus }>('POST', '/setup/sync', undefined, SLOW_MS),
  radiatorLevel: (id: string, level: PilotLevel) => cmd('POST', `/radiators/${enc(id)}/level`, { level }),
  radiatorDryer: (id: string, action: DryerAction) => cmd('POST', `/radiators/${enc(id)}/dryer`, { action }),

  houseOff: () => cmd('POST', '/house/off'),
  houseProgram: () => cmd('POST', '/house/program'),
  /** `untilIso` null: an open-ended away (« Jusqu’à mon retour »). */
  houseAway: (untilIso: string | null, temperature: number) => cmd('POST', '/house/away', { until: untilIso, temperature }),
  cancelOverride: (id: string) => cmd('DELETE', `/overrides/${enc(id)}`),

  history: (radiatorIds: string[], start: number, end: number, step: number) =>
    call<HistoryPoint[]>(
      'GET',
      `/history?radiators=${enc(radiatorIds.join(','))}&start=${start}&end=${end}&step=${step}`
    ),
  energy: (start: number, end: number, group: 'hour' | 'day' | 'month', radiatorIds?: string[]) =>
    call<EnergyBucket[]>(
      'GET',
      `/energy/radiators?start=${start}&end=${end}&group=${group}` +
        (radiatorIds?.length ? `&radiators=${enc(radiatorIds.join(','))}` : '')
    ),
  energyReport: (from: string, to: string, group: EnergyGroup, period?: { from: string; to: string }) =>
    call<EnergyReport>(
      'GET',
      `/energy?from=${enc(from)}&to=${enc(to)}&group=${group}` +
        (period ? `&period_from=${enc(period.from)}&period_to=${enc(period.to)}` : ''),
      undefined,
      SLOW_MS
    ),
  energyDay: (date: string, room?: string | null) =>
    call<EnergyDay>('GET', `/energy/day?date=${enc(date)}` + (room ? `&room=${enc(room)}` : '')),
  settings: () => call<SettingsView>('GET', '/settings'),
  putTariffDoc: (doc: TariffDoc) => call<SettingsView>('PUT', '/settings', { tariff: doc }),
  tempoPrices: () => call<TempoPrices>('POST', '/grid/tempo-prices', undefined, SLOW_MS),
  linkyStatus: () => call<LinkyStatus>('GET', '/settings/linky'),
  putLinky: (prm: string, token?: string) =>
    call<LinkyStatus>('PUT', '/settings/linky', token ? { prm, token } : { prm }, SLOW_MS),

  // Weather (Plan 14): the outdoor temperature; null without a place. Times are epoch s.
  weather: () => call<WeatherView | null>('GET', '/weather'),
  weatherHourly: (start: number, end: number) => call<WeatherHourly>('GET', `/weather/hourly?start=${start}&end=${end}`),
  weatherSearch: (q: string, lang: 'fr' | 'en') =>
    call<{ results: WeatherPlace[] }>('POST', '/weather/search', { q, lang }, SLOW_MS),
  weatherSettings: () => call<WeatherSettings>('GET', '/settings/weather'),
  putWeather: (body: WeatherLocationBody) => call<WeatherSettings>('PUT', '/settings/weather', body, SLOW_MS),
  deleteWeather: () => call<void>('DELETE', '/settings/weather'),

  // School holidays: the zone and its calendar, then each room's stored programme (the one its radiators do not run).
  holidaySettings: () => call<HolidaySettings>('GET', '/settings/holidays'),
  /** `zone` null turns the calendar off. */
  putHolidayZone: (zone: string | null) => call<HolidaySettings>('PUT', '/settings/holidays', { zone }),
  holidayPrograms: () => call<HolidayPrograms>('GET', '/holidays/programs'),
  /** `which`: the programme the editor believes Kelvin keeps (409 `holiday_program_in_force` when a holiday began or ended meanwhile). All seven days. */
  putHolidayProgram: (roomId: string, which: ProgramKind, week: WeekProgram) =>
    call<{ radiators: HolidayRoom }>('PUT', `/rooms/${enc(roomId)}/holiday-program`, { which, ...week }),
  deleteHolidayProgram: (roomId: string) => call<{ radiators: HolidayRoom }>('DELETE', `/rooms/${enc(roomId)}/holiday-program`),

  // « Météo et coût » (Plan 15, spec 2026-10-18 §8): `period` is the selected one, `to` exclusive.
  weatherCost: (period?: { from: string; to: string }) =>
    call<WeatherCost>('GET', period ? `/energy/weather?from=${enc(period.from)}&to=${enc(period.to)}` : '/energy/weather', undefined, SLOW_MS),
  weatherCostForecast: () => call<WeatherCostForecastView>('GET', '/energy/weather/forecast')
};
