// Programme with school holidays on: « Habituel | Vacances », the programme Kelvin keeps, its explicit save.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '#lib/api/client.js';
import type { HolidaysView } from '#lib/api/types.js';
import { holidays } from '#lib/stores/holidays.svelte.js';
import { house } from '#lib/stores/house.svelte.js';
import { toasts } from '#lib/stores/toasts.svelte.js';
import Page from './+page.svelte';

vi.mock('$app/navigation', () => ({ beforeNavigate: () => {}, goto: vi.fn() }));
const state = vi.hoisted(() => ({ page: { url: new URL('http://kelvin.test/schedule') } }));
vi.mock('$app/state', () => state);
const media = vi.hoisted(() => ({ desktop: { matches: true } }));
vi.mock('#lib/media.svelte.js', () => media);
vi.mock('#lib/stores/history.svelte.js', () => ({ history: { data: {}, load: vi.fn() } }));
vi.mock('#lib/api/client.js', async (orig) => {
  const real = await orig<typeof import('#lib/api/client.js')>();
  return {
    ...real,
    api: {
      roomProgram: vi.fn(),
      roomSetpoint: vi.fn().mockResolvedValue({ pending: null }),
      holidayPrograms: vi.fn(),
      putHolidayProgram: vi.fn(),
      deleteHolidayProgram: vi.fn()
    }
  };
});

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

const SCHOOL = [{ start: '06:15', end: '08:00' }];
const HOME = [{ start: '08:30', end: '22:45' }];
const USUAL = { monday: SCHOOL, tuesday: SCHOOL, wednesday: SCHOOL, thursday: SCHOOL, friday: SCHOOL, saturday: HOME, sunday: HOME };
const HOLIDAY = { monday: HOME, tuesday: HOME, wednesday: HOME, thursday: HOME, friday: HOME, saturday: HOME, sunday: HOME };
const rad = {
  id: 'a', room_id: 'salon', name: 'Gauche', model: null, power_w: 1500, temperature: 19.5, mode: 'program' as const, target: 20,
  comfort: 19, eco_delta: 3, eco: 17, effective_setpoint: 17, heating_level: 'eco', max_temperature: 28, window_open: false,
  occupied: false, window_detection: true, presence_detection: false, light: null, energy_wh: null, working_rate: 0, rssi: 100, program: USUAL
};
const salon = {
  id: 'salon', name: 'Salon', radiator_ids: ['a'], temperature: 19.5, mode: 'program', target: 20, comfort: 19, eco: 17,
  effective_setpoint: 17, heating_level: 'eco', window_open: false, occupied: false
};
const NOEL = { name: 'Vacances de Noël', start: '2026-12-19', end: '2027-01-04' };
const view = (over: Partial<HolidaysView> = {}): HolidaysView => ({ enabled: true, current: null, next: NOEL, switched: [], programmed: [], ...over });
const programs = (v: HolidaysView, holiday: object | null, usual: object | null = null) => ({
  ...v,
  rooms: { salon: { a: { on: v.switched.includes('a') ? 'holiday' : 'usual', holiday, usual } } }
});
const tabs = () => screen.getByRole('radiogroup', { name: 'Programme affiché' });
// jsdom lays nothing out (a block too short hides its hours): read each block's place in the day instead.
const hm = (pct: string) => {
  const min = Math.round((parseFloat(pct) / 100) * 1440);
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
};
const blocks = (day: string) =>
  [...document.querySelectorAll<HTMLElement>(`.calw li[data-day=${day}] .blk`)].map(
    (e) => `${hm(e.style.top)}–${hm(`${parseFloat(e.style.top) + parseFloat(e.style.height)}%`)}`
  );
const lastToast = () => toasts.items.at(-1)?.text();

beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  media.desktop.matches = true;
  state.page.url = new URL('http://kelvin.test/schedule');
  toasts.items = [];
  holidays.reset();
  house.pending = {};
  house.applySnapshot({
    house: { rooms: [salon], radiators: [rad] },
    pending: [], overrides: [], status: { connected: true, last_ok_at: 1, last_error: null }
  } as never);
  house.connection = 'open';
});

