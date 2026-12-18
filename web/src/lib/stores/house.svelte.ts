import type {
  Capabilities,
  Expected,
  HouseView,
  Layout,
  Override,
  Pending,
  Radiator,
  Room,
  SetupView,
  Snapshot,
  Status
} from '#lib/api/types.js';
import { capsOf } from '#lib/capabilities.js';
import { LOST, m, pendingError, pendingLabel, UNKNOWN } from '#lib/i18n/index.js';
import { announcer } from './announcer.svelte';
import { toasts } from './toasts.svelte';

type Scheduler = (fn: () => void, ms: number) => unknown;
const ACTIVE = new Set(['sending', 'pending']);
const CONFIRMED_LINGER_MS = 1500;

/** True when `next` re-sends what `failed` tried: same radiators (or more) and every value it set. */
function covers(next: Pending, failed: Pending): boolean {
  if (next.created_at < failed.created_at) return false;
  const ids = new Set(next.radiator_ids);
  if (!failed.radiator_ids.every((i) => ids.has(i))) return false;
  const exp = Object.entries(failed.expected ?? {});
  // Nothing observable to compare (programme, toggles…): only the same command retires it.
  if (!exp.length) return !Object.keys(next.expected ?? {}).length && next.label === failed.label;
  return exp.every(([rid, e]) => Object.keys(e).every((k) => next.expected?.[rid]?.[k as keyof Expected] !== undefined));
}

export class HouseStore {
  rooms = $state<Room[]>([]);
  radiators = $state<Record<string, Radiator>>({});
  pending = $state<Record<string, Pending>>({});
  overrides = $state<Override[]>([]);
  status = $state<Status>({ connected: false, last_ok_at: null, last_error: null });
  #connection = $state<'connecting' | 'open' | 'reconnecting'>('connecting');
  /** When the stream was lost (epoch ms): the banner waits 60 s before saying so, and turns bad after 3 min. */
  lostAt = $state<number | null>(null);
  /** When Kelvin last sent anything (epoch ms): the banner's « données de 21:14 ». */
  dataAt = $state<number | null>(null);
  /** The clock of `lostAt` / `dataAt` (tests inject one). */
  clock: () => number = () => Date.now();

  get connection(): 'connecting' | 'open' | 'reconnecting' {
    return this.#connection;
  }
  set connection(c: 'connecting' | 'open' | 'reconnecting') {
    // The first loss starts the clock; a reset in between (visibility, online: 'connecting') keeps it,
    // so the banner neither flickers nor drops back to its quiet minute. Only an open stream clears it.
    if (c === 'reconnecting' && this.lostAt == null) this.lostAt = this.clock();
    if (c === 'open') this.lostAt = null;
    this.#connection = c;
  }

  /** Something arrived from Kelvin (a snapshot or any event). */
  heard(): void {
    this.dataAt = this.clock();
  }
  loaded = $state(false);
  /** The last house-wide command (Tout éteindre, Tout remettre en programme), shown by every HouseActions. */
  houseCommandId = $state<string | null>(null);
  /** The device tree (rooms, radiators' devices, bridges) and the sync status, once loaded. */
  setup = $state<SetupView | null>(null);
  /** Called once when a pending settles (confirmed, failed or unconfirmed): the undo offer of setup writes. */
  onSettle: ((p: Pending) => void) | null = null;
  schedule: Scheduler;
  /** Commands sent from this browser: their progress is announced to screen readers. */
  private watched = new Set<string>();

  constructor(schedule: Scheduler = (fn, ms) => setTimeout(fn, ms)) {
    this.schedule = schedule;
  }

  /** Drop everything the browser holds about the home (logout, session lost). */
  reset(): void {
    this.rooms = [];
    this.radiators = {};
    this.pending = {};
    this.overrides = [];
    this.status = { connected: false, last_ok_at: null, last_error: null };
    this.connection = 'connecting';
    this.lostAt = null;
    this.dataAt = null;
    this.loaded = false;
    this.houseCommandId = null;
    this.setup = null;
    this.watched.clear();
  }

