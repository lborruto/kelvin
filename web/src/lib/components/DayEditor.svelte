<!-- The one day being edited (Programme, Tableau §4 « DayEditor »): its bar (drag, resize, keyboard), its
     periods as time fields in a grouped list, « Ajouter une plage » (3 at most), « Copier vers… » and the
     comfort total. Desktop: a widget beside the agenda, the day between round previous / next buttons. Phone
     (`compact`): the page itself, the day as the h1 under the way back, Ajouter / Copier vers… as list rows.
     A locked day is shown read-only with its reason and what Kelvin does with it: no field, no add, no copy. -->
<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import type { AnimationConfig } from 'svelte/animate';
  import { DAYS, type Day, type DayLock } from '#lib/api/types.js';
  import { dur, easeOut, reducedMotion, T } from '#lib/motion.js';
  import { m } from '#lib/i18n/index.js';
  import {
    addSlot, DEFAULT_STEP, comfortMinutes, fmtDuration, fromMin, removeSlot, resizeSlot, slotTimes, toMin, validateDay, type Seg
  } from '#lib/program.js';
  import CopyDays from './CopyDays.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import DayBar from './DayBar.svelte';
  import GroupedList from './GroupedList.svelte';
  import { slotKeys } from './slotKeys.js';

  interface Props {
    day: Day;
    segs: Seg[];
    today: Day;
    nowMinute: number;
    /** The room's name, on the line under the day. */
    room?: string;
    edited?: boolean;
    pending?: boolean;
    locked?: DayLock | null;
    locks?: Partial<Record<Day, DayLock>>;
    /** Phone: the day view (an h1, list rows for the actions). */
    compact?: boolean;
    /** The room's programme step in minutes: every time it makes is on it. */
    slotStep?: number;
    onchange: (segs: Seg[]) => void;
    onprev: () => void;
    onnext: () => void;
    oncopy: (days: Day[]) => void;
    /** Phone: the way back to the week, left of previous / next. */
    back?: Snippet;
    /** Shown between the header and the bar (the phone day view's temperatures). */
    below?: Snippet;
    /** The copy sheet's last line, when the week is saved rather than sent (CopyDays `note`). */
    copyNote?: string;
  }
  let {
    day, segs, today, nowMinute, room = '', edited = false, pending = false, locked = null, locks = {}, compact = false,
    slotStep = DEFAULT_STEP, onchange, onprev, onnext, oncopy, back, below, copyNote
  }: Props = $props();
  const uid = $props.id();
  let label = $derived(m.days[day]);
  let error = $derived(validateDay(segs));
  let full = $derived(segs.length >= 3);
  const lockText = (l: DayLock) => (l === 'midnight' ? m.program.lockedMidnight : m.program.lockedUnrecognised);

  // A row keeps its element while its period is edited; one added or removed opens or closes.
  const keysOf = slotKeys();
  let ids = $derived(keysOf(segs));
  // Another day: its name comes in from the side it lies on (the next day from the right, the previous from the left).
  let lastDay = untrack(() => day);
  let hint = 0;
  let dir = $derived.by(() => {
    const d = hint || Math.sign(DAYS.indexOf(day) - DAYS.indexOf(lastDay)) || 1;
    lastDay = day;
    hint = 0;
    return d;
  });
  const prev = () => ((hint = -1), onprev());
  const next = () => ((hint = 1), onnext());
  // Nothing arrives with the component itself: only what is added once it is on screen.
  let ready = false;
  $effect(() => {
    const t = setTimeout(() => (ready = true));
    return () => clearTimeout(t);
  });
  function arrive(_node: Element, { from = 1 }: { from?: number } = {}) {
    if (!ready || reducedMotion()) return { duration: 0 };
    return { duration: T.move as number, easing: easeOut, css: (t: number, u: number) => `opacity: ${t}; transform: translateX(${from * u * 10}px)` };
  }

  // A period added rises into its row (opacity and 6 px, never a height); one removed fades out of the flow while the
  // rows under it and what follows the list slide into their new places (FLIP, below). Nothing on the editor's first
  // render.
  function open(_node: Element) {
    if (!ready || reducedMotion()) return { duration: 0 };
    return { duration: T.enter as number, easing: easeOut, css: (t: number, u: number) => `opacity: ${t}; transform: translateY(${u * 6}px)` };
  }
  function leave(_node: Element) {
    return { duration: ready ? dur(T.exit) : 0, css: (t: number) => `opacity: ${t}` };
  }
  /** Present so a leaving row is taken out of the flow (Svelte fixes it in place) while it fades; the travel of the
   *  others is the FLIP below, which also covers an insertion. */
  function held(_node: Element, _fromTo: { from: DOMRect; to: DOMRect }): AnimationConfig {
    return { duration: 0 };
  }
  // FLIP: where each row (by key) and the pieces under the list stood before a period was added or removed; after
  // the update each one slides from there to its new place (transform only, --t-move).
  let editorEl = $state<HTMLElement>();
  const MOVERS = ':scope .slots > .li, :scope .actions, :scope .note, :scope .summary, :scope .error';
  const keyOf = (el: Element) => (el as HTMLElement).dataset.k ?? el.className.split(' ')[0];
  let shownCount = untrack(() => segs.length);
  let shownDay = untrack(() => day);
  let before: Map<string, number> | null = null;
  $effect.pre(() => {
    const n = segs.length;
    const sameDay = day === shownDay;
    const changed = n !== shownCount;
    shownCount = n;
    shownDay = day;
    if (!editorEl || !ready || !sameDay || !changed || reducedMotion()) return;
    before = new Map([...editorEl.querySelectorAll(MOVERS)].map((el) => [keyOf(el), el.getBoundingClientRect().top]));
  });
  $effect(() => {
    void segs.length;
    const was = before;
    before = null;
    if (!was || !editorEl) return;
    editorEl.querySelectorAll(MOVERS).forEach((el) => {
      const from = was.get(keyOf(el));
      if (from == null || getComputedStyle(el).position === 'absolute') return;
      const dy = from - el.getBoundingClientRect().top;
      if (Math.abs(dy) < 1) return;
      el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: T.move, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    });
  });

  function addFirstFree() {
    if (pending || full) return;
    for (const at of [420, 1080, 720, 0, 60, 180, 300, 540, 840, 960, 1200, 1320]) {
      const next = addSlot(segs, at, 120, slotStep);
      if (next) return onchange(next);
    }
  }
  function setTime(el: HTMLInputElement, i: number, edge: 'start' | 'end') {
    if (!segs[i]) return;
    let shown = segs[i][edge];
    if (!pending && /^\d{2}:\d{2}$/.test(el.value)) {
      const next = resizeSlot(segs, i, edge, toMin(el.value), slotStep);
      shown = next[i]?.[edge] ?? shown;
      onchange(next);
    }
    // Reset the field to the model so a rejected or clamped value does not linger.
    el.value = fromMin(shown);
  }
  function remove(i: number) {
    if (!pending) onchange(removeSlot(segs, i));
  }
