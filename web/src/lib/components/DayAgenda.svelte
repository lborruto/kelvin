<!-- One day of programme read top to bottom (Programme on a phone): its Éco stretches quiet on the --in well,
     its Confort periods as heat cards with their times in words and their length (« jusqu’à 08:00 · 1 h 45 »);
     a tap on a period opens the period sheet (`onopen`). « Ajouter une plage » (3 at most), the comfort total and
     « Copier vers… » close it. A period not yet sent wears the dashed signature; while a send is on its way the
     cards are dashed and inert. A locked day is shown as its hatched bar with its reason and what Kelvin does with
     it: no period to open, no add, no copy. -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { DAYS, type Day, type DayLock } from '#lib/api/types.js';
  import { swipeDirection } from '#lib/chart.js';
  import { m } from '#lib/i18n/index.js';
  import { easeOut, reducedMotion, T } from '#lib/motion.js';
  import { comfortMinutes, fmtDuration, fromMin, slotTimes, validateDay, type Seg } from '#lib/program.js';
  import CopyDays from './CopyDays.svelte';
  import DayBar from './DayBar.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import { lockText } from './dayName.js';
  import { samePeriod, stretches } from './periodEdit.js';

  interface Props {
    day: Day;
    segs: Seg[];
    /** The day as last sent (or saved): a period not in it is unsent. null: nothing to compare with. */
    base?: Seg[] | null;
    today: Day;
    nowMinute: number;
    /** The room's Confort and Éco, formatted (« 19,0 °C »). */
    comfort: string;
    eco: string;
    edited?: boolean;
    pending?: boolean;
    locked?: DayLock | null;
    locks?: Partial<Record<Day, DayLock>>;
    onopen: (i: number, el: HTMLElement) => void;
    onadd: () => void;
    oncopy: (days: Day[]) => void;
    copyNote?: string;
    /** The add button, for the focus to land on when an opened period is deleted. */
    addEl?: HTMLButtonElement;
    /** A horizontal swipe on a touch screen: −1 the day before, +1 the day after (the caller decides the ends). */
    onswipe?: ((dir: -1 | 1) => void) | null;
  }
  let {
    day, segs, base = null, today, nowMinute, comfort, eco, edited = false, pending = false, locked = null, locks = {},
    onopen, onadd, oncopy, copyNote, addEl = $bindable(), onswipe = null
  }: Props = $props();
  const uid = $props.id();
  let label = $derived(m.days[day]);
  let rows = $derived(stretches(segs));
  let full = $derived(segs.length >= 3);
  let error = $derived(validateDay(segs));
  const unsent = (s: Seg) => !!base && !base.some((b) => samePeriod(b, s));
  const isNow = (start: number, end: number) => day === today && nowMinute >= start && nowMinute < end;

  // Another day comes in from the side it lies on; nothing moves with the first paint.
  let lastDay = untrack(() => day);
  let dir = $derived.by(() => {
    const d = Math.sign(DAYS.indexOf(day) - DAYS.indexOf(lastDay)) || 1;
    lastDay = day;
    return d;
  });
  let ready = false;
  $effect(() => {
    const t = setTimeout(() => (ready = true));
    return () => clearTimeout(t);
  });
  function arrive(_node: Element, { from = 1 }: { from?: number } = {}) {
    if (!ready || reducedMotion()) return { duration: 0 };
    return { duration: T.move as number, easing: easeOut, css: (t: number, u: number) => `opacity: ${t}; transform: translateX(${from * u * 14}px)` };
  }
  // The day's name rolls over in the travel direction: the new one comes in from the side of the day it names while
  // the old one leaves the other way, both in one cell (the header never changes height).
  function headIn(_node: Element, { from = 1 }: { from?: number } = {}) {
    if (!ready || reducedMotion()) return { duration: 0 };
    return { duration: T.enter as number, easing: easeOut, css: (t: number, u: number) => `opacity: ${t}; transform: translateX(${from * u * 20}px)` };
  }
  function headOut(node: Element, { from = 1 }: { from?: number } = {}) {
    node.setAttribute('aria-hidden', 'true');
    node.querySelector('h2')?.removeAttribute('id');
    if (!ready || reducedMotion()) return { duration: 0 };
    return { duration: T.exit as number, easing: easeOut, css: (t: number, u: number) => `opacity: ${t}; transform: translateX(${-from * u * 20}px)` };
  }

  // A swipe to the next or previous day, as on Énergie's bars: touch only, never from a control (a period card, « Ajouter »,
  // « Copier vers… ») and decided on the first move: a vertical start is the page's scroll (`touch-action: pan-y` hands it
  // to the browser, which cancels the pointer), a horizontal one is a swipe when it has travelled far enough at release.
  const CONTROL = 'button, a, input, select, textarea, label, summary, [role="slider"], [role="button"], [tabindex]';
  let swipe: { id: number; x: number; y: number; axis: 'x' | 'y' | null } | null = null;
  function swipeDown(e: PointerEvent) {
    swipe = null;
    if (!onswipe || e.pointerType === 'mouse' || e.isPrimary === false) return;
    // Only a control inside the agenda counts (the page's <main> holds a tabindex of its own).
    const ctl = e.target instanceof Element ? e.target.closest(CONTROL) : null;
    if (ctl && (e.currentTarget as Element).contains(ctl)) return;
    swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: null };
  }
  function swipeMove(e: PointerEvent) {
    if (!swipe || e.pointerId !== swipe.id || swipe.axis) return;
    const dx = Math.abs(e.clientX - swipe.x);
    const dy = Math.abs(e.clientY - swipe.y);
    if (dx < 6 && dy < 6) return;
    swipe.axis = dx > dy ? 'x' : 'y';
    if (swipe.axis === 'y') swipe = null;
  }
  function swipeUp(e: PointerEvent) {
    const s = swipe;
    swipe = null;
    if (!s || e.pointerId !== s.id || s.axis !== 'x') return;
    const dir = swipeDirection(e.clientX - s.x, e.clientY - s.y);
    if (dir) onswipe?.(dir);
  }