  /** True when commands can be sent and their answer will arrive: the stream is up, or a loaded
   * house is only refreshing it (a phone back from the background), whose snapshot answers any
   * command sent meanwhile. False while reconnecting after a failure (the banner says so). */
  get online(): boolean {
    return this.connection === 'open' || (this.connection === 'connecting' && this.loaded);
  }

  /** The live server connection and the last device reading are two things (TABLET §4): `live` says the stream is
   * open (what is on screen is what Kelvin knows now), `verifying` that a loaded house is waiting for its fresh
   * snapshot (back from sleep: the last reading shows until it answers; a wall display may hold writes then), and
   * `readingAt` when Cozytouch last answered (epoch ms), whatever the stream did since. */
  get live(): boolean {
    return this.connection === 'open';
  }
  get verifying(): boolean {
    return this.loaded && this.connection !== 'open';
  }
  get readingAt(): number | null {
    return this.status.last_ok_at != null ? this.status.last_ok_at * 1000 : null;
  }

  /** Announce the progress of a command sent from here (Envoi…, Confirmé, the failure). */
  watch(id: string): void {
    this.watched.add(id);
    // The stream may have told us before the POST answered: announce what is already known.
    const known = this.pending[id];
    if (known) this.announce(undefined, known);
  }

  private announce(prev: Pending | undefined, next: Pending): void {
    if (!this.watched.has(next.id)) return;
    const was = prev ? (ACTIVE.has(prev.status) ? 'active' : prev.status) : null;
    const now = ACTIVE.has(next.status) ? 'active' : next.status;
    if (was === now) return;
    if (now === 'active') announcer.say(m.pending.announceSending(pendingLabel(next)));
    else if (now === 'confirmed' && next.offline?.length) {
      // Confirmed for the reachable radiators only: a toast (a live region) says how many did not get it.
      const k = next.offline.length;
      toasts.push(() => m.pending.partial(pendingLabel(next), next.radiator_ids.length - k, k), 'info');
    } else if (now === 'confirmed') announcer.say(m.pending.announceConfirmed(pendingLabel(next)));
    else if (now === 'failed') announcer.say(`${pendingLabel(next)} — ${pendingError(next)}`, true);
    else if (now === 'unconfirmed') announcer.say(m.pending.announceUnconfirmed(pendingLabel(next)));
    if (now !== 'active') this.watched.delete(next.id);
  }

  applySnapshot(s: Snapshot): void {
    const local = Object.values(this.pending);
    this.applyHouseView(s.house);
    const recent = new Map((s.recent ?? []).map((p) => [p.id, p]));
    const next: Record<string, Pending> = {};
    const unknown: Pending[] = [];
    for (const p of local) {
      if (p.status === 'failed' || p.status === 'unconfirmed' || (p.status === 'confirmed' && p.offline?.length)) {
        // The server may have learnt more since (an unconfirmed write seen applied): prefer that.
        const r = recent.get(p.id);
        if (r && r.status !== p.status) {
          next[p.id] = r;
          if (r.status === 'confirmed') this.lingerThenDrop(r.id);
        } else next[p.id] = p;
      }
      else if (!ACTIVE.has(p.status) || s.pending.some((q) => q.id === p.id)) continue;
      else if (recent.has(p.id)) {
        // The server knows how it ended: use that, not a guess.
        const r = recent.get(p.id)!;
        if (r.status === 'failed' || r.status === 'unconfirmed') next[p.id] = r;
        else if (r.status === 'confirmed') {
          next[p.id] = r;
          this.lingerThenDrop(r.id);
        }
      } else if (!Object.keys(p.expected ?? {}).length) {
        // No state to check it against (programme, toggles…): never report it as done.
        next[p.id] = { ...p, status: 'failed', error: null, error_code: UNKNOWN, error_params: {} };
        unknown.push(p);
      } else if (!this.matchesState(p)) {
        next[p.id] = { ...p, status: 'failed', error: null, error_code: LOST, error_params: {} };
      }
    }
    for (const p of s.pending) next[p.id] = p;
    for (const p of s.pending) if (ACTIVE.has(p.status)) this.retireCovered(next, p);
    const before = this.pending;
    for (const p of Object.values(next)) this.announce(before[p.id], p);
    this.pending = next;
    this.overrides = s.overrides;
    this.status = s.status;
    this.loaded = true;
    // A snapshot only ever arrives over an open stream.
    this.connection = 'open';
    for (const p of unknown) toasts.push(() => m.pending.unknownToast(pendingLabel(p)));
  }

