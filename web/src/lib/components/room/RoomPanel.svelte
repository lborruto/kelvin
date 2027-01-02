<!-- A room in the room sheet (Tableau §4 « Room sheet »; round 2: mockups-v2 screen 1). One focal object, one sentence,
     one mode control, one primary button; everything else folded.
     Phone (`sheet`): the name and the status sentence (« Programme · Éco jusqu’à 06:15 », dashed until confirmed) with ×;
     the notices (offline, read-only, window); the Dial: the target as the big figure (what the dial sets), the room's
     reading a dot on the arc and said in words by the name (« Salon · 20,8 °C dans la pièce »), the
     part still to gain in heat while the room heats, −/+ under the arc's ends; ONE line of consequence (« Confort à 21,0 °C dès
     06:15 » during Éco, « Pas de consigne à l’arrêt »…); the mode switch (Arrêt |
     Programme | Manuel); the one primary button « Chauffer maintenant… » (it unfolds its choice: temperature,
     duration, consequence, Lancer; a boost running turns it into its card with the time left and Arrêter); then
     « Programme, températures, radiateurs » folds the day's chart and programme bar, the programme temperatures, the
     radiators, this month's figures and the links (Énergie de la pièce, Pièces et appareils).
     Desktop (`modal`): the same head across the top; left the notices, the dial, the sentence, the modes and the
     primary button (sticky); right, open, the details in the same order.
     States: Arrêt (no target: the room's reading is the one figure, muted, « Dans la pièce » above it, no knob), window open (the bad notice, the
     kept setpoint muted, no −/+), an absence or a restore (the target, no −/+), offline (calm notice, a plug, the last
     known mode, the ghost day, the radiators and the chart unfolded), read-only (the reading, chips, facts; no
     control at all). -->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { fade } from 'svelte/transition';
  import { retry, run } from '#lib/actions.js';
  import { api } from '#lib/api/client.js';
  import { activityKey, dutyHouse, dutyKey as cacheDutyKey, historyKey, roomEnergyKey, rollingWindow } from '#lib/cacheKeys.js';
  import { boostEndMs } from '#lib/away.js';
  import { capsOf, isReadOnly, roomControls, roomRange } from '#lib/capabilities.js';
  import { fmtDayShort, fmtEurExact, fmtKwhExact, fmtPct, fmtTemp, fmtTempShort, fmtTime, fmtW } from '#lib/format.js';
  import { levelLabel, m, modeLabel } from '#lib/i18n/index.js';
  import { segsText, todaySegs } from '#lib/dashboard.js';
  import { dur, reducedMotion, rise, T } from '#lib/motion.js';
  import { ENERGY_ANCHORS, ROUTES } from '#lib/paths.js';
  import { comfortBands, fmtDuration, isComfortAt } from '#lib/program.js';
  import { provenance } from '#lib/provenance.js';
  import { agg } from '#lib/room.js';
  import { livePower } from '#lib/roomfacts.js';
  import { nextComfortAt, primaryLabel, primarySetpoint, sendPrimary } from '#lib/setpoint.js';
  import { SendDraft } from '#lib/sendDraft.svelte.js';
  import { Settle } from '#lib/settle.svelte.js';
  import { radiatorTitle, roomName, whenText as atText } from '#lib/setup.js';
  import { reportedKey, requestKey, roomReading, roomStatus, sharedProgram, whenParts } from '#lib/status.js';
  import type { DraftPhase } from '#lib/send.js';
  import { auth } from '#lib/stores/auth.svelte.js';
  import { detail as tech } from '#lib/stores/detail.svelte.js';
  import { history } from '#lib/stores/history.svelte.js';
  import { devicePrefs } from '#lib/stores/devicePrefs.svelte.js';
  import { house } from '#lib/stores/house.svelte.js';
  import { roomActivity, roomEnergy, roomsDuty } from '#lib/stores/roomdata.svelte.js';
  import { addParisDays, parisMidnight, parisMinuteOfDay, parisParts } from '#lib/time.js';
  import { parisTodayIso } from '#lib/format.js';
  import { weather } from '#lib/stores/weather.svelte.js';
  import { ATTRIBUTION_URL } from '#lib/weather.js';
  import DayBar from '../DayBar.svelte';
  import Dial from '../Dial.svelte';
  import GroupedList from '../GroupedList.svelte';
  import Fig from '../Fig.svelte';
  import Icon from '../Icon.svelte';
  import ListRow from '../ListRow.svelte';
  import Notice from '../Notice.svelte';
  import PendingEdge from '../PendingEdge.svelte';
  import PendingTag from '../PendingTag.svelte';
  import RadiatorPanel from '../RadiatorPanel.svelte';
  import RoomFigures from '../RoomFigures.svelte';
  import Segmented from '../Segmented.svelte';
  import SupportChip from '../SupportChip.svelte';
  import ThermalStrip from '../ThermalStrip.svelte';
  import ProgramTemps from './ProgramTemps.svelte';
  import RoomModes from './RoomModes.svelte';

  interface Props {
    roomId: string;
    /** `modal`: the desktop two-column sheet; `sheet`: the phone bottom sheet. */
    layout?: 'modal' | 'sheet';
    /** Open the Chauffe temporaire form at once (the tableau's « Lancer… » tile). */
    boostFirst?: boolean;
    onclose?: () => void;
  }
  let { roomId, layout = 'modal', boostFirst = false, onclose }: Props = $props();
  const uid = $props.id();
  let phone = $derived(layout === 'sheet');

  const RANGES = { day: { days: 1, step: 900 }, week: { days: 7, step: 3600 }, month: { days: 30, step: 21600 } };
  type RangeKey = keyof typeof RANGES;
  let rangeOptions = $derived((Object.keys(RANGES) as RangeKey[]).map((k) => ({ value: k, label: m.range[k] })));
  const HOURS = [1, 2, 4, 8];

  let range = $state<RangeKey>('day');
  let boostTemp = $state(21);
  let boostHours = $state(2);
  let boostOpen = $state(untrack(() => boostFirst));
  let more = $state(untrack(() => boostFirst));
  let now = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(t);
  });

  let room = $derived(house.room(roomId));
  let radiators = $derived(house.roomRadiators(roomId));
  let first = $derived(radiators[0]);
  let rc = $derived(roomControls(radiators));
  let readonly = $derived(rc.controllable === 0);
  let canOff = $derived(radiators.some((r) => !isReadOnly(r) && capsOf(r).levels.includes('off')));
  let manualRange = $derived(roomRange(radiators, 'manual'));
  let expected = $derived(house.roomExpected(roomId));
  let pending = $derived(room ? house.pendingFor(room.radiator_ids) : undefined);
  let busy = $derived(pending?.status === 'sending' || pending?.status === 'pending');
  let override = $derived(house.overrideFor(roomId));
  let status = $derived(room ? roomStatus(room, radiators, override, expected, now) : null);
  const settle: Settle<string> = new Settle<string>(() => requestKey(expected), () => reportedKey(radiators, settle.held?.v ?? null));
  let offline = $derived(status?.kind === 'offline');
  // On « Écran maison » the controls wait for a live stream (never a snapshot from before a sleep, TABLET §4).
  let paused = $derived(!(devicePrefs.wallMode ? house.live : house.online) || offline);
  let mode = $derived(expected.mode ?? room?.mode ?? null);
  let reading = $derived(room ? roomReading(room, radiators) : null);
  let program = $derived(sharedProgram(radiators) ?? radiators.find((r) => capsOf(r).program)?.program ?? null);
  let p = $derived(status && !readonly ? primarySetpoint(status, radiators, override, expected, busy) : null);
  let heating = $derived(!offline && mode !== 'off' && status?.kind !== 'window' && house.roomHeating(roomId));
  let name = $derived(room ? roomName(room) : '');

  // The reading's Fiche: every radiator that answers, their mean when there are several, the target.
  let readingRows = $derived.by(() => {
    const live = radiators.filter((r) => r.reachable !== false);
    const rows = live.map((r, i) => ({ key: r.id || String(i), label: radiatorTitle(r), value: fmtTemp(r.temperature) }));
    if (live.length > 1) rows.push({ key: 'mean', label: m.roomReading.mean, value: fmtTemp(reading) });
    if (status?.target != null) rows.push({ key: 'target', label: m.roomReading.target, value: fmtTemp(status.target) });
    return rows;
  });
  let readingProv = $derived.by(() => {
    const last = Math.max(0, ...radiators.map((r) => r.last_event_at ?? 0));
    const several = radiators.filter((r) => r.reachable !== false).length > 1;
    return provenance('cozytouch', { at: last > 0 ? last * 1000 : null, method: several ? m.roomReading.method : null }, now);
  });
  // « Détails techniques »: the live power beside « En chauffe », its Fiche the sum's parts.
  let power = $derived(heating && tech.on ? livePower(radiators) : null);
  let powerRows = $derived(
    power
      ? [
          ...power.parts.map((x, i) => ({
            key: x.radiator.id || String(i),
            label: radiatorTitle(x.radiator),
            value: m.room.livePowerRow(fmtPct(x.rate / 100), m.roomInfo.watts(x.power))
          })),
          ...(power.parts.length > 1 ? [{ key: 'total', label: m.room.livePowerTotal, value: fmtW(power.watts) }] : [])
        ]
      : []
  );
  let powerProv = $derived(provenance('cozytouch', { nature: 'computed', method: m.room.livePowerMethod }, now));
  let maxT = $derived(Math.min(...radiators.map((r) => r.max_temperature), 28));

  // The chart's window and its data (history, window/presence runs, today's share of time heating).
  let end = $derived(range === 'day' ? addParisDays(parisMidnight(now), 1) : now);
  let start = $derived(range === 'day' ? parisMidnight(now) : now - RANGES[range].days * 86_400_000);
  // Every key comes from `#lib/cacheKeys` (CODE §2): the room's radiators are part of it, so a radiator moved in or
  // out is asked at once, while a rename or a reorder keeps the cache; Maison's day key is this one.
  let memberIds = $derived(room?.radiator_ids ?? []);
  let key = $derived(
    historyKey({ room: roomId, window: range, anchor: range === 'day' ? start : Math.floor(now / 3_600_000), step: RANGES[range].step, radiators: memberIds })
  );
  // Runs: today from Paris midnight to now, 7 j / 30 j a fixed-duration window ending at the 5-minute bucket of now
  // (both ends move together): one key, and one request, per 5 minutes however often the clock ticks (CODE §3a).
  let actKey = $derived(activityKey(roomId, range, start, now, memberIds));
  let actWindow = $derived(range === 'day' ? { start, end: Math.min(end, now) } : rollingWindow(now, RANGES[range].days));
  // Today's duty is one answer for the house, weighted by each radiator's power: only the day range shows it.
  let dutyHouseKey = $derived(dutyHouse(house.rooms, (id) => house.radiators[id]?.power_w));
  let dutyKey = $derived(cacheDutyKey(parisMidnight(now), now, dutyHouseKey));
  $effect(() => {
    if (!room || readonly) return;
    const [id, a, z] = [roomId, Math.floor(actWindow.start / 1000), Math.floor(actWindow.end / 1000)];
    roomActivity.load(actKey, () => api.roomActivity(id, a, z));
    if (range !== 'day') return;
    const since = Math.floor(parisMidnight(now) / 1000);
    roomsDuty.load(dutyKey, () => api.roomsDuty(since));
  });
  // What this sheet shows stays cached while it is open, whatever else is asked meanwhile.
  $effect(() => roomActivity.hold(actKey));
  $effect(() => (range === 'day' ? roomsDuty.hold(dutyKey) : undefined));
  $effect(() => history.hold(key));
  let activity = $derived(roomActivity.data[actKey]?.value ?? null);
  let dutyEntry = $derived(roomsDuty.data[dutyKey]);
  let duty = $derived<number | null | 'loading' | undefined>(
    range !== 'day' ? undefined : !dutyEntry ? 'loading' : (dutyEntry.value?.rooms[roomId]?.duty ?? null)
  );
  $effect(() => {
    if (room) history.load(key, room.radiator_ids, start, Math.min(end, now), RANGES[range].step);
  });
  // Plan 14: the outdoor hours of the chart's window (one request per window, like the history); none without a place.
  // Weather follows the place only (`weather.placeChanged`), never the radiators.
  let wkey = $derived(`out|${range}#${range === 'day' ? start : Math.floor(now / 3_600_000)}`);
  $effect(() => {
    // Read again each minute (`now`): a window older than 10 min is asked again, up to now.
    if (weather.on) weather.hourly(wkey, start, Math.min(end, now), undefined, now);
  });
  $effect(() => weather.hold(wkey));
  let outdoorEntry = $derived(weather.on ? weather.entries[wkey] : undefined);
  let outdoorPoints = $derived(outdoorEntry?.points ?? []);
  // The lane draws a line from two published hours of the window on; the legend names it only then.
  let outdoorDrawn = $derived(outdoorPoints.filter((p) => p.t >= start && p.t <= Math.min(end, now)).length >= 2);
  // Offline: the chart stops when the radiators went offline (a value read after that is not a reading).
  let points = $derived.by(() => {
    const all = history.data[key] ?? [];
    const since = offline ? status?.since : null;
    return since != null ? all.filter((x) => x.t <= since + 60_000) : all;
  });

  let aComfort = $derived(agg(radiators.map((r) => r.comfort)));
  let aEco = $derived(agg(radiators.map((r) => r.eco_delta)));
  let comfortNow = $derived(expected.comfort ?? aComfort.value);
  let deltaNow = $derived(expected.eco_delta ?? aEco.value);
  let ecoNow = $derived(comfortNow != null && deltaNow != null ? comfortNow - deltaNow : null);

  // Offline: the last reading with its time, up to when the radiators went offline.
  let lastKey = $derived(historyKey({ room: roomId, window: 'last', anchor: Math.floor(now / 3_600_000), step: 900, radiators: memberIds }));
  $effect(() => {
    if (room && offline) history.load(lastKey, room.radiator_ids, now - 7 * 86_400_000, now, 900);
  });
  $effect(() => (offline ? history.hold(lastKey) : undefined));
  let lastReading = $derived.by(() => {
    if (!offline || !status) return null;
    const cut = status.since != null ? status.since + 60_000 : Infinity;
    const x = (history.data[lastKey] ?? []).filter((y) => y.v != null && y.t <= cut).at(-1);
    if (x) return m.room.lastReading(fmtTemp(x.v), atText(x.t, now));
    const r = radiators.find((y) => y.temperature != null && y.last_event_at != null);
    return r ? m.room.lastReading(fmtTemp(r.temperature), atText(r.last_event_at! * 1000, now)) : null;
  });
  let lastKnown = $derived.by(() => {
    if (!room || !offline) return null;
    const d =
      room.mode === 'program' && room.comfort != null && room.eco != null
        ? m.strip.program(fmtTemp(room.comfort), fmtTemp(room.eco))
        : room.mode === 'manual' && room.target != null
          ? m.strip.setpoint(fmtTemp(room.target))
          : null;
    return m.room.lastKnown(d ? `${modeLabel(room.mode)}\u00a0· ${d}` : modeLabel(room.mode));
  });

  // The chart reads any moment (hover, tap, ←/→): each radiator by name when the room has several, the running
  // override's span by its name, presence and window rows where a radiator detects them or reported a run.
  let inspect = $derived.by(() => {
    const names = Object.fromEntries(radiators.map((r) => [r.id, radiatorTitle(r)]));
    const ran = (k: 'window' | 'presence') => !!activity?.[k].length;
    return {
      kind: range,
      stepMs: RANGES[range].step * 1000,
      names,
      several: radiators.length > 1,
      override: override ?? null,
      presence: radiators.some((r) => r.presence_detection) || ran('presence'),
      window: radiators.some((r) => r.window_detection) || ran('window')
    };
  });

  // The legend lists only what the chart draws. While the outdoor hours are on their way their entry holds its place,
  // unseen, so a legend on two lines doesn't push what is under it when they land.
  let outdoorWaits = $derived(weather.on && !outdoorPoints.length && (!outdoorEntry || outdoorEntry.status === 'loading'));
  let legend = $derived.by(() => {
    if (!room) return [];
    const out: { k: string; label: string }[] = [];
    if (points.some((x) => x.v != null)) out.push({ k: 'temp', label: m.strip.legendTemp });
    if (outdoorDrawn) out.push({ k: 'outdoor', label: m.strip.legendOutdoor });
    const prog = room.mode === 'program' && room.comfort != null && room.eco != null;
    if ((room.mode === 'manual' && room.target != null) || prog) out.push({ k: 'setpoint', label: m.strip.legendSetpoint });
    if (room.mode === 'program' && comfortBands(first?.program ?? {}, start, end).length) out.push({ k: 'comfort', label: m.strip.legendComfort });
    const within = (rs: { start: number; end: number }[]) => rs.some((r) => r.end * 1000 > start && r.start * 1000 < end);
    if (activity && within(activity.window)) out.push({ k: 'window', label: m.strip.legendWindow });
    if (activity && within(activity.presence)) out.push({ k: 'presence', label: m.strip.legendPresence });
    return out;
  });

  // What follows a boost, in words.
  const thenAt = (endMs: number) => {
    if (mode === 'program' && sharedProgram(radiators)) {
      const w = whenParts(endMs, now);
      return m.boost.thenProgram(w.time, w.on);
    }
    const t = agg(radiators.map((r) => r.target)).value;
    if (mode === 'manual' && t != null) return m.boost.thenManual(fmtTemp(expected.target ?? t));
    if (mode === 'off') return m.boost.thenOff;
    return m.boost.then;
  };
  let boostThen = $derived(thenAt(now + boostHours * 3_600_000));
  let durations = $derived(HOURS.map((h) => ({ h, label: fmtDuration(h * 60) })));
  let boosting = $derived(override?.kind === 'boost');

  // The level running now (Confort / Éco in Programme, Manuel): the caption under the large figure.
  let levelNow = $derived.by(() => {
    if (p) return p.kind === 'boost' ? m.boost.title : primaryLabel(p.kind);
    if (mode === 'program' && program) return isComfortAt(program, parisParts(now).weekday, parisMinuteOfDay(now)) ? m.level.comfort : m.level.eco;
    if (mode === 'manual') return m.mode.manual;
    return status?.lead ?? '';
  });
  // The big figure when there is no −/+ (window open, absence, a restore): what the room is asked to reach.
  // An open window keeps its setpoint (paused): the level in force now, never the reading.
  let kept = $derived.by(() => {
    if (mode === 'manual') return expected.target ?? agg(radiators.map((r) => r.target)).value;
    if (mode === 'program') return levelNow === m.level.comfort ? comfortNow : ecoNow;
    return null;
  });
  let shownTarget = $derived(p ? p.value : (status?.target ?? (status?.kind === 'window' ? kept : null)));
  let thenLevel = $derived.by(() => {
    if (status?.kind !== 'comfort' || comfortNow == null || ecoNow == null) return '';
    return m.roomSheet.thenLevel(m.level.eco, fmtTemp(ecoNow));
  });
  let segs = $derived(todaySegs(program, now));
  let dayLabel = $derived(segs.length ? m.maison.dayBar(name, segsText(segs)) : m.maison.dayBarEmpty(name));
  let experimental = $derived(auth.server?.tier === 'experimental');

  // This month so far (today included), the room's kWh and € (the sum of its radiators' Par pièce cents).
  let dayOfMonth = $derived(Number(parisTodayIso(now).slice(8, 10)));
  let monthKey = $derived(roomEnergyKey(roomId, dayOfMonth, now, memberIds));
  $effect(() => {
    if (!room || readonly) return;
    const [id, d] = [roomId, dayOfMonth];
    roomEnergy.load(monthKey, () => api.roomEnergy(id, d));
  });
  $effect(() => roomEnergy.hold(monthKey));
  let month = $derived(roomEnergy.data[monthKey]?.value ?? null);
  let monthProv = $derived(provenance('radiator-meter', month && (month.interpolated || month.apportioned) ? { nature: 'estimated' } : {}, now));

  // The links the ⋯ menu held: at the end of the details. « Modifier les horaires » is in « Températures du
  // programme » whenever that group is drawn; otherwise (Arrêt) it joins them here.
  let showTemps = $derived(!readonly && !offline && mode !== 'off');
  let links = $derived([
    ...(rc.program > 0 && !showTemps ? [{ label: m.room.editHours, icon: 'cal' as const, href: `${ROUTES.schedule}?room=${encodeURIComponent(roomId)}` }] : []),
    { label: m.roomSheet.energyLink, icon: 'chart' as const, href: `${ROUTES.energy}#${ENERGY_ANCHORS.where}` },
    { label: m.roomSheet.devicesLink, icon: 'grid' as const, href: ROUTES.devices }
  ]);

  const send = (v: number) => p && run(() => sendPrimary(roomId, p!, v, Date.now()));
  // The dial's arc and its −/+ show and send one value: one command 1,5 s after the last touch of either, and closing
  // the sheet sends a waiting value (the draft does).
  const draft = new SendDraft({ value: () => p?.value ?? null, pending: () => p?.pending ?? false, send });
  // No −/+ any more (Arrêt, offline, a window open): a value still waiting has nowhere to go.
  $effect(() => {
    if (!p) untrack(() => draft.release());
  });
  // The boost form open: the dial is its temperature control (a preview). Its own draft only moves `boostTemp` on
  // screen; it never reaches the setpoint's draft or any command. Lancer sends what the dial shows.
  let preview = $derived(boostOpen && !boosting && !offline && !readonly && rc.boost > 0);
  let boostMin = $derived(manualRange?.[0] ?? 7);
  let boostMax = $derived(manualRange?.[1] ?? maxT);
  const boostDraft = new SendDraft({ value: () => boostTemp, debounceMs: () => 0, send: (v) => (boostTemp = v) });
  // Programme in an Éco period: −/+ sets Confort, taken at the next comfort slot.
  let waitAt = $derived(p?.waiting ? nextComfortAt(program, now) : null);
  // The setpoint draft's phase: « Envoi dans un instant » while the idle send waits, then the waiting cue until the
  // command shows up (the PendingTag under the status line, one cue at a time).
  let draftPhase = $derived<DraftPhase>(!p || preview ? null : draft.phase);
  // The room and its reading together in the head (« Salon · 20,8 °C dans la pièce »); the dial's figure is the
  // setting, named above it. Not for Arrêt (the reading is the dial's one figure), offline or read-only.
  let headReading = $derived(!offline && !readonly && reading != null && !(mode === 'off' && status?.kind === 'off'));
  // The boost form's plan next to « Lancer »: the room, the duration and when it would end.
  let boostPlan = $derived.by(() => {
    const w = whenParts(now + boostHours * 3_600_000, now);
    return m.roomSheet.boostPlan(name, fmtDuration(boostHours * 60), w.time, w.on !== null);
  });

  // What the big figure is, in words, above it; and the dial's name (kept for assistive tech and e2e).
  let dialLabel = $derived(preview ? m.boost.temp : p ? m.roomSheet.setpoint(primaryLabel(p.kind)) : m.room.setpoint);
  let figTop = $derived(
    preview
      ? m.boost.heatTo
      : p
      ? p.kind === 'manual'
        ? m.room.setpoint
        : p.kind === 'boost'
          ? override?.kind === 'boost'
            ? m.roomSheet.boostUntil(fmtTime(boostEndMs(override)))
            : m.boost.title
          : m.roomSheet.setpoint(m.level.comfort)
      : status?.kind === 'window'
        ? m.roomSheet.pausedLevel(levelNow)
        : mode === 'off'
          ? m.roomSheet.inRoomTop
          : (status?.lead ?? '')
  );
  const valueText = (v: number | null) =>
    v == null ? (mode === 'off' ? m.mode.off : fmtTemp(null)) : reading != null ? m.roomSheet.valueText(fmtTemp(v), fmtTemp(reading)) : fmtTemp(v);
  // ONE line of consequence under the dial: when a change applies, or why there is nothing to change.
  // While the room heats, how far the target on the dial is (« encore 0,3° »). Not in Éco: the dial then shows the
  // Confort that comes next, which is not what the radiators are heating to.
  let toGo = $derived.by(() => {
    const target = p ? (draft.local ?? p.value) : shownTarget;
    if (!heating || preview || p?.waiting || reading == null || target == null || target - reading < 0.05) return null;
    return m.room.heatLeft(fmtTempShort(target - reading));
  });
  let consequence = $derived(
    preview
      ? boostThen
      : override?.kind === 'boost' && !offline
        ? override.restoring
          ? m.status.restoring
          : thenAt(boostEndMs(override))
        : offline
      ? (lastKnown ?? '')
      : p?.waiting
        ? m.room.comfortFrom(fmtTemp(draft.shown), waitAt == null ? null : fmtTime(waitAt), waitAt != null && whenParts(waitAt, now).on === 'tomorrow')
        : mode === 'off' && status?.kind === 'off'
          ? m.roomSheet.offNote
          : p?.kind === 'manual' && rc.manual < rc.total
            ? m.roomCaps.partial(rc.manual, rc.total)
            : ''
  );
  // The dial on a phone: as large as the width allows, and short enough that the title, the dial, the sentence, the
  // modes and the primary button stand above the fold (390 × 664; usable at 320 × 568).
  // From 400 px wide it may grow to 380 px (never wider than the content, never under 340 where 340 fits).
  // The height left is measured, not guessed: the scroller's (--fold-h) minus the head and the notices as drawn
  // (--chrome-h: a long name on two lines, enlarged text, a window notice) minus the rest of the folded view
  // (--rest-h: the sentence, the modes, the primary button and their gaps, smaller on a short phone, where the
  // blank space goes before the dial shrinks; DESIGN « Room sheet »).
  let fit = $derived(
    phone
      ? 'min(calc(var(--fold-h, calc(100dvh - 116px - env(safe-area-inset-bottom, 0px))) - var(--chrome-h, 76px) - var(--rest-h, 196px)), max(340px, calc(100vw - 50px)))'
      : undefined
  );
  let dialSize = $derived(phone ? 380 : 300);

  // « Chauffer maintenant… »: the primary button unfolds its choice in place; Annuler folds it back to the button.
  let boostBtn = $state<HTMLButtonElement>();
  let boostForm = $state<HTMLElement>();
  async function openBoost() {
    if (boosting || paused) return;
    boostOpen = true;
    await tick();
    boostForm?.focus({ preventScroll: true });
    boostForm?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }
  // Opened from Maison's « Chauffer… »: on a short phone the form ends below the sheet's edge, so the sheet starts
  // scrolled by what it takes to show « Lancer » whole (nothing on a taller one).
  let arriving = untrack(() => boostFirst);
  $effect(() => {
    if (!arriving || !boostForm) return;
    arriving = false;
    requestAnimationFrame(() => boostForm?.scrollIntoView({ block: 'nearest' }));
  });
  async function closeBoost() {
    boostOpen = false;
    await tick();
    boostBtn?.focus({ preventScroll: true });
  }
  const boost = () => {
    if (busy || paused) return;
    boostDraft.flush();
    return run(() => api.roomBoost(roomId, boostTemp, boostHours * 60));
  };
  // The boost answered: its card replaces the form.
  $effect(() => {
    if (boosting) untrack(() => (boostOpen = false));
  });
  let hourOptions = $derived(durations.map((d) => ({ value: String(d.h), label: d.label })));
  /** The primary zone's leaving part fades under the arriving one in the same grid cell (so it never lies over the
   *  row below). */
  const leaving = (e: Event) => (e.currentTarget as HTMLElement).classList.add('leaving');
  /** Asked back while it was leaving (Svelte reverses the outro on the same node): it is the arriving one again. */
  const back = (e: Event) => (e.currentTarget as HTMLElement).classList.remove('leaving');
  /** Once it is gone the zone may be shorter: what follows it (the details row, the details) glides up instead of
   *  jumping, and so does the whole panel when a scrolled phone sheet clamps (FLIP on transform, --t-enter; nothing
   *  under reduced motion). */
  function left(e: Event) {
    const el = e.currentTarget as HTMLElement;
    const panel = el.closest<HTMLElement>('.panel');
    if (!panel || reducedMotion() || typeof panel.animate !== 'function') return;
    const after = [...panel.querySelectorAll<HTMLElement>('.more-btn, .rest')];
    const top0 = panel.getBoundingClientRect().top;
    const tops = after.map((x) => x.getBoundingClientRect().top - top0);
    requestAnimationFrame(() => {
      const top1 = panel.getBoundingClientRect().top;
      const ease = 'cubic-bezier(0.16, 1, 0.3, 1)';
      if (Math.abs(top1 - top0) >= 1) panel.animate([{ transform: `translateY(${top0 - top1}px)` }, { transform: 'none' }], { duration: T.enter, easing: ease });
      after.forEach((x, i) => {
        if (!x.isConnected) return;
        const d = x.getBoundingClientRect().top - top1 - tops[i];
        if (Math.abs(d) >= 1) x.animate([{ transform: `translateY(${-d}px)` }, { transform: 'none' }], { duration: T.enter, easing: ease });
      });
    });
  }
  /** The sheet's scroller (the phone layout): the details reveal scrolls it. */
  let scroller: HTMLElement | null = null;
  /** The phone fold is as tall as the sheet's scroller shows (`--fold-h`), so the folded view fills the sheet; the
   * head and the notices as drawn are `--chrome-h` (the dial takes what is left). */
  function fillScroller(node: HTMLElement) {
    let el: HTMLElement | null = node.parentElement;
    while (el && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement;
    if (!el || typeof ResizeObserver !== 'function') return;
    const sc = el;
    scroller = sc;
    const set = () => {
      const cs = getComputedStyle(sc);
      const h = sc.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      if (h > 0) node.style.setProperty('--fold-h', `${h}px`);
      const hd = node.querySelector<HTMLElement>('.hd');
      const stack = node.querySelector<HTMLElement>('.upper > .stack');
      const gap = parseFloat(getComputedStyle(node.querySelector('.upper') ?? node).rowGap) || 0;
      const sh = stack?.offsetHeight ?? 0;
      if (hd) node.style.setProperty('--chrome-h', `${hd.offsetHeight + (sh ? sh + gap : 0)}px`);
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(sc);
    for (const x of node.querySelectorAll<HTMLElement>('.hd, .upper > .stack')) ro.observe(x);
    return {
      destroy: () => {
        ro.disconnect();
        if (scroller === sc) scroller = null;
      }
    };
  }

  // « Programme, températures, radiateurs »: opening it shows its first heading and the useful part of its chart
  // inside the sheet (the least scroll that does, never past the row itself, which stays reachable at the top);
  // closing it keeps the row where it was, the sheet settling on the folded view. Immediate under reduced motion.
  let moreBtn = $state<HTMLButtonElement>();
  async function toggleMore() {
    const sc = scroller;
    if (!phone || !sc || !moreBtn) {
      more = !more;
      return;
    }
    const behavior: ScrollBehavior = reducedMotion() ? 'auto' : 'smooth';
    if (more) {
      // Back to the folded view: the row ends at the sheet's bottom, as before it was opened.
      const fold = moreBtn.closest('.fold') as HTMLElement | null;
      const target = Math.max(0, (fold?.offsetTop ?? 0) + (fold?.offsetHeight ?? 0) - sc.clientHeight + parseFloat(getComputedStyle(sc).paddingBottom));
      if (sc.scrollTop > target) sc.scrollTo({ top: target, behavior });
      more = false;
      return;
    }
    more = true;
    await tick();
    const box = sc.querySelector<HTMLElement>('.rest .grp.box') ?? sc.querySelector<HTMLElement>('.rest');
    if (!box) return;
    const view = sc.getBoundingClientRect();
    const row = moreBtn.getBoundingClientRect();
    // The chart's box bottom in view (with a little air), but the row never above the scroller's top.
    const want = box.getBoundingClientRect().bottom + 12 - view.bottom;
    const most = row.top - view.top - 4;
    const by = Math.min(want, most);
    if (by > 0) sc.scrollBy({ top: by, behavior });
  }
</script>

{#snippet head()}
  <div class="hd">
    <div class="ttl">
      <div class="idrow">
        <p class="name" class:muted={offline} aria-hidden="true">{name}</p>
        {#if headReading}<p class="rd"><span aria-hidden="true">·</span>{' '}<span class="num head"><Fig value={fmtTemp(reading)} title={m.roomReading.title(name)}
              rows={readingRows} provenance={readingProv} /></span>{' '}{m.roomSheet.inRoom}</p>{/if}
      </div>
      {@render statusLine()}
    </div>
    <button type="button" class="btn btn-icon round" aria-label={m.common.close} onclick={() => onclose?.()}><Icon name="x" size={18} /></button>
  </div>
{/snippet}

<!-- The status sentence under the name: what the room is doing and until when. Dashed until the radiators confirm. -->
{#snippet statusLine()}
  {#if !status}
    <p class="st"></p>
  {:else if readonly}
    <p class="st muted">{m.support.readonly}</p>
  {:else if offline}
    <p class="st muted head"><span class="lead">{status.lead}</span></p>
  {:else}
    <p class="st head" class:muted={status.tone === 'muted' && !heating}>
      <span class="sentence" class:dashed={status.pending || settle.confirmed}><span class="lead {status.tone}">{#if status.kind === 'window'}<Icon
            name="window" size={14} />{/if}{status.lead}</span>{#if status.rest}{' · '}{status.rest}{/if}{#if thenLevel}{', '}{thenLevel}{/if}<PendingEdge
          pending={status.pending} confirmed={!status.pending && settle.confirmed} /></span>
    </p>
    {#if power || room!.presence === true || status.someOffline || (rc.modes.length && room!.mode === 'mixed')}
      <p class="sub">
        {#if power}<span class="num"><Fig value={m.room.livePower(fmtW(power.watts))} title={m.room.livePowerTitle} rows={powerRows} provenance={powerProv} /></span>{/if}
        {#if room!.presence === true}<span>{m.room.presenceDetected}</span>{/if}
        {#if status.someOffline}<span class="part"><Icon name="plug-off" size={14} />{m.status.someOffline(status.someOffline.k, status.someOffline.n)}</span>{/if}
        {#if rc.modes.length && room!.mode === 'mixed'}<span>{m.room.mixedMode}</span>{/if}
      </p>
    {/if}
    {#if pending || draftPhase}<div class="pend"><PendingTag {pending} radiators={room?.radiator_ids} local={draftPhase} onretry={retry}
          ondismiss={(id) => house.dismiss(id)} /></div>{/if}
  {/if}
{/snippet}

<!-- Under the figure: the room's reading in words (with « En chauffe » in heat while it heats). `.head .fig` stays
     the hook e2e uses to open the reading's Fiche. The primary button is named with the glossary term first. -->
{#snippet inRoom()}
  <span class="hold">{#if heating}<span class="warm hl" transition:fade={{ duration: dur(T.state) }}><span class="lit"><Icon name="flame" size={16} />{m.room.heatingNow}</span>{#if toGo}<small class="num">{toGo}</small>{/if}</span>{/if}</span>
{/snippet}
{#snippet top()}{#key figTop}<span class="ftop" in:fade={{ duration: dur(T.state) }}>{figTop}</span>{/key}{/snippet}

{#snippet hero()}
  {#if readonly}
    <div class="ro">
      <p class="display num"><Fig value={fmtTempShort(reading)} title={m.roomReading.title(name)} rows={readingRows} provenance={readingProv} /></p>
      {#if radiators.length === 1}<p class="cap">{m.roomSheet.measuredBy(radiatorTitle(radiators[0]))}</p>{/if}
      <p class="chips">{#if experimental}<span class="chip">{m.support.experimental}</span>{/if}<span class="chip solid">{m.support.readonly}</span></p>
      <p class="note center">{m.roomCaps.readOnly}</p>
    </div>
  {:else if offline}
    <div class="ro">
      <span class="plug" aria-hidden="true"><Icon name="plug-off" size={48} /></span>
      <p class="cap">{status?.since != null ? m.roomSheet.noReading(parisMidnight(status.since) === parisMidnight(now) ? fmtTime(status.since) : m.status.onDate(fmtDayShort(status.since)), radiators.length) : m.roomSheet.noReadingUnknown}</p>
    </div>
  {:else if p || preview}
    <!-- The boost form open: the same dial previews the chauffe temporaire (its figure rolls to it, the arc turns to
         heat, −/+ and the knob edit it through `boostDraft`); Annuler hands the setpoint back. -->
    <Dial value={preview ? boostTemp : p!.value} label={dialLabel} min={preview ? boostMin : p!.min} max={preview ? boostMax : p!.max} measured={reading}
      pending={preview ? false : p!.pending} paused={!house.online} {heating} boost={boosting} {preview} away={status?.kind === 'away'} size={dialSize} {fit}
      draft={preview ? boostDraft : draft} onchange={preview ? (v) => (boostTemp = v) : send} announce={preview} {valueText} {top} under={inRoom} />
  {:else if mode === 'off' && status?.kind === 'off'}
    <!-- Arrêt: no target, so the room's reading is the one figure, said as such; Arrêt itself is the mode switch's. -->
    <Dial value={null} label={dialLabel} measured={reading} dim steppers={false} readout={fmtTempShort(reading)} size={dialSize} {fit} {valueText} {top} />
  {:else}
    <Dial value={shownTarget} label={dialLabel} measured={reading} dim steppers={false} muted={status?.kind === 'window'} {heating}
      away={status?.kind === 'away'} size={dialSize} {fit} {valueText} top={figTop ? top : undefined} under={inRoom} />
  {/if}
  {#if !readonly}<p class="say" id="{uid}-say" class:wait={p?.waiting}>{consequence}</p>{/if}
{/snippet}

{#snippet notices()}
  {#if offline}
    <Notice title={status?.hint ?? ''} icon="plug-off">
      <p>{radiators.length > 1 ? m.room.offlineBodyMany : m.room.offlineBody}</p>
      <!-- The last reading comes with the week's history: its line is held until then (CLS). -->
      {#if lastReading}<p class="num">{lastReading}</p>{:else if history.data[lastKey] === undefined}<p class="num" aria-hidden="true">&nbsp;</p>{/if}
    </Notice>
  {:else if readonly}
    <Notice title={m.roomSheet.readOnlyTitle}>{#if experimental}<p>{m.roomSheet.readOnlyExperimental}</p>{/if}</Notice>
  {:else if room?.window_open}
    <Notice title={m.room.windowNotice} tone="bad" icon="window" />
  {/if}
{/snippet}

{#snippet modes()}
  {#if !readonly}
    {#if rc.modes.length}
      <RoomModes label={m.room.modeLabel} value={room!.mode} pending={expected.mode ?? null} modes={rc.modes} dim={paused} none={boosting}
        onchange={(next) => run(() => api.roomMode(roomId, next))} />
      {#if rc.mode < rc.total}<p class="note">{m.roomCaps.partial(rc.mode, rc.total)}</p>{/if}
    {:else if canOff}
      <!-- Pilot-wire rooms have levels, not modes: « Arrêt » is the house-off rule for this room. -->
      <button type="button" class="btn btn-block" aria-pressed={mode === 'off'} aria-disabled={busy || paused}
        onclick={() => !busy && !paused && mode !== 'off' && run(() => api.roomMode(roomId, 'off'))}><Icon name="power" size={16} />{m.mode.off}</button>
    {/if}
  {/if}
{/snippet}

<!-- The sheet's one primary button: « Chauffer maintenant… » unfolds its choice in place; a boost running is its card. -->
{#snippet primary()}
  {#if rc.boost > 0 && !offline && !readonly}
    <!-- One hand-off between the button, the form and the running card, in one grid cell: the one leaving fades over
         150 ms under the next, which rises 6 px in 220 ms; nothing animates a height. The temperature is the dial's
         (the form keeps the duration, the consequence, Annuler and Lancer). -->
    <div class="prim">
    {#if override?.kind === 'boost'}
      {@const remain = fmtDuration(Math.max(1, Math.round((boostEndMs(override) - now) / 60_000)))}
      <section class="boostcard" aria-labelledby="{uid}-boost-h" in:rise={{ y: 6 }} out:fade={{ duration: dur(T.exit) }} onoutrostart={leaving} onoutroend={left} onintrostart={back}>
        <span class="hd-ic" aria-hidden="true"><Icon name="flame" size={18} /></span>
        <div class="bt">
          <!-- The head already says « Chauffe temporaire · 22,0 °C jusqu’à 21:45 » and the dial « Chauffe temporaire »:
               the card says the time left on one line (the pill's height, so the details row never moves), and what
               follows it is the sentence under the dial. -->
          <h3 id="{uid}-boost-h" class="num"><span class="visually-hidden">{m.roomSheet.boostLeft(remain)}</span><span aria-hidden="true"
              >{m.roomSheet.boostLeftShort(remain)}</span></h3>
        </div>
        <button type="button" class="btn btn-sm" aria-disabled={paused || override.restoring}
          onclick={() => !paused && !override!.restoring && run(() => api.cancelOverride(override!.id))}>{m.boost.stop}</button>
      </section>
    {:else if boostOpen}
      <section class="boostform grp" id="{uid}-boost" aria-labelledby="{uid}-boost-h" tabindex="-1" bind:this={boostForm}
        in:rise={{ y: 6 }} out:fade={{ duration: dur(T.exit) }} onoutrostart={leaving} onoutroend={left} onintrostart={back}
        onintroend={() => boostForm?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' })}>
        <!-- Named for assistive tech; on screen the dial says it (« Chauffer à », the arc in heat) and the sentence
             under it says what follows (« Puis retour… »), so the form is only the duration and its two buttons and
             fits where the button and the details row were. -->
        <h3 id="{uid}-boost-h" class="visually-hidden">{m.boost.title}</h3>
        <div class="dur-row"><span>{m.boost.during}</span><Segmented block options={hourOptions} value={String(boostHours)} label={m.room.duration}
            onchange={(v) => (boostHours = Number(v))} /></div>
        {#if rc.boost < rc.total}<p class="note">{m.roomCaps.partial(rc.boost, rc.total)}</p>{/if}
        <p class="plan num" id="{uid}-plan">{boostPlan}</p>
        <div class="row">
          <button type="button" class="btn" onclick={closeBoost}>{m.common.cancel}</button>
          <button type="button" class="btn btn-primary go" aria-disabled={busy || paused} aria-describedby="{uid}-plan {uid}-say" onclick={boost}>{m.boost.start}</button>
        </div>
      </section>
    {:else}
      <button type="button" class="btn btn-lg btn-block heatnow" bind:this={boostBtn} aria-label="{m.boost.title}{' · '}{m.roomSheet.heatNow}" aria-expanded="false" aria-controls="{uid}-boost"
        aria-disabled={paused} onclick={openBoost} in:rise={{ y: 6 }} out:fade={{ duration: dur(T.exit) }} onoutrostart={leaving} onoutroend={left} onintrostart={back}><Icon name="flame" size={18} />{m.roomSheet.heatNow}</button>
    {/if}
    </div>
  {/if}
{/snippet}

{#snippet today()}
  <section aria-labelledby="{uid}-hist">
    <div class="grph-row">
      <h3 class="grph" id="{uid}-hist">{range === 'day' ? m.room.today : m.room.history}</h3>
      {#if !readonly}<Segmented options={rangeOptions} value={range} label={m.room.range} onchange={(v) => (range = v)} />{/if}
    </div>
    <div class="grp box">
      <ThermalStrip {points} {start} {end} {now} program={first?.program} mode={room!.mode} comfort={room!.comfort} eco={room!.eco}
        target={room!.target} height={96} yAxis events pendingTarget={range === 'day' ? (expected.target ?? null) : null}
        pendingComfort={range === 'day' ? (expected.comfort ?? null) : null} axis={range === 'day'}
        label={m.room.historyLabel(name, m.range[range])} {activity} inspect={readonly ? null : inspect}
        outdoor={weather.on ? outdoorPoints : null} outdoorPending={!outdoorEntry || (outdoorEntry.status === 'loading' && !outdoorPoints.length)} />
      {#if range === 'day' && program && rc.program > 0}<div class="daybar"><DayBar {segs} label={dayLabel} ghost={mode !== 'program'} now={parisMinuteOfDay(now)} height={14} /></div>{/if}
        <!-- Always there (one line held): the legend's words arrive with the history, below it nothing moves. -->
        <p class="legend">
          {#each legend as l (l.k)}<span class="key"><span class="sw {l.k}" aria-hidden="true"></span>{l.label}</span>{/each}
          {#if outdoorWaits}<span class="waits" aria-hidden="true"><span class="sw"></span>{m.strip.legendOutdoor}</span>{/if}
          {#if mode !== 'program' && rc.program > 0}<span>{m.maison.paused}</span>{/if}
          {#if legend.some((l) => l.k === 'window' || l.k === 'presence')}<span class="muted">{m.strip.sampled}</span>{/if}
          <!-- The licence asks for the source next to the data it serves. -->
          {#if legend.some((l) => l.k === 'outdoor')}<span>· <a class="attr" href={ATTRIBUTION_URL} target="_blank" rel="noopener noreferrer">Open-Meteo</a></span>
          {:else if outdoorWaits}<span class="waits" aria-hidden="true">· Open-Meteo</span>{/if}
        </p>
      {#if !readonly}<div class="figs"><RoomFigures {roomId} days={RANGES[range].days} {now} rangeLabel={m.range[range]} {duty} /></div>{/if}
    </div>
  </section>
{/snippet}

{#snippet temps()}
  {#if showTemps}
    <section><ProgramTemps {roomId} {paused} label={m.roomSheet.programTemps} editHours /></section>
  {/if}
{/snippet}

{#snippet ghostDay()}
  {#if offline && program && rc.program > 0}
    <div class="grp box">
      <p class="lbl">{m.roomSheet.programLastKnown}</p>
      <DayBar {segs} label={dayLabel} ghost ticks height={phone ? 22 : 26} />
    </div>
  {/if}
{/snippet}

{#snippet facts()}
  <section aria-labelledby="{uid}-facts">
    <h3 class="grph" id="{uid}-facts">{m.roomSheet.devices}</h3>
    {#each radiators as r (r.id)}
      <GroupedList tag="dl">
        <div class="li"><dt>{m.roomSheet.device}</dt><dd><b>{m.kind[r.kind ?? 'setpoint_heater'] ?? radiatorTitle(r)}</b><SupportChip support={r.support} /></dd></div>
        {#if r.heating_level}<div class="li"><dt>{m.roomSheet.level}</dt><dd>{levelLabel(r.heating_level)}</dd></div>{/if}
        <div class="li"><dt>{m.roomSheet.readSetpoint}</dt><dd class="num">{fmtTemp(r.effective_setpoint ?? r.target)}</dd></div>
        <div class="li"><dt>{m.roomSheet.measured}</dt><dd class="num">{fmtTemp(r.temperature)}</dd></div>
        <div class="li"><dt>{m.roomInfo.lastSignal}</dt><dd class="num">{r.last_event_at ? fmtTime(r.last_event_at * 1000) : '—'}</dd></div>
      </GroupedList>
    {/each}
  </section>
{/snippet}

{#snippet rads()}
  {#if !readonly}
    <section aria-labelledby="{uid}-rads" id="{uid}-radiators">
      <GroupedList label={m.room.radiators(radiators.length)} id="{uid}-rads" class="rads">
        {#each radiators as r (r.id)}<RadiatorPanel radiator={r} showControls={radiators.length > 1} />{/each}
      </GroupedList>
    </section>
  {/if}
{/snippet}

{#snippet monthLine()}
  {#if month && !readonly}
    <p class="month">
      <span class="muted">{m.roomSheet.month(dayOfMonth)}</span>
      <span class="num">{#if month.kwh != null}<b><Fig value={fmtKwhExact(month.kwh)} title={m.roomSheet.monthTitle}
              rows={[{ label: m.roomFigures.kwh, value: fmtKwhExact(month.kwh) }, ...(month.eur != null ? [{ label: m.roomFigures.eur, value: fmtEurExact(month.eur) }] : [])]}
              provenance={monthProv} /></b>{:else}<b>{fmtKwhExact(null)}</b>{/if}{#if month.eur != null}<span class="muted">{' · '}{m.maison.yesterdayEur(fmtEurExact(month.eur))}</span>{/if}</span>
    </p>
  {/if}
{/snippet}

{#snippet linkList()}
  {#if !readonly}
    <GroupedList tag="div">
      {#each links as l (l.href)}<ListRow label={l.label} icon={l.icon} href={l.href} />{/each}
    </GroupedList>
  {/if}
{/snippet}

{#snippet details()}
  {@render today()}
  {@render temps()}
  {@render rads()}
  {@render monthLine()}
  {@render linkList()}
{/snippet}

{#if !house.loaded}
  <div class="sk" aria-hidden="true">
    <div class="skeleton" style:height="26px" style:width="45%"></div>
    {#each [150, 96, 150] as h, i (i)}<div class="skeleton" style:height="{h}px"></div>{/each}
  </div>
{:else if !room || !status}
  <p class="muted notfound">{m.room.notFound}</p>
{:else}
  {#if phone}
    <!-- Phone: the folded view fills the sheet (`.fold`, as tall as the scroller shows). Its upper part (head, notices,
         the dial centred in the room left, the sentence, the modes) ends where the primary button and the details row
         begin, so those sit in the thumb zone, and what changes above them (a sentence, « Envoi… ») is absorbed around
         the dial: the modes never move. The boost form (138 px) is taller than the button and the row it replaces: the
         upper part gives it the difference, so « Lancer » stands whole in the sheet, opened here or straight from
         Maison's « Chauffer… ». The details come after the fold. -->
    <div class="panel sheet" use:fillScroller
      style:--tail={preview ? 'calc(138px + var(--g))' : `calc(${(rc.boost > 0 && !offline && !readonly ? 52 : 0) + (offline || readonly ? 0 : 44)}px + ${(rc.boost > 0 && !offline && !readonly ? 1 : 0) + (offline || readonly ? 0 : 1)} * var(--g))`}>
      <div class="fold" class:fill={!readonly && !offline}>
        <div class="upper">
          {@render head()}
          <div class="stack">{@render notices()}</div>
          <div class="focal">{@render hero()}</div>
          {#if !readonly}<div class="modes-zone">{@render modes()}</div>{/if}
        </div>
        {#if !readonly}
          {@render primary()}
          {#if !offline}
            <!-- While the boost form is open it takes this row's place (the row fades out under it, out of the flow). -->
            <button type="button" class="more-btn" class:gone={preview} aria-expanded={more} aria-controls="{uid}-more" bind:this={moreBtn} onclick={toggleMore}>
              <span>{m.roomSheet.more}</span><span class="chev" class:open={more} aria-hidden="true"><Icon name="chevron-down" size={16} /></span>
            </button>
          {/if}
        {/if}
      </div>
      {#if readonly}
        {@render facts()}
      {:else if offline}
        {@render ghostDay()}{@render rads()}{@render today()}
      {:else if more}
        <div class="rest" id="{uid}-more" in:rise={{ y: 6 }} out:fade={{ duration: dur(T.exit) }}>{@render details()}</div>
      {/if}
    </div>
  {:else}
  <div class="panel {layout}">
    {@render head()}
      <div class="cols">
        <div class="left">
          <div class="stack">{@render notices()}</div>
          <div class="focal">{@render hero()}</div>
          {#if !readonly}<div class="controls">{@render modes()}{@render primary()}</div>{/if}
        </div>
        <div class="right">
          {#if readonly}
            {@render facts()}
            {@render today()}
          {:else if offline}
            {@render ghostDay()}
            {@render today()}
            {@render rads()}
          {:else}
            {@render details()}
          {/if}
        </div>
      </div>
  </div>
  {/if}
{/if}

<style>
  p {
    margin: 0;
  }
  .sk {
    display: grid;
    gap: 16px;
  }
  .notfound {
    padding: 24px 0;
  }
  .panel {
    --dial-bg: var(--modal);
    isolation: isolate;
  }
  .panel.sheet {
    --dial-bg: var(--sheet);
    /* The folded view's gaps and what the dial leaves for the rest (see `fit`). */
    --g: 14px;
    --rest-h: 196px;
    display: grid;
    gap: var(--g);
  }
  /* A short phone (320 × 568): blank space goes first (smaller gaps, one line held for the sentence), then the
     dial may shrink to 168 px, so « Chauffer maintenant… » stands whole above the sheet's edge at rest. */
  @media (max-height: 640px) {
    .panel.sheet {
      --g: 8px;
      --rest-h: 156px;
      --fit-min: 168px;
    }
    .panel.sheet .say {
      min-height: 20px;
    }
  }
  /* The folded phone view: the upper part takes what the primary zone and the details row (--tail, their resting
     heights and gaps) leave of the scroller's height (--fold-h, measured; the fallback is the tall sheet's), so the
     view fills the sheet with its controls at the bottom. On a short phone the content is taller anyway: it scrolls. */
  .fold,
  .upper {
    display: flex;
    flex-direction: column;
    gap: var(--g);
  }
  .fold {
    position: relative;
    isolation: isolate;
  }
  .more-btn {
    transition:
      color var(--t-state) ease,
      opacity var(--t-enter) var(--ease-out);
  }
  .more-btn.gone {
    position: absolute;
    z-index: -1;
    right: 0;
    bottom: 0;
    left: 0;
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transition:
      opacity var(--t-exit) ease,
      visibility 0s linear var(--t-exit);
  }
  .fold.fill .upper {
    min-height: calc(var(--fold-h, calc(100dvh - 116px - env(safe-area-inset-bottom, 0px))) - var(--tail));
    transition: min-height var(--t-morph) var(--ease-out);
  }
  @media (prefers-reduced-motion: reduce) {
    .fold.fill .upper {
      transition: none;
    }
  }
  /* The dial and its sentence, as one group, centred in the room the upper part has left. */
  .sheet .focal {
    flex: 1;
    align-content: center;
  }

  .modes-zone {
    display: grid;
    gap: var(--g, 14px);
  }
  /* Desktop: the head across the top, then the controls (left, sticky) beside the details (right). */
  .panel.modal {
    display: grid;
    gap: 22px;
    align-content: start;
    min-height: 0;
  }
  .cols {
    display: grid;
    grid-template-columns: 330px minmax(0, 1fr);
    gap: 40px;
    min-height: 0;
  }
  /* The bounded panel on a portrait tablet (« Écran maison »): the room, its reading, the target, −/+ and the next
     change on top, history and devices under them. */
  .panel.modal {
    container: room-panel / inline-size;
  }
  @container room-panel (max-width: 760px) {
    .cols {
      grid-template-columns: minmax(0, 1fr);
      gap: 28px;
    }
    .left {
      position: static;
    }
  }
  .left {
    display: grid;
    gap: 16px;
    align-content: start;
    align-self: start;
    position: sticky;
    top: 0;
  }
  .right {
    display: grid;
    gap: 14px;
    align-content: start;
    min-width: 0;
  }
  /* The head: the name and its status sentence on the left, × on the right. */
  .hd {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    /* Room for ×'s focus ring under the scroller's top edge. */
    padding-top: 4px;
  }
  .ttl {
    display: grid;
    gap: 2px;
    min-width: 0;
    padding-top: 2px;
  }
  .round {
    flex: none;
    background: var(--s2);
  }
  .name {
    font-size: 22px;
    font-weight: 700;
    letter-spacing: -0.01em;
    line-height: 28px;
    overflow-wrap: anywhere;
  }
  .modal .name {
    font-size: 26px;
    line-height: 32px;
  }
  .name.muted {
    color: var(--mu);
  }
  /* The room and its reading on one line (wrapping under a long name): « Salon · 20,8 °C dans la pièce ». */
  .idrow {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: 8px;
    min-width: 0;
  }
  .rd {
    color: var(--mu);
    font-size: 14px;
    line-height: 20px;
  }
  .rd .num {
    color: var(--tx);
    font-weight: 600;
  }
  /* Under the dial's figure: « En chauffe » while the room heats, its line held so the figure never moves. */
  .hold {
    display: block;
  }
  /* The boost form's plan (room, duration, end), next to Lancer. */
  .plan {
    color: var(--tx);
    font-size: 13.5px;
    line-height: 20px;
  }
  .st {
    color: var(--tx);
    font-size: 14px;
    line-height: 20px;
    transition: color var(--t-state) ease;
  }
  .st.muted {
    color: var(--mu);
  }
  .sentence {
    position: relative;
    display: inline;
  }
  .sentence.dashed {
    display: inline-block;
    padding-bottom: 2px;
  }
  .lead {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    transition: color var(--t-focal) var(--ease-out);
  }
  .lead.warm,
  .warm {
    color: var(--heat);
  }
  .lead.bad {
    color: var(--bad);
  }
  .lead.cool {
    color: var(--cool);
  }
  .lead.muted {
    color: var(--mu);
  }
  .sub {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
    color: var(--mu);
    font-size: 12.5px;
  }
  .part {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  /* « Envoi… » lies over the space under the status line instead of pushing the sheet down when a command starts
     (a boost, a mode): the sheet's gap and the dial's open top leave it room. */
  .ttl {
    position: relative;
  }
  .pend {
    position: absolute;
    z-index: 3;
    top: 100%;
    left: 0;
    display: flex;
    min-height: 20px;
    max-width: calc(100vw - 48px);
  }
  /* « En chauffe » under the figure with its flame, then how far the target is. */
  .hl {
    display: block;
    font-weight: 600;
  }
  .lit {
    white-space: nowrap;
  }
  .lit :global(svg) {
    margin-right: 5px;
    fill: currentColor;
    vertical-align: -2px;
  }
  .hl small {
    color: var(--mu);
    font-size: inherit;
    font-weight: 400;
    white-space: nowrap;
  }
  .hl small::before {
    content: ' · ';
  }
  /* A small dial (a short phone) has one line under the figure: the two temperatures are on the sheet already. */
  @container (max-width: 259px) {
    .hl small {
      display: none;
    }
  }
  .focal {
    display: grid;
    justify-items: center;
    gap: 6px;
    text-align: center;
  }
  /* The one line of consequence under the dial; its line is held so a mode change never moves what is below. */
  .say {
    /* Two lines held: a sentence that comes or goes (Éco, a boost's « Puis retour… ») never moves the modes. */
    min-height: 40px;
    max-width: 34ch;
    color: var(--mu);
    font-size: 13.5px;
    line-height: 20px;
    text-wrap: balance;
  }
  .controls {
    display: grid;
    gap: 14px;
  }
  .ro {
    display: grid;
    justify-items: center;
    padding: 18px 0 6px;
  }
  .display {
    font-size: var(--fs-display);
    font-weight: 600;
    letter-spacing: -0.03em;
    line-height: 1;
    animation: kv-fade-in var(--t-enter) var(--ease-out) backwards;
  }
  .cap {
    margin-top: 6px;
    color: var(--mu);
    font-size: 13.5px;
  }
  .center {
    margin-top: 10px;
    text-align: center;
  }
  .plug {
    margin-top: 12px;
    color: var(--fa);
    animation: kv-fade-in var(--t-enter) var(--ease-out) backwards;
  }
  .plug + .cap {
    margin-top: 14px;
    font-size: 14px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    margin-top: 18px;
  }
  .stack {
    display: grid;
    gap: 10px;
  }
  .stack:empty {
    display: none;
  }
  .stack :global(.notice p) {
    margin: 0;
  }
  .note {
    color: var(--mu);
    font-size: 12.5px;
  }
  .heatnow {
    gap: 8px;
  }
  .prim {
    position: relative;
    isolation: isolate;
    display: grid;
  }
  /* Under the one arriving, so the two never read as one muddle of words. */
  /* The button, the form and the card share one cell: a leaving one fades under the arriving one and keeps the
     zone's height until it is gone, so it never lies over the row below. */
  .prim > :global(*) {
    grid-area: 1 / 1;
    align-self: start;
  }
  .prim > :global(.leaving) {
    z-index: -1;
    pointer-events: none;
  }
  /* A chauffe temporaire running: the heat-edged card with the time it ends and Arrêter (heat means it runs). */
  .boostcard {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 52px;
    padding: 8px 9px 8px 8px;
    border-radius: var(--r-group);
    background: var(--s1);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--heat) 45%, transparent);
  }
  .hd-ic {
    display: grid;
    place-items: center;
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--s2);
    color: var(--heat);
  }
  .hd-ic > :global(svg) {
    fill: currentColor;
  }
  .bt {
    flex: 1;
    min-width: 0;
  }
  .bt h3 {
    margin: 0;
    font-size: 14.5px;
    font-weight: 600;
  }
  /* The choice « Chauffer maintenant… » unfolds: a sentence, the duration, its consequence, Annuler / Lancer. */
  .boostform {
    display: grid;
    gap: 10px;
    padding: 10px 12px 12px;
    outline: none;
  }
  .dur-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
    font-size: 14px;
  }
  .dur-row > :global(.seg) {
    flex: 1 1 12rem;
  }
  .row {
    display: flex;
    gap: 10px;
  }
  .row .go {
    flex: 1;
  }
  /* The fold: a quiet full-width row under the primary zone. */
  .more-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    min-height: 44px;
    padding: 0;
    border: 0;
    border-top: 1px solid var(--line);
    background: none;
    color: var(--mu);
    font: inherit;
    font-size: 14px;
    cursor: pointer;
  }
  @media (hover: hover) {
    .more-btn:hover {
      color: var(--tx);
    }
  }
  .chev {
    display: inline-flex;
    transition: transform var(--t-state) var(--ease-out);
  }
  .chev.open {
    transform: rotate(180deg);
  }
  .rest {
    display: grid;
    gap: 14px;
  }
  .grph-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 4px 0 6px;
  }
  .grph-row .grph {
    margin: 0 16px;
  }
  section > .grph,
  section > :global(.grph) {
    margin: 4px 16px 6px;
  }
  .box {
    padding: 12px 14px;
  }
  .daybar {
    margin-top: 6px;
    padding-left: 34px;
  }
  .legend {
    min-height: 18px;
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    margin-top: 6px;
    padding-left: 34px;
    color: var(--fa);
    font-size: 12px;
  }
  .waits {
    visibility: hidden;
  }
  .key,
  .waits {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .sw {
    display: inline-block;
    flex: none;
    width: 14px;
    height: 10px;
    border-radius: 2px;
  }
  .sw.temp {
    height: 2px;
    background: var(--tx);
  }
  /* The outdoor line: dashed, in its own colour, as drawn. */
  .sw.outdoor {
    height: 0;
    border-top: 2px dashed var(--outdoor);
    border-radius: 0;
  }
  /* A 44 px tall target around 12 px text, without moving the line. */
  .attr {
    padding-block: 13px;
    color: var(--mu);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .sw.setpoint {
    height: 0;
    border-top: 1px dashed var(--mu);
    border-radius: 0;
  }
  .sw.comfort {
    width: 10px;
    height: 10px;
    background: linear-gradient(var(--heat) 2px, color-mix(in srgb, var(--tx) 16%, transparent) 2px);
  }
  .sw.window {
    background: repeating-linear-gradient(45deg, color-mix(in srgb, var(--mu) 45%, transparent) 0 1.5px, transparent 1.5px 4px);
  }
  /* The presence lane: a thin bar, as drawn along the chart's bottom. */
  .sw.presence {
    height: 4px;
    border-radius: 1px;
    background: color-mix(in srgb, var(--mu) 55%, transparent);
  }
  .figs {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--line);
  }
  section > :global(.rads) {
    padding: 0 16px;
  }
  .lbl {
    margin-bottom: 8px;
    color: var(--mu);
    font-size: 13px;
  }
  section > :global(dl) {
    margin: 0 0 10px;
  }
  section :global(dl > .li) {
    justify-content: space-between;
    gap: 12px;
  }
  dt {
    color: var(--mu);
  }
  dd {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font-weight: 600;
  }
  .month {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 6px 12px;
    margin: 2px 16px 0;
  }
  .month b {
    font-weight: 600;
  }
  @media (prefers-reduced-motion: reduce) {
    .chev,
    .st {
      transition: none;
    }
    .dot {
      animation: none;
    }
  }
</style>
