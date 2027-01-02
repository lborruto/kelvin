<!-- Énergie's Résumé (direction-2 §2, « answer, then evidence »): the period's figure (hero 40/600, a Fig whose Fiche
     is the period's inspection with its provenance and every method note), the range with the kWh, the split bar
     (heures creuses hatched / heures pleines), the comparison sentence, then the key figures (Mois complet, Chauffage,
     Heures creuses) linking to their sections. Only the notes that change the figure's meaning stay on screen
     (missing days, prices applied after the fact, a partial radiator sum), each one muted line with an ⓘ. With a
     weather place, one muted line gives the period's outdoor mean and degree days (Plan 14). -->
<script lang="ts">
  import type { EnergyReport, LinkyState } from '#lib/api/types.js';
  import { dataSpan, periodTitle, previousName, spanLabel, type Span, type View } from '#lib/energy.js';
  import { fmtChangeShare, fmtDateLong, fmtDay, fmtDju, fmtTemp, eurDigits, fmtEurAt, fmtEurExact, fmtEurHero, fmtKwhHero, fmtKwhParts, fmtPct, fmtPct1, matchParts } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { inspectBucket } from '#lib/inspector.js';
  import { ENERGY_ANCHORS, ROUTES } from '#lib/paths.js';
  import { provenance } from '#lib/provenance.js';
  import { goToSection } from '#lib/sections.js';
  import { today } from '#lib/today.svelte.js';
  import { weather } from '#lib/stores/weather.svelte.js';
  import Disclosure from './Disclosure.svelte';
  import Fig from './Fig.svelte';
  import Icon from './Icon.svelte';
  import SplitBar from './SplitBar.svelte';
  import Tick from './Tick.svelte';

  interface Props {
    /** The period's report (`main`). */
    report: EnergyReport;
    view: View;
    /** The last day with data: a running period's range stops there. */
    last: string | null;
    /** The period on screen holds the last day with data: the full-month projection is about it. */
    latest?: boolean;
    /** The Linky state (first sync says so instead of « no data »). */
    linkyState?: LinkyState | null;
    /** The last Linky sync (epoch ms), for the Fiche's provenance. */
    syncAt?: number | null;
    /** The first day with data: a period before it offers to go there. */
    first?: string | null;
    ongofirst?: () => void;
    /** A key figure's section is revealed (opened) before the page goes to it. */
    onreveal?: (id: string) => void;
    /** Changes when the next report must not roll its figures (another view, or an answer that was already slow): the
     *  figures are drawn anew instead, so an old figure never crosses the new one. */
    rollKey?: number;
  }
  const PHONE = '(max-width: 639px)';
  let { report, view, last, latest = false, linkyState = null, syncAt = null, first = null, ongofirst, onreveal, rollKey = 0 }: Props = $props();

  let p = $derived(report.period);
  // € when a tariff priced the period, else Linky kWh, else (no Linky) radiator kWh.
  let kind = $derived<'eur' | 'kwh' | 'rad'>(report.tariff && p.eur != null ? 'eur' : report.linky ? 'kwh' : 'rad');
  let figure = $derived(kind === 'eur' ? fmtEurHero(p.eur) : kind === 'kwh' ? fmtKwhHero(p.kwh) : fmtKwhHero(p.radiators?.kwh));
  /** The figure as a number: another period's figure rolls in from the side it moved to (`Tick`). */
  let amount = $derived(kind === 'eur' ? p.eur : kind === 'kwh' ? p.kwh : (p.radiators?.kwh ?? null));
  let split = $derived(p.kwh != null && p.hc_kwh != null && p.hp_kwh != null);
  // L1 at the total's decimals: the parts add up to the kWh shown on the range line.
  let parts = $derived(p.kwh != null ? fmtKwhParts(p.kwh, split ? [p.hc_kwh, p.hp_kwh] : []) : null);
  // The bar's proportions only (the words are the matched kWh): off-peak over off-peak + peak.
  let hcShare = $derived(split && (p.hc_kwh as number) + (p.hp_kwh as number) > 0 ? (p.hc_kwh as number) / ((p.hc_kwh as number) + (p.hp_kwh as number)) : null);
  let range = $derived.by(() => {
    const span = dataSpan(p, last);
    // One measured day in a longer period (the 2nd of a month) is named; a day on its own already is, by the navigator.
    return spanLabel(span) || (span.to < p.to ? m.roomsEnergy.day(fmtDateLong(span.from)) : '');
  });
  let rangeLine = $derived.by(() => {
    if (kind === 'rad') return m.energyUi.radRange(range || fmtDateLong(p.from));
    const kwh = kind === 'eur' && parts ? parts.total : null;
    return [range, kwh].filter(Boolean).join(' · ');
  });
  // « énergie 92,11 € · abonnement 6,29 € »: the two lines of the cost, matched to the total shown (L1).
  let eurParts = $derived.by(() => {
    if (kind !== 'eur' || p.energy_eur == null || p.subscription_eur == null) return null;
    // At the figure's own decimals: cents below 1 000 €, whole euros above (as `fmtEurHero` shows the total).
    const digits = eurDigits(p.eur as number);
    const [energy, subscription] = matchParts(p.eur, [p.energy_eur, p.subscription_eur], digits).parts;
    return m.energyBoard.eurParts(fmtEurAt(energy, digits), fmtEurAt(subscription, digits));
  });
  let prev = $derived(report.comparison.previous);
  // M3: a change only when Plan 5 found enough comparable days; it compares consumption and says so.
  let change = $derived(prev?.comparable ? fmtChangeShare(prev.change) : null);
  // `basis: 'days'` (a custom period) compares with as many days just before; the views here are whole units.
  let prevName = $derived(prev ? (report.comparison.basis === 'days' ? m.hero.sameLength : previousName(view, prev.from)) : '');
  let noData = $derived(report.linky && p.kwh == null);
  // Plan 14: the period's outdoor mean and degree days, one muted line; nothing without a weather place.
  // Plan 15 (spec §7.2): in Mois, the change against the previous month at equal weather (v0.2's comparison) closes
  // the same line, never coloured.
  let adjusted = $derived(view === 'month' ? fmtChangeShare(prev?.weather?.change) : null);
  // The outdoor mean and its degree days are the evidence behind « À météo comparable »: they sit with the other
  // details (the cost's parts, the off-peak split), never on the comparison's own line.
  let outdoorLine = $derived(
    p.outdoor
      ? p.outdoor.mean_c != null
        ? m.weather.heroLine(fmtTemp(p.outdoor.mean_c), p.outdoor.dju != null ? fmtDju(p.outdoor.dju) : null)
        : m.weather.heroNone
      : null
  );
  /** Mois on the latest month: the month’s end as the projection gives it, right under the figure and its days (a phone:
   *  wider boards show it as the « Mois complet » key figure beside the answer). */
  let monthEnd = $derived.by(() => {
    const pm = report.projection?.month;
    if (view !== 'month' || !latest || !pm || pm.key !== p.from.slice(0, 7)) return null;
    const v = kind === 'eur' ? (pm.eur != null ? fmtEurHero(pm.eur) : null) : pm.kwh != null ? fmtKwhHero(pm.kwh) : null;
    return v ? m.hero.monthEnd(m.projection.approx(v)) : null;
  });
  /** A phone: the cost's parts, the split and the weather evidence fold under « Détails », so the first chart shows
   *  sooner (FRONTEND audit §4). Wider boards keep them on screen. */
  let phone = $state(typeof matchMedia === 'function' && matchMedia(PHONE).matches);
  $effect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(PHONE);
    const on = () => (phone = mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  });
  // A period that ends before the first day with data (reached by a drill or a view switch).
  let beforeHistory = $derived(noData && !!first && p.to <= first);

  /** Notes that change what the figure means: on screen (ⓘ) and in the Fiche. */
  let meaning = $derived.by(() => {
    if (noData) return [];
    const out: string[] = [];
    if (p.missing_days > 0) out.push(p.eur != null ? `${m.hero.missing(p.missing_days)} ${m.hero.notCounted}` : m.hero.missing(p.missing_days));
    if (p.retro_priced && p.prices.length) out.push(m.hero.retro(fmtDay(p.prices[0].valid_from)));
    if (p.missing_colour_days > 0) out.push(m.energyTariff.notCounted(p.missing_colour_days));
    // Without Linky the figure is the radiators': a partial or missing sum says so.
    if (p.kwh == null && p.radiators?.coverage != null && p.radiators.coverage < 1) out.push(m.hero.radPartial(fmtPct1(p.radiators.coverage), p.to > today.iso));
    if (kind === 'rad' && !p.radiators) out.push(m.hero.radNone);
    return out;
  });
  /** How it was computed: in the Fiche only. */
  let method = $derived.by(() => {
    if (noData) return [];
    const out: string[] = [];
    if (p.estimated_split) out.push(m.hero.split(p.quality.estimated_days));
    if (p.radiators?.interpolated) out.push(m.hero.interpolated);
    return out;
  });
  let ins = $derived(
    inspectBucket(p, {
      group: view,
      span: { from: p.from, to: p.to },
      linky: report.linky,
      radiators: report.quality.radiators_since != null,
      today: today.iso
    })
  );
  let notes = $derived([...new Set([...meaning, ...method, ...ins.notes])]);
  let prov = $derived(
    kind === 'rad'
      ? provenance('radiator-meter', { nature: p.radiators?.interpolated || p.radiators?.apportioned ? 'estimated' : 'measured' })
      : provenance('linky-day', {
          day: report.last_day,
          syncAt,
          nature: kind === 'eur' ? 'estimated' : 'measured',
          method: kind === 'eur' ? m.energyUi.heroMethod : null
        })
  );
  let title = $derived(periodTitle(view, { from: p.from, to: p.to } as Span));
  let figLabel = $derived(kind === 'eur' ? `${figure} ${m.fiche.est} (${m.hero.estimate})` : figure);

  // The key figures (direction-2 §2): each a link to its section, named « Chauffage, 63 % de la maison ».
  type Key = { id: string; label: string; value: string; sub: string | null };
  // The key column exists whenever Linky has data for the period, whatever figures it holds.
  let keyed = $derived(report.linky && !noData);
  // Three fixed slots (full month, heating, off-peak): a figure the period lacks leaves its slot empty, so stepping
  // to a past month never moves the rows below it.
  let slots = $derived.by((): (Key | null)[] => {
    if (!report.linky || noData) return [];
    const pm = report.projection?.month;
    const month: Key | null =
      latest && pm
        ? { id: ENERGY_ANCHORS.projection, label: m.energyUi.keyMonth, value: m.projection.approx(pm.eur != null ? fmtEurHero(pm.eur) : fmtKwhHero(pm.kwh)), sub: pm.method === 'weather' ? m.weatherCost.projWeather : null }
        : null;
    const h = report.heating;
    const heating: Key | null =
      !h.inconsistent && h.value != null ? { id: ENERGY_ANCHORS.where, label: m.energyUi.keyHeating, value: fmtPct(h.value), sub: m.energyUi.keyHeatingVal } : null;
    const lens = report.hc_lens;
    const offpeak: Key | null =
      report.tariff && report.option !== 'base' && lens?.hc_share != null
        ? {
            id: ENERGY_ANCHORS.offpeak,
            label: m.energyUi.keyOffpeak,
            value: fmtPct(lens.hc_share),
            sub: lens.slot_share != null ? m.energyUi.keyOffpeakVal(fmtPct(lens.slot_share)) : null
          }
        : null;
    return [month, heating, offpeak];
  });