</script>

{#snippet stepper()}
  <button type="button" class="btn btn-icon nav" aria-label={m.program.prevDay} onclick={prev}><Icon name="chevron-left" size={18} /></button>
{/snippet}
{#snippet stepperNext()}
  <button type="button" class="btn btn-icon nav" aria-label={m.program.nextDay} onclick={next}><Icon name="chevron" size={18} /></button>
{/snippet}

<section class="editor" class:compact aria-labelledby="{uid}-title" bind:this={editorEl}>
  {#if compact}
    <div class="top">{@render back?.()}<span class="steps">{@render stepper()}{@render stepperNext()}</span></div>
    {#key day}<h1 id="{uid}-title" class="t-page title" in:arrive={{ from: dir }}>{label}</h1>{/key}
  {:else}
    <div class="head">
      {@render stepper()}
      {#key day}<h2 id="{uid}-title" class="title" in:arrive={{ from: dir }}>{label}</h2>{/key}
      {@render stepperNext()}
    </div>
  {/if}
  <!-- Reserved even when it says little, so editing a day never moves what is under it. -->
  <p class="sub">
    {#if compact && locked}<Icon name="lock" size={14} />{m.program.lockedTag}
    {:else}
      {#if room}<span>{room}</span>{/if}
      {#if day === today}<span>{m.program.todayTag}</span>{/if}
      {#if edited}<span class="ed"><i aria-hidden="true"></i>{m.program.edited}</span>{/if}
    {/if}
  </p>

  {@render below?.()}

  <div class="barwrap">
    <DayBar {day} {segs} now={day === today ? nowMinute : null} {pending} {locked} {slotStep} step={6} height={compact ? 44 : 40} {onchange} />
  </div>

  {#if locked}
    {#if locked === 'midnight'}<p class="locked-times num">{slotTimes(segs).join(' · ')}</p>{/if}
    <p class="lock"><Icon name="lock" size={16} />{lockText(locked)}</p>
    <Notice title={m.program.lockedKeepTitle} role={null}>{m.program.lockedKeepBody[locked]}</Notice>
  {:else}
    {#if compact}<p class="note hint">{m.program.dragHint(slotStep)}</p>{/if}
    {#if segs.length}
      <GroupedList label={m.program.slotsHead(segs.length)} level="p" tag="ul" class="slots">
        {#each segs as s, i (ids[i])}
          <li class="li" data-k={ids[i]} in:open out:leave animate:held>
            <span class="sw" aria-hidden="true"></span>
            <span class="lab" aria-hidden="true">{compact ? i + 1 : m.program.slot(i + 1)}</span>
            <input type="time" step={slotStep * 60} readonly={pending} aria-disabled={pending} aria-label={m.program.slotStart(label, i + 1)}
              value={fromMin(s.start)} onchange={(e) => setTime(e.currentTarget, i, 'start')} />
            <span class="arr" aria-hidden="true"><Icon name="chevron" size={14} /></span>
            <input type="time" step={slotStep * 60} readonly={pending} aria-disabled={pending} aria-label={m.program.slotEnd(label, i + 1)}
              value={fromMin(s.end)} onchange={(e) => setTime(e.currentTarget, i, 'end')} />
            <button type="button" class="btn btn-icon rm" aria-disabled={pending} aria-label={m.program.removeSlot(i + 1, label)}
              onclick={() => remove(i)}><Icon name="x" size={15} /></button>
          </li>
        {/each}
      </GroupedList>
    {/if}
    {#if error}<p class="error" role="alert">{m.program.dayError[error]}</p>{/if}
    {#if compact}
      <GroupedList tag="ul" class="acts">
        <li class="li">
          <button type="button" class="row add" aria-disabled={pending || full} aria-label={m.program.addSlot(label)}
            aria-describedby={full ? `${uid}-max` : undefined} onclick={addFirstFree}><Icon name="plus" size={18} /><span class="x">{m.program.addPeriod}</span>
            {#if full}<span class="note" id="{uid}-max">{m.program.maxPeriods}</span>{/if}</button>
        </li>
        <li class="li"><CopyDays source={day} {locks} disabled={pending} {oncopy} note={copyNote} variant="row" /></li>
      </GroupedList>
    {:else}
      <div class="actions">
        <button type="button" class="btn btn-sm add" aria-disabled={pending || full} aria-label={m.program.addSlot(label)}
          aria-describedby={full ? `${uid}-max` : undefined} onclick={addFirstFree}><Icon name="plus" size={15} />{m.program.addPeriod}</button>
        <CopyDays source={day} {locks} disabled={pending} {oncopy} note={copyNote} />
      </div>
      <p class="note"><span id="{uid}-max">{m.program.maxPeriods}</span> · {m.program.stepNote(slotStep)}</p>
    {/if}
    <p class="summary">
      {#if segs.length}<b class="num">{m.program.summary(fmtDuration(comfortMinutes(segs)))}</b> · {m.program.summaryRest}
      {:else}<b>{m.program.allEco}</b>{/if}
    </p>
  {/if}
</section>

<style>
  .editor {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    padding: 18px;
    background: var(--sheen) var(--s1);
    box-shadow: var(--card-edge);
    border-radius: var(--r-widget);
    min-width: 0;
  }
  .editor.compact {
    padding: 0;
    background: none;
    border-radius: 0;
  }
  .head {
    display: grid;
    grid-template-columns: var(--ctl-h) minmax(0, 1fr) var(--ctl-h);
    align-items: center;
    gap: 8px;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }
  .steps {
    display: flex;
    gap: 8px;
    flex: none;
  }
  .nav {
    background: var(--s2);
  }
  .title {
    margin: 0;
    text-align: center;
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.01em;
    line-height: 1.25;
  }
  .compact .title {
    margin-top: 8px;
    text-align: left;
    font-size: var(--fs-title);
  }
  .sub {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 0 6px;
    min-height: 1.4em;
    margin: 2px 0 0;
    font-size: var(--fs-sub);
    color: var(--mu);
  }
  .compact .sub {
    justify-content: flex-start;
    font-size: 15px;
  }
  .sub span + span::before {
    content: '·';
    margin-right: 6px;
    color: var(--mu);
  }
  .ed {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--tx);
    font-weight: 600;
  }
  .ed i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--tx);
  }
  .barwrap {
    margin: 16px 0 0;
  }
  .compact .barwrap {
    margin-top: 14px;
  }
  .hint {
    margin: 6px 0 0;
  }
  .editor :global(.grph) {
    margin: 18px 2px 6px;
  }
  .editor :global(.slots) {
    margin: 0;
    padding: 0 12px;
  }
  /* One period per line from 320 px: the swatch, its number, two 36 px time fields as wide as « 22:00 »
     (--w-time; they may shrink a little on the narrowest phones) and the remove disc (36, 44 px hit). */
  .editor :global(.slots > .li) {
    display: grid;
    /* « Plage 1 » is never cut: in a narrow editor the time fields give way first (down to « 22:00 » itself). */
    grid-template-columns: 10px minmax(max-content, 1fr) minmax(3.4rem, 5rem) 14px minmax(3.4rem, 5rem) var(--ctl-h);
    gap: 8px;
    font-size: 14px;
  }
  .compact :global(.slots > .li) {
    grid-template-columns: 10px minmax(0, 1fr) minmax(0, 5.2rem) 14px minmax(0, 5.2rem) var(--ctl-h);
  }
  .sw {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    background: var(--heat);
  }
  .lab {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .arr {
    display: grid;
    place-items: center;
    color: var(--mu);
  }
  input {
    width: 100%;
    padding: 0 2px;
    background: var(--s2);
    text-align: center;
    font-weight: 600;
  }
  input:focus-visible {
    outline-offset: 0;
  }
  /* The native clock glyph would crowd « 06:15 » out of a 36 px pill: the field opens its picker on a tap. */
  input::-webkit-calendar-picker-indicator {
    display: none;
  }
  input[aria-disabled='true'] {
    color: var(--fa);
  }
  .rm {
    justify-self: end;
    background: none;
    color: var(--mu);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 14px;
  }
  .note {
    margin: 6px 0 0;
  }
  .editor :global(.acts) {
    margin-top: 12px;
  }
  .editor :global(.acts > .li) {
    padding: 0;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 52px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--tx);
    font: inherit;
    font-size: 15px;
    text-align: left;
    cursor: pointer;
    touch-action: manipulation;
  }
  .row[aria-disabled='true'] {
    color: var(--fa);
    cursor: default;
  }
  .row .x {
    flex: 1;
    min-width: 0;
  }
  .row .note {
    margin: 0;
    font-size: 12.5px;
  }
  .summary,
  .locked-times {
    margin: 12px 0 0;
    font-size: 14px;
    color: var(--mu);
  }
  .summary b {
    color: var(--tx);
    font-weight: 600;
  }
  .locked-times {
    margin-top: 10px;
    color: var(--tx);
  }
  .lock {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin: 10px 0 16px;
    font-size: 13px;
    color: var(--mu);
  }
  .lock :global(svg) {
    flex: none;
    margin-top: 1px;
  }
  .error {
    margin: 8px 0 0;
    color: var(--bad);
    font-size: 12.5px;
  }
</style>