describe('/schedule with school holidays', () => {
  it('off: no tabs, nothing asked', async () => {
    render(Page);
    await screen.findByRole('button', { name: /^[^(]+\(Lundi,/ });
    expect(screen.queryByRole('radiogroup', { name: 'Programme affiché' })).toBeNull();
    holidays.apply(view({ enabled: false, next: null }));
    await Promise.resolve();
    expect(screen.queryByRole('radiogroup', { name: 'Programme affiché' })).toBeNull();
    expect(api.holidayPrograms).not.toHaveBeenCalled();
  });

  it('on, no holiday running: « Habituel » is in force and shown, with the next holiday', async () => {
    holidays.apply(view({ programmed: ['a'] }));
    vi.mocked(api.holidayPrograms).mockResolvedValue(programs(view({ programmed: ['a'] }), HOLIDAY) as never);
    render(Page);
    expect(await within(tabs()).findByRole('radio', { name: /^Habituel\s+en cours$/ })).toBeChecked();
    expect(within(tabs()).getByRole('radio', { name: 'Vacances' })).not.toBeChecked();
    expect(document.querySelector('.hol-line')?.textContent).toBe('Prochaines vacances\u00a0: Noël, du 19 déc. au 3 janv. Le programme vacances s’appliquera tout seul.');
    // The radiators' programme, edited and sent as ever.
    expect(blocks('monday')).toEqual(['06:15–08:00']);
    expect(screen.queryByRole('button', { name: 'Supprimer le programme vacances' })).toBeNull();
  });

  it('« Vacances » shows the kept programme: no locked day, « Enregistrer » sends it with its kind, nothing to a radiator', async () => {
    const v = view({ programmed: ['a'] });
    holidays.apply(v);
    vi.mocked(api.holidayPrograms).mockResolvedValue(programs(v, HOLIDAY) as never);
    vi.mocked(api.putHolidayProgram).mockImplementation(async (_id, _which, week) => ({ radiators: { a: { on: 'usual', holiday: week, usual: null } } }) as never);
    render(Page);
    await fireEvent.click(await within(tabs()).findByRole('radio', { name: 'Vacances' }));
    await waitFor(() => expect(blocks('monday')).toEqual(['08:30–22:45']));
    expect(screen.getByText('Kelvin garde ce programme et le mettra sur les radiateurs aux prochaines vacances.')).toBeInTheDocument();
    expect(document.querySelector('.sendbar')).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: /^[^(]+\(Lundi,/ }));
    expect(screen.getByText(/Salon · Vacances/)).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer la plage 1 du Lundi' }));
    expect(document.querySelector('.sendbar')).toHaveTextContent('1 jour modifié');
    expect(screen.queryByRole('button', { name: 'Envoyer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Supprimer le programme vacances' })).toBeNull(); // not over unsaved edits

    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(lastToast()).toBe('Programme vacances enregistré.'));
    expect(api.putHolidayProgram).toHaveBeenCalledWith('salon', 'holiday', { ...HOLIDAY, monday: [] });
    expect(api.roomProgram).not.toHaveBeenCalled();
    await waitFor(() => expect(document.querySelector('.sendbar')).toBeNull());
    expect(blocks('monday')).toEqual([]);
  });

  it('no holiday programme yet: an invitation; created from the usual one (weekdays like Saturday), saved only on « Enregistrer »', async () => {
    holidays.apply(view());
    vi.mocked(api.holidayPrograms).mockResolvedValue(programs(view(), null) as never);
    vi.mocked(api.putHolidayProgram).mockImplementation(async (_id, _which, week) => ({ radiators: { a: { on: 'usual', holiday: week, usual: null } } }) as never);
    render(Page);
    await fireEvent.click(await within(tabs()).findByRole('radio', { name: 'Vacances' }));
    expect(await screen.findByRole('heading', { name: 'Pas encore de programme vacances pour Salon' })).toBeInTheDocument();
    expect(document.querySelector('.calw')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Créer à partir du programme habituel' }));
    expect(blocks('monday')).toEqual(['08:30–22:45']);
    expect(blocks('sunday')).toEqual(['08:30–22:45']);
    expect(document.querySelector('.sendbar')).toHaveTextContent('Programme vacances pas encore enregistré');
    expect(api.putHolidayProgram).not.toHaveBeenCalled();

    // « Annuler » brings the invitation back.
    await fireEvent.click(within(document.querySelector('.sendbar') as HTMLElement).getByRole('button', { name: 'Annuler' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Créer à partir du programme habituel' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(api.putHolidayProgram).toHaveBeenCalledWith('salon', 'holiday', HOLIDAY));
    await waitFor(() => expect(document.querySelector('.sendbar')).toBeNull());
  });

  it('during a holiday the room runs « Vacances »; « Habituel » is the kept one, saved as `usual`', async () => {
    const v = view({ current: NOEL, next: null, switched: ['a'], programmed: ['a'] });
    holidays.apply(v);
    house.applyHouse({ rooms: [salon], radiators: [{ ...rad, program: HOLIDAY }] } as never);
    vi.mocked(api.holidayPrograms).mockResolvedValue(programs(v, null, USUAL) as never);
    vi.mocked(api.putHolidayProgram).mockResolvedValue({ radiators: { a: { on: 'holiday', holiday: null, usual: USUAL } } } as never);
    render(Page);
    expect(await within(tabs()).findByRole('radio', { name: /^Vacances\s+en cours$/ })).toBeChecked();
    expect(screen.getByText('Vacances de Noël jusqu’au dim. 3 janv. Le programme habituel reviendra tout seul le lun. 4 janv.')).toBeInTheDocument();
    expect(blocks('monday')).toEqual(['08:30–22:45']);
    await fireEvent.click(within(tabs()).getByRole('radio', { name: 'Habituel' }));
    await waitFor(() => expect(blocks('monday')).toEqual(['06:15–08:00']));
    expect(screen.getByText('Kelvin garde ce programme et le remettra sur les radiateurs à la reprise.')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: /^[^(]+\(Lundi,/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer la plage 1 du Lundi' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(api.putHolidayProgram).toHaveBeenCalledWith('salon', 'usual', { ...USUAL, monday: [] }));
  });

  it('409 holiday_program_in_force: says so, drops the draft, shows the programme in force and asks the server again', async () => {
    const v = view({ programmed: ['a'] });
    holidays.apply(v);
    vi.mocked(api.holidayPrograms).mockResolvedValue(programs(v, HOLIDAY) as never);
    vi.mocked(api.putHolidayProgram).mockRejectedValue(new ApiError(409, 'x', 'holiday_program_in_force'));
    render(Page);
    await fireEvent.click(await within(tabs()).findByRole('radio', { name: 'Vacances' }));
    await waitFor(() => expect(blocks('monday')).toEqual(['08:30–22:45']));
    await fireEvent.click(screen.getByRole('button', { name: /^[^(]+\(Lundi,/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer la plage 1 du Lundi' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(lastToast()).toBe('Le programme en cours vient de changer (vacances scolaires). Rechargez la page.'));
    expect(toasts.items.at(-1)?.kind).toBe('error');
    await waitFor(() => expect(within(tabs()).getByRole('radio', { name: /^Habituel/ })).toBeChecked());
    expect(document.querySelector('.sendbar')).toBeNull();
    expect(api.holidayPrograms).toHaveBeenCalledTimes(2);
  });

  it('« Supprimer le programme vacances » asks first (Annuler focused), then deletes and returns to the programme in force', async () => {
    const v = view({ programmed: ['a'] });
    holidays.apply(v);
    vi.mocked(api.holidayPrograms).mockResolvedValue(programs(v, HOLIDAY) as never);
    vi.mocked(api.deleteHolidayProgram).mockResolvedValue({ radiators: { a: { on: 'usual', holiday: null, usual: null } } } as never);
    render(Page);
    await fireEvent.click(await within(tabs()).findByRole('radio', { name: 'Vacances' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Supprimer le programme vacances' }));
    const sheet = await screen.findByRole('dialog', { name: /^Supprimer le programme vacances de Salon\s\?$/ });
    await waitFor(() => expect(within(sheet).getByRole('button', { name: 'Annuler' })).toHaveFocus());
    expect(api.deleteHolidayProgram).not.toHaveBeenCalled();
    await fireEvent.click(within(sheet).getByRole('button', { name: 'Supprimer le programme vacances' }));
    await waitFor(() => expect(lastToast()).toBe('Programme vacances supprimé.'));
    expect(api.deleteHolidayProgram).toHaveBeenCalledWith('salon');
    expect(within(tabs()).getByRole('radio', { name: /^Habituel/ })).toBeChecked();
  });

  it('leaving a tab with unsaved edits asks first', async () => {
    const v = view({ programmed: ['a'] });
    holidays.apply(v);
    vi.mocked(api.holidayPrograms).mockResolvedValue(programs(v, HOLIDAY) as never);
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(Page);
    await fireEvent.click(await within(tabs()).findByRole('radio', { name: 'Vacances' }));
    await waitFor(() => expect(blocks('monday')).toEqual(['08:30–22:45']));
    await fireEvent.click(screen.getByRole('button', { name: /^[^(]+\(Lundi,/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer la plage 1 du Lundi' }));
    await fireEvent.click(within(tabs()).getByRole('radio', { name: /^Habituel/ }));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(within(tabs()).getByRole('radio', { name: 'Vacances' })).toBeChecked();
    ask.mockReturnValue(true);
    await fireEvent.click(within(tabs()).getByRole('radio', { name: /^Habituel/ }));
    await waitFor(() => expect(within(tabs()).getByRole('radio', { name: /^Habituel/ })).toBeChecked());
    expect(blocks('monday')).toEqual(['06:15–08:00']);
  });
});