</script>

{#snippet more()}
  {#if eurParts}<p class="parts num">{eurParts}</p>{/if}
  {#if kind === 'rad' && p.radiators?.eur != null}
    <!-- Without Linky: the radiators' € from your tariff, energy only (no bill, no subscription). -->
    <p class="parts num">{m.projection.approx(fmtEurExact(p.radiators.eur))}<span class="tag">{' '}{m.fiche.est}</span>{' · '}{m.energyUi.energyOnly}</p>
  {/if}
  {#if report.linky && parts}
    <SplitBar share={hcShare}
      hc={split ? parts.parts[0] : null} hp={split ? parts.parts[1] : null} />
  {/if}
  <!-- With a weather place the line's height is held (no shift when a period without figures steps in). -->
  {#if outdoorLine}<p class="muted outdoor num">{outdoorLine}</p>
  {:else if weather.on && !phone}<p class="muted outdoor" aria-hidden="true">&nbsp;</p>{/if}
{/snippet}

<section class="panel hero" aria-labelledby="period-label">
 <div class="grid" class:keyed>
  <div class="answer">
    {#if beforeHistory && first}
      <p class="empty">{m.energyUi.noData(title, fmtDateLong(first))}</p>
      <button type="button" class="btn btn-ghost go" onclick={() => ongofirst?.()}>{m.energyUi.goFirst(fmtDay(first))}</button>
    {:else}
      <div class="figline">
        <Fig value={figure} label={figLabel} {title} rows={ins.rows} empty={ins.empty} {notes} provenance={prov} class="hero-fig">
          <span class="big num">{#key rollKey}<Tick text={figure} value={amount} />{/key}</span>{#if kind === 'eur'}<span class="tag" aria-hidden="true">{m.fiche.est}</span>{/if}
        </Fig>
      </div>
      {#if noData}
        <p class="muted line">{linkyState === 'never' ? m.energyUi.firstSync : m.hero.noData}</p>
      {:else}
        {#if rangeLine}<p class="range num">{rangeLine}</p>{/if}
        <!-- On a phone its line is held in every view and period, so going from the running month to a day or an older
             month doesn't pull the board up. -->
        {#if monthEnd && phone}<p class="month-end num">{monthEnd}<span class="est">{' '}{m.fiche.est}</span></p>
        {:else if phone}<p class="month-end" aria-hidden="true">&nbsp;</p>{/if}
        {#if report.linky}
          <!-- Two short lines that can disagree (more energy, but a colder month): each says what it compares. Their room
               is held (two rows with a weather place, the baseline's line) so a period without a comparison moves
               nothing below. -->
          <dl class="cmp" class:hold={weather.on}>
            {#if change && prev}<div><dt>{m.hero.observed}</dt><dd class="num">{change}</dd></div>{/if}
            {#if adjusted && prev}<div><dt>{m.hero.adjusted}</dt><dd class="num">{adjusted}</dd></div>{/if}
          </dl>
          {#if (change || adjusted) && prev}<p class="muted base">{m.hero.baseline(prevName, prev.pairs)}</p>
          {:else}<p class="muted base" aria-hidden="true">&nbsp;</p>{/if}
        {/if}
        {#if phone}
          {#if eurParts || (report.linky && parts) || outdoorLine || (kind === 'rad' && p.radiators?.eur != null)}
            <Disclosure title={m.hero.details} detail class="hero-more">{@render more()}</Disclosure>
          {/if}
        {:else}
          {@render more()}
        {/if}
        {#each meaning as n (n)}<p class="muted note"><Icon name="info" size={14} /><span>{n}</span></p>{/each}
        {#if report.linky && !report.tariff}
          <p class="muted note tariff">{m.energyUi.noTariff} <a class="link" href="{ROUTES.tariff}">{m.energyUi.noTariffCta}</a></p>
        {/if}
      {/if}
    {/if}
  </div>
  {#if keyed}
    <!-- Always three rows high: a period with fewer key figures (a past month, Base) keeps the Résumé's height, so
         the panels below never move when a report arrives. -->
    <ul class="keys">
      {#each slots as k, i (i)}
        {#if !k}<li class="none" aria-hidden="true"></li>{:else}
        <li>
          <a href="#{k.id}" onclick={(e) => goToSection(e, k.id, onreveal)} aria-label={m.energyUi.keyName(k.label, k.sub ? `${k.value} ${k.sub}` : k.value)}>
            <span class="klabel">{k.label}</span>
            <span class="kval"><span class="num v">{#key rollKey}<Tick text={k.value} />{/key}</span>{#if k.sub}<span class="ksub">{k.sub}</span>{/if}</span>
            <span class="chev" aria-hidden="true"><Icon name="chevron" size={16} /></span>
          </a>
        </li>
        {/if}
      {/each}
    </ul>
  {/if}
 </div>
</section>

<style>
  .hero {
    container-type: inline-size;
  }
  .grid {
    display: grid;
    gap: 14px;
  }
  .answer {
    min-width: 0;
  }
  .figline {
    min-height: 52px;
    display: flex;
    align-items: center;
  }
  .hero :global(.fig.hero-fig) {
    display: inline-flex;
    align-items: baseline;
    gap: 8px;
    text-decoration: none;
  }
  /* The dotted underline is on the figure's own text (Tick's cell is an atomic inline: a decoration on .big would
     not reach it). */
  .hero :global(.fig.hero-fig .big .t) {
    text-decoration: underline dotted var(--fa) 1px;
    text-underline-offset: 6px;
  }
  @media (hover: hover) {
    .hero :global(.fig.hero-fig:hover .big .t) {
      text-decoration-color: var(--mu);
    }
  }
  .big {
    font-size: var(--fs-hero);
    font-weight: 600;
    letter-spacing: -0.03em;
    line-height: 1.1;
  }
  .tag {
    font-size: 12px;
    color: var(--mu);
  }
  .range {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--tx);
  }
  .parts {
    margin: 2px 0 12px;
    font-size: 13px;
    color: var(--mu);
  }
  .outdoor {
    min-height: 1.45em;
    margin: 6px 0 0;
    font-size: 13px;
    line-height: 1.45;
  }
  .line {
    margin: 10px 0 0;
    font-size: 13px;
  }
  .month-end {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--tx);
  }
  .month-end .est {
    font-size: 12px;
    color: var(--mu);
  }
  /* « Consommation observée » / « À météo comparable »: label left, change right, one short line each. */
  .cmp {
    display: grid;
    align-content: start;
    gap: 2px;
    min-height: calc(13px * 1.45);
    margin: 10px 0 0;
    font-size: 13px;
    line-height: 1.45;
  }
  .cmp.hold {
    min-height: calc(2 * 13px * 1.45 + 2px);
  }
  .cmp div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  .cmp dt {
    color: var(--mu);
  }
  .cmp dd {
    margin: 0;
    font-weight: 600;
  }
  .base {
    min-height: 1.45em;
    margin: 2px 0 10px;
    font-size: 12px;
    line-height: 1.45;
  }
  /* A narrow phone (320 px) wraps the baseline: its two lines are held. */
  /* Below 640 px the baseline (« par rapport à la semaine précédente, sur 7 jours ») can wrap: hold two lines so a
     view whose report has no comparison (Année) doesn't pull the board up when it lands. */
  @container board (max-width: 639px) {
    .base {
      min-height: 2.9em;
    }
  }
  .hero :global(.hero-more) {
    margin-top: 2px;
  }
  .note {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    margin: 6px 0 0;
    font-size: 12px;
  }
  .note :global(svg) {
    flex: none;
    margin-top: 1px;
  }
  .tariff {
    display: block;
  }
  .link {
    color: var(--tx);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .empty {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }
  .go {
    margin-top: 10px;
  }
  /* Key figures (Tableau « Résumé »): a grouped list on --s2 under the answer, rows 52 px with a chevron; beside the
     answer (hairline-free, same list) when the Résumé is wide (from 640 px of its own width). */
  .keys {
    list-style: none;
    margin: 0;
    padding: 0 14px;
    border-radius: var(--r-group);
    background: var(--s2);
    min-height: calc(3 * 52px + 2px);
  }
  .keys li {
    min-height: 52px;
  }
  .keys li + li {
    border-top: 1px solid var(--line);
  }
  .keys li.none {
    border-top-color: transparent;
  }
  .keys a {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 16px;
    align-items: center;
    gap: 8px;
    box-sizing: border-box;
    height: 52px;
    padding: 4px 0;
    color: var(--tx);
    text-decoration: none;
  }
  .klabel {
    font-size: 13px;
    color: var(--mu);
  }
  .kval {
    display: grid;
    justify-items: end;
  }
  .v {
    font-size: 15px;
    font-weight: 600;
  }
  .ksub {
    font-size: 11px;
    color: var(--mu);
  }
  .chev {
    display: grid;
    color: var(--mu);
    transition: transform var(--t-state) var(--ease-out);
  }
  @media (hover: hover) {
    .keys a:hover .chev {
      transform: translateX(2px);
      color: var(--tx);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .chev {
      transition: none;
    }
  }
  @container (min-width: 640px) {
    .grid.keyed {
      grid-template-columns: minmax(0, 1fr) minmax(220px, 300px);
      gap: 24px;
    }
    .keys {
      align-self: start;
    }
  }
  @container (max-width: 419px) {
    .big {
      font-size: 32px;
    }
  }
  /* A one-column board (a phone; `board` is the page's `.cq`): the answer leads the page, the main chart comes right
     after it, then the key figures as a row of three tiles that jump to their sections. The Résumé's box steps aside
     (`display: contents`) so its two parts are the board's own cells: the answer keeps `order: -1`, the key figures
     keep their place in the DOM, after the leading chart. Nothing is drawn twice; the DOM and its names are unchanged. */
  @container board (max-width: 639px) {
    .hero,
    .grid {
      display: contents;
    }
    .answer {
      order: -1;
      grid-column: 1 / -1;
      padding: 16px 18px;
      border-radius: var(--r-widget);
      background: var(--sheen) var(--s1);
      box-shadow: var(--card-edge);
    }
    /* « Détails » closes the card as on the other cards: a rule above it, level with the card's foot. */
    .answer:has(:global(.hero-more)) {
      padding-bottom: 6px;
    }
    .answer :global(.hero-more) {
      margin-top: 0;
      border-top: 1px solid var(--line);
    }
    .keys {
      grid-column: 1 / -1;
      background: var(--sheen) var(--s1);
      box-shadow: var(--card-edge);
      border-radius: var(--r-widget);
    }
  }
  /* From 340 px of board the three figures sit abreast: label, then the figure and its words, a chevron top right.
     Fixed height, so a period without one of them (an empty tile) moves nothing. */
  @container board (min-width: 340px) and (max-width: 639px) {
    .keys {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--gap-w);
      min-height: 0;
      padding: 0;
      background: none;
    }
    .keys li {
      min-height: 0;
    }
    .keys li + li {
      border-top: 0;
    }
    .keys a {
      grid-template-columns: minmax(0, 1fr) 14px;
      grid-template-rows: auto minmax(0, 1fr);
      align-items: start;
      gap: 2px 4px;
      height: 82px;
      padding: 10px 10px 10px 12px;
      border-radius: var(--r-tile);
      background: var(--sheen) var(--s1);
      box-shadow: var(--card-edge);
      transition: transform var(--t-press) var(--ease-out);
    }
    .keys a:active {
      transform: scale(0.97);
    }
    .klabel {
      font-size: 12px;
      line-height: 1.25;
    }
    /* The figure on the same line in all three tiles, with or without words under it. */
    .kval {
      grid-column: 1 / -1;
      grid-row: 2;
      align-self: end;
      align-content: start;
      justify-items: start;
      min-height: calc(16px * 1.2 + 11px * 1.3);
    }
    .v {
      font-size: 16px;
      line-height: 1.2;
    }
    .ksub {
      line-height: 1.3;
    }
    .chev {
      grid-column: 2;
      grid-row: 1;
    }
    .chev :global(svg) {
      width: 14px;
      height: 14px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .keys a {
      transition: none;
    }
    .keys a:active {
      transform: none;
    }
  }
</style>
