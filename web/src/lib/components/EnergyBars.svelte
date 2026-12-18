<script lang="ts" module>
  /** Show every nth axis label so each keeps at least 44 px; about ten labels until the width is known. */
  export function labelEvery(count: number, width: number): number {
    return Math.max(1, Math.ceil(width > 0 ? (count * 44) / width : count / 10));
  }
</script>

<script lang="ts">
  import { scaleBand, scaleLinear } from 'd3-scale';
  import { tick, untrack } from 'svelte';
  import type { TransitionConfig } from 'svelte/transition';
  import ChartInspector from './ChartInspector.svelte';
  import { cardLeft, nearestIndex, stepIndex, swipeDirection } from '#lib/chart.js';
  import type { TempoColour } from '#lib/api/types.js';
  import { SERIES_HATCH } from '#lib/energy.js';
  import { fmtFixed, fmtKwh, fmtTemp, fmtTempTick } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { inspectionTable, type Inspection } from '#lib/inspector.js';
  import { desktop } from '#lib/media.svelte.js';
  import { linePaths, maxTicks, tempScale, type Pt, type TempValue } from '#lib/outdoorLine.js';
  import { dur, easeOut, reducedMotion, T } from '#lib/motion.js';
  import { announcer } from '#lib/stores/announcer.svelte.js';
  import TempoDot from './TempoDot.svelte';

  interface Group {
    label: string;
    /** null = no data (never drawn as zero). */
    parts: { key: string; value: number | null }[];
  }
  interface Overlay {
    label: string;
    values: (number | null)[];
    color: string;
  }
  interface Props {
    groups: Group[];
    colors: Record<string, string>;
    unit: string;
    label: string;
    names?: Record<string, string>;
    overlay?: Overlay | null;
    /** Per group (same order): the inspector, the hidden table row and the bar's spoken name. */
    details?: Inspection[] | null;
    /** The pinned bar (click, tap or keyboard); null when none. */
    selected?: number | null;
    /** Enter on a bar, or the inspector's action. */
    ondrill?: ((i: number) => void) | null;
    drillLabel?: ((i: number) => string | null) | null;
    /** A horizontal swipe on a touch screen: −1 previous period, +1 next. */
    onswipe?: ((dir: -1 | 1) => void) | null;
    /** The plot's height in px (Tableau: taller where the chart spans two columns). */
    height?: number;
    /** Per group: its Tempo day colour, a dot under the bar (null: colour unknown, a dashed dot; undefined: no dot).
     * Only under a Tempo tariff, never otherwise. */
    tempo?: (TempoColour | null | undefined)[] | null;
    /** A projection drawn as a dashed outline on one bar (Année: the running month to its estimate). */
    ghost?: { index: number; value: number } | null;
    /** The outdoor temperature, one value per group (same order), on its own °C axis at the right; null hides the
     *  line and its axis. A forecast value is drawn dashed and lighter. */
    line?: TempValue[] | null;
    /** Where the bars came from: +1 after « next period » (they arrive from the right, the old ones leave to the
     *  left), −1 after « previous », 0 for anything else (a plain cross-fade under the growing bars). */
    dir?: -1 | 0 | 1;
    /** An incomplete period: the last group with a measurement (a dashed rule after it, « jusqu’au 17/12 ») and what
     *  the empty groups after it are (« prévision météo » when the outdoor line forecasts them, else « à venir »).
     *  Nothing is drawn for those groups: never a zero. */
    measuredTo?: { index: number; day: string; forecast: boolean } | null;
  }
  let {
    groups,
    colors,
    unit,
    label,
    names = {},
    overlay = null,
    details = null,
    selected = $bindable(null),
    ondrill = null,
    drillLabel = null,
    onswipe = null,
    height = 160,
    tempo = null,
    ghost = null,
    line = null,
    dir = 0,
    measuredTo = null
  }: Props = $props();

  const uid = $props.id();
  /** Drawn at its measured width, so bars keep their height and corners on a phone. */
  let width = $state(0);
  let W = $derived(width > 0 ? width : 600);
  let H = $derived(height);
  // The kWh labels in the left gutter (ink), the °C labels in the right one (the line's colour) while the line is on.
  let PAD = $derived({ top: 18, right: line ? 30 : 0, bottom: 2, left: 34 });

  let x = $derived(scaleBand<string>().domain(groups.map((g) => g.label)).range([PAD.left, W - PAD.right]).paddingInner(0.25).paddingOuter(0.125));
  let overlayMax = $derived(Math.max(0, ...(overlay?.values ?? []).map((v) => v ?? 0)));
  const total = (g: Group) => g.parts.reduce((a, p) => a + (p.value ?? 0), 0);
  let max = $derived(Math.max(0.1, overlayMax, ghost?.value ?? 0, ...groups.map(total)));
  let y = $derived(scaleLinear().domain([0, max]).nice().range([H - PAD.bottom, PAD.top]));
  let nTicks = $derived(maxTicks(W));
  let yTicks = $derived(y.ticks(nTicks));
  let yDigits = $derived.by(() => {
    const step = yTicks.length > 1 ? yTicks[1] - yTicks[0] : 1;
    return Math.min(2, Math.max(0, -Math.floor(Math.log10(step) + 1e-9))) as 0 | 1 | 2;
  });
  // The outdoor line: its own scale (whole degrees, padded), never the kWh one.
  let tScale = $derived(line ? tempScale(line.map((p) => p.v), nTicks) : null);
  let tY = $derived(tScale ? scaleLinear().domain([tScale.lo, tScale.hi]).range([H - PAD.bottom, PAD.top]) : null);
  let axisWidth = $state(0);
  let every = $derived(labelEvery(groups.length, axisWidth));
  let keys = $derived([...new Set(groups.flatMap((g) => g.parts.map((p) => p.key)))]);
  let centers = $derived(groups.map((g) => (x(g.label) ?? 0) + x.bandwidth() / 2));
  let tPts = $derived<(Pt | null)[]>(
    line && tY ? line.map((p, i) => (p.v != null && i < centers.length ? { x: centers[i], y: tY(p.v), kind: p.kind } : null)) : []
  );
  let tPaths = $derived(linePaths(tPts));
  /** A dot on every point while the bars are few (a week, a year); on a month, only where a day stands alone. */
  let tDots = $derived(groups.length <= 12 ? tPts.filter((p): p is Pt => !!p) : tPaths.dots);
  let lineSentence = $derived.by(() => {
    const vs = (line ?? []).filter((p) => p.v != null);
    if (!vs.length) return null;
    const lo = fmtTemp(Math.min(...vs.map((p) => p.v!)));
    const hi = fmtTemp(Math.max(...vs.map((p) => p.v!)));
    return vs.some((p) => p.kind === 'fc') ? m.outdoorLine.rangeForecast(lo, hi) : m.outdoorLine.range(lo, hi);
  });

  /** The rule between the last measured group and the first one to come, with the words that fit on each side. */
  let edge = $derived.by(() => {
    if (!measuredTo || measuredTo.index < 0 || measuredTo.index >= groups.length - 1) return null;
    const g = groups[measuredTo.index];
    const at = (x(g.label) ?? 0) + x.bandwidth() + (x.step() - x.bandwidth()) / 2;
    const left = m.bars.measuredTo(measuredTo.day);
    const right = measuredTo.forecast ? m.bars.weatherAhead : m.bars.ahead;
    // About 6 px a character at 10.5 px: a label that does not fit its side is left out (the rule stays).
    const fits = (t: string, room: number) => t.length * 6 + 8 <= room;
    return {
      x: at,
      left: fits(left, at - PAD.left) ? left : null,
      right: fits(right, W - PAD.right - at) ? right : null,
      spoken: m.bars.measuredSpoken(measuredTo.day)
    };
  });
  function stacks(g: Group) {
    let acc = 0;
    return g.parts.flatMap((p) => {
      if (p.value == null || p.value <= 0) return [];
      const y0 = acc;
      acc += p.value;
      return [{ key: p.key, value: p.value, y0, y1: acc }];
    });
  }
  // An interior bucket with no data (data on both sides) gets a faint baseline tick, so a gap
  // never reads as a zero. Leading and trailing empties stay blank.
  let gaps = $derived.by(() => {
    const missing = groups.map((g) => g.parts.every((p) => p.value == null));
    const first = missing.indexOf(false);
    const last = missing.lastIndexOf(false);
    return groups.filter((_, i) => missing[i] && first >= 0 && i > first && i < last);
  });
  /** A bar's place in the left-to-right sweep (0–1): its arrival is delayed by that share of 160 ms. */
  const sweep = (i: number) => (groups.length > 1 ? i / (groups.length - 1) : 0);
  // Period continuity: another set of bars (new signature) replaces the marks as a whole. The old set leaves fast
  // (a fade, sliding a few px away from where the new one comes from); the new set grows (CSS, above) and, after
  // ‹ or ›, slides in from that side. Transform and opacity on one <g>; the plot's box never changes.
  const SLIDE = 16;
  /** The direction the current set came from, fixed when it arrives (a later `dir` never restarts its animations).
   *  A set that slides in after ‹ › arrives by that slide alone: its bars do not also grow from the baseline, so the
   *  swap reads as one move with no empty frame between the two sets. */
  let setDir = $derived.by(() => {
    void signature;
    return untrack(() => (reducedMotion() ? 0 : dir));
  });
  function arrive(_n: Element, { dir: d }: { dir: number }): TransitionConfig {
    if (reducedMotion() || !d) return { duration: 0 };
    return { duration: T.enter, easing: easeOut, css: (t, u) => `opacity: ${t}; transform: translateX(${d * u * SLIDE}px)` };
  }
  function leave(_n: Element, { dir: d }: { dir: number }): TransitionConfig {
    if (reducedMotion()) return { duration: 0 };
    return { duration: dur(T.exit), css: (t, u) => `opacity: ${t}; transform: translateX(${-d * u * SLIDE}px)` };
  }
  const fmt = (v: number) => (unit === 'kWh' ? fmtKwh(v) : `${v} ${unit}`);
  const valueOf = (g: Group, key: string) => g.parts.find((p) => p.key === key)?.value ?? null;
  const cell = (v: number | null | undefined) => (v == null ? '—' : fmt(v));

  // ---- Selection (spec §3.2.3): hover shows, click / tap / keyboard pins, Esc clears. ----
  let plot: HTMLDivElement | undefined = $state();
  let buttons: HTMLButtonElement[] = $state([]);
  let hover = $state<number | null>(null);
  /** The roving tab stop; the last bar until the user moves. */
  let focusIdx = $state<number | null>(null);
  let focused = $state(false);
  /** Esc hides the inspector of the focused bar until the next move. */
  let quiet = $state(false);
  /** The card's bar while keyboard focus is inside the card: it stays mounted and in place until focus leaves it. */
  let held = $state<number | null>(null);
  let stop = $derived(Math.min(selected ?? focusIdx ?? groups.length - 1, groups.length - 1));
  // A pinned bar keeps the card (hover then only highlights), so the pointer can always travel to its action;
  // with nothing pinned the card follows the hover, else the focused bar.
  let active = $derived(details ? (held ?? selected ?? hover ?? (focused && !quiet ? stop : null)) : null);
  let inspected = $derived(desktop.matches ? active : selected);
  let mode = $derived<'card' | 'sheet'>(desktop.matches ? 'card' : 'sheet');
  let table = $derived(details ? inspectionTable(groups.map((g, i) => ({ head: g.label, ins: details[i] }))) : null);

  function plotX(e: PointerEvent): number {
    const r = plot!.getBoundingClientRect();
    return (e.clientX - r.left) * (r.width > 0 ? W / r.width : 1);
  }
  /** The pinned card is inside the plot: the pointer on it stays with it (no re-aim, no unpin), so its action is clickable. */
  const onCard = (e: PointerEvent) => e.target instanceof Element && !!e.target.closest('.inspector');
  let down: { x: number; y: number } | null = null;
  function onpointermove(e: PointerEvent) {
    if (details && e.pointerType === 'mouse' && !onCard(e)) hover = nearestIndex(centers, plotX(e));
  }
  function onpointerleave() {
    hover = null;
  }
  function onpointerdown(e: PointerEvent) {
    down = { x: e.clientX, y: e.clientY };
  }
  function onpointerup(e: PointerEvent) {
    const d = down;
    down = null;
    if (!details || onCard(e)) return;
    if (d && e.pointerType !== 'mouse' && onswipe) {
      const dir = swipeDirection(e.clientX - d.x, e.clientY - d.y);
      if (dir) {
        onswipe(dir);
        return;
      }
    }
    const i = nearestIndex(centers, plotX(e));
    if (i == null) return;
    choose(i);
    // Focus does not move on a tap or click, so the live region says what was pinned.
    if (selected === i && details[i]) announcer.say(details[i].spoken);
  }
  /** Pin bar i, or unpin it when it already is (a second tap closes the sheet). */
  function choose(i: number) {
    selected = selected === i ? null : i;
    focusIdx = i;
    quiet = false;
  }
  // New bars (another period, a drill, a swipe): nothing of the old ones stays pinned or held. Keyed by label, the old
  // buttons and the card leave the DOM, so a focus inside the chart moves to the new tab stop instead of falling to <body>.
  let signature = $derived(groups.map((g) => g.label).join('|'));
  let shownSignature = untrack(() => signature);
  $effect.pre(() => {
    const sig = signature;
    if (sig === shownSignature) return;
    shownSignature = sig;
    untrack(() => {
      const hadFocus = !!plot && plot.contains(document.activeElement);
      selected = null;
      held = null;
      hover = null;
      focusIdx = null;
      quiet = false;
      if (hadFocus) void tick().then(() => buttons[stop]?.focus());
    });
  });

  /** A bar's drill action: Enter runs it; without one, Enter pins the bar (opens or keeps its card). */
  const canDrill = (i: number) => !!ondrill && (drillLabel ? drillLabel(i) != null : true);
  function onkeydown(e: KeyboardEvent, i: number) {
    if (e.key === 'Escape') {
      if (selected != null || !quiet) {
        e.preventDefault();
        selected = null;
        hover = null;
        quiet = true;
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (canDrill(i)) ondrill!(i);
      else {
        selected = i;
        focusIdx = i;
        quiet = false;
      }
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const n = stepIndex(e.key, i, groups.length);
    if (n == null) return;
    e.preventDefault();
    focusIdx = n;
    selected = n;
    quiet = false;
    // The newly focused bar's name carries its values: one channel, no live-region echo.
    buttons[n]?.focus();
  }
  const inCard = (n: EventTarget | null) => n instanceof Element && !!n.closest('.inspector');
  function onfocusin(e: FocusEvent) {
    focused = true;
    if (inCard(e.target) && held == null) held = active;
  }
  function onfocusout(e: FocusEvent) {
    const to = e.relatedTarget as Node | null;
    if (!plot?.contains(to)) focused = false;
    if (!inCard(to)) held = null;
  }
  /** Esc inside the card or sheet: it closes, quiet until the next move, and focus goes back to its bar. */
  function close() {
    const i = active ?? selected ?? stop;
    focusIdx = i;
    selected = null;
    hover = null;
    held = null;
    quiet = true;
    // The card is still in the DOM: focus moves before it leaves, so it never falls to <body>.
    buttons[i]?.focus();
  }
  function actionFor(i: number | null) {
    if (i == null || !ondrill || !drillLabel) return null;
    const l = drillLabel(i);
    return l ? { label: l, run: () => ondrill(i) } : null;
  }
</script>

{#snippet outline(i: number, cls: string)}
  {@const g = groups[i]}
  {@const top = Math.max(total(g), overlay?.values[i] ?? 0)}
  <rect class={cls} x={(x(g.label) ?? 0) - 2} width={x.bandwidth() + 4}
    y={top > 0 ? y(top) - 2 : H - PAD.bottom - 6} height={top > 0 ? H - PAD.bottom - y(top) + 4 : 8} rx="3" />
{/snippet}

{#if !groups.length}
  <p class="muted empty">{m.bars.empty}</p>
{:else}
  <!-- Pointer selection is a convenience for mouse and touch; the keyboard uses the bar buttons below. -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="plot"
    class:interactive={!!details}
    bind:this={plot}
    bind:clientWidth={width}
    {onpointermove}
    {onpointerleave}
    {onpointerdown}
    {onpointerup}
    {onfocusin}
    {onfocusout}>
    <svg viewBox="0 0 {W} {H}" width={W} height={H} role="img" aria-label={lineSentence ? `${label}. ${lineSentence}` : label}>
      {#if edge}<desc>{edge.spoken}</desc>{/if}
      {#each yTicks as t (t)}
        <line class="grid" x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
        <text class="yl" x={PAD.left - 6} y={y(t) + 3.5} text-anchor="end">{fmtFixed(t, yDigits)}</text>
      {/each}
      <text class="unit" x={PAD.left - 6} y="9" text-anchor="end">{unit}</text>
      {#if tScale && tY}
        <!-- The °C axis: its own ticks, labelled at the right in the line's colour (no grid of its own). -->
        {#each tScale.ticks as t (t)}
          <text class="tl" x={W - PAD.right + 6} y={tY(t) + 3.5}>{m.outdoorLine.tick(fmtTempTick(t))}</text>
        {/each}
        <text class="unit t" x={W - PAD.right + 6} y="9">{m.outdoorLine.unitTemp}</text>
      {/if}
      {#key signature}
      <g class="set" class:slid={setDir !== 0} in:arrive={{ dir }} out:leave={{ dir }}>
      {#each groups as g, gi (g.label)}
        <!-- One layer per bar: its parts grow together from the baseline (a part growing alone floats above the gap). -->
        <g class="bar" style:--p={sweep(gi)}>
        {#each stacks(g) as s (s.key)}
          <!-- A part above another leaves a 1 px knockout (the panel shows through) between them. -->
          {@const h = Math.max(0, y(s.y0) - y(s.y1) - (s.y0 > 0 ? 1 : 0))}
          <rect class="part" x={x(g.label)} width={x.bandwidth()} y={y(s.y1)} height={h}
            style:fill={colors[s.key] ?? 'var(--mu)'} rx="2" />
          {#if SERIES_HATCH[s.key]}
            <!-- Heures creuses carry the hatch: the pair never rests on colour alone (DESIGN « Tariff blues »). -->
            <rect class="part hatch" x={x(g.label)} width={x.bandwidth()} y={y(s.y1)} height={h} fill="url(#hc-hatch)" rx="2" />
          {/if}
        {/each}
        </g>
      {/each}
      {#if ghost && groups[ghost.index] && ghost.value > 0}
        {@const g = groups[ghost.index]}
        <!-- The estimate, never a measurement: a dashed outline only (its words say « ≈ » and « est. »). -->
        <rect class="ghost" x={(x(g.label) ?? 0) + 0.5} width={Math.max(0, x.bandwidth() - 1)} y={y(ghost.value)} height={Math.max(0, H - PAD.bottom - y(ghost.value))} rx="2" />
      {/if}
      {#each gaps as g (g.label)}
        <line class="gap" x1={x(g.label)} x2={(x(g.label) ?? 0) + x.bandwidth()} y1={H - PAD.bottom - 1} y2={H - PAD.bottom - 1} />
      {/each}
      {#if edge}
        <!-- The last measured day, then what comes after it: the blank is time still to come, not missing energy. -->
        <g class="edge" aria-hidden="true">
          <line class="edge-rule" x1={edge.x} x2={edge.x} y1={PAD.top - 4} y2={H - PAD.bottom} />
          {#if edge.left}<text class="edge-t" x={edge.x - 4} y="9" text-anchor="end">{edge.left}</text>{/if}
          {#if edge.right}<text class="edge-t ahead" class:fc={measuredTo?.forecast} x={edge.x + 4} y="9">{edge.right}</text>{/if}
        </g>
      {/if}
      {#if line && (tPaths.solid || tPaths.dashed || tDots.length)}
        <!-- The outdoor line above the bars, on a subtle halo; the radiator marks come after, so their knockout cuts it
             and the two never merge. -->
        <g class="temp" aria-hidden="true">
          {#if tPaths.solid}<path class="t-halo" d={tPaths.solid} /><path class="t-line draw" d={tPaths.solid} pathLength="1" />{/if}
          {#if tPaths.dashed}<path class="t-halo" d={tPaths.dashed} /><path class="t-line fc" d={tPaths.dashed} />{/if}
          {#each tDots as p, i (i)}
            <circle class="t-dot-halo" cx={p.x} cy={p.y} r="4" /><circle class="t-dot" class:fc={p.kind === 'fc'} cx={p.x} cy={p.y} r="2.5" />
          {/each}
        </g>
      {/if}
      {#if overlay}
        {#each groups as g, i (g.label)}
          {@const v = overlay.values[i]}
          {#if v != null && v > 0}
            <!-- A knockout under the mark keeps it legible on any bar colour. -->
            <line class="knock" x1={x(g.label)} x2={(x(g.label) ?? 0) + x.bandwidth()} y1={y(v)} y2={y(v)} />
            <line class="mark" x1={x(g.label)} x2={(x(g.label) ?? 0) + x.bandwidth()} y1={y(v)} y2={y(v)} style:stroke={overlay.color} />
          {/if}
        {/each}
      {/if}
      </g>
      {/key}
      {#if active != null && groups[active]}
        <!-- The inspected (pinned, hovered or focused) bar: a 1 px ink outline; a missing bar outlines its baseline. -->
        {@render outline(active, 'sel')}
        {#if tPts[active]}
          {@const p = tPts[active]}
          <!-- Its outdoor point, ringed in ink: the value the inspector reads. -->
          <circle class="t-sel" cx={p.x} cy={p.y} r="4" />
        {/if}
      {/if}
      {#if details && hover != null && hover !== active && groups[hover]}
        <!-- While a bar is pinned, the hovered one is only highlighted (muted outline); the card stays. -->
        {@render outline(hover, 'hov')}
      {/if}
    </svg>
    {#if details}
      <div class="keys" role="group" aria-label={m.bars.bars(label)}>
        {#each groups as g, i (g.label)}
          <button
            bind:this={buttons[i]}
            type="button"
            class="key"
            tabindex={i === stop ? 0 : -1}
            style:left="{((x(g.label) ?? 0) / W) * 100}%"
            style:width="{(x.bandwidth() / W) * 100}%"
            aria-label={details[i]?.spoken ?? g.label}
            aria-pressed={selected === i}
            aria-controls={inspected === i ? `${uid}-inspector` : undefined}
            onclick={() => choose(i)}
            onkeydown={(e) => onkeydown(e, i)}></button>
        {/each}
      </div>
      {#if mode === 'card' && active != null && details[active]}
        <ChartInspector
          ins={details[active]}
          mode="card"
          id="{uid}-inspector"
          left={cardLeft(x(groups[active].label) ?? 0, x.bandwidth(), W)}
          pinned={selected === active}
          action={actionFor(active)}
          onclose={close} />
      {/if}
    {/if}
  </div>
  <div class="axis" bind:clientWidth={axisWidth} style:grid-template-columns="repeat({groups.length}, 1fr)"
    style:padding-left="{PAD.left}px" style:padding-right="{PAD.right}px" aria-hidden="true">
    {#each groups as g, gi (g.label)}
      <span class="cell">{#if gi % every === 0}<span class="tick">{g.label}</span>{/if}</span>
    {/each}
  </div>
  {#if tempo}
    <div class="dots" style:grid-template-columns="repeat({groups.length}, 1fr)" style:padding-left="{PAD.left}px"
      style:padding-right="{PAD.right}px" aria-hidden="true">
      {#each groups as g, gi (g.label)}<span class="cell">{#if tempo[gi] !== undefined}<TempoDot colour={tempo[gi] ?? null} />{/if}</span>{/each}
    </div>
  {/if}
  {#if details && mode === 'sheet' && selected != null && details[selected]}
    <ChartInspector ins={details[selected]} mode="sheet" id="{uid}-inspector" pinned action={actionFor(selected)} onclose={close} />
  {/if}
  <!-- A table cannot shrink to 1 px: the wrapper hides it without widening or lengthening the page. -->
  <div class="visually-hidden"><table>
    <caption>{label}</caption>
    {#if table}
      <thead>
        <tr><th scope="col">{m.bars.period}</th>{#each table.columns as c (c.key)}<th scope="col">{c.label}</th>{/each}</tr>
      </thead>
      <tbody>
        {#each table.rows as r, i (i)}
          <tr><th scope="row">{r.head}</th>{#each r.cells as c, j (j)}<td>{c}</td>{/each}</tr>
        {/each}
      </tbody>
    {:else}
      <thead>
        <tr>
          <th scope="col">{m.bars.period}</th>
          {#each keys as k (k)}<th scope="col">{names[k] ?? k}</th>{/each}
          {#if overlay}<th scope="col">{overlay.label}</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each groups as g, i (g.label)}
          <tr>
            <th scope="row">{g.label}</th>
            {#each keys as k (k)}<td>{cell(valueOf(g, k))}</td>{/each}
            {#if overlay}<td>{cell(overlay.values[i])}</td>{/if}
          </tr>
        {/each}
      </tbody>
    {/if}
  </table></div>
{/if}

<style>
  .plot {
    position: relative;
    min-width: 0;
  }
  /* Vertical scrolling stays with the page; horizontal moves come to the chart (tap, swipe). */
  .plot.interactive {
    touch-action: pan-y;
    cursor: pointer;
  }
  svg {
    display: block;
    max-width: 100%;
    overflow: visible;
  }
  /* Data arrival, once per set of bars (bars are keyed by label, the set by its signature): the bars grow from the
     baseline, swept left to right over 160 ms; the outdoor line draws over them and the radiator marks fade in last.
     520 ms in all (--t-focal). A re-render of the same bars replays nothing. */
  .bar {
    transform-box: fill-box;
    transform-origin: bottom;
    animation: kv-grow var(--t-data) var(--ease-out) both;
    animation-delay: calc(var(--p, 0) * 160ms);
  }
  .mark,
  .knock,
  .ghost {
    animation: kv-fade-in var(--t-state) ease both;
    animation-delay: 360ms;
  }
  .knock {
    stroke: var(--s1);
    stroke-width: 4;
    stroke-linecap: round;
  }
  /* After ‹ ›: the set slides in whole (`arrive`), every mark already drawn. */
  .set.slid .bar,
  .set.slid .mark,
  .set.slid .knock,
  .set.slid .ghost,
  .set.slid .t-line.draw,
  .set.slid .t-halo,
  .set.slid .t-line.fc,
  .set.slid .t-dot,
  .set.slid .t-dot-halo {
    animation: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .bar {
      animation: kv-fade-in var(--t-exit) linear both;
    }
    .mark,
    .knock,
    .ghost {
      animation: none;
    }
  }
  .grid {
    stroke: var(--line);
    stroke-width: 1;
  }
  /* The selection outline: ink, 1 px, never animated (it follows the pointer). */
  .sel,
  .hov {
    fill: none;
    stroke: var(--tx);
    stroke-width: 1;
    pointer-events: none;
  }
  .hov {
    stroke: var(--mu);
  }
  /* The keyboard's bar buttons: invisible boxes over each bar, full column height. The pointer
     goes to the plot (nearest bar wins), so these never steal a tap. */
  .keys {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .key {
    position: absolute;
    top: 0;
    height: 100%;
    padding: 0;
    border: 0;
    border-radius: 3px;
    background: none;
    pointer-events: none;
  }
  .axis {
    display: grid;
    margin-top: 4px;
  }
  .cell {
    display: flex;
    justify-content: center;
    min-width: 0;
  }
  .tick {
    color: var(--fa);
    font-size: 11px;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .ghost {
    fill: none;
    stroke: var(--mu);
    stroke-width: 1;
    stroke-dasharray: 3 3;
    pointer-events: none;
  }
  .dots {
    display: grid;
    margin-top: 4px;
    min-height: 10px;
  }
  .edge-rule {
    stroke: var(--mu);
    stroke-width: 1;
    stroke-dasharray: 2 3;
  }
  .edge-t {
    font-size: 10.5px;
    fill: var(--mu);
  }
  .edge-t.ahead {
    fill: var(--fa);
  }
  /* The forecast's words in the outdoor line's colour: the dashed line they name is weather, not energy. */
  .edge-t.ahead.fc {
    fill: var(--outdoor);
  }
  .gap {
    stroke: var(--fa);
    stroke-width: 2;
    stroke-dasharray: 3 3;
  }
  .mark {
    stroke-width: 2.5;
    stroke-linecap: round;
  }
  /* Axis labels: kWh in ink on the left, °C in the outdoor line's colour on the right (DESIGN « EnergyBars »). */
  .yl,
  .tl,
  .unit {
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .yl {
    fill: var(--tx);
  }
  .unit {
    font-size: 10px;
    fill: var(--mu);
  }
  .tl,
  .unit.t {
    fill: var(--outdoor);
  }
  .temp {
    pointer-events: none;
  }
  .t-line.draw {
    animation: kv-draw var(--t-data) var(--ease-out) 160ms both;
  }
  .t-halo,
  .t-line.fc,
  .t-dot,
  .t-dot-halo {
    animation: kv-fade-in var(--t-state) ease 360ms both;
  }

  .t-halo {
    fill: none;
    stroke: var(--s1);
    stroke-width: 5;
    stroke-opacity: 0.85;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .t-line {
    fill: none;
    stroke: var(--outdoor);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  /* « prévision »: dashed and lighter, never read as a measurement. */
  .t-line.fc {
    stroke-dasharray: 4 3;
    stroke-linecap: butt;
    opacity: 0.6;
  }
  .t-dot-halo {
    fill: var(--s1);
    opacity: 0.85;
  }
  .t-dot {
    fill: var(--outdoor);
  }
  .t-dot.fc {
    opacity: 0.6;
  }
  .t-sel {
    fill: var(--outdoor);
    stroke: var(--tx);
    stroke-width: 1.5;
    pointer-events: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .t-line.draw,
    .t-halo,
    .t-line.fc,
    .t-dot,
    .t-dot-halo {
      animation: none;
    }
  }
  .empty {
    font-size: 13px;
  }
</style>
