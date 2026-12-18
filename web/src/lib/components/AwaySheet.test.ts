import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '#lib/api/client.js';
import { parisLocalMs } from '#lib/away.js';
import { applyLocale } from '#lib/i18n/index.js';
import { awaySheet } from '#lib/stores/away.svelte.js';
import { house } from '#lib/stores/house.svelte.js';
import { toasts } from '#lib/stores/toasts.svelte.js';
import AwaySheet from './AwaySheet.svelte';

vi.mock('#lib/api/client.js', () => ({
  api: {
    houseAway: vi.fn(),
    cancelOverride: vi.fn().mockResolvedValue({ pending: null })
  },
  ApiError: class extends Error {}
}));

const at = (local: string) => parisLocalMs(local)!;
const THURSDAY = at('2026-10-15T15:00');
const MONDAY = at('2026-10-12T09:30');
const PENDING = { id: 'p1', label: 'Absence', radiator_ids: ['a', 'b', 'c'], status: 'pending', error: null, created_at: 1, expected: {} };

const rad = (id: string, reachable: boolean, boost = true) =>
  ({
    id, name: id, room_id: null, mode: 'program', target: 19, temperature: 19, heating: false, max_temperature: 28, light: null,
    energy_wh: null, reachable,
    capabilities: {
      modes: ['off', 'manual', 'program'], manual: [7, 28], comfort: null, eco: null, levels: [], program: true, dryer: [],
      window_detection: false, presence_detection: false, night_light: false, night_light_intensity: false, identify: false,
      energy: false, boost, rename: true, read_only: false
    }
  }) as never;

function snapshot(radiators = [rad('a', true), rad('b', true), rad('c', false)], overrides: unknown[] = []) {
  house.applySnapshot({
    house: {
      rooms: [
        { id: 'p-salon', name: 'Salon', radiator_ids: ['a'] },
        { id: 'p-ch1', name: 'Chambre 1', radiator_ids: ['b'] },
        { id: 'p-ch2', name: 'Chambre 2', radiator_ids: ['c'] }
      ] as never,
      radiators
    },
    pending: [],
    overrides: overrides as never,
    status: { connected: true, last_ok_at: 1, last_error: null }
  });
  house.connection = 'open';
}

/** The preview's scope line, as read (its parts are spans). */
const scope = () => document.querySelector('.scope')?.textContent?.replace(/\s+/g, ' ').trim() ?? null;

async function open(clock: number, trigger: HTMLElement | null = null) {
  render(AwaySheet, { clock: () => clock });
  awaySheet.show(trigger);
  await tick();
  await tick();
}

beforeAll(() => {
  // jsdom has no modal dialogs: open and close by the attribute, as a browser would.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.houseAway).mockResolvedValue({ pending: PENDING } as never);
  toasts.items = [];
  house.houseCommandId = null;
  snapshot();
});
afterEach(() => {
  awaySheet.close();
  applyLocale('fr');
});

describe('AwaySheet presets', () => {
  it('three chips, in order, « Demain 18:00 » chosen and focused (Thursday afternoon too)', async () => {
    await open(THURSDAY);
    const chips = [...document.querySelectorAll<HTMLElement>('.chips button')];
    expect(chips.map((c) => c.textContent?.trim())).toEqual(['Demain 18:00', 'Jusqu’à mon retour', 'Date précise…']);
    expect(screen.queryByRole('button', { name: /Dimanche/ })).toBeNull();
    const tomorrow = screen.getByRole('button', { name: 'Demain 18:00' });
    expect(tomorrow).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(document.activeElement).toBe(tomorrow));
  });
  it('Monday morning: « Demain 18:00 » is chosen', async () => {
    await open(MONDAY);
    expect(screen.getByRole('button', { name: 'Demain 18:00' })).toHaveAttribute('aria-pressed', 'true');
  });
  it('« Date précise… » reveals the field, its minimum now + 15 min', async () => {
    await open(MONDAY);
    expect(document.querySelector('input[type="datetime-local"]')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Date précise…' }));
    const field = screen.getByLabelText('Date et heure du retour');
    expect(field).toHaveAttribute('min', '2026-10-12T09:45');
    expect(field).toHaveValue('2026-10-13T18:00');
  });
});

