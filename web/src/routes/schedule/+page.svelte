<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { roomName } from '#lib/setup.js';
  import { fade, fly, slide, type TransitionConfig } from 'svelte/transition';
  import { beforeNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { DAYS, type Day, type HolidayPrograms, type Pending, type ProgramKind } from '#lib/api/types.js';
  import { run, retry } from '#lib/actions.js';
  import { api, ApiError } from '#lib/api/client.js';
  import { holdReload } from '#lib/busy.js';
  import { capsOf, programRooms, roomRange } from '#lib/capabilities.js';
  import ChoiceSheet from '#lib/components/ChoiceSheet.svelte';
  import ProgramTemps from '#lib/components/room/ProgramTemps.svelte';
  import Sheet from '#lib/components/Sheet.svelte';
  import DayAgenda from '#lib/components/DayAgenda.svelte';
  import DayEditor from '#lib/components/DayEditor.svelte';
  import DayStrip from '#lib/components/DayStrip.svelte';
  import PeriodSheet from '#lib/components/PeriodSheet.svelte';
  import { addPeriod, daysWith, dropPeriod, firstFree, restorePeriod, samePeriod, setPeriod, validPeriod } from '#lib/components/periodEdit.js';
  import Icon from '#lib/components/Icon.svelte';
  import Notice from '#lib/components/Notice.svelte';
  import PendingTag from '#lib/components/PendingTag.svelte';
  import Segmented from '#lib/components/Segmented.svelte';
  import WeekCalendar from '#lib/components/WeekCalendar.svelte';
  import { fmtTemp } from '#lib/format.js';
  import { desktop } from '#lib/media.svelte.js';
  import { dur, easeOut, rise, T } from '#lib/motion.js';
  import { holidayFromUsual, roomKind, stateLine, storedWeek } from '#lib/holidays.js';
  import { errorText, m, pendingError } from '#lib/i18n/index.js';
  import {
    baseOf,
    changedDays,
    copyDay,
    fmtNow,
    fromMin,
    fromWeekProgram,
    lockedDays,
    roomStep,
    shiftDay,
    toWeekProgram,
    validateDay,
    type Base,
    type Seg,
    type Week
  } from '#lib/program.js';
  import { follow } from '#lib/schedule-sync.js';
  import { announcer } from '#lib/stores/announcer.svelte.js';
  import { holidays } from '#lib/stores/holidays.svelte.js';
  import { house } from '#lib/stores/house.svelte.js';
  import { toasts, TTL } from '#lib/stores/toasts.svelte.js';
  import { parisMinuteOfDay, parisParts } from '#lib/time.js';

  interface SentEntry {
    roomId: string;
    pendingId: string;
    week: Week;
  }

  let roomId = $state<string | null>(null);
  let draft = $state<Week | null>(null);
  let baseline = $state<Week | null>(null);
  let alsoRooms = $state<string[]>([]);
  let now = $state(Date.now());
  // The week being sent for the current room, shown read-only until the radiator answers.
  let lock = $state<{ roomId: string; pendingId: string; week: Week; timedOut?: boolean } | null>(null);
  // One line per room of the last send.
  let sentList = $state<SentEntry[]>([]);
  // True while the sends of one Envoyer are in flight: no second send, no edits that would be lost.
  let sending = $state(false);
  // Per radiator, the programme the editor started from (sent as `base`): the backend refuses to
  // overwrite a programme changed elsewhere meanwhile (owner addition, 2026-10-14).
  let base = $state<Base>({});
  // Days changed elsewhere that also hold unsent edits; non-empty shows the notice.
  let conflict = $state<Day[]>([]);
  // After a 409 mid-send: the rooms not written yet (the first of them refused); null otherwise.
  let unsentRooms = $state<string[] | null>(null);

  // The day in the editor (today first): beside the week on desktop, under the day strip on a phone.
  let selected = $state<Day>(parisParts(Date.now()).weekday);
  // The days a copy just changed: their bars pulse once.
  let pulse = $state<{ days: Day[]; n: number } | null>(null);
  let showChanges = $state(false);
  // « Comment modifier ? »: the gestures and keys, under the header.
  let howOpen = $state(false);
  let alsoOpen = $state(false);
  let alsoTrigger = $state<HTMLButtonElement>();
  // The agenda's blocks grow in once per visit, the first time it is drawn (never on a later re-render).
  let calIntro = true;
  const introOnce = () => {
    const first = calIntro;
    calIntro = false;
    return first;
  };

  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(t);
  });

  // Plan 12: only rooms with a radiator whose programme Kelvin can edit.
  let rooms = $derived(programRooms(house.rooms, (id) => house.roomRadiators(id)));
  const programRadiators = (id: string) => house.roomRadiators(id).filter((r) => capsOf(r).program);
  // A room is offline when every radiator of its programme reports itself unreachable.
  const isOffline = (id: string) => {
    const rs = programRadiators(id);
    return rs.length > 0 && rs.every((r) => r.reachable === false);
  };

  // `?room=` (the room panel's « Modifier les horaires ») and `?day=` (a day to open on arrival).
  const asDay = (v: string | null): Day | null => (v && (DAYS as readonly string[]).includes(v) ? (v as Day) : null);
  let roomParam = $derived(page.url.searchParams.get('room'));
  let dayParam = $derived(asDay(page.url.searchParams.get('day')));

  $effect(() => {
    if (roomId || !rooms.length) return;
    const wanted = rooms.find((r) => r.id === roomParam);
    roomId = (wanted ?? rooms.find((r) => !isOffline(r.id)) ?? rooms[0]).id;
  });
  // A later `?room=` (a link followed while the page is open) picks that room once.
  let appliedRoom: string | null = null;
  $effect(() => {
    const r = roomParam;
    const known = rooms.some((x) => x.id === r);
    untrack(() => {
      if (!r || !known || r === appliedRoom) return;
      appliedRoom = r;
      if (roomId && r !== roomId) pickRoom(r);
    });
  });
  $effect(() => {
    const d = dayParam;
    untrack(() => {
      if (d) selected = d;
    });
  });

  let radiators = $derived(roomId ? programRadiators(roomId) : []);
  let source = $derived(radiators[0]?.program ?? {});
  let offline = $derived(!!roomId && isOffline(roomId));
  // Days no radiator of the room may have edited (QW8): shown read-only, never in the payload.
  let dayLocks = $derived(lockedDays(radiators));
  // The times the room's radiators keep (30 min on Sauter): the editor makes no other.
  let slotStep = $derived(roomStep(radiators));
  let lockedList = $derived(Object.keys(dayLocks) as Day[]);
  let mismatch = $derived(radiators.some((r) => JSON.stringify(r.program) !== JSON.stringify(radiators[0]?.program)));
  let dirty = $derived(!!draft && !!baseline && changedDays(baseline, draft).length > 0);

  // School holidays (a zone is set in Réglages): each room has two programmes, « Habituel » and « Vacances ». The
  // radiators hold the one in force, edited exactly as before; Kelvin keeps the other, edited here and saved with
  // « Enregistrer » (no locked days, no `base`, no « Aussi pour… »: nothing goes to a radiator). The snapshot says
  // which one each radiator runs; the kept programmes come from `/api/holidays/programs`, asked again whenever the
  // server says something changed (a programme saved elsewhere, a holiday beginning or ending).
  let hp = $state<HolidayPrograms | null>(null);
  let hpSeq = 0;
  function loadHp() {
    const n = ++hpSeq;
    api.holidayPrograms().then(
      (v) => {
        if (n === hpSeq) hp = v;
      },
      () => {}
    );
  }
  let holOn = $derived(holidays.enabled);
  $effect(() => {
    const v = holidays.view;
    untrack(() => {
      if (v?.enabled) loadHp();
      else hp = null;
    });
  });
  let radiatorIds = $derived(radiators.map((r) => r.id));
  let kind = $derived(roomKind(holidays.view, radiatorIds));
  // The tab shown: the programme in force until the user picks the other one.
  let tab = $state<ProgramKind | null>(null);
  let shownTab = $derived<ProgramKind>(holOn ? (tab ?? kind.on) : kind.on);
  /** The tab shows the programme Kelvin keeps, not the radiators'. */
  let stored = $derived(holOn && shownTab !== kind.on);
  let storedSource = $derived(stored && hp && roomId ? storedWeek(hp.rooms[roomId], radiatorIds, shownTab) : null);
  let sDraft = $state<Week | null>(null);
  // null with a draft: a holiday programme being created, not saved yet.
  let sBaseline = $state<Week | null>(null);
  let saving = $state(false);
  let sChanges = $derived(sDraft && sBaseline ? changedDays(sBaseline, sDraft) : []);
  let sDirty = $derived(stored && !!sDraft && (sBaseline === null || sChanges.length > 0));
  let sInvalid = $derived(sDraft ? DAYS.some((d) => validateDay(sDraft![d]) !== null) : true);
  $effect(() => {
    const src = storedSource;
    const on = stored;
    untrack(() => {
      if (!on) {
        sDraft = null;
        sBaseline = null;
      } else if (!sDirty && JSON.stringify(src) !== JSON.stringify(sBaseline)) {
        sDraft = src;
        sBaseline = src;
      }
    });
  });
  /** The kept holiday programme does not exist yet: the tab invites to create it. */
  let storedEmpty = $derived(stored && !!hp && shownTab === 'holiday' && !sDraft);
  let removing = $state(false);
  let removeTrigger = $state<HTMLElement | null>(null);
  let removeCancel = $state<HTMLButtonElement>();

  // Load the radiator's programme into the editor whenever it changes upstream. With unsent edits,
  // untouched days follow and a change on an edited day becomes a conflict (`follow`).
  $effect(() => {
    const fresh = fromWeekProgram(source);
    const freshBase = baseOf(radiators);
    if (lock && lock.roomId === roomId) return;
    untrack(() => {
      if (!dirty) {
        // Compare by value: assigning a new-but-equal object would re-trigger this effect forever.
        if (JSON.stringify(fresh) !== JSON.stringify(baseline)) {
          draft = fresh;
          baseline = fresh;
        }
        if (JSON.stringify(freshBase) !== JSON.stringify(base)) base = freshBase;
        if (conflict.length) conflict = [];
        unsentRooms = null;
        return;
      }
      const r = follow({ draft: draft!, baseline: baseline!, base }, fresh, freshBase);
      if (JSON.stringify(r.next) !== JSON.stringify({ draft, baseline, base })) {
        draft = r.next.draft;
        baseline = r.next.baseline;
        base = r.next.base;
      }
      if (r.conflict.length && JSON.stringify(r.conflict) !== JSON.stringify(conflict)) conflict = r.conflict;
    });
  });

  // React to the answer of the send that locks the editor.
  $effect(() => {
    if (!lock) return;
    const l = lock;
    const p = house.pending[l.pendingId];
    if (p && (p.status === 'sending' || p.status === 'pending')) return;
    if (p?.status !== 'failed' && l.roomId === roomId && !l.timedOut) {
      // Confirmed: keep showing the sent week until the radiator reports it (or 10 s pass).
      if (JSON.stringify(fromWeekProgram(source)) !== JSON.stringify(l.week)) {
        const t = setTimeout(() => {
          if (lock?.pendingId === l.pendingId) lock.timedOut = true;
        }, 10_000);
        return () => clearTimeout(t);
      }
    }
    lock = null;
    if (l.roomId !== roomId) return;
    if (p?.status === 'failed' && p.error_code === 'program_differs') {
      // The radiators kept other times: show what they hold now (the message names what changed).
      draft = fromWeekProgram(source);
      baseline = draft;
      base = baseOf(radiators);
    } else if (p?.status === 'failed') draft = l.week; // unsent edits, still dirty against the baseline
    else {
      draft = l.week;
      baseline = l.week;
    }
  });

  let locked = $derived(!!lock && lock.roomId === roomId);
  let busy = $derived(locked || sending);
  // What the agenda and the editor draw: the radiators' week, or the one Kelvin keeps.
  let vLocks = $derived(stored ? {} : dayLocks);
  let vBusy = $derived(stored ? saving : busy);
  // A kept programme is Kelvin's own: an offline room's can still be edited.
  let vOffline = $derived(offline && !stored);
  // Edits nobody sent yet; the week being confirmed for this room is not one of them.
  let unsent = $derived(dirty && !(locked && JSON.stringify(draft) === JSON.stringify(lock!.week)));

  // Unsent edits are page-local: leaving the page (tab bar, link, reload) would drop them silently.
  // Moving between the week and a day (`?day=`) stays on the page and keeps them.
  beforeNavigate((nav) => {
    if (!unsent && !sDirty) return;
    if (nav.from && nav.to && nav.from.url.pathname === nav.to.url.pathname) return;
    if (nav.willUnload) nav.cancel(); // the browser asks with its own dialog
    else if (!confirm(m.program.discard)) nav.cancel();
  });
  // A new version of Kelvin never reloads the page over them either (`#lib/appUpdate.js`).
  $effect(() => {
    if (unsent || sDirty) return holdReload();
  });
  let shown = $derived(locked ? lock!.week : draft);
  let changes = $derived(draft && baseline ? changedDays(baseline, draft) : []);
  let vWeek = $derived(stored ? sDraft : shown);
  let vChanges = $derived(stored ? sChanges : changes);
  let invalid = $derived(draft ? DAYS.some((d) => validateDay(draft![d]) !== null) : true);
  let today = $derived(parisParts(now).weekday);
  let nowMinute = $derived(parisMinuteOfDay(now));
  // « Aussi pour… »: the other rooms that can take this week now (offline rooms cannot).
  let alsoOptions = $derived(rooms.filter((r) => r.id !== roomId && !isOffline(r.id)));
  // The rooms chosen there that can still take it: one gone offline since is dropped from the send.
  let alsoTargets = $derived(alsoRooms.filter((id) => alsoOptions.some((r) => r.id === id)));
  // aria-disabled, never disabled: Envoyer keeps focus through the send.
  // A conflict offers its own two choices (Recharger, Remplacer quand même).
  let canSend = $derived(
    !busy && (changes.length > 0 || alsoTargets.length > 0) && !invalid && house.online && !conflict.length && !offline
  );
  let roomTitle = (id: string) => {
    const r = house.room(id);
    return r ? roomName(r) : id;
  };
  let room = $derived(roomId ? house.room(roomId) : undefined);
  // « Modifier les températures »: Confort and Éco in a compact sheet, when a radiator of the room takes them.
  let tempsEditable = $derived(!!roomId && (!!roomRange(house.roomRadiators(roomId), 'comfort') || !!roomRange(house.roomRadiators(roomId), 'eco')));
  let tempsOpen = $state(false);
  let tempsTrigger = $state<HTMLElement | null>(null);
  function openTemps(el: HTMLElement) {
    tempsTrigger = el;
    tempsOpen = true;
  }
  let roomOptions = $derived(
    rooms.map((r) => ({ value: r.id, label: roomName(r), hint: isOffline(r.id) ? m.program.offline : undefined }))
  );
  // A phone reads the week as a strip of days over the selected day's agenda; an offline room keeps the week picture.
  let phoneAgenda = $derived(!desktop.matches && !vOffline);
  let tabOptions = $derived(
    (['usual', 'holiday'] as const).map((k) => ({ value: k, label: m.holidays.tab[k], hint: k === kind.on ? m.holidays.inForce : undefined }))
  );
  // The line under the day in the editor: « Salon », « Salon · Vacances » once the room has two programmes.
  let editorRoom = $derived(roomId ? (holOn ? m.holidays.roomOf(roomTitle(roomId), m.holidays.tab[shownTab]) : roomTitle(roomId)) : '');
  // The sticky send bar: there is something to send, or a send is on its way.
  let bar = $derived(changes.length > 0 || alsoTargets.length > 0 || busy);
  // The request out (« Envoi en cours… »), then the radiators' answer awaited, said as such: a
  // bounded wait (Kelvin reads the radiators once before any verdict), never a frozen « Envoi ».
  let waitingFor = $derived(
    lock && lock.roomId === roomId ? (house.pending[lock.pendingId]?.radiator_ids.length ?? 0) : 0
  );
  let barText = $derived(
    sending
      ? m.program.sending
      : locked
        ? m.program.waiting(waitingFor)
        : busy
      ? m.program.sending
      : unsentRooms
        ? m.program.sendStopped
        : changes.length
          ? m.program.draftDays(changes.length)
          : m.program.noDaysChanged
  );
  // A retry would overwrite later edits of the room being edited, so it is only offered while the draft is the sent week.
  let statuses = $derived(
    sentList
      .map((e) => ({ e, pending: house.pending[e.pendingId] as Pending | undefined }))
      .filter((x) => x.pending)
      .map((x) => ({
        ...x,
        stale:
          x.pending!.status === 'failed' && x.e.roomId === roomId && !!draft && JSON.stringify(draft) !== JSON.stringify(x.e.week)
      }))
  );

  const fmtSegs = (segs: { start: number; end: number }[]) =>
    segs.length ? segs.map((s) => `${fromMin(s.start)}–${fromMin(s.end)}`).join(', ') : m.program.noSlots;

  function pickRoom(id: string) {
    if (id === roomId) return;
    if ((unsent || sDirty) && !confirm(m.program.discard)) return;
    tab = null;
    sDraft = null;
    sBaseline = null;
    roomId = id;
    // The new room's week at once (what the loading effect would set a moment later), so the agenda and the
    // editor stay in place and their blocks travel to the new times. A week being confirmed for that room is
    // shown from its lock, as before.
    const rs = programRadiators(id);
    const held = !!lock && lock.roomId === id;
    draft = held ? null : fromWeekProgram(rs[0]?.program ?? {});
    baseline = draft;
    base = held ? {} : baseOf(rs);
    conflict = [];
    unsentRooms = null;
    alsoRooms = [];
    pulse = null;
  }
  function openDay(d: Day) {
    selected = d;
  }
  function step(delta: number) {
    selected = shiftDay(selected, delta);
  }
  // A swipe on the phone agenda: the day before or after, stopping at Monday and Sunday like the strip's arrows.
  function swipeDay(delta: -1 | 1) {
    const i = DAYS.indexOf(selected) + delta;
    if (i >= 0 && i < DAYS.length) selected = DAYS[i];
  }
  // A drag in the agenda edits that day and brings it into the editor.
  function dragDay(d: Day, segs: Seg[]) {
    selected = d;
    setDay(d, segs);
  }
  function setDay(d: Day, segs: Week[Day]) {
    if (stored) {
      if (sDraft && !saving) sDraft = { ...sDraft, [d]: segs };
      return;
    }
    if (!draft || busy || dayLocks[d]) return;
    draft = { ...draft, [d]: segs };
  }
  function applyCopy(days: Day[]) {
    if (stored) {
      const to = days.filter((d) => d !== selected);
      if (!sDraft || saving || !to.length) return;
      sDraft = copyDay(sDraft, selected, to);
      pulse = { days: to, n: (pulse?.n ?? 0) + 1 };
      announcer.say(m.holidays.copied(to.length));
      return;
    }
    if (!draft || busy || dayLocks[selected]) return;
    const to = days.filter((d) => d !== selected && !dayLocks[d]);
    if (!to.length) return;
    draft = copyDay(draft, selected, to, dayLocks);
    pulse = { days: to, n: (pulse?.n ?? 0) + 1 };
    announcer.say(m.program.copied(to.length));
  }
  /** `only`: after a 409, « Remplacer quand même » sends the rooms not written yet, once each. */
  async function send(force = false, only: string[] | null = null) {
    if (!draft || !roomId || !(canSend || (force && !busy && house.online && !invalid && !offline))) return;
    const week = draft;
    const ids = only ?? [roomId, ...alsoTargets];
    const results: (Pending | null)[] = [];
    let stopped = false;
    sending = true;
    try {
      for (const [i, id] of ids.entries()) {
        const b = id === roomId ? base : baseOf(programRadiators(id));
        // Locked days are kept as each radiator reports them, in this room and every other
        // (final review C1): a send never empties a day it does not mean to change.
        const opts = { base: b, ...(lockedList.length ? { keep: lockedList } : {}), ...(force ? { force: true } : {}) };
        results.push(
          await run(() => api.roomProgram(id, toWeekProgram(week, lockedList), opts), {
            onError: (e) => {
              if (!(e instanceof ApiError) || e.code !== 'program_changed_elsewhere') return false;
              const days = ((e.params?.days as Day[] | undefined) ?? []).filter((d) => DAYS.includes(d));
              conflict = days.length ? days : changes;
              unsentRooms = ids.slice(i);
              stopped = true;
              return true;
            }
          })
        );
        // A change made elsewhere stops the whole send: nothing more is written (final review I2).
        if (stopped) break;
      }
    } finally {
      sending = false;
    }
    const sentNow = ids.flatMap((id, i) => {
      const p = results[i];
      return p ? [{ roomId: id, pendingId: p.id, week }] : [];
    });
    sentList = only ? [...sentList.filter((e) => !ids.includes(e.roomId)), ...sentNow] : sentNow;
    // Any failure keeps the edits as they are; the toast or the notice already explains.
    if (stopped || results.some((p) => p === null)) return;
    alsoRooms = [];
    conflict = [];
    unsentRooms = null;
    showChanges = false;
    const mine = sentList.find((e) => e.roomId === roomId);
    if (mine) lock = { roomId, pendingId: mine.pendingId, week };
  }
  function reload() {
    const fresh = fromWeekProgram(source);
    draft = fresh;
    baseline = fresh;
    base = baseOf(radiators);
    conflict = [];
    unsentRooms = null;
  }
  const replace = () => !busy && house.online && send(true, unsentRooms);

  /** « Habituel | Vacances »: unsent or unsaved edits of the tab being left are dropped only when the user agrees. */
  function pickTab(t: ProgramKind) {
    if (t === shownTab) return;
    if ((unsent || sDirty) && !confirm(m.program.discard)) return;
    if (unsent) reload();
    // The kept programme at once when it is known (the effect above would set it a moment later): the agenda
    // stays in place and its blocks travel.
    const kept = t !== kind.on && holOn && hp && roomId ? storedWeek(hp.rooms[roomId], radiatorIds, t) : null;
    sDraft = kept;
    sBaseline = kept;
    pulse = null;
    tab = t;
  }
  /** A first holiday programme, from the usual one: weekdays like Saturday. Nothing is saved yet. */
  function createFromUsual() {
    if (!stored || sDraft) return;
    sDraft = holidayFromUsual(fromWeekProgram(source), dayLocks, slotStep);
    announcer.say(m.holidays.created);
  }
  const undoStored = () => !saving && (sDraft = sBaseline);
  async function saveStored() {
    if (!roomId || !sDraft || saving || !sDirty || sInvalid) return;
    const [id, which, week] = [roomId, shownTab, sDraft];
    saving = true;
    try {
      const res = await api.putHolidayProgram(id, which, toWeekProgram(week));
      if (hp) hp = { ...hp, rooms: { ...hp.rooms, [id]: res.radiators } };
      if (roomId === id) {
        sDraft = week;
        sBaseline = week;
      }
      toasts.push(() => m.holidays.saved[which], 'info');
    } catch (e) {
      toasts.push(() => errorText(e));
      // A holiday began or ended meanwhile: this tab is now the radiators' programme. Show what is true.
      if (e instanceof ApiError && e.code === 'holiday_program_in_force') {
        sDraft = null;
        sBaseline = null;
        tab = null;
        loadHp();
      }
    } finally {
      saving = false;
    }
  }
  function askRemove(el: HTMLElement) {
    removeTrigger = el;
    removing = true;
    void tick().then(() => removeCancel?.focus()); // the safe choice takes focus
  }
  async function removeHoliday() {
    removing = false;
    if (!roomId || saving) return;
    const id = roomId;
    saving = true;
    try {
      const res = await api.deleteHolidayProgram(id);
      if (hp) hp = { ...hp, rooms: { ...hp.rooms, [id]: res.radiators } };
      if (roomId === id) {
        sDraft = null;
        sBaseline = null;
        tab = null;
      }
      toasts.push(() => m.holidays.removed, 'info');
    } catch (e) {
      toasts.push(() => errorText(e));
    } finally {
      saving = false;
    }
  }
  // The phone's period sheet: one Confort period across the days that hold it (`periodEdit`). Every change goes
  // into the draft at once (Annuler in the send bar undoes them all); nothing is sent before « Envoyer ».
  // `days`: where the period applies (edits reach them); `added`: days the sheet gave it to; `own`: a day that held
  // it and was unticked goes back to the times it held when the sheet opened (`orig`; ticked again, it takes the
  // period's times), so « Lundi seul » after an adjustment still changes Monday alone. `initial`: the days holding it
  // when the sheet opened (« Les 5 jours » ticks them again).
  let period = $state<{
    day: Day; seg: Seg; orig: Seg; days: Day[]; initial: Day[]; added: Day[]; own: Partial<Record<Day, Seg>>;
  } | null>(null);
  let periodOpen = $state(false);
  let periodTrigger = $state<HTMLElement | null>(null);
  let periodMsg = $state('');
  let addEl = $state<HTMLButtonElement>();
  // What the agenda and the sheet may change now: the draft unless a send is on its way, the kept week unless saving.
  let editable = $derived(stored ? !!sDraft && !saving : !!draft && !busy && !vOffline);
  let periodIndex = $derived(period && vWeek ? vWeek[period.day].findIndex((s) => samePeriod(s, period!.seg)) : -1);
  function putWeek(next: Week) {
    if (stored) {
      if (sDraft && !saving) sDraft = next;
    } else if (draft && !busy) draft = next;
  }
  function openPeriod(i: number, el: HTMLElement) {
    const seg = vWeek?.[selected][i];
    if (!seg || !editable) return;
    const days = daysWith(vWeek!, seg, vLocks);
    period = { day: selected, seg, orig: { ...seg }, days, initial: days, added: [], own: {} };
    periodMsg = '';
    periodTrigger = el;
    periodOpen = true;
  }
  function setPeriodTimes(to: Seg) {
    if (!period || !vWeek || !editable) return;
    const next = setPeriod(vWeek, period.days, period.seg, to, slotStep);
    if (!next) {
      periodMsg = m.program.dayError.overlap;
      return;
    }
    putWeek(next);
    period.seg = to;
    periodMsg = '';
  }
  function togglePeriodDay(d: Day): boolean {
    if (!period || !vWeek || !editable || d === period.day || vLocks[d]) return false;
    if (period.days.includes(d)) {
      // A day the sheet gave the period to loses it; a day that had it keeps its own copy, untouched.
      if (period.added.includes(d)) {
        putWeek(dropPeriod(vWeek, [d], period.seg));
        period.added = period.added.filter((x) => x !== d);
      } else {
        // Back to the times it held when the sheet opened (they fit: only this period changed on that day).
        const back = restorePeriod(vWeek, d, period.seg, period.orig);
        if (back) putWeek(back);
        period.own[d] = back ? period.orig : period.seg;
      }
      period.days = period.days.filter((x) => x !== d);
    } else {
      const mine = period.own[d];
      // A time the radiator holds off the step stays on its own day: another day takes only times on the step.
      if (!validPeriod(period.seg, slotStep)) {
        periodMsg = m.program.offStep(slotStep);
        return false;
      }
      const next = mine ? setPeriod(vWeek, [d], mine, period.seg, slotStep) : addPeriod(vWeek, d, period.seg);
      if (!next) {
        periodMsg = m.program.noRoomOn(m.days[d]);
        return false;
      }
      putWeek(next);
      if (mine) delete period.own[d];
      else period.added = [...period.added, d];
      period.days = DAYS.filter((x) => x === d || period!.days.includes(x));
    }
    periodMsg = '';
    return true;
  }
  function deletePeriod() {
    if (!period || !vWeek || !editable) return;
    const before = vWeek;
    const n = period.days.length;
    const next = dropPeriod(before, period.days, period.seg);
    putWeek(next);
    // The period's button is gone: focus lands on « Ajouter une plage ».
    periodTrigger = addEl ?? null;
    periodOpen = false;
    toasts.push(() => m.program.removed(n), 'info', TTL.info, {
      label: () => m.program.restore,
      // Only while nothing else changed the week since (compared by value: the draft is a state proxy): a later edit
      // is never overwritten.
      run: () => {
        if (editable && JSON.stringify(stored ? sDraft : draft) === JSON.stringify(next)) putWeek(before);
      }
    });
  }
  // Closing the sheet keeps every change in the draft: said once, so « OK » never reads as a send.
  function closePeriod() {
    periodOpen = false;
    const n = stored ? sChanges.length : changes.length;
    if (n) announcer.say(stored ? m.holidays.copyNote : m.program.draftKept(n));
  }
  function addOnSelected() {
    if (!vWeek || !editable || vLocks[selected]) return;
    const seg = firstFree(vWeek[selected], slotStep);
    if (seg) putWeek({ ...vWeek, [selected]: [...vWeek[selected], seg].sort((a, b) => a.start - b.start) });
  }
  // A send starting, another room or day, the other programme: the sheet has nothing left to edit.
  $effect(() => {
    if (periodOpen && (!editable || !period || period.day !== selected || periodIndex < 0)) periodOpen = false;
  });

  async function retryEntry(id: string) {
    const entry = sentList.find((e) => e.pendingId === id);
    const np = await retry(id);
    if (np && entry) {
      entry.pendingId = np.id;
      if (entry.roomId === roomId && !lock) lock = { roomId: entry.roomId, pendingId: np.id, week: entry.week };
    }
  }

  // Skeleton → page: the skeleton steps out of the flow where it stood before the page's frame and fades out over the
  // page fading in (150 ms, opacity only; nothing under reduced motion), so nothing moves.
  let skelEl = $state<HTMLElement>();
  let skelBox: { offsetTop: number; offsetLeft: number; offsetWidth: number } | null = null;
  $effect.pre(() => {
    if (!house.loaded || !skelEl) return;
    const { offsetTop, offsetLeft, offsetWidth } = skelEl;
    skelBox = { offsetTop, offsetLeft, offsetWidth };
  });
  function handOff(node: HTMLElement): TransitionConfig {
    const { offsetTop, offsetLeft, offsetWidth } = skelBox ?? node;
    Object.assign(node.style, { position: 'absolute', top: `${offsetTop}px`, left: `${offsetLeft}px`, width: `${offsetWidth}px`, margin: '0', pointerEvents: 'none' });
    return { duration: dur(T.exit), css: (t) => `opacity: ${t}` };
  }
  function fadeIn(_n: Element): TransitionConfig {
    return { duration: dur(T.exit), css: (t) => `opacity: ${t}` };
  }
