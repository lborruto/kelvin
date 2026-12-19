<!-- The month so far (Tableau §3 « BillWidget »): « Octobre, jusqu’au 15 », the € with the subscription (kWh
     without a tariff), the month's end ≈ (the report's projection, « est. »), the days Linky has measured out of the month's (never the
     calendar's progress: the figure stops at the last measured day, so does the bar) and last month's figure. A Fig: the exact parts in its Fiche, Linky and the tariff as its source. Hidden by the
     caller without Linky. `compact` is the phone's half-width card. Its amount is drawn only when the report is
     the title's month (CODE §1: never December's € under January), else « — »; `asOf` (the last good reading kept
     while a refresh fails) says how old it is. -->
<script lang="ts">
  import type { EnergyReport } from '#lib/api/types.js';
  import { fmtAgo, fmtEurExact, fmtEurHero, fmtKwhExact, fmtKwhHero, monthTitle, monthWord } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { monthSpan } from '#lib/dashboard.js';
  import { ENERGY_ANCHORS, ROUTES } from '#lib/paths.js';
  import { provenance } from '#lib/provenance.js';
  import Fig from '../Fig.svelte';
  import Widget from '../Widget.svelte';

  interface Props {
    report: EnergyReport;
    todayIso: string;
    now: number;
    compact?: boolean;
    span?: 1 | 2;
    /** When the shown report last answered, given while its refresh fails (epoch ms). */
    asOf?: number | null;
  }
  let { report, todayIso, now, compact = false, span = 1, asOf = null }: Props = $props();
  let s = $derived(monthSpan(todayIso));
  /** The report is the title's month: only then are its figures drawn. */
  let same = $derived(report.period?.from === s.from);
  let age = $derived(asOf != null ? m.maison.billAsOf(fmtAgo(asOf, now)) : null);
  let p = $derived(report.period);
  let priced = $derived(report.tariff && p.eur != null);
  let last = $derived(same && report.last_day && report.last_day >= s.from ? Number(report.last_day.slice(8, 10)) : null);
  let title = $derived(last ? m.maison.billTitle(monthTitle(s.from), last) : monthTitle(s.from));
  let figure = $derived(priced ? fmtEurHero(p.eur) : fmtKwhHero(p.kwh));
  let pm = $derived(same && report.projection?.month.key === s.from.slice(0, 7) ? report.projection.month : null);
  let end = $derived(pm ? (priced && pm.eur != null ? fmtEurHero(pm.eur) : pm.kwh != null && !priced ? fmtKwhHero(pm.kwh) : null) : null);
  let prev = $derived(!same ? null : report.buckets.find((b) => b.key.startsWith(s.prevFrom.slice(0, 7))) ?? null);
  let prevText = $derived(prev ? (priced ? (prev.eur != null ? fmtEurExact(prev.eur) : null) : prev.kwh != null ? fmtKwhExact(prev.kwh) : null) : null);
  let rows = $derived(
    priced
      ? [
          { label: m.maison.billEnergy, value: fmtEurExact(p.energy_eur) },
          { label: m.maison.billSubscription, value: fmtEurExact(p.subscription_eur) },
          { label: m.maison.billTotal, value: fmtEurExact(p.eur) },
          { label: m.maison.billKwh, value: fmtKwhExact(p.kwh) }
        ]
      : [{ label: m.maison.billKwh, value: fmtKwhExact(p.kwh) }]
  );
  // Plan 15 (spec §7.3): the month end « selon la météo » says its method in the Fiche.
  let allRows = $derived(pm?.method === 'weather' ? [...rows, { label: m.maison.billMethod, value: m.weatherCost.projWeather }] : rows);
  let prov = $derived(provenance('linky-day', { day: report.last_day }, now));
  /** Days measured this month: the same last day as the title, so the bar and the figure cover one period. */
  let measured = $derived(last ?? 0);
  let pct = $derived(Math.min(100, Math.max(0, (measured / s.days) * 100)));
</script>

<Widget {title} aside={compact ? undefined : (age ?? (priced ? m.maison.billSub : undefined))} {span} pad={compact ? 'sm' : 'md'} class="bill">
  <div class="fig-row">
    <span class="big num" class:compact>{#if same}<Fig value={figure} {title} rows={allRows} provenance={prov} />{:else}—{/if}</span>
    {#if end && !compact}<a class="end muted" href="{ROUTES.energy}#{ENERGY_ANCHORS.projection}">{m.maison.billEnd(end)} <span class="note">{m.fiche.est}</span></a>{/if}
  </div>
  {#if end && compact}<p class="note end-c">{m.maison.billEnd(end)} {m.fiche.est}</p>{/if}
  {#if age && compact}<p class="note end-c age">{age}</p>{/if}
  <div class="bar" role="img" aria-label={m.maison.billProgress(measured, s.days)}><i style:width="{pct}%"></i></div>
  {#if !compact}
    <p class="foot note"><span>{m.maison.billDays(measured, s.days)}</span>{#if prevText}<span>{m.maison.billPrev(monthWord(s.prevFrom), prevText)}</span>{/if}</p>
  {/if}
</Widget>

<style>
  p {
    margin: 0;
  }
  .fig-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    min-width: 0;
  }
  .big {
    font-size: 34px;
    font-weight: 600;
    letter-spacing: -0.03em;
    line-height: 1.15;
    white-space: nowrap;
  }
  .big.compact {
    font-size: 26px;
  }
  .end {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 14px;
    text-decoration: none;
  }
  .end-c {
    margin-top: 4px;
  }
  .bar {
    height: 10px;
    margin-top: 12px;
    overflow: hidden;
    border-radius: var(--r-pill);
    background: var(--s2);
  }
  :global(.w.sm) .bar {
    height: 6px;
  }
  .bar i {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--tx);
    /* The month's progress fills from its start once, when the widget is first drawn. */
    transform-origin: 0 50%;
    animation: kv-fill var(--t-data) var(--ease-out) backwards;
  }
  @media (prefers-reduced-motion: reduce) {
    .bar i {
      animation: kv-fade-in var(--t-state) ease backwards;
    }
  }
  .foot {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    margin-top: 6px;
  }
</style>
