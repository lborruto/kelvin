<script lang="ts">
  import CurveChart from './CurveChart.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import type { EnergyDay } from '#lib/api/types.js';
  import { addDays, halfHoursIn, type View } from '#lib/energy.js';
  import { fmtDateLong, fmtKwhExact, fmtPct1, matchParts } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { readDay, type Inspection } from '#lib/inspector.js';
  import { roomName } from '#lib/setup.js';
  import { house } from '#lib/stores/house.svelte.js';
  import { weather } from '#lib/stores/weather.svelte.js';
  import { ANCHORS } from '#lib/paths.js';
  import { parisDayStart } from '#lib/time.js';

  interface Props {
    dayIso: string;
    day: EnergyDay | null;
    error: string | null;
    view: View;
    /** A tariff exists: HC/HP split and prices. */
    split: boolean;
    canPrev: boolean;
    canNext: boolean;
    onstep: (d: -1 | 1) => void;
    onretry: () => void;
    curveSince: string | null;
    /** Linky's daily quota is spent: a missing curve may come tomorrow. */
    quota: boolean;
    index?: number | null;
    /** The day's bar inspection (Jour, Semaine, Mois): the idle readout reads the bar's own figures. */
    bar?: Inspection | null;
    /** The chart's height in px (default 140). */
    chartHeight?: number;
    /** A weather place is set: the day's outdoor hours are asked, for the readout's « Dehors » and the hourly line. */
    outdoorOn?: boolean;
    /** The panel is given more height than its content (Jour, Semaine beside the Résumé): the chart takes it. */
    fill?: boolean;
  }
  let {
    dayIso, day, error, view, split, canPrev, canNext, onstep, onretry, curveSince, quota, index = $bindable(null), bar = null,
    chartHeight = 140, outdoorOn = false, fill = false
  }: Props = $props();

  // The day's published outdoor hours (one request per day, asked again after 10 min while the day runs).
  let wkey = $derived(`energy|${dayIso}`);
  $effect(() => {
    if (outdoorOn && weather.on) weather.hourly(wkey, parisDayStart(dayIso), parisDayStart(addDays(dayIso, 1)));
  });
  let outdoor = $derived(outdoorOn ? (weather.entries[wkey]?.points ?? []) : null);

  // Never another day's bars under this heading.
  let shown = $derived(day && day.date === dayIso ? day : null);
  // A day before the report's first counted day has no figure at all (`not_counted`), whatever Linky holds.
  let why = $derived(
    shown?.not_counted === 'before_first_day' && shown.counted_from
      ? m.curvePanel.beforeCounted(fmtDateLong(shown.counted_from))
      : curveSince && dayIso < curveSince
        ? m.curvePanel.beforeHistory(fmtDateLong(curveSince))
        : quota
          ? m.curvePanel.quota
          : null
  );
  let roomLabel = $derived(shown?.room ? roomName(house.room(shown.room.id) ?? shown.room) : null);
  // The readout at rest: the whole day, from the day bar's own figures.
  let idle = $derived(
    shown && shown.points > 0
      ? readDay(shown, bar, { intervals: shown.intervals, samples: shown.room?.samples ?? null, room: roomLabel, tariff: split, outdoor })
      : null
  );
  // M7: the curve as measured, against the daily reading that is billed.
  let reconcile = $derived.by(() => {
    const t = shown?.totals;
    if (!t || t.curve_kwh == null) return null;
    if (t.daily_kwh == null || t.daily_kwh <= 0) return m.curvePanel.curveOnly(fmtKwhExact(t.curve_kwh));
    return m.curvePanel.reconcile(fmtKwhExact(t.curve_kwh), fmtKwhExact(t.daily_kwh), fmtPct1(Math.abs(t.curve_kwh - t.daily_kwh) / t.daily_kwh));
  });
  // The parts of the daily reading beside them: matched to it (L1), so they add up and read as the bar inspector's
  // split of the same day.
  let splitLine = $derived.by(() => {
    const t = shown?.totals;
    if (!t || t.hc_kwh == null || t.hp_kwh == null) return null;
    const [hc, hp] = t.daily_kwh == null ? [t.hc_kwh, t.hp_kwh] : matchParts(t.daily_kwh, [t.hc_kwh, t.hp_kwh], 2).parts;
    return m.curvePanel.split(fmtKwhExact(hc), fmtKwhExact(hp));
  });
