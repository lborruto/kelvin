import { flushSync } from 'svelte';
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { api } from '#lib/api/client.js';
import { house } from '#lib/stores/house.svelte.js';
import RoomPanel from './RoomPanel.svelte';
import { applyLocale } from '#lib/i18n/index.js';
import { alerts } from '#lib/stores/alerts.svelte.js';
import { detail } from '#lib/stores/detail.svelte.js';
import { weather } from '#lib/stores/weather.svelte.js';
import { VIEW } from '#lib/weather.fixture.js';

vi.mock('#lib/api/client.js', () => ({
  api: { roomMode: vi.fn(), roomSetpoint: vi.fn(), roomBoost: vi.fn(), cancelOverride: vi.fn(), history: vi.fn().mockResolvedValue([]),
    roomEnergy: vi.fn(() => new Promise(() => {})), alerts: vi.fn().mockResolvedValue([]), dismissAlert: vi.fn(),
    roomActivity: vi.fn().mockResolvedValue({ step: 300, window: [], presence: [] }),
    roomsDuty: vi.fn().mockResolvedValue({ from: 0, to: 86400, rooms: { salon: { duty: 0.38, coverage: 1 } } }),
    radiatorLevel: vi.fn(), radiatorDryer: vi.fn(), radiatorMode: vi.fn(), radiatorSetpoint: vi.fn(), radiatorFeatures: vi.fn(),
    radiatorLight: vi.fn(), identify: vi.fn(), weatherHourly: vi.fn() },
  ApiError: class extends Error {}
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('#lib/stores/history.svelte.js', () => ({ history: { data: {}, load: vi.fn(), hold: vi.fn(() => () => {}) } }));

const base = {
  room_id: 'salon', model: 'HEKLA P', power_w: 1500, temperature: 19.5, mode: 'program' as const, target: 20,
  eco_delta: 3, eco: 17, effective_setpoint: 17, heating_level: 'eco', max_temperature: 28, window_open: false,
  occupied: false, window_detection: true, presence_detection: false, light: null, energy_wh: null, working_rate: 0,
  rssi: 100, program: {}
};
const a = { ...base, id: 'a', name: 'Gauche', comfort: 19 };
const b = { ...base, id: 'b', name: 'Droit', comfort: 21, mode: 'manual' as const };

beforeEach(() => {
  house.applySnapshot({
    house: {
      rooms: [{ id: 'salon', name: 'Salon', radiator_ids: ['a', 'b'], temperature: 20, mode: 'mixed', target: 20, comfort: 20, eco: 17,
        effective_setpoint: 17, heating_level: 'eco', window_open: false, occupied: false, presence: true }],
      radiators: [a, b]
    },
    pending: [], overrides: [], status: { connected: true, last_ok_at: 1, last_error: null }
  } as never);
});

describe('RoomPanel with disagreeing radiators', () => {
  it('shows the mean, a mixed note and a mixed-mode hint', () => {
    render(RoomPanel, { roomId: 'salon' });
    expect(screen.getByText('Mixte — les radiateurs n’ont pas le même mode')).toBeInTheDocument();
    expect(screen.getAllByText('Mixte (moyenne)')).toHaveLength(1);
    // Mixed modes: no −/+ (no setpoint in force), the comfort the radiators disagree on reads as their mean.
    expect(screen.getByRole('group', { name: 'Confort' })).toHaveTextContent('20,0');
  });
});

describe('RoomPanel history period', () => {
  it('is a radiogroup that follows the shared radio keyboard model', async () => {
    render(RoomPanel, { roomId: 'salon' });
    const group = screen.getByRole('radiogroup', { name: 'Période' });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '24\u00a0h' })).toHaveAttribute('aria-checked', 'true');
    await fireEvent.keyDown(screen.getByRole('radio', { name: '24\u00a0h' }), { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: '7\u00a0j' })).toHaveAttribute('aria-checked', 'true');
  });
});

describe('RoomPanel data keys (CODE §2, §3a)', () => {
  const snap = (name: string, ids: string[]) =>
    house.applySnapshot({
      house: {
        rooms: [{ id: 'salon', name, radiator_ids: ids, temperature: 20, mode: 'mixed', target: 20, comfort: 20, eco: 17,
          effective_setpoint: 17, heating_level: 'eco', window_open: false, occupied: false, presence: true }],
        radiators: [a, b]
      },
      pending: [], overrides: [], status: { connected: true, last_ok_at: 1, last_error: null }
    } as never);
  beforeEach(async () => {
    const { resetRoomData } = await import('#lib/stores/roomdata.svelte.js');
    resetRoomData();
    vi.mocked(api.roomsDuty).mockClear();
    vi.mocked(api.roomActivity).mockClear();
  });

  it('duty is asked on the day range only; 7 j asks a 7-day window ending on a 5-minute bucket', async () => {
    render(RoomPanel, { roomId: 'salon' });
    expect(api.roomsDuty).toHaveBeenCalledTimes(1);
    await fireEvent.click(screen.getByRole('radio', { name: '7\u00a0j' }));
    flushSync();
    expect(api.roomsDuty).toHaveBeenCalledTimes(1);
    const [, start, end] = vi.mocked(api.roomActivity).mock.lastCall!;
    expect(end - start).toBe(7 * 86_400);
    expect(end % 300).toBe(0);
    expect(end * 1000).toBeLessThanOrEqual(Date.now());
  });

  it('a radiator moving out asks its history at once; a rename or a reorder does not', async () => {
    const { history } = await import('#lib/stores/history.svelte.js');
    const loads = vi.mocked(history.load);
    loads.mockClear();
    render(RoomPanel, { roomId: 'salon' });
    const keys = () => new Set(loads.mock.calls.map((c) => c[0]));
    const before = keys();
    snap('Séjour', ['b', 'a']);
    flushSync();
    expect(keys()).toEqual(before);
    snap('Séjour', ['a']);
    flushSync();
    const added = [...keys()].filter((k) => !before.has(k));
    expect(added).toHaveLength(1);
    expect(loads.mock.lastCall![1]).toEqual(['a']);
  });
});

