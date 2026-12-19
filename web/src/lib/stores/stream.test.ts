import { describe, expect, it, vi } from 'vitest';
import { HouseStore } from './house.svelte';
import { connectStream } from './stream';
import { holidays } from './holidays.svelte';
import { weather } from './weather.svelte';

class FakeES {
  static all: FakeES[] = [];
  listeners: Record<string, (e: MessageEvent) => void> = {};
  onerror: (() => void) | null = null;
  closed = false;
  constructor(public url: string) { FakeES.all.push(this); }
  addEventListener(name: string, fn: (e: MessageEvent) => void) { this.listeners[name] = fn; }
  close() { this.closed = true; }
  emit(name: string, data: unknown) { this.listeners[name]?.({ data: JSON.stringify(data) } as MessageEvent); }
}

const snapshot = {
  house: { rooms: [], radiators: [] }, pending: [], overrides: [],
  status: { connected: true, last_ok_at: 1, last_error: null }
};

function setup() {
  FakeES.all = [];
  const timers: Array<{ fn: () => void; ms: number }> = [];
  const doc = new EventTarget() as EventTarget & { visibilityState: string };
  doc.visibilityState = 'visible';
  let clock = 0;
  const store = new HouseStore();
  const stop = connectStream(store, {
    EventSourceImpl: FakeES as unknown as typeof EventSource,
    schedule: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    cancel: () => {},
    doc: doc as unknown as Document,
    now: () => clock
  });
  return { store, timers, doc, stop, tick: (ms: number) => (clock += ms) };
}