</script>

{#snippet nav()}
  {#if view !== 'day'}
    <!-- In Jour the navigator steps the day; elsewhere these step through the period's complete days. -->
    <div class="nav">
      <button type="button" class="btn btn-icon edged" aria-label={m.curvePanel.prev} aria-disabled={!canPrev} onclick={() => canPrev && onstep(-1)}>
        <span class="flip"><Icon name="chevron" /></span>
      </button>
      <button type="button" class="btn btn-icon edged" aria-label={m.curvePanel.next} aria-disabled={!canNext} onclick={() => canNext && onstep(1)}>
        <Icon name="chevron" />
      </button>
    </div>
  {/if}
{/snippet}

{#snippet body()}
  <div class="body" class:fill style:--chart-h="{chartHeight}px">
    {#if error}
      <!-- Only this panel failed (Maison's notice: what failed, what still works, retry); the board stays. -->
      <Notice title={error} icon="alert">
        <p>{m.energyPage.sectionKept}</p>
        <button type="button" class="btn btn-sm retry" onclick={onretry}>{m.curvePanel.retry}</button>
      </Notice>
    {:else if shown}
      {#if shown.points === 0}
        <p class="muted note">{m.curvePanel.emptyWhy(why ?? m.curvePanel.noLinky)}</p>
      {:else}
        <CurveChart
          intervals={shown.intervals}
          {split}
          kva={shown.power.kva}
          samples={shown.room?.samples ?? null}
          room={roomLabel}
          label={m.curvePanel.chart(fmtDateLong(shown.date))}
          {idle}
          {outdoor}
          height={chartHeight}
          {fill}
          bind:index />
        {#if !shown.complete}<p class="muted note">{m.curvePanel.incomplete(shown.points, halfHoursIn(shown.date))}</p>{/if}
        {#if reconcile}<p class="muted note num">{reconcile}</p>{/if}
        {#if splitLine}
          <p class="muted note num">{splitLine}{#if shown.totals.split_method !== 'curve'}<span class="est">{m.curvePanel.est}</span>{/if}</p>
        {/if}
        {#if shown.intervals.some((i) => i.boundary)}<p class="muted note">{m.curvePanel.boundary}</p>{/if}
      {/if}
    {:else}
      <div class="skeleton inset curve-sk" aria-hidden="true"></div>
    {/if}
  </div>
{/snippet}

<section class="panel wide" class:fill id={ANCHORS.curve} aria-labelledby="{ANCHORS.curve}-title">
  <div class="head">
    <h2 id="{ANCHORS.curve}-title">{m.curvePanel.heading(fmtDateLong(dayIso))}</h2>
    {@render nav()}
  </div>
  {@render body()}
</section>

<style>
  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .nav {
    display: flex;
    gap: 4px;
  }
  .edged {
    border-color: var(--line);
  }
  .flip {
    display: grid;
    transform: scaleX(-1);
  }
  /* The body keeps the chart's height while a day loads, so the panels below never move. */
  .body {
    min-height: calc(var(--chart-h, 140px) + 96px);
  }
  /* Given more height than its content, the panel hands it to the chart (CurveChart's plot is the flexible box). */
  section.fill {
    display: flex;
    flex-direction: column;
  }
  .body.fill {
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  .curve-sk {
    height: calc(var(--chart-h, 140px) + 76px);
  }
  .note {
    font-size: 12px;
    margin: 6px 0 0;
  }
  .est {
    margin-left: 4px;
    color: var(--mu);
  }
  .retry {
    margin-top: 8px;
  }
</style>