</script>

<svelte:head><title>{m.page.title(m.nav.schedule)}</title></svelte:head>

{#snippet temps(compact: boolean)}
  <div class="temps" class:compact>
    <span class="k"><i class="sw c" aria-hidden="true"></i><span class="kw">{m.level.comfort}</span> <b class="num">{fmtTemp(room?.comfort)}</b></span>
    <span class="k"><i class="sw e" aria-hidden="true"></i><span class="kw">{m.level.eco}</span> <b class="num">{fmtTemp(room?.eco)}</b></span>
    {#if offline}
      <span class="muted small">{m.program.lastKnown}</span>
    {:else if !compact && roomId}
      <!-- A compact sheet over Programme (owner, 2026-10-29): Confort and Éco only, the week and its unsent edits stay. -->
      {#if tempsEditable}<button type="button" class="link" aria-haspopup="dialog" onclick={(e) => openTemps(e.currentTarget)}>{m.program.editTemps}<Icon
          name="chevron" size={14} /></button>{/if}
    {/if}
  </div>
{/snippet}

<!-- Phone: Confort and Éco are one tap from their sheet; the whole line is the button. -->
{#snippet phoneTemps()}
  {#if tempsEditable && !offline}
    <button type="button" class="temps-btn" aria-haspopup="dialog" onclick={(e) => openTemps(e.currentTarget)}>
      <span class="k"><i class="sw c" aria-hidden="true"></i><span class="kw">{m.level.comfort}</span> <b class="num">{fmtTemp(room?.comfort)}</b></span>
      <span class="k"><i class="sw e" aria-hidden="true"></i><span class="kw">{m.level.eco}</span> <b class="num">{fmtTemp(room?.eco)}</b></span>
      <span class="visually-hidden">{m.program.editTemps}</span>
      <span class="chev" aria-hidden="true"><Icon name="chevron" size={16} /></span>
    </button>
  {:else}
    {@render temps(true)}
  {/if}
{/snippet}

{#snippet editor()}
  <DayEditor day={selected} segs={vWeek![selected]} {today} {nowMinute} {slotStep} room={editorRoom}
    edited={vChanges.includes(selected)} pending={vBusy} locked={vLocks[selected] ?? null} locks={vLocks}
    onchange={(segs) => setDay(selected, segs)} onprev={() => step(-1)} onnext={() => step(1)} oncopy={applyCopy}
    copyNote={stored ? m.holidays.copyNote : undefined} />
{/snippet}

<!-- Phone: the week as a strip of days, the selected day read top to bottom; a period opens its sheet. -->
{#snippet phoneWeek()}
  <div class="phone-week">
    <DayStrip week={vWeek!} {today} {now} {selected} changed={vChanges} locks={vLocks} pending={vBusy} onselect={openDay} />
    <DayAgenda day={selected} segs={vWeek![selected]} base={(stored ? sBaseline : baseline)?.[selected] ?? null} {today} {nowMinute}
      comfort={fmtTemp(room?.comfort)} eco={fmtTemp(room?.eco)} edited={vChanges.includes(selected)} pending={vBusy || !editable}
      locked={vLocks[selected] ?? null} locks={vLocks} onopen={openPeriod} onadd={addOnSelected} oncopy={applyCopy}
      copyNote={stored ? m.holidays.copyNote : undefined} bind:addEl onswipe={swipeDay} />
  </div>
{/snippet}

{#snippet removeLink()}
  {#if holOn && shownTab === 'holiday' && kind.hasHoliday && !sDirty && !unsent}
    <button type="button" class="remove" aria-haspopup="dialog" aria-disabled={saving || busy}
      onclick={(e) => !saving && !busy && askRemove(e.currentTarget)}>{m.holidays.remove}</button>
  {/if}
{/snippet}

<!-- The programme Kelvin keeps: the same bar, « Enregistrer » in place of « Envoyer » (nothing goes to a radiator). -->
{#snippet saveArea()}
  {#if sDirty || saving}<div class="dock">
    <div class="sendbar" in:fly|global={{ y: 10, duration: dur(T.enter), easing: easeOut }} out:fade|global={{ duration: dur(T.exit) }}>
      <div class="bar-main">
        <div class="bar-text">
          <span class="count" class:muted={saving}>{saving ? m.holidays.saving : sBaseline ? m.program.daysChanged(sChanges.length) : m.holidays.notSaved}</span>
        </div>
        <div class="bar-actions">
          <button type="button" class="btn btn-sm undo" aria-disabled={saving} onclick={undoStored}>{m.program.undo}</button>
          <button type="button" class="btn btn-sm btn-primary" aria-disabled={saving || sInvalid} onclick={saveStored}>{m.holidays.save}</button>
        </div>
      </div>
      {#if !saving}<p class="why">{sBaseline ? m.holidays.copyNote : m.holidays.created}</p>{/if}
    </div>
  </div>{/if}
{/snippet}

{#snippet sendArea()}
  {#if stored}{@render saveArea()}{:else}{@render radiatorSendArea()}{/if}
  {@render removeLink()}
{/snippet}

{#snippet radiatorSendArea()}
  {@render statusList()}
  <!-- The conflict notice and the send bar travel together: sticky above the tab bar on a phone. -->
  {#if conflict.length || bar}<div class="dock">
  {#if conflict.length}
    <Notice tone="bad" title={m.program.changedElsewhere} role="alert">
      {m.program.changedElsewhereDays(conflict.map((d) => m.days[d]).join(', '))}
      <span class="row">
        <button type="button" class="btn btn-sm" onclick={reload}>{m.program.reload}</button>
        <button type="button" class="btn btn-sm btn-danger" aria-disabled={busy || !house.online} onclick={replace}>{m.program.replaceAnyway}</button>
      </span>
    </Notice>
  {/if}
  <!-- Unsent edits keep Annuler and Envoyer in reach, above the tab bar on a phone. -->
  {#if bar}
    <div class="sendbar" in:fly|global={{ y: 10, duration: dur(T.enter), easing: easeOut }} out:fade|global={{ duration: dur(T.exit) }}>
      <div class="bar-main">
        <div class="bar-text">
          <span class="count" class:muted={busy}>{barText}</span>
          {#if alsoOptions.length && !busy}
            <button type="button" class="also hit" bind:this={alsoTrigger} aria-haspopup="dialog" onclick={() => (alsoOpen = true)}>
              {alsoTargets.length ? m.program.alsoForRooms(alsoTargets.map(roomTitle).join(', ')) : m.program.alsoFor}</button>
          {/if}
        </div>
        <div class="bar-actions">
          <button type="button" class="btn btn-sm undo" aria-disabled={busy || !changes.length}
            onclick={() => !busy && changes.length && (draft = baseline)}>{m.program.undo}</button>
          <button type="button" class="btn btn-sm btn-primary" aria-disabled={!canSend}
            aria-describedby={offline ? 'kv-offline-send' : undefined} onclick={() => send()}>{m.program.send}</button>
        </div>
      </div>
      {#if offline}<p class="why" id="kv-offline-send">{m.program.offlineSend}</p>{/if}
      {#if desktop.matches && !busy}
        <p class="note foot-note">{m.program.copyNote}
          {#if changes.length}
            <button type="button" class="see" aria-expanded={showChanges} aria-controls="kv-changes" onclick={() => (showChanges = !showChanges)}>{m.program.seeChanges}</button>
          {/if}
        </p>
        {#if showChanges && changes.length}
          <ul class="changes" id="kv-changes" transition:slide|global={{ duration: dur(T.enter), easing: easeOut }}>
            {#each changes as d (d)}
              <li><strong>{m.days[d]}</strong>{m.common.colon}{fmtSegs(draft![d])} <span class="muted">{m.program.changeBefore(fmtSegs(baseline![d]))}</span></li>
            {/each}
          </ul>
        {/if}
      {/if}
    </div>
  {/if}
  </div>{/if}
{/snippet}

{#snippet statusList()}
  {#if statuses.length}
    <ul class="status">
      {#each statuses as { e, pending, stale } (e.roomId)}
        <li>
          <span>{roomTitle(e.roomId)}</span>
          {#if stale}
            <span class="stale"><Icon name="alert" size={14} /> {pendingError(pending!)} {m.program.staleHint}
              <button type="button" class="btn btn-icon" aria-label={m.common.dismiss} onclick={() => house.dismiss(e.pendingId)}><Icon name="x" size={16} /></button></span>
          {:else}
            <PendingTag {pending} waiting={m.program.waiting(pending!.radiator_ids.length)} onretry={retryEntry} ondismiss={(id) => house.dismiss(id)} />
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

<header class="head">
    <div class="titles">
      <h1 class="t-page">{m.nav.schedule}</h1>
      {#if desktop.matches}<p class="lede">{m.program.ecoRest}</p>{/if}
    </div>
    {#if house.loaded && rooms.length && shown && !offline}
      <button type="button" class="how" class:round={!desktop.matches} aria-expanded={howOpen} aria-controls="kv-howto"
        aria-label={desktop.matches ? undefined : m.program.howTo} onclick={() => (howOpen = !howOpen)}>
        <Icon name="help" size={desktop.matches ? 16 : 18} />{#if desktop.matches}<span>{m.program.howTo}</span>{/if}
      </button>
    {/if}
  </header>
  {#if howOpen && house.loaded && !offline}
    <div class="howto" id="kv-howto" transition:slide|global={{ duration: dur(T.enter), easing: easeOut }}>
      {#if !desktop.matches}<p><b>{m.program.ecoRest}</b></p>{/if}
      <p>{desktop.matches ? m.program.howToBody : m.program.howToPhone}</p>
    </div>
  {/if}
{#if !house.loaded}
  <!-- The page's shape until the house is known: the room chips, the temperatures and plan, the agenda, the editor.
       It hands over to the page by a 150 ms cross-fade, out of the flow where it stood (nothing moves). -->
  <div class="sk" aria-hidden="true" out:handOff bind:this={skelEl}>
    <div class="sk-row">{#each [64, 92, 120] as w (w)}<div class="skeleton" style:height="32px" style:width="{w}px"></div>{/each}{#if desktop.matches}<div
          class="skeleton" style:height="32px" style:width="min(30%, 420px)" style:margin-left="27px"></div>{/if}</div>
    {#if !desktop.matches}<div class="skeleton" style:height="20px" style:width="min(100%, 240px)"></div>{/if}
    <div class="skeleton" style:height="18px" style:width="min(100%, 220px)"></div>
    <div class="grid" class:solo={!desktop.matches}>
      <div class="skeleton cal-sk"></div>
      {#if desktop.matches}<div class="sk-side"><div class="skeleton" style:height="400px"></div><div class="skeleton" style:height="90px"></div></div>{/if}
    </div>
  </div>
{:else if !rooms.length}
  <p class="muted" in:fadeIn>{m.program.noRooms}</p>
{:else}
  <div class="loaded" in:fadeIn>
  <div class="rooms-row">
    <div class="rooms">
      {#if roomId}<Segmented variant="chips" hideHints={!desktop.matches} options={roomOptions} value={roomId} label={m.program.roomPicker}
          onchange={pickRoom} />{/if}
    </div>
    {#if desktop.matches && shown && radiators.length}<span class="divider" aria-hidden="true"></span>{@render temps(false)}{/if}
  </div>

  {#if roomId && !radiators.length}
    <p class="muted">{m.program.noRadiator}</p>
  {:else if shown}
    {#if !desktop.matches}{@render phoneTemps()}{/if}
    {#if holOn}
      <!-- Two programmes a room: the one the radiators hold (« en cours ») and the one Kelvin keeps for the other season. -->
      <div class="hol">
        <Segmented options={tabOptions} value={shownTab} label={m.holidays.tabs} onchange={pickTab} />
        <p class="hol-line">{stateLine(holidays.view!, kind)}</p>
      </div>
    {/if}
    {#if stored && !vWeek}
      {#if storedEmpty}
        <section class="hol-empty" aria-labelledby="hol-empty-title">
          <span class="glyph" aria-hidden="true"><Icon name="school" size={22} /></span>
          <div>
            <h2 id="hol-empty-title">{m.holidays.emptyTitle(roomTitle(roomId!))}</h2>
            <p>{m.holidays.emptyBody}</p>
          </div>
          <button type="button" class="btn btn-primary" onclick={createFromUsual}>{m.holidays.create}</button>
        </section>
      {:else}
        <!-- The kept programme is on its way (the first answer of `/api/holidays/programs`). -->
        <div class="skeleton cal-sk" aria-hidden="true"></div>
      {/if}
    {:else if vWeek}
    {#if stored}
      <p class="plan">{m.holidays.kept[shownTab]}</p>
    {:else if !offline}
      <p class="plan">{room && room.mode !== 'program' && room.mode ? m.program.notRunning(m.mode[room.mode]) : fmtNow(source, now)}</p>
    {/if}
    {#if vOffline}
      <div class="notice-wrap">
        <Notice title={m.program.offlineTitle(roomTitle(roomId!))} icon="plug-off">{m.program.offlineBody}</Notice>
      </div>
    {/if}
    {#if mismatch && !stored}
      <p class="warn"><Icon name="alert" size={14} /> {m.program.mismatch}</p>
    {/if}

    {#if phoneAgenda}
      {@render phoneWeek()}
    {:else}
      <div class="grid" class:solo={vOffline || !desktop.matches}>
        <div class="calw" class:compact={!desktop.matches} data-week>
          <WeekCalendar week={vWeek} {today} {nowMinute} {slotStep} selected={desktop.matches && !vOffline ? selected : null} changed={vChanges}
            locks={vLocks} {pulse} pending={vBusy} interactive={!vOffline} compact={!desktop.matches} onselect={openDay} intro={introOnce()}
            onedit={desktop.matches && !vOffline ? dragDay : undefined} base={vOffline ? null : stored ? sBaseline : baseline} />
        </div>
        {#if desktop.matches && !vOffline}
          <aside class="side" in:rise>
            {@render editor()}
            {@render sendArea()}
          </aside>
        {/if}
      </div>
    {/if}
    {#if !desktop.matches || vOffline}<div class="foot">{@render sendArea()}</div>{/if}
    {/if}
  {/if}
  </div>
{/if}

{#if house.loaded && roomId}
  <Sheet title={m.program.tempsTitle(roomTitle(roomId))} open={tempsOpen} trigger={tempsTrigger} onclose={() => (tempsOpen = false)} width={420}>
    <div class="temps-sheet"><ProgramTemps roomId={roomId} paused={!house.online || offline} /></div>
  </Sheet>
{/if}

{#if house.loaded && period && vWeek}
  <PeriodSheet open={periodOpen} day={period.day} index={Math.max(0, periodIndex)} seg={period.seg} days={period.days} initial={period.initial}
    week={vWeek} locks={vLocks} {slotStep} pending={!editable} message={periodMsg} note={stored ? m.holidays.copyNote : m.program.draftNote}
    trigger={periodTrigger} onset={setPeriodTimes} ontoggle={togglePeriodDay} ondelete={deletePeriod} onclose={closePeriod} />
{/if}

{#if house.loaded && roomId && holOn}
  <Sheet open={removing} title={m.holidays.removeTitle(roomTitle(roomId))} width={400} trigger={removeTrigger} onclose={() => (removing = false)} noClose>
    <p class="remove-body">{kind.on === 'holiday' ? m.holidays.removeBodyRunning : m.holidays.removeBody}</p>
    {#snippet footer()}
      <div class="sheet-actions">
        <button type="button" class="btn" bind:this={removeCancel} onclick={() => (removing = false)}>{m.common.cancel}</button>
        <button type="button" class="btn btn-danger" onclick={removeHoliday}>{m.holidays.remove}</button>
      </div>
    {/snippet}
  </Sheet>
{/if}

<!-- Outside the week/day branches: the day view's send bar opens it too. -->
{#if house.loaded && rooms.length}
  <ChoiceSheet title={m.program.alsoSend} open={alsoOpen} trigger={alsoTrigger} onclose={() => (alsoOpen = false)}>
    <div class="chips">
      {#each alsoOptions as r (r.id)}
        <label class="rchip hit"><input class="visually-hidden" type="checkbox" value={r.id} bind:group={alsoRooms} />{roomName(r)}<span
            aria-hidden="true" class="tick"><Icon name="check" size={14} /></span></label>
      {/each}
    </div>
    <p class="note">{m.program.alsoNote}</p>
  </ChoiceSheet>
{/if}

<style>
  .head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    margin: 6px 0 0;
  }
  .titles {
    min-width: 0;
  }
  .lede {
    margin: 4px 0 0;
    font-size: var(--fs-body);
    color: var(--mu);
  }
  .how {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--mu);
    font: inherit;
    font-size: 13.5px;
    cursor: pointer;
    touch-action: manipulation;
  }
  .how span {
    color: var(--tx);
    text-decoration: underline dotted;
    text-underline-offset: 4px;
  }
  .how.round {
    position: relative;
    justify-content: center;
    width: 36px;
    min-height: 36px;
    border-radius: 50%;
    background: var(--s2);
    color: var(--tx);
  }
  .how.round::before {
    content: '';
    position: absolute;
    inset: -4px;
  }
  @media (hover: hover) {
    .how:hover span {
      color: var(--tx);
    }
  }
  .howto {
    max-width: 65ch;
    margin: 10px 0 0;
    padding: 12px 14px;
    border-radius: var(--r-group);
    background: var(--sheen) var(--s1);
    box-shadow: var(--card-edge);
    font-size: 13px;
    color: var(--mu);
  }
  .howto p {
    margin: 0;
  }
  .howto p + p {
    margin-top: 6px;
  }
  .howto b {
    color: var(--tx);
    font-weight: 600;
  }
  .sk {
    display: grid;
    gap: 12px;
    margin-top: 16px;
  }
  .sk-row {
    display: flex;
    gap: 8px;
  }
  .cal-sk {
    height: 670px;
    border-radius: var(--r-widget);
  }
  .sk-side {
    display: grid;
    gap: 12px;
    align-content: start;
  }
  @media (max-width: 1023px) {
    .cal-sk {
      height: 346px;
    }
  }
  /* Room chips, then (desktop) a hairline and the temperatures. The chips scroll inside themselves when they
     are wider than the page; their width never widens it. */
  .rooms-row {
    display: flex;
    align-items: center;
    gap: 18px;
    margin: 16px 0 8px;
    min-width: 0;
  }
  .rooms {
    min-width: 0;
    max-width: 100%;
    overflow-x: auto;
    padding: 2px;
    scrollbar-width: none;
  }
  @media (max-width: 1023px) {
    .rooms-row {
      margin: 12px calc(-1 * var(--gutter)) 10px;
    }
    .rooms {
      padding: 2px var(--gutter);
    }
  }
  .divider {
    flex: none;
    width: 1px;
    height: 24px;
    background: var(--line);
  }
  .temps {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 18px;
    margin: 0 0 4px;
    font-size: 14px;
    min-width: 0;
  }
  .rooms-row .temps {
    margin: 0;
  }
  .temps.compact {
    margin: 8px 0 0;
    font-size: 13.5px;
  }
  .k {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }
  .k b {
    font-weight: 600;
  }
  /* Below 360 px the swatch says which is which: the words leave the screen (they stay in the button's name), so Confort,
     Éco and the chevron hold one line. */
  @media (max-width: 359px) {
    .kw {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
  /* The same swatches as the agenda: comfort is the block, eco the empty well. */
  .sw {
    width: 10px;
    height: 10px;
    border-radius: 3px;
  }
  .sw.c {
    background: var(--heat);
  }
  .sw.e {
    background: var(--in);
    box-shadow: inset 0 0 0 1px var(--field);
  }
  /* Phone: the temperatures as one row-button (s1, 44 px), the chevron saying it opens. */
  .temps-btn {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 18px;
    width: 100%;
    min-height: 44px;
    margin: 0 0 8px;
    padding: 6px 12px 6px 14px;
    border: 0;
    border-radius: var(--r-group);
    background: var(--sheen) var(--s1);
    box-shadow: var(--card-edge);
    color: var(--tx);
    font: inherit;
    font-size: 14px;
    text-align: left;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color var(--t-state) ease,
      transform var(--t-press) ease;
  }
  .temps-btn:active {
    transform: scale(0.98);
  }
  @media (hover: hover) {
    .temps-btn:hover {
      background: var(--s2);
    }
  }
  .temps-btn .chev {
    display: grid;
    margin-left: auto;
    color: var(--mu);
  }
  @media (prefers-reduced-motion: reduce) {
    .temps-btn:active {
      transform: none;
    }
  }
  .phone-week {
    display: grid;
    gap: 16px;
    min-width: 0;
  }
  .small {
    font-size: 12px;
  }
  .temps-sheet {
    padding-bottom: 8px;
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    min-height: 44px;
    font-size: 14px;
    color: var(--mu);
    text-decoration: none;
    white-space: nowrap;
  }
  @media (hover: hover) {
    .link:hover {
      color: var(--tx);
    }
  }
  /* « Habituel | Vacances » and the calendar's word: one row on desktop, stacked on a phone. */
  .hol {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    margin: 4px 0 12px;
    min-width: 0;
  }
  .hol-line {
    flex: 1 1 280px;
    min-width: 0;
    margin: 0;
    font-size: 13px;
    color: var(--mu);
  }
  /* No holiday programme yet: an invitation (Énergie's « Reliez votre compteur Linky » shape). */
  .hol-empty {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 14px 18px;
    max-width: 720px;
    padding: 18px;
    background: var(--sheen) var(--s1);
    box-shadow: var(--card-edge);
    border-radius: var(--r-widget);
  }
  .hol-empty .glyph {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    border-radius: 50%;
    background: var(--s2);
  }
  .hol-empty h2 {
    margin: 0 0 4px;
    font-size: 17px;
    font-weight: 600;
  }
  .hol-empty p {
    margin: 0;
    font-size: 14px;
    color: var(--mu);
  }
  .hol-empty .btn {
    grid-column: 1 / -1;
    justify-self: start;
  }
  /* A quiet way out under the editor: muted, dotted, bad only on hover. */
  .remove {
    justify-self: start;
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--mu);
    font: inherit;
    font-size: 13px;
    text-decoration: underline dotted;
    text-underline-offset: 4px;
    cursor: pointer;
    touch-action: manipulation;
  }
  .remove[aria-disabled='true'] {
    opacity: 0.4;
    cursor: default;
  }
  @media (hover: hover) {
    .remove:not([aria-disabled='true']):hover {
      color: var(--bad);
    }
  }
  .remove-body {
    margin: 0;
  }
  .sheet-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
  }
  .plan {
    margin: 0 0 14px;
    font-size: 13px;
    color: var(--fa);
  }
  .notice-wrap {
    max-width: 65ch;
    margin: 0 0 14px;
  }
  .grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    align-items: start;
  }
  @media (min-width: 1024px) {
    .grid.solo {
      max-width: 960px;
    }
    .grid:not(.solo) {
      grid-template-columns: minmax(0, 1fr) clamp(340px, 32%, 410px);
    }
  }
  .calw {
    padding: 10px 14px;
    background: var(--sheen) var(--s1);
    box-shadow: var(--card-edge);
    border-radius: var(--r-widget);
    min-width: 0;
  }
  /* The « 24 » sits astride the agenda's last line: the card keeps room for its lower half. */
  .calw.compact {
    padding: 8px 8px 12px;
    border-radius: var(--r-tile);
  }
  .side {
    position: sticky;
    top: 16px;
    display: grid;
    gap: 12px;
    min-width: 0;
  }



  /* Under the week the send area's pieces belong to main itself, so the dock can stay sticky over the whole
     page (a sticky element never leaves its parent). */
  .foot {
    display: contents;
  }
  .foot > :global(*) {
    margin-top: 12px;
  }
  /* The phone's docked bar keeps 16 px from « Copier vers… » above it. */
  .foot > .dock {
    margin-top: 16px;
  }


  .warn {
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: 65ch;
    margin: 0 0 10px;
    font-size: 13px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
  }
  .status {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: 13px;
  }
  .status li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-height: 32px;
  }
  .stale {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--bad);
  }
  /* The SendBar (Tableau): an s2 card (16 px, hairline) holding the count and « Aussi pour… », Annuler and
     Envoyer; sticky above the tab bar on a phone, under the editor on desktop. */
  .dock {
    position: sticky;
    bottom: calc(var(--tabbar-h) + 14px + env(safe-area-inset-bottom));
    z-index: 10;
    display: grid;
    gap: 10px;
  }
  /* Sticky over the page: the tint is mixed onto bg so nothing shows through. */
  .dock :global(.notice.bad) {
    background: color-mix(in srgb, var(--bad) 12%, var(--bg));
  }
  .side .dock {
    position: static;
  }
  .sendbar {
    padding: 12px 14px;
    background: var(--s2);
    border-radius: var(--r-group);
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .bar-main {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 8px;
  }
  .bar-text {
    display: grid;
    justify-items: start;
    min-width: 0;
    line-height: 1.3;
  }
  .count {
    font-size: 14px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  /* « Aussi pour… »: 28 px of text, a 44 px hit area (`.hit`, 8 px over and under, inside the bar's padding). */
  .also {
    --ctl-h: 28px;
  }
  .also,
  .see {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--mu);
    font: inherit;
    font-size: 13px;
    text-align: left;
    text-decoration: underline dotted;
    text-underline-offset: 4px;
    cursor: pointer;
    touch-action: manipulation;
  }
  .see {
    min-height: 0;
    color: var(--mu);
    font-size: inherit;
  }
  @media (hover: hover) {
    .also:hover,
    .see:hover {
      color: var(--tx);
    }
  }
  .bar-actions {
    display: flex;
    gap: 8px;
    margin-left: auto;
  }
  .undo {
    background: var(--s3);
  }
  .why {
    margin: 6px 0 0;
    font-size: 12px;
    color: var(--mu);
  }
  .foot-note {
    margin: 8px 0 0;
    font-size: 12.5px;
    color: var(--mu);
  }
  .changes {
    margin: 6px 0 2px;
    padding-left: 18px;
    font-size: 13px;
  }
  /* Room choices in « Aussi pour… »: 40 px pills, ink with ✓ once picked; the native box is visually hidden,
     its focus shows on the pill. */
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }
  .rchip {
    --ctl-h: 40px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    padding: 0 14px;
    border-radius: 12px;
    background: var(--s2);
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    user-select: none;
    touch-action: manipulation;
    transition:
      background-color var(--t-state) ease,
      color var(--t-state) ease;
  }
  .tick {
    display: none;
  }
  .rchip:has(:checked) {
    background: var(--tx);
    color: var(--bg);
  }
  .rchip:has(:checked) .tick {
    display: inline-grid;
  }
  .rchip:has(:focus-visible) {
    outline: 2px solid var(--tx);
    outline-offset: 2px;
  }
  .note {
    margin: 0;
  }
  @media (min-width: 1024px) {
    .dock {
      bottom: 16px;
    }
  }
</style>