  /** True when every expected value of the pending is already what the radiators report (never for none). */
  private matchesState(p: Pending): boolean {
    const entries = Object.entries(p.expected ?? {});
    return (
      entries.length > 0 &&
      entries.every(([id, exp]) => {
        const r = this.radiators[id];
        if (!r) return false;
        const same = (k: keyof Expected, actual: unknown) => exp[k] === undefined || exp[k] === actual;
        return (
          (['mode', 'target', 'comfort', 'eco_delta'] as const).every((k) => same(k, r[k])) &&
          same('level', r.heating_level) &&
          same('dryer', r.dryer ?? null)
        );
      })
    );
  }

  /** A newer command re-sending what a failed one tried makes that failure history: drop it. A newer
   * command reaching some radiators a partly confirmed one could not reach takes them out of it (and
   * drops it once none is left), so those rooms stop saying the setting did not reach them. */
  private retireCovered(map: Record<string, Pending>, p: Pending): void {
    const ids = new Set(p.radiator_ids);
    for (const f of Object.values(map)) {
      if (f.id === p.id) continue;
      if (f.status === 'failed' && covers(p, f)) delete map[f.id];
      else if (f.status === 'confirmed' && f.offline?.some((i) => ids.has(i)) && p.created_at >= f.created_at) {
        const offline = f.offline.filter((i) => !ids.has(i));
        if (!offline.length) delete map[f.id];
        else map[f.id] = { ...f, offline, radiator_ids: f.radiator_ids.filter((i) => !ids.has(i)) };
      }
    }
  }

  /** A confirmed command leaves after a moment. One confirmed with offline radiators stays, narrowed to
   * them, until dismissed: their rooms keep saying the setting did not reach them. */
  private lingerThenDrop(id: string): void {
    this.schedule(() => {
      const p = this.pending[id];
      if (p?.status !== 'confirmed') return;
      if (p.offline?.length) this.pending[id] = { ...p, radiator_ids: [...p.offline], expected: {} };
      else delete this.pending[id];
    }, CONFIRMED_LINGER_MS);
  }

  private applyHouseView(h: HouseView): void {
    this.rooms = h.rooms;
    this.radiators = Object.fromEntries(h.radiators.map((r) => [r.id, r]));
  }

  applyHouse(d: HouseView): void {
    for (const r of d.radiators) this.radiators[r.id] = r;
    if (d.rooms.length) {
      const byId = new Map(d.rooms.map((r) => [r.id, r]));
      this.rooms = this.rooms.map((r) => byId.get(r.id) ?? r);
    }
  }

  applyPending(p: Pending): void {
    if (p.status === 'superseded') {
      delete this.pending[p.id];
      return;
    }
    const prev = this.pending[p.id];
    if (prev && !ACTIVE.has(prev.status) && ACTIVE.has(p.status)) return;
    this.announce(prev, p);
    this.pending[p.id] = p;
    if (!ACTIVE.has(p.status) && (!prev || ACTIVE.has(prev.status))) this.onSettle?.(p);
    if (!prev && ACTIVE.has(p.status)) this.retireCovered(this.pending, p);
    if (p.status === 'confirmed') this.lingerThenDrop(p.id);
  }

  dismiss(id: string): void {
    delete this.pending[id];
  }

  applyOverrides(list: Override[]): void {
    this.overrides = list;
  }

  applyStatus(s: Status): void {
    this.status = s;
  }

  room(id: string): Room | undefined {
    return this.rooms.find((r) => r.id === id);
  }

  roomRadiators(id: string): Radiator[] {
    const room = this.room(id);
    return room ? room.radiator_ids.map((i) => this.radiators[i]).filter(Boolean) : [];
  }

  /** The most recent pending (active, confirmed or failed) touching any of these radiators. */
  pendingFor(radiatorIds: string[]): Pending | undefined {
    const ids = new Set(radiatorIds);
    return Object.values(this.pending)
      .filter((p) => p.radiator_ids.some((i) => ids.has(i)))
      .sort((a, b) => b.created_at - a.created_at)[0];
  }