</script>

<section class="agenda" class:swipes={!!onswipe} aria-labelledby="{uid}-title" onpointerdown={swipeDown} onpointermove={swipeMove}
  onpointerup={swipeUp} onpointercancel={() => (swipe = null)}>
  <div class="heads">
    {#key day}
      <div class="dayhead" in:headIn={{ from: dir }} out:headOut={{ from: dir }}>
        <h2 id="{uid}-title">{label}</h2>
        <p class="sub">
          {#if locked}<span class="lk"><Icon name="lock" size={13} />{m.program.lockedTag}</span>{/if}
          {#if day === today}<span>{m.program.todayTag}</span>{/if}
          {#if edited}<span class="ed"><i aria-hidden="true"></i>{m.program.edited}</span>{/if}
        </p>
      </div>
    {/key}
  </div>
  {#key day}

    {#if locked}
      <div class="locked" in:arrive|global={{ from: dir }}>
        <DayBar {segs} locked={locked} height={26} ticks label={`${label}${m.common.colon}${lockText(locked)}`} />
        {#if locked === 'midnight'}<p class="locked-times num">{slotTimes(segs).join(' · ')}</p>{/if}
        <p class="lock" data-lock={day}><Icon name="lock" size={16} />{lockText(locked)}</p>
        <Notice title={m.program.lockedKeepTitle} role={null}>{m.program.lockedKeepBody[locked]}</Notice>
      </div>
    {:else}
      <ol class="rows" class:pending in:arrive|global={{ from: dir }}>
        {#each rows as r (r.level === 'comfort' ? `c${r.i}` : `e${r.start}`)}
          <li class="row" class:now={isNow(r.start, r.end)}>
            <span class="at num">{fromMin(r.start)}</span>
            {#if r.level === 'comfort'}
              {@const s = segs[r.i!]}
              <button type="button" class="card heat" class:unsent={unsent(s)} aria-haspopup="dialog" aria-disabled={pending}
                onclick={(e) => !pending && onopen(r.i!, e.currentTarget)}>
                <span class="txt">
                  <b>{m.level.comfort} · <span class="num">{comfort}</span></b>
                  <span class="num">{m.program.until(fromMin(r.end), fmtDuration(r.end - r.start))}</span>
                </span>
                {#if isNow(r.start, r.end)}<span class="tag">{m.program.nowShort}</span>{/if}
                <Icon name="chevron" size={16} />
              </button>
            {:else}
              <div class="card eco">
                <span class="txt"><span>{m.level.eco} · <span class="num">{eco}</span></span></span>
                {#if isNow(r.start, r.end)}<span class="tag">{m.program.nowShort}</span>{/if}
              </div>
            {/if}
          </li>
        {/each}
      </ol>
      {#if error}<p class="error" role="alert">{m.program.dayError[error]}</p>{/if}
      <button type="button" class="add" bind:this={addEl} aria-disabled={pending || full} aria-label={m.program.addSlot(label)}
        aria-describedby={full ? `${uid}-max` : undefined} onclick={() => !pending && !full && onadd()}><Icon name="plus" size={16} /><span
          >{m.program.addPeriod}</span>{#if full}<span class="max" id="{uid}-max">{m.program.maxPeriods}</span>{/if}</button>
      <div class="foot">
        <p class="summary">
          {#if segs.length}<b class="num">{m.program.summary(fmtDuration(comfortMinutes(segs)))}</b> · {m.program.summaryRest}
          {:else}<b>{m.program.allEco}</b>{/if}
        </p>
        <CopyDays source={day} {locks} disabled={pending} {oncopy} note={copyNote} />
      </div>
    {/if}
  {/key}
</section>

<style>
  /* Vertical scrolling stays with the page; a horizontal move is the day's swipe. */
  .agenda.swipes {
    touch-action: pan-y;
  }
  .agenda {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
  }
  .heads {
    display: grid;
    margin: 0 0 10px;
  }
  .dayhead {
    grid-area: 1 / 1;
    min-width: 0;
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 2px 10px;
  }
  h2 {
    margin: 0;
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .sub {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 6px;
    margin: 0;
    font-size: 13px;
    color: var(--mu);
  }
  .sub > span + span::before {
    content: '·';
    margin-right: 6px;
  }
  .lk {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .ed {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--tx);
    font-weight: 600;
  }
  .ed i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--tx);
  }
  /* The day as an agenda: a time column, then the stretch. */
  .rows {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .row {
    display: grid;
    grid-template-columns: 3.1rem minmax(0, 1fr);
    align-items: start;
    gap: 8px;
  }
  .at {
    padding-top: 10px;
    font-size: 13px;
    color: var(--fa);
  }
  .row.now .at {
    color: var(--tx);
    font-weight: 600;
  }
  .card {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-width: 0;
    border-radius: 14px;
    font: inherit;
    text-align: left;
  }
  .txt {
    display: grid;
    flex: 1;
    min-width: 0;
    line-height: 1.3;
  }
  /* Éco is the empty well: quiet, one line. */
  .card.eco {
    min-height: 38px;
    padding: 0 14px;
    background: var(--in);
    box-shadow: inset 0 0 0 1px var(--line);
    font-size: 14px;
    color: var(--mu);
  }
  /* Confort is the object: heat, raised, its times in words. */
  .card.heat {
    position: relative;
    min-height: 58px;
    padding: 9px 12px 9px 14px;
    border: 0;
    background: color-mix(in srgb, var(--heat) 88%, var(--s1));
    box-shadow: var(--shadow-raised);
    color: var(--heat-ink);
    cursor: pointer;
    touch-action: manipulation;
    transition:
      transform var(--t-press) ease,
      background-color var(--t-state) ease,
      outline-color var(--t-state) ease;
  }
  .card.heat b {
    font-size: 15.5px;
    font-weight: 700;
  }
  .card.heat .txt > span {
    font-size: 13.5px;
    font-weight: 500;
  }
  .card.heat:active:not([aria-disabled='true']) {
    transform: scale(0.98);
    box-shadow: none;
  }
  @media (hover: hover) {
    .card.heat:not([aria-disabled='true']):hover {
      background: var(--heat);
    }
  }
  .card.heat:focus-visible {
    outline: 2px solid var(--tx);
    outline-offset: 2px;
  }
  /* Not sent yet: the dashed signature. */
  .card.heat.unsent {
    outline: 1.5px dashed var(--tx);
    outline-offset: 2px;
  }
  /* A send on its way: every period dashed, nothing to open. */
  .pending .card.heat {
    background: transparent;
    box-shadow: none;
    outline: 1.5px dashed var(--mu);
    outline-offset: -1.5px;
    color: var(--mu);
    cursor: default;
  }
  .tag {
    flex: none;
    padding: 2px 8px;
    border-radius: var(--r-pill);
    background: var(--tx);
    color: var(--bg);
    font-size: 11.5px;
    font-weight: 600;
  }
  .card.heat .tag {
    background: var(--heat-ink);
    color: var(--heat);
  }
  .add {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0 6px;
    width: calc(100% - 3.1rem - 8px);
    min-height: 48px;
    margin: 10px 0 0 calc(3.1rem + 8px);
    padding: 0 12px;
    border: 0;
    border-radius: 14px;
    background: none;
    box-shadow: inset 0 0 0 1px var(--field);
    color: var(--tx);
    font: inherit;
    font-size: 15px;
    font-weight: 500;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color var(--t-state) ease,
      transform var(--t-press) ease;
  }
  .add:active:not([aria-disabled='true']) {
    transform: scale(0.98);
  }
  @media (hover: hover) {
    .add:not([aria-disabled='true']):hover {
      background: var(--s1);
    }
  }
  .add[aria-disabled='true'] {
    color: var(--fa);
    cursor: default;
  }
  /* Full: the limit on its own line under the label. */
  .max {
    flex-basis: 100%;
    font-size: 12.5px;
    color: var(--mu);
  }
  .add[aria-disabled='true'] {
    padding: 6px 12px;
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 12px;
    margin-top: 14px;
  }
  .summary {
    margin: 0;
    font-size: 14px;
    color: var(--mu);
  }
  .summary b {
    color: var(--tx);
    font-weight: 600;
  }
  .error {
    margin: 8px 0 0;
    color: var(--bad);
    font-size: 12.5px;
  }
  .locked {
    display: grid;
    min-width: 0;
  }
  .locked-times {
    margin: 10px 0 0;
    font-size: 14px;
  }
  .lock {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin: 10px 0 14px;
    font-size: 13px;
    color: var(--mu);
  }
  .lock :global(svg) {
    flex: none;
    margin-top: 1px;
  }
  @media (prefers-reduced-motion: reduce) {
    .card.heat:active:not([aria-disabled='true']),
    .add:active:not([aria-disabled='true']) {
      transform: none;
    }
  }
</style>