describe('connectStream', () => {
  it('opens, applies the snapshot and the diffs', () => {
    const { store } = setup();
    expect(store.connection).toBe('connecting');
    FakeES.all[0].emit('snapshot', snapshot);
    expect(store.connection).toBe('open');
    FakeES.all[0].emit('status', { connected: false, last_ok_at: 1, last_error: 'QUOTA' });
    expect(store.status.last_error).toBe('QUOTA');
  });

  it('a grid event and the snapshot grid reach onGrid', () => {
    const onGrid = vi.fn();
    connectStream(new HouseStore(), {
      EventSourceImpl: FakeES as unknown as typeof EventSource,
      schedule: () => 1,
      cancel: () => {},
      doc: new EventTarget() as unknown as Document,
      onGrid
    });
    const g = { tempo: null, ecowatt: { days: [], fetched_at: null }, source: 'MyElectricalData' };
    FakeES.all.at(-1)!.emit('snapshot', { ...snapshot, grid: g });
    FakeES.all.at(-1)!.emit('grid', { ...g, source: 'x' });
    expect(onGrid).toHaveBeenNthCalledWith(1, g);
    expect(onGrid).toHaveBeenNthCalledWith(2, { ...g, source: 'x' });
  });

  it('a holidays event and the snapshot holidays reach the holidays store', () => {
    const onHolidays = vi.fn();
    const opts = {
      EventSourceImpl: FakeES as unknown as typeof EventSource,
      schedule: () => 1,
      cancel: () => {},
      doc: new EventTarget() as unknown as Document
    };
    connectStream(new HouseStore(), { ...opts, onHolidays });
    const v = { enabled: true, current: null, next: { name: 'Vacances de Noël', start: '2026-12-19', end: '2027-01-04' }, switched: [], programmed: ['a'] };
    FakeES.all.at(-1)!.emit('snapshot', snapshot);
    expect(onHolidays).not.toHaveBeenCalled(); // an older backend's snapshot says nothing about holidays
    FakeES.all.at(-1)!.emit('snapshot', { ...snapshot, holidays: v });
    FakeES.all.at(-1)!.emit('holidays', { ...v, switched: ['a'] });
    expect(onHolidays).toHaveBeenNthCalledWith(1, v);
    expect(onHolidays).toHaveBeenNthCalledWith(2, { ...v, switched: ['a'] });
    // By default the store follows, and a zone removed turns it off.
    holidays.reset();
    connectStream(new HouseStore(), opts);
    FakeES.all.at(-1)!.emit('snapshot', { ...snapshot, holidays: v });
    expect(holidays.enabled).toBe(true);
    FakeES.all.at(-1)!.emit('holidays', { ...v, enabled: false });
    expect(holidays.enabled).toBe(false);
    holidays.reset();
    expect(holidays.view).toBeUndefined();
  });

  it('a weather event and the snapshot weather reach the weather store', () => {
    const onWeather = vi.fn();
    connectStream(new HouseStore(), {
      EventSourceImpl: FakeES as unknown as typeof EventSource,
      schedule: () => 1,
      cancel: () => {},
      doc: new EventTarget() as unknown as Document,
      onWeather
    });
    const v = { now: null, today: null, fetched_at: null, mode: 'meteofrance', fetch: null };
    FakeES.all.at(-1)!.emit('snapshot', snapshot);
    expect(onWeather).not.toHaveBeenCalled(); // an older backend's snapshot says nothing about weather
    FakeES.all.at(-1)!.emit('snapshot', { ...snapshot, weather: v });
    FakeES.all.at(-1)!.emit('weather', null);
    expect(onWeather).toHaveBeenNthCalledWith(1, v);
    expect(onWeather).toHaveBeenNthCalledWith(2, null);
  });

  it('the default weather handler keeps the weather store current', () => {
    weather.reset();
    connectStream(new HouseStore(), {
      EventSourceImpl: FakeES as unknown as typeof EventSource,
      schedule: () => 1,
      cancel: () => {},
      doc: new EventTarget() as unknown as Document
    });
    const v = { now: null, today: null, fetched_at: null, mode: 'meteofrance', fetch: null };
    FakeES.all.at(-1)!.emit('snapshot', { ...snapshot, weather: v });
    expect(weather.view).toEqual(v);
    expect(weather.on).toBe(true);
    FakeES.all.at(-1)!.emit('weather', null);
    expect(weather.view).toBeNull();
    expect(weather.on).toBe(false);
  });

  it('reconnects with exponential backoff', () => {
    const { store, timers } = setup();
    FakeES.all[0].onerror!();
    expect(store.connection).toBe('reconnecting');
    expect(FakeES.all[0].closed).toBe(true);
    expect(timers.at(-1)!.ms).toBe(1000);
    timers.at(-1)!.fn();
    FakeES.all[1].onerror!();
    expect(timers.at(-1)!.ms).toBe(2000);
  });

  it('reconnects immediately when the page becomes visible again', () => {
    const { doc } = setup();
    FakeES.all[0].onerror!();
    expect(FakeES.all).toHaveLength(1);
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(FakeES.all).toHaveLength(2);
    FakeES.all[1].emit('snapshot', snapshot);
  });

  it('stops cleanly', () => {
    const { stop, timers } = setup();
    const before = timers.length;
    stop();
    expect(FakeES.all[0].closed).toBe(true);
    FakeES.all[0].onerror?.();
    timers.forEach((t) => t.fn());
    expect(timers).toHaveLength(before);
    expect(FakeES.all).toHaveLength(1);
  });

  it('a silent stream (no event, not even a ping, for 45 s) reconnects', () => {
    const { store, timers } = setup();
    FakeES.all[0].emit('snapshot', snapshot);
    const watchdog = timers.at(-1)!;
    expect(watchdog.ms).toBe(45_000);
    // A ping re-arms the timer: the previous one no longer fires.
    FakeES.all[0].emit('ping', {});
    watchdog.fn();
    expect(FakeES.all[0].closed).toBe(false);
    timers.at(-1)!.fn();
    expect(FakeES.all[0].closed).toBe(true);
    expect(store.connection).toBe('reconnecting');
    timers.at(-1)!.fn();
    expect(FakeES.all).toHaveLength(2);
    FakeES.all[1].emit('snapshot', snapshot);
    expect(store.connection).toBe('open');
  });

  it.each([[25_000, 2], [5_000, 1]])('hidden for %i ms while open and silent -> %i sources', (ms, n) => {
    const { doc, tick } = setup();
    FakeES.all[0].emit('snapshot', snapshot);
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    tick(ms);
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(FakeES.all).toHaveLength(n);
    if (n === 2) expect(FakeES.all[0].closed).toBe(true);
  });

  it('a tab hidden a while whose stream kept pinging keeps it (no reconnect churn when switching windows)', () => {
    // Owner's install, 2026-10-17: switching between Kelvin and another window every few
    // seconds reopened the stream each time (17:36–17:41), mid-send.
    const { doc, tick } = setup();
    FakeES.all[0].emit('snapshot', snapshot);
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    for (let i = 0; i < 4; i++) {
      tick(15_000);
      FakeES.all[0].emit('ping', {});
    }
    tick(3_000);
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(FakeES.all).toHaveLength(1);
    expect(FakeES.all[0].closed).toBe(false);
  });

  it('tells the app about every failure, before reconnecting', () => {
    FakeES.all = [];
    const onError = vi.fn();
    const timers: Array<{ fn: () => void; ms: number }> = [];
    connectStream(new HouseStore(), {
      EventSourceImpl: FakeES as unknown as typeof EventSource,
      schedule: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
      cancel: () => {},
      onError
    });
    FakeES.all[0].onerror!();
    expect(onError).toHaveBeenCalledTimes(1);
    timers.at(-1)!.fn();
    FakeES.all[1].onerror!();
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it('goes to reconnecting the moment the browser goes offline, and reopens when it is back', () => {
    FakeES.all = [];
    const win = new EventTarget();
    const store = new HouseStore();
    const stop = connectStream(store, {
      EventSourceImpl: FakeES as unknown as typeof EventSource,
      schedule: () => 0,
      cancel: () => {},
      doc: new EventTarget() as unknown as Document,
      win: win as unknown as Window
    });
    FakeES.all[0].emit('snapshot', snapshot);
    expect(store.connection).toBe('open');
    win.dispatchEvent(new Event('offline'));
    expect(store.connection).toBe('reconnecting');
    expect(FakeES.all[0].closed).toBe(true);
    win.dispatchEvent(new Event('online'));
    expect(FakeES.all).toHaveLength(2);
    FakeES.all[1].emit('snapshot', snapshot);
    expect(store.connection).toBe('open');
    stop();
  });

  it('applies a layout event', () => {
    const { store } = setup();
    FakeES.all[0].emit('snapshot', snapshot);
    FakeES.all[0].emit('layout', {
      house: { rooms: [], radiators: [] },
      setup: { rooms: [], radiators: [], bridges: [], sync: null }
    });
    expect(store.setup).toEqual({ rooms: [], radiators: [], bridges: [], sync: null });
  });
});

describe('alerts over the stream', () => {
  it('the snapshot count and the alerts event reach onAlerts', () => {
    FakeES.all = [];
    const seen: unknown[] = [];
    connectStream(new HouseStore(), {
      EventSourceImpl: FakeES as unknown as typeof EventSource,
      schedule: () => 0,
      cancel: () => {},
      doc: new EventTarget() as unknown as Document,
      onAlerts: (s) => seen.push(s)
    });
    const es = FakeES.all[0];
    es.emit('snapshot', { ...snapshot, alerts: { active: 2, highest: 'bad' } });
    es.emit('alerts', { active: 1, highest: 'warn' });
    expect(seen).toEqual([{ active: 2, highest: 'bad' }, { active: 1, highest: 'warn' }]);
  });
});

describe('a retired source says nothing (CODE §4)', () => {
  const rad = (id: string, temperature: number) => ({ id, room_id: 'r', name: id, temperature, reachable: true });
  const house = (t: number) => ({ rooms: [{ id: 'r', name: 'Salon', radiator_ids: ['a'] }], radiators: [rad('a', t)] });
  const cmd = (status: string) => ({
    id: 'p1', label: 'Salon', radiator_ids: ['a'], status, error: null, created_at: 1, expected: { a: { target: 21 } }
  });

  function harness() {
    FakeES.all = [];
    const timers: Array<{ fn: () => void; ms: number; cancelled?: boolean }> = [];
    const onError = vi.fn();
    const onGrid = vi.fn();
    const doc = new EventTarget() as EventTarget & { visibilityState: string };
    doc.visibilityState = 'visible';
    let clock = 0;
    const store = new HouseStore();
    store.clock = () => clock;
    const stop = connectStream(store, {
      EventSourceImpl: FakeES as unknown as typeof EventSource,
      schedule: (fn, ms) => { timers.push({ fn, ms }); return timers.length - 1; },
      cancel: (h) => { if (timers[h as number]) timers[h as number].cancelled = true; },
      doc: doc as unknown as Document,
      onError,
      onGrid,
      onAlerts: () => {},
      onWeather: () => {},
      onHolidays: () => {},
      now: () => clock
    });
    const live = () => timers.filter((t) => !t.cancelled);
    return { store, timers, live, onError, onGrid, doc, stop, tick: (ms: number) => (clock += ms) };
  }

  it('A replaced by B: A’s late data, ping and error change nothing; B stays authoritative with one watchdog', () => {
    const h = harness();
    const a = FakeES.all[0];
    a.emit('snapshot', { ...snapshot, house: house(18) });
    // The tab comes back after a long sleep: a fresh source B replaces A.
    h.doc.visibilityState = 'hidden';
    h.doc.dispatchEvent(new Event('visibilitychange'));
    h.tick(60_000);
    h.doc.visibilityState = 'visible';
    h.doc.dispatchEvent(new Event('visibilitychange'));
    const b = FakeES.all[1];
    expect(FakeES.all).toHaveLength(2);
    h.tick(1_000);
    b.emit('snapshot', { ...snapshot, house: house(21) });
    expect(h.store.radiators.a.temperature).toBe(21);
    const heard = h.store.dataAt;
    const watchdogs = h.live().filter((t) => t.ms === 45_000).length;
    h.tick(1_000);
    a.emit('house', house(18));
    a.emit('grid', { tempo: null });
    a.emit('ping', {});
    a.onerror!();
    expect(h.store.radiators.a.temperature).toBe(21);
    expect(h.onGrid).not.toHaveBeenCalled();
    expect(h.store.dataAt).toBe(heard); // freshness untouched
    expect(h.store.connection).toBe('open');
    expect(h.onError).not.toHaveBeenCalled(); // no spurious auth check
    expect(h.live().filter((t) => t.ms === 1000)).toHaveLength(0); // no retry scheduled
    expect(h.live().filter((t) => t.ms === 45_000)).toHaveLength(watchdogs);
    expect(FakeES.all).toHaveLength(2);
    // B's own events still count.
    b.emit('house', house(22));
    expect(h.store.radiators.a.temperature).toBe(22);
  });

  it('after teardown, nothing from any source applies, asks auth or reconnects', () => {
    const h = harness();
    const a = FakeES.all[0];
    a.emit('snapshot', { ...snapshot, house: house(18) });
    h.stop();
    const before = h.timers.length;
    a.emit('house', house(30));
    a.emit('ping', {});
    a.onerror!();
    expect(h.store.radiators.a.temperature).toBe(18);
    expect(h.onError).not.toHaveBeenCalled();
    expect(h.timers).toHaveLength(before);
    expect(FakeES.all).toHaveLength(1);
  });

  it('a source dropped when the browser went offline: its error schedules nothing more', () => {
    const win = new EventTarget();
    FakeES.all = [];
    const timers: number[] = [];
    const onError = vi.fn();
    connectStream(new HouseStore(), {
      EventSourceImpl: FakeES as unknown as typeof EventSource,
      schedule: (_fn, ms) => timers.push(ms),
      cancel: () => {},
      doc: new EventTarget() as unknown as Document,
      win: win as unknown as Window,
      onError
    });
    win.dispatchEvent(new Event('offline'));
    const n = timers.length;
    FakeES.all[0].onerror!();
    expect(timers).toHaveLength(n);
    expect(onError).not.toHaveBeenCalled();
  });

  it('a genuine failure of B still reconnects, and the new snapshot reconciles the pending command', () => {
    const h = harness();
    FakeES.all[0].emit('snapshot', { ...snapshot, house: house(18) });
    h.store.applyPending(cmd('pending') as never);
    // B fails for real: the app re-checks auth, a retry is scheduled.
    FakeES.all[0].onerror!();
    expect(h.onError).toHaveBeenCalledTimes(1);
    expect(h.store.connection).toBe('reconnecting');
    h.live().filter((t) => t.ms === 1000).at(-1)!.fn();
    const c = FakeES.all[1];
    c.emit('snapshot', { ...snapshot, house: house(18), pending: [], recent: [cmd('confirmed')] });
    expect(h.store.connection).toBe('open');
    expect(h.store.pending.p1.status).toBe('confirmed');
  });
});