  get houseCommand(): Pending | undefined {
    return this.houseCommandId ? this.pending[this.houseCommandId] : undefined;
  }

  expectedFor(radiatorId: string): Expected {
    const out: Expected = {};
    Object.values(this.pending)
      .filter((p) => ACTIVE.has(p.status) && p.expected?.[radiatorId])
      .sort((a, b) => a.created_at - b.created_at)
      .forEach((p) => Object.assign(out, p.expected[radiatorId]));
    return out;
  }

  /** Expected values shared by every radiator of the room (a key differing between radiators is dropped). */
  roomExpected(roomId: string): Expected {
    const per = this.roomRadiators(roomId).map((r) => ({ e: this.expectedFor(r.id), c: capsOf(r) }));
    const takes = {
      mode: (c: Capabilities) => c.modes.length > 0,
      target: (c: Capabilities) => c.manual !== null,
      comfort: (c: Capabilities) => c.comfort !== null,
      eco_delta: (c: Capabilities) => c.eco !== null
    };
    const out: Expected = {};
    for (const key of ['mode', 'target', 'comfort', 'eco_delta'] as const) {
      const values = per.filter((x) => takes[key](x.c)).map((x) => x.e[key]);
      if (values.length && values.every((v) => v !== undefined && v === values[0])) Object.assign(out, { [key]: values[0] });
    }
    return out;
  }

  /** Rooms, radiators and the device tree after a placement, label or sync change. */
  applyLayout(l: Layout): void {
    this.applyHouseView(l.house);
    this.setup = l.setup;
  }

  applySetup(v: SetupView): void {
    this.setup = v;
  }

  /** The most recent pending of a room (setup writes carry room_id). */
  pendingForRoom(roomId: string): Pending | undefined {
    return Object.values(this.pending)
      .filter((p) => p.room_id === roomId)
      .sort((a, b) => b.created_at - a.created_at)[0];
  }

  /** An override follows its radiators (a boost keeps them when they move); a boost without
   *  radiators falls back to its room. */
  overrideFor(roomId: string): Override | undefined {
    const ids = new Set(this.room(roomId)?.radiator_ids ?? []);
    const hits = this.overrides.filter((o) => o.radiator_ids.some((i) => ids.has(i)));
    return (
      hits.find((o) => o.kind === 'boost') ??
      hits[0] ??
      this.overrides.find((o) => o.kind === 'boost' && o.room_id === roomId && !o.radiator_ids.length)
    );
  }

  /** The room to show first: the first one needing attention (open window, command in flight, override), else the first
   *  that answers (an offline room has nothing to show but its notice). */
  get defaultRoomId(): string | null {
    const active = Object.values(this.pending).filter((p) => ACTIVE.has(p.status));
    const needs = (r: Room) =>
      r.window_open ||
      !!this.overrideFor(r.id) ||
      active.some((p) => p.radiator_ids.some((i) => r.radiator_ids.includes(i)));
    const answers = (r: Room) => !this.roomRadiators(r.id).every((x) => x.reachable === false) || !r.radiator_ids.length;
    return (this.rooms.find((r) => needs(r) && answers(r)) ?? this.rooms.find(answers) ?? this.rooms[0])?.id ?? null;
  }

  get away(): Override | undefined {
    return this.overrides.find((o) => o.kind === 'away');
  }

  /** QW5: the room draws power now (a radiator that answers has a working rate above 0; an offline one's last rate is stale). */
  roomHeating(roomId: string): boolean {
    return this.roomRadiators(roomId).some((x) => x.reachable !== false && (x.working_rate ?? 0) > 0);
  }

  /** Rooms whose every radiator is unreachable (switched off at the mains, out of range). */
  get offlineCount(): number {
    return this.rooms.filter((r) => {
      const rads = this.roomRadiators(r.id);
      return rads.length > 0 && rads.every((x) => x.reachable === false);
    }).length;
  }

  get heatingCount(): number {
    return this.rooms.filter((r) => this.roomHeating(r.id)).length;
  }
}

export const house = new HouseStore();