describe('AwaySheet consequence', () => {
  it('a scoped preview: the rooms that hear it and the offline one, then the outcome with its end', async () => {
    await open(THURSDAY);
    expect(scope()).toBe('Consigne demandée pour 2 pièces · Chambre 2 hors ligne');
    expect(screen.getByText(/^À 12,0\s°C jusqu’à ven\. 16 oct\.,? 18:00, puis chaque pièce reprend son réglage\.$/)).toBeInTheDocument();
  });
  it('a room with only one radiator reachable: counted, with its exact count', async () => {
    house.applySnapshot({
      house: {
        rooms: [
          { id: 'p-salon', name: 'Salon', radiator_ids: ['a', 'b'] },
          { id: 'p-ch2', name: 'Chambre 2', radiator_ids: ['c'] }
        ] as never,
        radiators: [rad('a', true), rad('b', false), rad('c', true)]
      },
      pending: [],
      overrides: [],
      status: { connected: true, last_ok_at: 1, last_error: null }
    });
    await open(THURSDAY);
    expect(scope()).toBe('Consigne demandée pour 2 pièces · Salon : 1 radiateur sur 2 hors ligne');
  });
  it('counts only rooms whose radiators take a temperature', async () => {
    snapshot([rad('a', true), rad('b', true, false), rad('c', true, false)]);
    await open(THURSDAY);
    expect(scope()).toBe('Consigne demandée pour 1 pièce');
  });
  it('leaves out the rooms that are off (the backend never turns one on), and says so', async () => {
    const off = (id: string) => ({ ...(rad(id, true) as object), mode: 'off' }) as never;
    snapshot([rad('a', true), off('b'), off('c')]);
    await open(THURSDAY);
    expect(scope()).toBe('Consigne demandée pour 1 pièce · Chambre 1 et Chambre 2 restent à l’arrêt');
    expect(screen.getByText('Les pièces qui chauffent baissent, puis reprennent leur réglage. Les pièces à l’arrêt restent à l’arrêt.')).toBeInTheDocument();
  });
  it('every room off: nothing to send', async () => {
    const off = (id: string) => ({ ...(rad(id, true) as object), mode: 'off' }) as never;
    snapshot([off('a'), off('b'), off('c')]);
    await open(THURSDAY);
    expect(screen.getByText(/^Toutes les pièces sont à l’arrêt\s: une absence ne changerait rien\.$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Partir' })).toHaveAttribute('aria-disabled', 'true');
  });
  it('in English', async () => {
    applyLocale('en');
    await open(THURSDAY);
    expect(screen.getByRole('button', { name: 'Tomorrow 18:00' })).toHaveAttribute('aria-pressed', 'true');
    expect(scope()).toBe('Setting requested for 2 rooms · Chambre 2 offline');
    expect(screen.getByText(/^At 12\.0\s°C until Fri 16 Oct,? 18:00, then each room goes back to its setting\.$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go away' })).toBeInTheDocument();
  });
});

describe('AwaySheet send', () => {
  it('« Partir » sends the Paris wall time and the temperature, closes, and offers « Annuler l’absence »', async () => {
    await open(THURSDAY);
    await fireEvent.click(screen.getByRole('button', { name: 'Partir' }));
    await waitFor(() => expect(api.houseAway).toHaveBeenCalled());
    expect(api.houseAway).toHaveBeenCalledWith('2026-10-16T18:00', 12);
    await waitFor(() => expect(awaySheet.open).toBe(false));
    const toast = toasts.items.at(-1)!;
    expect(toast.text()).toMatch(/^Absence jusqu’à ven\. 16 oct\.,? 18:00\.$/);
    expect(toast.action?.label()).toBe('Annuler l’absence');
    snapshot(undefined, [{ id: 'o9', kind: 'away', room_id: null, radiator_ids: ['a'], temperature: 12, ends_at: 2e9, restoring: false }]);
    toast.action!.run();
    await waitFor(() => expect(api.cancelOverride).toHaveBeenCalledWith('o9'));
  });
  it('« Annuler l’absence » pressed before the override arrives: carried out as soon as it does', async () => {
    await open(THURSDAY);
    await fireEvent.click(screen.getByRole('button', { name: 'Partir' }));
    await waitFor(() => expect(awaySheet.open).toBe(false));
    toasts.items.at(-1)!.action!.run();
    expect(api.cancelOverride).not.toHaveBeenCalled(); // not known yet
    snapshot(undefined, [{ id: 'o7', kind: 'away', room_id: null, radiator_ids: ['a'], temperature: 12, ends_at: 2e9, restoring: false }]);
    await waitFor(() => expect(api.cancelOverride).toHaveBeenCalledWith('o7'));
  });
  it('another house command on its way: « Partir » is paused and says why', async () => {
    house.applyPending({ id: 'h1', label: 'Tout éteindre', radiator_ids: ['a'], status: 'pending', error: null, created_at: 1, expected: {} } as never);
    house.houseCommandId = 'h1';
    await open(THURSDAY);
    const go = screen.getByRole('button', { name: 'Partir' });
    expect(go).toHaveAttribute('aria-disabled', 'true');
    expect(go).toHaveAccessibleDescription('Une commande pour toute la maison est déjà en cours.');
    await fireEvent.click(go);
    expect(api.houseAway).not.toHaveBeenCalled();
    house.houseCommandId = null;
  });
  it('the Stepper sets the temperature (7–19 °C) and the sentence follows', async () => {
    await open(THURSDAY);
    const plus = screen.getByRole('button', { name: 'Augmenter Température d’absence' });
    await fireEvent.pointerDown(plus);
    await fireEvent.pointerUp(plus);
    expect(await screen.findByText(/^À 12,5\s°C/)).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Partir' }));
    await waitFor(() => expect(api.houseAway).toHaveBeenCalledWith('2026-10-16T18:00', 12.5));
  });
  it('a precise date in the past is refused, nothing is sent', async () => {
    await open(MONDAY);
    await fireEvent.click(screen.getByRole('button', { name: 'Date précise…' }));
    await fireEvent.input(screen.getByLabelText('Date et heure du retour'), { target: { value: '2026-10-12T09:00' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Partir' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choisissez une fin dans le futur.');
    expect(api.houseAway).not.toHaveBeenCalled();
    expect(awaySheet.open).toBe(true);
  });
  it('a failed send keeps the sheet open (the error is a toast)', async () => {
    vi.mocked(api.houseAway).mockRejectedValueOnce(new Error('network'));
    await open(THURSDAY);
    await fireEvent.click(screen.getByRole('button', { name: 'Partir' }));
    await waitFor(() => expect(toasts.items.length).toBe(1));
    expect(awaySheet.open).toBe(true);
  });
  it('while Kelvin is not connected, « Partir » is paused and says why', async () => {
    await open(THURSDAY);
    house.connection = 'closed' as never;
    house.loaded = false;
    await tick();
    const go = screen.getByRole('button', { name: 'Partir' });
    expect(go).toHaveAttribute('aria-disabled', 'true');
    expect(go).toHaveAccessibleDescription('En attente de la connexion à Kelvin.');
    await fireEvent.click(go);
    expect(api.houseAway).not.toHaveBeenCalled();
  });
});

describe('AwaySheet active', () => {
  beforeEach(() => {
    snapshot(undefined, [{ id: 'o1', kind: 'away', room_id: null, radiator_ids: ['a', 'b'], temperature: 14, ends_at: at('2026-10-18T18:00') / 1000, restoring: false }]);
  });
  it('shows the running absence with « Prolonger… » and « Terminer maintenant »', async () => {
    await open(THURSDAY);
    expect(screen.getByRole('heading', { name: 'Absence en cours' })).toBeInTheDocument();
    expect(screen.getByText(/^Absence jusqu’à dim\. 18 oct\.,? 18:00 · 14,0\s°C$/)).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Terminer maintenant' }));
    expect(api.cancelOverride).toHaveBeenCalledWith('o1');
    expect(awaySheet.open).toBe(false);
  });
  it('« Prolonger… » shows the presets again, with the absence’s temperature', async () => {
    await open(THURSDAY);
    await fireEvent.click(screen.getByRole('button', { name: 'Prolonger…' }));
    expect(screen.getByRole('button', { name: 'Demain 18:00' })).toBeInTheDocument();
    expect(screen.getByText(/^À 14,0\s°C/)).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Prolonger' }));
    await waitFor(() => expect(api.houseAway).toHaveBeenCalledWith('2026-10-16T18:00', 14));
  });
});

describe('AwaySheet focus', () => {
  it('Esc / close returns focus to the opener', async () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    await open(THURSDAY, opener);
    await fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(awaySheet.open).toBe(false);
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
});

describe('AwaySheet « Jusqu’à mon retour »', () => {
  it('is a preset next to the others; its consequence has no date and keeps the offline note', async () => {
    await open(THURSDAY);
    const ret = screen.getByRole('button', { name: 'Jusqu’à mon retour' });
    expect(ret).toHaveAttribute('aria-pressed', 'false');
    await fireEvent.click(ret);
    expect(ret).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('input[type="datetime-local"]')).toBeNull();
    expect(screen.getByText(/^À 12,0\s°C jusqu’à votre retour, sans date de fin, puis chaque pièce reprend son réglage\.$/)).toBeInTheDocument();
    expect(scope()).toBe('Consigne demandée pour 2 pièces · Chambre 2 hors ligne');
  });
  it('one room: the singular scope', async () => {
    snapshot([rad('a', true), rad('b', true, false), rad('c', true, false)]);
    await open(THURSDAY);
    await fireEvent.click(screen.getByRole('button', { name: 'Jusqu’à mon retour' }));
    expect(scope()).toBe('Consigne demandée pour 1 pièce');
  });
  it('« Partir » sends `until: null`, closes, and the toast says « jusqu’à votre retour »', async () => {
    await open(THURSDAY);
    await fireEvent.click(screen.getByRole('button', { name: 'Jusqu’à mon retour' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Partir' }));
    await waitFor(() => expect(api.houseAway).toHaveBeenCalledWith(null, 12));
    await waitFor(() => expect(awaySheet.open).toBe(false));
    expect(toasts.items.at(-1)!.text()).toBe('Absence jusqu’à votre retour.');
  });
  it('in English', async () => {
    applyLocale('en');
    await open(THURSDAY);
    await fireEvent.click(screen.getByRole('button', { name: 'Until I’m back' }));
    expect(screen.getByText(/^At 12\.0\s°C until you’re back, with no end date, then each room goes back to its setting\.$/)).toBeInTheDocument();
  });
  it('running: says it has no end, and « Terminer maintenant » ends it', async () => {
    snapshot(undefined, [{ id: 'o2', kind: 'away', room_id: null, radiator_ids: ['a', 'b'], temperature: 12, ends_at: null, open_ended: true, restoring: false }]);
    await open(THURSDAY);
    expect(screen.getByText(/^Absence jusqu’à votre retour · 12,0\s°C$/)).toBeInTheDocument();
    expect(screen.getByText('Toutes les pièces reprendront leur réglage quand vous la terminerez.')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Terminer maintenant' }));
    expect(api.cancelOverride).toHaveBeenCalledWith('o2');
  });
  it('« Prolonger… » on an open-ended absence can set a date', async () => {
    snapshot(undefined, [{ id: 'o2', kind: 'away', room_id: null, radiator_ids: ['a', 'b'], temperature: 12, ends_at: null, open_ended: true, restoring: false }]);
    await open(THURSDAY);
    await fireEvent.click(screen.getByRole('button', { name: 'Prolonger…' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Prolonger' }));
    await waitFor(() => expect(api.houseAway).toHaveBeenCalledWith('2026-10-16T18:00', 12));
  });
});
