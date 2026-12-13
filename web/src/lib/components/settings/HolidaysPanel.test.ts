import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '#lib/api/client.js';
import type { HolidaySettings } from '#lib/api/types.js';
import { applyLocale } from '#lib/i18n/index.js';
import { holidays } from '#lib/stores/holidays.svelte.js';
import { house } from '#lib/stores/house.svelte.js';
import { toasts } from '#lib/stores/toasts.svelte.js';
import HolidaysPanel from './HolidaysPanel.svelte';

vi.mock('#lib/api/client.js', async (orig) => {
  const real = await orig<typeof import('#lib/api/client.js')>();
  return { ...real, api: { holidaySettings: vi.fn(), putHolidayZone: vi.fn() } };
});

const ZONES = ['Zone A', 'Zone B', 'Zone C', 'Corse'];
const OFF: HolidaySettings = { zone: null, zones: ZONES, periods: [], fetched_at: null, source: 'data.education.gouv.fr' };
const ON: HolidaySettings = {
  zone: 'Zone A',
  zones: ZONES,
  periods: [
    { name: 'Vacances de Noël', start: '2026-12-19', end: '2027-01-04' },
    { name: "Vacances d'Hiver", start: '2027-02-06', end: '2027-02-22' }
  ],
  fetched_at: Date.UTC(2026, 11, 13, 4, 40) / 1000,
  source: 'data.education.gouv.fr'
};

beforeEach(() => {
  vi.mocked(api.holidaySettings).mockReset();
  vi.mocked(api.putHolidayZone).mockReset();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-13T11:00:00Z'));
  toasts.items = [];
  holidays.reset();
  house.rooms = [
    { id: 'p-salon', name: 'Salon', radiator_ids: ['r1'] },
    { id: 'p-ch', name: 'Chambre', radiator_ids: ['r2'] },
    { id: 'p-vide', name: 'Grenier', radiator_ids: [] }
  ] as never;
  holidays.apply({ enabled: true, current: null, next: null, switched: [], programmed: ['r1'] });
});
afterEach(() => {
  vi.useRealTimers();
  applyLocale('fr');
});