describe('RoomPanel in English', () => {
  it('sections, notes, counts and the history ranges', () => {
    applyLocale('en');
    render(RoomPanel, { roomId: 'salon' });
    expect(screen.getByText('Mixed — the radiators aren’t in the same mode')).toBeInTheDocument();
    expect(screen.getAllByText('Mixed (average)')).toHaveLength(1);
    for (const h of ['Today', 'Schedule temperatures', 'Radiators · 2']) {
      expect(screen.getByRole('heading', { name: h, level: 3 })).toBeInTheDocument();
    }
    expect(screen.getAllByText('Radiators in different modes').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(
      expect.arrayContaining(['24\u00a0h', '7\u00a0d', '30\u00a0d'])
    );
    expect(screen.getByRole('button', { name: /Heat now…$/ })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('group', { name: 'Comfort' })).toBeInTheDocument();
  });
  it('a room that does not exist, once the house is known', () => {
    applyLocale('en');
    render(RoomPanel, { roomId: 'nope' });
    expect(screen.getByText('Room not found: it may have been deleted.')).toBeInTheDocument();
  });
});

describe('presence', () => {
  it('« Présence détectée » only when a radiator detects someone; never « Présence : — »', () => {
    const { unmount } = render(RoomPanel, { roomId: 'salon' });
    expect(screen.getByText('Présence détectée')).toBeInTheDocument();
    unmount();
    house.applySnapshot({
      house: {
        rooms: [{ id: 'salon', name: 'Salon', radiator_ids: ['a', 'b'], temperature: 20, mode: 'mixed', target: 20, comfort: 20,
          eco: 17, effective_setpoint: 17, heating_level: 'eco', window_open: false, occupied: false, presence: null }],
        radiators: [a, b]
      },
      pending: [], overrides: [], status: { connected: true, last_ok_at: 1, last_error: null }
    } as never);
    render(RoomPanel, { roomId: 'salon' });
    expect(screen.queryByText(/Présence/)).toBeNull();
  });
});

describe('RoomPanel alerts', () => {
  const al = (id: number, room: string) => ({
    id, kind: 'radiator_unreachable', severity: 'bad' as const, params: { radiator_id: 'a', room_id: room, since: null },
    first_seen: 0, last_seen: 0, resolved_at: null, dismissed: false
  });
  it('the unreachable alert is not repeated in the room: the status and the offline notice say it', () => {
    alerts.list = [al(1, 'salon')];
    render(RoomPanel, { roomId: 'salon' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/radiateur hors ligne/)).toBeNull();
    alerts.reset();
  });
});

const caps = (extra: object) => ({
  modes: [], manual: null, comfort: null, eco: null, levels: [], program: false, dryer: [],
  window_detection: false, presence_detection: false, night_light: false, night_light_intensity: false,
  identify: false, energy: false, boost: false, rename: false, read_only: false, ...extra
});
const snapshotOf = (radiators: object[], mode = 'manual') =>
  ({
    house: {
      rooms: [{ id: 'salon', name: 'Salon', radiator_ids: radiators.map((r) => (r as { id: string }).id), temperature: 20, mode, target: 20, comfort: 20, eco: 17, effective_setpoint: 17, heating_level: 'eco', window_open: false, occupied: false }],
      radiators
    },
    pending: [], overrides: [], status: { connected: true, last_ok_at: 1, last_error: null }
  }) as never;

describe('RoomPanel across kinds', () => {
  it('shows only what some radiator supports, with the partial note', () => {
    const sauter = { ...a, mode: 'manual' as const };
    const dryer = { ...base, id: 'd', name: 'Sèche-serviettes', comfort: null, mode: 'manual' as const, support: 'expected',
      capabilities: caps({ modes: ['off', 'manual', 'program'], manual: [7, 26], boost: true }) };
    const zone = { ...base, id: 'z', name: 'Zone PAC', comfort: null, mode: 'other' as const, support: 'readonly',
      capabilities: caps({ read_only: true }) };
    house.applySnapshot(snapshotOf([sauter, dryer, zone]));
    render(RoomPanel, { roomId: 'salon' });
    expect(screen.getByRole('radiogroup', { name: 'Mode de la pièce' })).toBeInTheDocument();
    expect(screen.getAllByText('S’applique à 2 radiateurs sur 3')).toHaveLength(2); // mode, setpoint (boost: in its closed disclosure)
    expect(screen.getAllByText('S’applique à 1 radiateur sur 3')).toHaveLength(2); // comfort, eco setback
    expect(screen.getByText('Lecture seule')).toBeInTheDocument();
  });

  it('a pilot-wire room has no room mode, setpoint or boost, only its levels', async () => {
    const pilot = { ...base, id: 'p', name: 'Bureau', comfort: null, mode: 'manual' as const, support: 'expected',
      capabilities: caps({ levels: ['comfort', 'eco', 'frostprotection', 'off'] }) };
    house.applySnapshot(snapshotOf([pilot]));
    render(RoomPanel, { roomId: 'salon' });
    expect(screen.queryByRole('radiogroup', { name: 'Mode de la pièce' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Chauffe temporaire/ })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Consigne' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: /^Bureau/ }));
    expect(screen.getByRole('radiogroup', { name: 'Allure' })).toBeInTheDocument();
  });

  it('a pilot-wire room offers « Arrêt », which switches the room off', async () => {
    const pilot = { ...base, id: 'p', name: 'Bureau', comfort: null, mode: 'manual' as const, support: 'expected',
      capabilities: caps({ levels: ['comfort', 'eco', 'frostprotection', 'off'] }) };
    house.applySnapshot(snapshotOf([pilot]));
    house.connection = 'open';
    render(RoomPanel, { roomId: 'salon' });
    await fireEvent.click(screen.getByRole('button', { name: 'Arrêt' }));
    expect(api.roomMode).toHaveBeenCalledWith('salon', 'off');
  });

  it('a room that takes a mode keeps its mode switch and no separate « Arrêt » button', () => {
    const dryer = { ...base, id: 'd', name: 'Sèche', comfort: null, mode: 'manual' as const, support: 'expected',
      capabilities: caps({ modes: ['off', 'manual', 'program'], manual: [7, 26], boost: true }) };
    house.applySnapshot(snapshotOf([dryer]));
    render(RoomPanel, { roomId: 'salon' });
    expect(screen.getByRole('radiogroup', { name: 'Mode de la pièce' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Arrêt' })).toBeNull();
  });

  it('the « Mixte » note needs a room mode control', () => {
    const pilot = { ...base, id: 'p', name: 'Bureau', comfort: null, mode: 'manual' as const, support: 'expected',
      capabilities: caps({ levels: ['comfort', 'eco', 'off'] }) };
    const zone = { ...base, id: 'z', name: 'Zone PAC', comfort: null, mode: 'other' as const, support: 'readonly',
      capabilities: caps({ read_only: true }) };
    house.applySnapshot(snapshotOf([pilot, zone], 'mixed'));
    render(RoomPanel, { roomId: 'salon' });
    expect(screen.queryByText(/Mixte — les radiateurs/)).toBeNull();
  });

  it('says so when Kelvin drives nothing in the room', () => {
    const zone = { ...base, id: 'z', name: 'Zone PAC', comfort: null, mode: 'other' as const, support: 'readonly',
      capabilities: caps({ read_only: true }) };
    house.applySnapshot(snapshotOf([zone], 'other'));
    render(RoomPanel, { roomId: 'salon' });
    expect(screen.getByText('Kelvin ne pilote aucun appareil de cette pièce.')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Mode de la pièce' })).toBeNull();
  });
});

describe('the room panel, in order', () => {
  // Tuesday 13 October 2026, 13:48 in Paris.
  const now = Date.parse('2026-10-13T11:48:00Z');
  const program = { tuesday: [{ start: '17:30', end: '22:30' }] };
  const one = (over: object = {}) => ({ ...base, id: 'a', name: 'Radiateur', comfort: 20, eco_delta: 3, eco: 17, program, reachable: true, ...over });
  const roomOf = (over: object = {}) => ({ id: 'salon', name: 'Salon', radiator_ids: ['a'], temperature: 19.5, mode: 'program', target: 20,
    comfort: 20, eco: 17, effective_setpoint: 17, heating_level: 'eco', window_open: false, occupied: false, presence: false, ...over });
  const load = (rad: object, room: object = {}, overrides: object[] = []) =>
    house.applySnapshot({ house: { rooms: [roomOf(room)], radiators: [rad] }, pending: [], overrides,
      status: { connected: true, last_ok_at: 1, last_error: null } } as never);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    house.pending = {};
    house.connection = 'open';
    vi.mocked(api.roomSetpoint).mockReset();
    vi.mocked(api.roomBoost).mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('head: name and status; left: the dial (Confort during Éco, the reading in words), the « prochaine plage » line, the modes, « Chauffer maintenant… »; right: the sections in order', () => {
    load(one());
    const { container } = render(RoomPanel, { roomId: 'salon' });
    expect(container.querySelector('.st')).toHaveTextContent('Programme · Éco jusqu’à 17:30');
    // Programme: −/+ always sets Confort (owner, 2026-10-29), even during an Éco period.
    const primary = screen.getByRole('group', { name: 'Consigne Confort' });
    expect(primary.querySelector('output')).toHaveTextContent('20,0°');
    expect(primary.querySelector('.top')).toHaveTextContent('Consigne Confort');
    // The room and its reading together in the head (audit 2026-12-18 §2.1), in words, never a second big number,
    // never in a colour; the dial is the setting, named above its figure.
    expect(container.querySelector('.hd .idrow')).toHaveTextContent(/^Salon\s*· 19,5 °C dans la pièce$/);
    expect(container.querySelector('.hd .rd .fig')!.getAttribute('style') ?? '').not.toMatch(/color/);
    expect(primary.querySelector('.under')).not.toHaveTextContent('dans la pièce');
    expect(screen.queryByText(/^Éco · /)).toBeNull();
    // During Éco the line says the new Confort and when it applies.
    expect(container.querySelector('.say.wait')).toHaveTextContent('Confort à 20,0 °C dès 17:30');
    const dial = screen.getByRole('slider', { name: 'Consigne Confort' });
    expect(dial).toHaveAttribute('aria-valuenow', '20');
    expect(dial).toHaveAttribute('aria-valuetext', '20,0\u00a0°C, 19,5\u00a0°C dans la pièce');
    const modes = screen.getByRole('radiogroup', { name: 'Mode de la pièce' });
    expect([...modes.querySelectorAll('[role="radio"]')].map((r) => r.textContent)).toEqual(['Arrêt', 'Programme', 'Manuel']);
    expect(screen.getByRole('button', { name: /Chauffer maintenant…$/ })).toHaveAttribute('aria-expanded', 'false');
    const heads = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent?.trim().replace(/\s+/g, ' '));
    expect(heads).toEqual(['Aujourd’hui', 'Énergie aujourd’hui', 'Températures du programme', 'Radiateurs · 1']);
    expect(screen.getByRole('link', { name: 'Modifier les horaires' })).toHaveAttribute('href', '/schedule?room=salon');
    expect(screen.getByRole('link', { name: 'Énergie de la pièce' })).toHaveAttribute('href', '/energy#energy-where');
  });

  it('the reading opens its Fiche: each radiator, the target, where it comes from', async () => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    load(one());
    render(RoomPanel, { roomId: 'salon' });
    const fig = screen.getByRole('button', { name: /^19,5\s°C, détails$/ });
    await fireEvent.click(fig);
    const fiche = document.querySelector('.fiche, dialog[open]')!;
    expect(fiche).toHaveTextContent(/Consigne\s*17,0\s°C/);
    expect(fiche).toHaveTextContent('Cozytouch');
    expect(fiche).toHaveTextContent('mesuré');
    document.querySelectorAll('.fiche').forEach((n) => n.remove());
  });

  it('Éco is shown as a temperature with its lowering, and sent as the lowering', async () => {
    vi.useRealTimers();
    load(one());
    render(RoomPanel, { roomId: 'salon' });
    expect(screen.getByText('3,0 °C sous le confort')).toBeInTheDocument();
    const eco = screen.getByRole('group', { name: 'Éco' });
    expect(eco).toHaveTextContent('17,0');
    const minus = screen.getByRole('button', { name: 'Diminuer Éco' });
    await fireEvent.pointerDown(minus);
    await fireEvent.pointerUp(minus);
    await new Promise((r) => setTimeout(r, 1600));
    expect(api.roomSetpoint).toHaveBeenCalledWith('salon', 'eco', 3.5);
  });

  it('during Éco, the large −/+ sends Confort once the taps stop; « Chauffer maintenant… » opens Chauffe temporaire', async () => {
    vi.useRealTimers();
    Element.prototype.scrollIntoView ??= () => {}; // jsdom has none
    load(one());
    render(RoomPanel, { roomId: 'salon' });
    const plus = screen.getByRole('button', { name: 'Augmenter Consigne Confort' });
    for (let i = 0; i < 3; i++) {
      await fireEvent.pointerDown(plus);
      await fireEvent.pointerUp(plus);
    }
    expect(api.roomSetpoint).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 1600));
    expect(api.roomSetpoint).toHaveBeenCalledTimes(1);
    expect(api.roomSetpoint).toHaveBeenCalledWith('salon', 'comfort', 21.5);
    await fireEvent.click(screen.getByRole('button', { name: /Chauffer maintenant…$/ }));
    expect(screen.getByRole('button', { name: 'Lancer' })).toBeInTheDocument();
  });

  it('Éco stops at Confort − its smallest lowering (Sauter: 2 °C) and says so, with « Modifier Confort »', async () => {
    vi.useRealTimers();
    load(one({ eco_delta: 2.5, eco: 17.5 }));
    const { container } = render(RoomPanel, { roomId: 'salon' });
    const eco = screen.getByRole('group', { name: 'Éco' });
    expect(container.querySelector('.limit')).toBeNull();
    const up = screen.getByRole('button', { name: 'Augmenter Éco' });
    await fireEvent.pointerDown(up);
    await fireEvent.pointerUp(up);
    // The draft reaches the limit: the line shows before anything is sent, and + stops there.
    expect(eco).toHaveTextContent('18,0');
    expect(container.querySelector('.limit')).toHaveTextContent('Éco ne peut pas dépasser Confort − 2,0 °C · Modifier Confort');
    expect(up).toHaveAttribute('aria-disabled', 'true');
    await fireEvent.click(screen.getByRole('button', { name: 'Modifier Confort' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Augmenter Confort' }));
    await new Promise((r) => setTimeout(r, 1600));
    expect(api.roomSetpoint).toHaveBeenCalledWith('salon', 'eco', 2);
  });

  it('« Chauffer maintenant… » unfolds its choice: a sentence, the duration, the consequence, Annuler and Lancer', async () => {
    Element.prototype.scrollIntoView ??= () => {}; // jsdom has none
    load(one());
    render(RoomPanel, { roomId: 'salon' });
    const open = screen.getByRole('button', { name: /Chauffer maintenant…$/ });
    expect(open).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Lancer' })).toBeNull();
    await fireEvent.click(open);
    expect(screen.getByRole('heading', { name: 'Chauffe temporaire', level: 3 })).toBeInTheDocument();
    expect(screen.getByText('Chauffer à')).toBeInTheDocument();
    expect(screen.getByText('Puis retour au programme vers 15:48.')).toBeInTheDocument();
    await fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Durée' })).getByRole('radio', { name: /^4\sh$/ }));
    expect(screen.getByText('Puis retour au programme vers 17:48.')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Lancer' }));
    expect(api.roomBoost).toHaveBeenCalledWith('salon', 21, 240);
    // Annuler folds it back to the one button, which takes the focus again.
    await fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: /Chauffer maintenant…$/ })));
    expect(screen.queryByRole('button', { name: 'Lancer' })).toBeNull();
  });

  it('the boost form turns the dial into its temperature: −/+ edit the boost, never the setpoint, and Lancer sends it', async () => {
    vi.useRealTimers();
    Element.prototype.scrollIntoView ??= () => {}; // jsdom has none
    load(one());
    const { container } = render(RoomPanel, { roomId: 'salon' });
    await fireEvent.click(screen.getByRole('button', { name: /Chauffer maintenant…$/ }));
    // The same dial, now named for the boost, at the boost's temperature, in heat; no second temperature control.
    const dial = screen.getByRole('group', { name: 'Température de la chauffe temporaire' });
    expect(dial.querySelector('output')).toHaveTextContent('21,0°');
    expect(dial.querySelector('.top')).toHaveTextContent('Chauffer à');
    expect(container.querySelector('.dial')).toHaveClass('boost');
    expect(container.querySelector('.boostform .stepper')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Consigne Confort' })).toBeNull();
    const plus = screen.getByRole('button', { name: 'Augmenter Température de la chauffe temporaire' });
    for (let i = 0; i < 3; i++) {
      await fireEvent.pointerDown(plus);
      await fireEvent.pointerUp(plus);
    }
    expect(dial.querySelector('output')).toHaveTextContent('22,5°');
    await fireEvent.keyDown(screen.getByRole('slider', { name: 'Température de la chauffe temporaire' }), { key: 'ArrowDown' });
    expect(dial.querySelector('output')).toHaveTextContent('22,0°');
    // The setpoint's debounced send never fires for a preview edit.
    await new Promise((r) => setTimeout(r, 1700));
    expect(api.roomSetpoint).not.toHaveBeenCalled();
    // Lancer sends what it always sent: the room, the temperature shown, the minutes.
    await fireEvent.click(screen.getByRole('button', { name: 'Lancer' }));
    expect(api.roomBoost).toHaveBeenCalledTimes(1);
    expect(api.roomBoost).toHaveBeenCalledWith('salon', 22, 120);
    expect(api.roomSetpoint).not.toHaveBeenCalled();
  });

  it('Annuler gives the dial back to the setpoint and sends nothing, nor does closing the sheet', async () => {
    vi.useRealTimers();
    Element.prototype.scrollIntoView ??= () => {}; // jsdom has none
    load(one());
    const { unmount } = render(RoomPanel, { roomId: 'salon' });
    await fireEvent.click(screen.getByRole('button', { name: /Chauffer maintenant…$/ }));
    const minus = screen.getByRole('button', { name: 'Diminuer Température de la chauffe temporaire' });
    await fireEvent.pointerDown(minus);
    await fireEvent.pointerUp(minus);
    await fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    const back = screen.getByRole('group', { name: 'Consigne Confort' });
    expect(back.querySelector('output')).toHaveTextContent('20,0°');
    expect(back.querySelector('.top')).toHaveTextContent('Consigne Confort');
    expect(screen.getByRole('slider', { name: 'Consigne Confort' })).toHaveAttribute('aria-valuenow', '20');
    // Opened again, the form keeps the temperature chosen; closing the sheet mid-preview sends nothing.
    await fireEvent.click(screen.getByRole('button', { name: /Chauffer maintenant…$/ }));
    expect(screen.getByRole('group', { name: 'Température de la chauffe temporaire' }).querySelector('output')).toHaveTextContent('20,5°');
    const plus = screen.getByRole('button', { name: 'Augmenter Température de la chauffe temporaire' });
    await fireEvent.pointerDown(plus);
    unmount();
    await new Promise((r) => setTimeout(r, 1700));
    expect(api.roomSetpoint).not.toHaveBeenCalled();
    expect(api.roomBoost).not.toHaveBeenCalled();
  });

  it('an active boost reads its temperature and end, with Arrêter', async () => {
    const boost = { id: 'o1', kind: 'boost', room_id: 'salon', radiator_ids: ['a'], temperature: 22, ends_at: Date.parse('2026-10-13T19:45:00Z') / 1000, restoring: false };
    load(one(), {}, [boost]);
    const { container } = render(RoomPanel, { roomId: 'salon' });
    expect(container.querySelector('.st')).toHaveTextContent('Chauffe temporaire · 22,0 °C jusqu’à 21:45');
    // The card is the primary button's place while it runs: the time left, the consequence, Arrêter.
    expect(container.querySelector('.boostcard')).toHaveTextContent(/^Chauffe temporaire · encore 7\sh\s57/);
    // What follows it is the sentence under the dial (the card keeps one line, the primary button's height).
    expect(container.querySelector('.say')).toHaveTextContent('Puis retour au programme vers 21:45.');
    expect(container.querySelector('.boostcard')).not.toHaveTextContent('Puis retour');
    expect(screen.queryByRole('button', { name: /Chauffer maintenant…$/ })).toBeNull();
    // No mode reads as selected while it runs.
    expect(screen.getByRole('radiogroup', { name: 'Mode de la pièce' }).querySelector('[aria-checked="true"]')).toBeNull();
    // −/+ changes the boost temperature (resent with the same end).
    expect(screen.getByRole('group', { name: 'Consigne Chauffe temp.' }).querySelector('output')).toHaveTextContent('22,0°');
    await fireEvent.click(screen.getByRole('button', { name: 'Arrêter' }));
    expect(api.cancelOverride).toHaveBeenCalledWith('o1');
  });

  it('a failed comfort change never plays the confirmation on the status sentence', () => {
    load(one());
    house.applyPending({
      id: 'c1', label: 'Salon : Confort', radiator_ids: ['a'], status: 'pending', error: null, created_at: 2, expected: { a: { comfort: 23 } }
    });
    const { container } = render(RoomPanel, { roomId: 'salon' });
    expect(container.querySelector('.st svg.edge')).toHaveClass('pending');
    house.applyPending({
      id: 'c1', label: 'Salon : Confort', radiator_ids: ['a'], status: 'failed', error: 'x', created_at: 2, expected: { a: { comfort: 23 } }
    });
    flushSync();
    expect(container.querySelector('.st svg.edge')).not.toHaveClass('confirmed');
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });

  it('phone: the dial with its −/+, the sections behind « Programme, températures, radiateurs »', async () => {
    load(one());
    const { container } = render(RoomPanel, { roomId: 'salon', layout: 'sheet' });
    expect(container.querySelector('.dial [role="slider"]')).not.toBeNull();
    expect(container.querySelector('.vs')).toBeNull();
    const more = screen.getByRole('button', { name: 'Programme, températures, radiateurs' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('heading', { name: 'Radiateurs · 1' })).toBeNull();
    await fireEvent.click(more);
    expect(screen.getByRole('heading', { name: 'Radiateurs · 1' })).toBeInTheDocument();
  });

  it('« Lancer… » from the tableau opens the Chauffe temporaire form at once (phone: the sections too)', () => {
    load(one());
    render(RoomPanel, { roomId: 'salon', layout: 'sheet', boostFirst: true });
    expect(screen.getByRole('heading', { name: 'Chauffe temporaire', level: 3 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lancer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Chauffer maintenant…$/ })).toBeNull();
  });

  it('Arrêt: no setpoint, the reading is the one figure, a dim dial; « Programme » in the mode switch puts it back', async () => {
    load(one({ mode: 'off' }), { mode: 'off' });
    const { container } = render(RoomPanel, { roomId: 'salon' });
    expect(container.querySelector('.dial output')).toHaveTextContent('19,5°');
    expect(container.querySelector('.dial output')).toHaveClass('muted');
    expect(container.querySelector('.dial .top')).toHaveTextContent('Dans la pièce');
    expect(container.querySelector('.dial .knob')).toBeNull();
    expect(screen.queryByRole('group', { name: /^Consigne/ })).toBeNull();
    expect(screen.getByRole('slider', { name: 'Consigne' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Pas de consigne à l’arrêt')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remettre en programme' })).toBeNull();
    await fireEvent.click(screen.getByRole('radio', { name: 'Programme' }));
    expect(api.roomMode).toHaveBeenCalledWith('salon', 'program');
  });

  it('a window open is a notice to fix', () => {
    load(one({ window_open: true }), { window_open: true });
    const { container } = render(RoomPanel, { roomId: 'salon' });
    expect(container.querySelector('.notice.bad')).toHaveTextContent(/Fenêtre ouverte, signalée par le radiateur/);
    // No −/+ while the window is open (the setpoint is kept, paused): no heat colour either.
    expect(screen.queryByRole('group', { name: /^Consigne/ })).toBeNull();
    expect(container.querySelector('.dial .top')).toHaveTextContent('Éco · en pause');
    expect(container.querySelector('.hd .rd')).toHaveTextContent('19,5 °C dans la pièce');
    expect(container.querySelector('.dial output')).toHaveClass('muted');
    expect(container.querySelector('.dial.heating')).toBeNull();
  });

  it('offline: no reading, a calm notice with the last reading and its time, controls paused with the last known mode', () => {
    const since = Date.parse('2026-10-13T10:32:00Z') / 1000; // 12:32
    load(one({ reachable: false, unreachable_since: since, temperature: 23.6, last_event_at: since - 60 }), { temperature: 23.6 });
    const { container } = render(RoomPanel, { roomId: 'salon' });
    expect(container.querySelector('.head')).toHaveTextContent('Hors ligne depuis 12:32');
    expect(screen.getByText('Pas de température : le radiateur ne répond plus depuis 12:32.')).toBeInTheDocument();
    expect(container.querySelector('.fig')).toBeNull();
    expect(screen.queryByText(/consigne 17/)).toBeNull();
    const notice = screen.getByRole('status');
    expect(notice).toHaveTextContent('Radiateur hors tension ou hors de portée');
    expect(notice).toHaveTextContent('Les commandes reprendront quand il sera rallumé.');
    expect(notice).toHaveTextContent('Dernière mesure : 23,6 °C à 12:31');
    expect(notice.querySelector('.bad')).toBeNull();
    for (const r of screen.getByRole('radiogroup', { name: 'Mode de la pièce' }).querySelectorAll('button')) {
      expect(r).toHaveAttribute('aria-disabled', 'true');
      expect(r).not.toHaveAttribute('disabled');
    }
    expect(screen.getByText('Dernier mode connu : Programme · confort 20,0 °C, éco 17,0 °C.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Chauffe temporaire/ })).toBeNull();
  });

  it('offline: the chart stops when the radiators went offline (no stale value drawn after)', async () => {
    const { history } = await import('#lib/stores/history.svelte.js');
    const { parisMidnight } = await import('#lib/time.js');
    const since = Date.parse('2026-10-13T10:32:00Z');
    const { historyKey } = await import('#lib/cacheKeys.js');
    const day = historyKey({ room: 'salon', window: 'day', anchor: parisMidnight(now), step: 900, radiators: ['a'] });
    (history.data as Record<string, unknown>)[day] = [
      { t: since - 600_000, v: 20, s: null }, { t: since + 3_600_000, v: 25, s: null }
    ];
    load(one({ reachable: false, unreachable_since: since / 1000 }));
    render(RoomPanel, { roomId: 'salon' });
    expect(document.querySelector('.visually-hidden')!.textContent).toMatch(/de 20,0.*à 20,0/);
    delete (history.data as Record<string, unknown>)[day];
  });

  it('offline since another day: the hero says its date, as the status does', () => {
    const since = Date.parse('2026-10-11T10:32:00Z') / 1000;
    load(one({ reachable: false, unreachable_since: since }));
    render(RoomPanel, { roomId: 'salon' });
    expect(screen.getByText(/^Pas de température : le radiateur ne répond plus depuis le 11 oct\.\.?$/)).toBeInTheDocument();
  });

  it('offline with no time for the last reading: the line is left out', () => {
    load(one({ reachable: false, unreachable_since: null, last_event_at: null }));
    render(RoomPanel, { roomId: 'salon' });
    expect(screen.getByRole('status')).not.toHaveTextContent('Dernière mesure');
  });

  it('the legend lists only what the chart draws, as real text', () => {
    load(one());
    const { container } = render(RoomPanel, { roomId: 'salon' });
    const legend = container.querySelector('.legend')!;
    expect(legend).not.toHaveAttribute('aria-hidden');
    expect([...legend.querySelectorAll('.key')].map((k) => k.textContent)).toEqual(['Consigne', 'Confort']);
  });

  it('in English', () => {
    applyLocale('en');
    load(one());
    const { container } = render(RoomPanel, { roomId: 'salon' });
    expect(container.querySelector('.st')).toHaveTextContent('Schedule · Eco until 17:30');
    expect(container.querySelector('.dial .top')).toHaveTextContent('Setpoint Comfort');
    expect(container.querySelector('.hd .rd')).toHaveTextContent('19.5 °C in the room');
    expect(container.querySelector('.say.wait')).toHaveTextContent('Comfort at 20.0 °C from 17:30');
    expect(screen.getByRole('button', { name: /Heat now…$/ })).toBeInTheDocument();
    expect(screen.getByText('3.0 °C below comfort')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit schedule' })).toBeInTheDocument();
  });
});

describe('the room sheet: −/+ and the dial share one unsent value', () => {
  // Tuesday 13 October 2026, 13:48 in Paris.
  const now = Date.parse('2026-10-13T11:48:00Z');
  const rad = { ...base, id: 'a', name: 'Radiateur', mode: 'manual' as const, target: 20, comfort: 20, reachable: true };
  const room = { id: 'salon', name: 'Salon', radiator_ids: ['a'], temperature: 19.5, mode: 'manual', target: 20, comfort: 20, eco: 17,
    effective_setpoint: 20, heating_level: 'comfort', window_open: false, occupied: false, presence: false };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    house.applySnapshot({ house: { rooms: [room], radiators: [rad] }, pending: [], overrides: [],
      status: { connected: true, last_ok_at: 1, last_error: null } } as never);
    house.pending = {};
    house.connection = 'open';
    vi.mocked(api.roomSetpoint).mockReset();
    vi.mocked(api.roomSetpoint).mockResolvedValue({ pending: null } as never);
  });
  afterEach(() => vi.useRealTimers());
  const tap = async (el: HTMLElement) => {
    await fireEvent.pointerDown(el);
    await fireEvent.pointerUp(el);
  };
  const parts = () => ({
    plus: screen.getByRole('button', { name: 'Augmenter Consigne Manuel' }),
    slider: screen.getByRole('slider', { name: 'Consigne Manuel' }),
    figure: screen.getByRole('group', { name: 'Consigne Manuel' }).querySelector('output')!
  });

  it('the dial, then + inside the wait: + continues from the dial’s value and one command goes out', async () => {
    render(RoomPanel, { roomId: 'salon' });
    const { plus, slider, figure } = parts();
    await fireEvent.keyDown(slider, { key: 'ArrowUp' });
    await fireEvent.keyUp(slider, { key: 'ArrowUp' });
    expect(figure).toHaveTextContent('20,5');
    await vi.advanceTimersByTimeAsync(1000);
    await tap(plus);
    expect(figure).toHaveTextContent('21,0');
    expect(slider).toHaveAttribute('aria-valuenow', '21');
    // The wait restarted with the tap: nothing 1,5 s after the key.
    await vi.advanceTimersByTimeAsync(1499);
    expect(api.roomSetpoint).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(api.roomSetpoint).toHaveBeenCalledTimes(1);
    expect(api.roomSetpoint).toHaveBeenCalledWith('salon', 'manual', 21);
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.roomSetpoint).toHaveBeenCalledTimes(1);
  });

  it('+ twice, then the dial: the dial steps from the value on screen and the last value shown is the one sent', async () => {
    const { container } = render(RoomPanel, { roomId: 'salon' });
    const { plus, slider, figure } = parts();
    await tap(plus);
    await tap(plus);
    expect(figure).toHaveTextContent('21,0');
    expect(slider).toHaveAttribute('aria-valuenow', '21');
    // Not sent yet: dashed.
    expect(container.querySelector('.dial')).toHaveClass('pending');
    expect(container.querySelector('.dial output svg.edge')).toHaveClass('pending');
    await fireEvent.keyDown(slider, { key: 'ArrowUp' });
    await fireEvent.keyUp(slider, { key: 'ArrowUp' });
    expect(figure).toHaveTextContent('21,5');
    expect(slider).toHaveAttribute('aria-valuenow', '21.5');
    await vi.advanceTimersByTimeAsync(1500);
    expect(api.roomSetpoint).toHaveBeenCalledTimes(1);
    expect(api.roomSetpoint).toHaveBeenCalledWith('salon', 'manual', 21.5);
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.roomSetpoint).toHaveBeenCalledTimes(1);
  });

  it('closing the sheet with a value waiting sends it once', async () => {
    const { unmount } = render(RoomPanel, { roomId: 'salon' });
    const { plus, slider } = parts();
    await tap(plus);
    await fireEvent.keyDown(slider, { key: 'ArrowUp' });
    await fireEvent.keyUp(slider, { key: 'ArrowUp' });
    expect(api.roomSetpoint).not.toHaveBeenCalled();
    unmount();
    expect(api.roomSetpoint).toHaveBeenCalledTimes(1);
    expect(api.roomSetpoint).toHaveBeenCalledWith('salon', 'manual', 21);
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.roomSetpoint).toHaveBeenCalledTimes(1);
  });

  it('a rejected send shows the radiator’s value again on the dial', async () => {
    vi.mocked(api.roomSetpoint).mockRejectedValue(new Error('refused'));
    render(RoomPanel, { roomId: 'salon' });
    const { slider, figure } = parts();
    await fireEvent.keyDown(slider, { key: 'ArrowUp' });
    await fireEvent.keyUp(slider, { key: 'ArrowUp' });
    await vi.advanceTimersByTimeAsync(1500);
    expect(api.roomSetpoint).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(figure).toHaveTextContent('20,0');
    expect(slider).toHaveAttribute('aria-valuenow', '20');
  });
});

describe('« Détails techniques » on the room panel (direction-2 §1.3)', () => {
  afterEach(() => detail.set(false));
  const heatingSnapshot = () =>
    house.applySnapshot({
      house: {
        rooms: [{ id: 'salon', name: 'Salon', radiator_ids: ['a', 'b'], temperature: 20, mode: 'program', target: 20, comfort: 20, eco: 17,
          effective_setpoint: 20, heating_level: 'comfort', window_open: false, occupied: false, presence: false }],
        radiators: [{ ...a, mode: 'program', working_rate: 80 }, { ...b, mode: 'program', working_rate: 50, power_w: 1000, rssi: 62, last_event_at: null }]
      },
      pending: [], overrides: [], status: { connected: true, last_ok_at: 1, last_error: null }
    } as never);
  it('off (the household default): « En chauffe » alone, the signal one tap away', () => {
    heatingSnapshot();
    render(RoomPanel, { roomId: 'salon' });
    expect(screen.getAllByText('En chauffe').length).toBeGreaterThan(0);
    expect(screen.queryByText(/^≈/)).toBeNull();
    expect(screen.queryByText(/RSSI/)).toBeNull();
  });
  it('on: ≈ W beside « En chauffe » with its Fiche, and the signal inline on each radiator row', async () => {
    detail.set(true);
    heatingSnapshot();
    render(RoomPanel, { roomId: 'salon' });
    // 80 % of 1 500 W + 50 % of 1 000 W = 1 700 W
    const fig = screen.getByRole('button', { name: /^≈\s1,70\skW, détails$/ });
    await fireEvent.click(fig);
    flushSync();
    expect(screen.getByText('Puissance de chauffe')).toBeInTheDocument();
    expect(screen.getByText(/^80\s%\sde\s1\s500\sW$/)).toBeInTheDocument();
    expect(screen.getByText(/calculé · taux de chauffe Cozytouch × puissance du radiateur/)).toBeInTheDocument();
    expect(screen.getByText(/RSSI 100/)).toBeInTheDocument();
    expect(screen.getByText(/RSSI 62/)).toBeInTheDocument();
  });
});

describe('RoomPanel: the outdoor line (Plan 14)', () => {
  afterEach(() => weather.reset());
  it('with a weather place: asks the hours of the window once, and the legend says « Dehors » with the Open-Meteo link', async () => {
    // Today's chart needs two past hours: pin the clock to the afternoon (at 00:30 there are none).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T14:30:00+01:00'));
    onTestFinished(() => void vi.useRealTimers());
    const h = Math.floor(Date.now() / 3_600_000) * 3600;
    vi.mocked(api.weatherHourly).mockResolvedValue({ step: 3600, points: [{ ts: h - 7200, t: 5.1, model: 'arome_hd' }, { ts: h - 3600, t: 5.6, model: 'arome_hd' }] });
    weather.apply(VIEW);
    const { container } = render(RoomPanel, { roomId: 'salon' });
    const legend = container.querySelector('.legend') as HTMLElement;
    // On their way, the hours' entry holds its place unseen; then the real one takes it.
    expect(legend.querySelector('.waits')).toHaveAttribute('aria-hidden', 'true');
    await vi.waitFor(() => expect(legend.querySelector('.sw.outdoor')).not.toBeNull());
    expect(legend).toHaveTextContent('Dehors');
    expect(legend.querySelector('.waits')).toBeNull();
    expect(api.weatherHourly).toHaveBeenCalledTimes(1);
    expect(within(legend).getByRole('link', { name: 'Open-Meteo' })).toHaveAttribute('href', 'https://open-meteo.com/');
    expect(container.querySelector('.lane path.outdoor')!.getAttribute('d')).toMatch(/^M/);
  });

  it('without a place: no request, no legend entry, no line', () => {
    vi.mocked(api.weatherHourly).mockClear();
    weather.apply(null);
    const { container } = render(RoomPanel, { roomId: 'salon' });
    expect(api.weatherHourly).not.toHaveBeenCalled();
    expect(container.querySelector('.legend')).not.toHaveTextContent('Dehors');
    expect(container.querySelector('.lane')).toBeNull();
  });
});