describe('HolidaysPanel', () => {
  it('skeletons first, then off: the sentence, « Aucune » checked among the zones, the académies; no list, no link', async () => {
    vi.mocked(api.holidaySettings).mockResolvedValue(OFF);
    const onstate = vi.fn();
    const { container } = render(HolidaysPanel, { onstate });
    expect(container.querySelector('.skeleton')).not.toBeNull();
    expect(await screen.findByText(/Pendant les vacances de votre zone/)).toBeInTheDocument();
    const zones = screen.getByRole('radiogroup', { name: 'Zone scolaire' });
    expect(within(zones).getAllByRole('radio').map((r) => r.textContent?.trim())).toEqual(['Aucune', ...ZONES]);
    expect(within(zones).getByRole('radio', { name: 'Aucune' })).toBeChecked();
    expect(screen.getByText(/^Zone A\s: Besançon, Bordeaux/)).toBeInTheDocument();
    expect(screen.getByText(/^Zone C\s: Créteil/)).toBeInTheDocument();
    expect(screen.queryByText('Prochaines vacances')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Programme vacances par pièce' })).toBeNull();
    expect(onstate).toHaveBeenLastCalledWith('Désactivées');
  });

  it('with a zone: each holiday from its first to its last day, the year on later ones, the official source and the way to Programme', async () => {
    vi.mocked(api.holidaySettings).mockResolvedValue(ON);
    const onstate = vi.fn();
    render(HolidaysPanel, { onstate });
    const list = await screen.findByRole('list', { name: 'Prochaines vacances' });
    const items = within(list).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Vacances de Noël');
    expect(items[0]).toHaveTextContent('du sam. 19 déc. au dim. 3 janv.');
    expect(items[0]).not.toHaveTextContent('en cours');
    expect(items[1]).toHaveTextContent("Vacances d'Hiver");
    expect(items[1]).toHaveTextContent('du sam. 6 févr. au dim. 21 févr. 2027');
    expect(screen.getByText('Calendrier scolaire officiel · data.education.gouv.fr · Licence Ouverte · relevé 05:40')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir le jeu de données' })).toHaveAttribute(
      'href',
      'https://data.education.gouv.fr/explore/dataset/fr-en-calendrier-scolaire/'
    );
    // Each room with radiators: its holiday programme state, leading to its Programme.
    const rooms = screen.getByRole('region', { name: 'Programme vacances par pièce' });
    expect(within(rooms).getByText(/Il se crée dans Programme, onglet/)).toBeInTheDocument();
    expect(within(rooms).getByRole('link', { name: /^Salon\b.*Programme vacances prêt/ })).toHaveAttribute('href', '/schedule?room=p-salon');
    expect(within(rooms).getByRole('link', { name: /^Chambre\b.*Pas de programme vacances/ })).toHaveAttribute('href', '/schedule?room=p-ch');
    expect(onstate).toHaveBeenLastCalledWith('Zone A · prochaines vacances le sam. 19 déc.');
  });

  it('marks the holiday running « en cours »', async () => {
    vi.setSystemTime(new Date('2026-12-25T11:00:00Z'));
    vi.mocked(api.holidaySettings).mockResolvedValue(ON);
    const onstate = vi.fn();
    render(HolidaysPanel, { onstate });
    const list = await screen.findByRole('list', { name: 'Prochaines vacances' });
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('en cours');
    expect(within(list).getAllByRole('listitem')[1]).not.toHaveTextContent('en cours');
    expect(onstate).toHaveBeenLastCalledWith('Zone A · Vacances de Noël en cours');
  });

  it('the simulator’s calendar is named as it is: no « officiel », no licence, no dataset link', async () => {
    vi.mocked(api.holidaySettings).mockResolvedValue({ ...ON, source: 'simulateur' });
    render(HolidaysPanel);
    expect(await screen.findByText('Calendrier scolaire · simulateur · relevé 05:40')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Voir le jeu de données' })).toBeNull();
  });

  it('choosing a zone saves it at once; the calendar on its way holds the list’s place, then arrives with the stream', async () => {
    vi.mocked(api.holidaySettings).mockResolvedValueOnce(OFF).mockResolvedValue(ON);
    vi.mocked(api.putHolidayZone).mockResolvedValue({ ...ON, periods: [], fetched_at: null });
    render(HolidaysPanel);
    await fireEvent.click(await screen.findByRole('radio', { name: 'Zone A' }));
    expect(api.putHolidayZone).toHaveBeenCalledWith('Zone A');
    await waitFor(() => expect(toasts.items.at(-1)?.text()).toBe('Zone A enregistrée.'));
    expect(screen.getByRole('radio', { name: 'Zone A' })).toBeChecked();
    expect(screen.getByRole('status')).toHaveTextContent('Kelvin récupère le calendrier…');
    holidays.apply({ enabled: true, current: null, next: ON.periods[0], switched: [], programmed: [] });
    expect(await screen.findByRole('list', { name: 'Prochaines vacances' })).toBeInTheDocument();
  });

  it('« Aucune » turns it off; a refusal is said and the zone stays', async () => {
    vi.mocked(api.holidaySettings).mockResolvedValue(ON);
    vi.mocked(api.putHolidayZone).mockRejectedValueOnce(new ApiError(422, 'x', 'holiday_zone_unknown')).mockResolvedValue(OFF);
    render(HolidaysPanel);
    await fireEvent.click(await screen.findByRole('radio', { name: 'Zone B' }));
    await waitFor(() => expect(toasts.items.at(-1)?.text()).toBe('Zone scolaire inconnue.'));
    expect(screen.getByRole('radio', { name: 'Zone A' })).toBeChecked();
    await fireEvent.click(screen.getByRole('radio', { name: 'Aucune' }));
    expect(api.putHolidayZone).toHaveBeenLastCalledWith(null);
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Prochaines vacances' })).toBeNull());
    expect(toasts.items.at(-1)?.text()).toBe('Vacances scolaires désactivées. Chaque pièce garde son programme habituel.');
  });

  it('a failed load offers « Réessayer »', async () => {
    vi.mocked(api.holidaySettings).mockRejectedValueOnce(new Error('x')).mockResolvedValue(OFF);
    render(HolidaysPanel);
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger les vacances scolaires.');
    await fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('radio', { name: 'Aucune' })).toBeChecked();
  });

  it('in English: the terms of the glossary, the holiday names as data', async () => {
    applyLocale('en');
    vi.mocked(api.holidaySettings).mockResolvedValue(ON);
    render(HolidaysPanel);
    const list = await screen.findByRole('list', { name: 'Upcoming holidays' });
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('Vacances de Noël');
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('Sat 19 Dec to Sun 3 Jan');
    expect(screen.getByRole('radiogroup', { name: 'School zone' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'None' })).toBeInTheDocument();
    expect(screen.getByText(/^Official school calendar · data\.education\.gouv\.fr · Open Licence · read /)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Holiday schedule by room' })).toBeInTheDocument();
  });
});
