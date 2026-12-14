<!-- One Confort period, edited (Programme, a period tapped in the phone's day agenda): its start and end each
     move by the room's step with − / + or are typed / picked in the time field between them, a 24 h bar shows
     the day as it now reads, « S’applique à » ticks the days the period applies to (at first every day holding
     the same times; tick a day to give it the period, untick one to leave that day as it is), « Supprimer » takes
     it off every ticked day, « OK » closes.
     Every change goes into the draft at once (closing never loses one) and nothing is sent before « Envoyer »;
     the page owns the week and refuses what a day cannot take (`periodEdit`), saying why in `message`. -->
<script lang="ts">
  import { tick } from 'svelte';
  import { DAYS, type Day, type DayLock } from '#lib/api/types.js';
  import { reducedMotion, T } from '#lib/motion.js';
  import { m } from '#lib/i18n/index.js';
  import { DEFAULT_STEP, fromMin, snap, toMin, type Seg, type Week } from '#lib/program.js';
  import DayBar from './DayBar.svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';
  import { setPeriod } from './periodEdit.js';

  interface Props {
    open: boolean;
    /** The day the period was opened from, and the period's index there (for the delete button's name). */
    day: Day;
    index: number;
    seg: Seg;
    /** The days holding the period, `day` included. */
    days: Day[];
    week: Week;
    locks?: Partial<Record<Day, DayLock>>;
    slotStep?: number;
    pending?: boolean;
    /** Why the last change was refused (a day without room, an overlap); empty otherwise. */
    message?: string;
    /** The last line (« Rien n’est envoyé avant « Envoyer ». »). */
    note: string;
    trigger?: HTMLElement | null;
    onset: (seg: Seg) => void;
    /** Ticks or unticks a day; false when the day could not take the period (the box stays as it was). */
    ontoggle: (day: Day) => boolean;
    ondelete: () => void;
    onclose: () => void;
  }
  let {
    open, day, index, seg, days, week, locks = {}, slotStep = DEFAULT_STEP, pending = false, message = '', note, trigger = null,
    onset, ontoggle, ondelete, onclose
  }: Props = $props();
  const uid = $props.id();
  let label = $derived(m.days[day]);
  let offered = $derived(DAYS.filter((d) => !locks[d]));
  let lockedOut = $derived(DAYS.filter((d) => locks[d]));

  const can = (to: Seg) => !pending && setPeriod(week, days, seg, to, slotStep) !== null;
  // One step earlier or later, onto the step: a time the radiator holds off the step (22:45) moves to 22:30 or 23:00.
  const by = (edge: 'start' | 'end', delta: number): Seg => {
    const v = seg[edge];
    const to = delta > 0 ? Math.floor(v / slotStep) * slotStep + slotStep : Math.ceil(v / slotStep) * slotStep - slotStep;
    return { ...seg, [edge]: to };
  };
  function stepBy(edge: 'start' | 'end', delta: number, btn?: HTMLElement) {
    const to = by(edge, delta);
    if (!can(to)) return;
    onset(to);
    // The time changes in place: it rolls in from the side it moved to (up when later), opacity and a few px, so the
    // tap reads as a step and not a swap. Nothing under reduced motion; the field's box never moves.
    const field = btn?.parentElement?.querySelector('input');
    if (!field || reducedMotion() || typeof field.animate !== 'function') return;
    void tick().then(() => {
      field.getAnimations().forEach((a) => a.cancel());
      field.animate([{ opacity: 0.2, transform: `translateY(${delta > 0 ? 6 : -6}px)` }, { opacity: 1, transform: 'none' }], {
        duration: T.move,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)'
      });
    });
  }
  function typed(el: HTMLInputElement, edge: 'start' | 'end') {
    if (!pending && /^\d{2}:\d{2}$/.test(el.value)) {
      const to = { ...seg, [edge]: snap(toMin(el.value), slotStep) };
      if (to[edge] !== seg[edge]) onset(to);
    }
    // The field shows the model: a refused or snapped value never lingers.
    el.value = fromMin(seg[edge]);
  }
  function toggle(el: HTMLInputElement, d: Day) {
    const was = days.includes(d);
    const ok = !pending && d !== day && ontoggle(d);
    el.checked = ok ? !was : was;
  }
</script>

{#snippet edge(edge: 'start' | 'end')}
  {@const name = edge === 'start' ? m.program.periodStart : m.program.periodEnd}
  <div class="edge" role="group" aria-labelledby="{uid}-{edge}">
    <span class="k" id="{uid}-{edge}">{name}</span>
    <div class="ctl">
      <button type="button" class="pm" aria-label={edge === 'start' ? m.program.startEarlier : m.program.endEarlier}
        aria-disabled={!can(by(edge, -1))} onclick={(e) => stepBy(edge, -1, e.currentTarget)}><Icon name="minus" size={18} /></button>
        <input type="time" class="num" step={slotStep * 60} value={fromMin(seg[edge])} readonly={pending} aria-disabled={pending}
          aria-label={edge === 'start' ? m.program.slotStart(label, index + 1) : m.program.slotEnd(label, index + 1)}
          onchange={(e) => typed(e.currentTarget, edge)} />
      <button type="button" class="pm" aria-label={edge === 'start' ? m.program.startLater : m.program.endLater}
        aria-disabled={!can(by(edge, 1))} onclick={(e) => stepBy(edge, 1, e.currentTarget)}><Icon name="plus" size={18} /></button>
    </div>
  </div>
{/snippet}

<Sheet {open} title={m.program.periodTitle} {trigger} {onclose} width={420}>
  <div class="body">
    <div class="edges">{@render edge('start')}{@render edge('end')}</div>
    <p class="note step">{m.program.stepNote(slotStep)}</p>
    <div class="bar">
      <DayBar segs={week[day]} height={22} ticks label={`${label}${m.common.colon}${m.program.list(week[day].map((s) => `${fromMin(s.start)}–${fromMin(s.end)}`))}`} />
    </div>
    <fieldset class="days">
      <legend>{m.program.appliesTo}</legend>
      <div class="chips">
        {#each offered as d (d)}
          <label class="dchip hit" class:fixed={d === day}><input class="visually-hidden" type="checkbox" checked={days.includes(d)}
              aria-label={m.days[d]} aria-disabled={d === day || pending} onchange={(e) => toggle(e.currentTarget, d)} /><span
              aria-hidden="true">{m.daysLetter[d]}</span></label>
        {/each}
      </div>
      {#if lockedOut.length}
        <p class="note locked"><Icon name="lock" size={13} />{m.program.lockedNotOffered(m.program.list(lockedOut.map((d) => m.days[d])), lockedOut.length)}</p>
      {/if}
    </fieldset>
    <p class="msg" role="status">{message}</p>
  </div>
  {#snippet footer()}
    <div class="acts">
      <button type="button" class="btn btn-danger" aria-disabled={pending}
        aria-label={days.length > 1 ? m.program.removeOnDays(days.length) : m.program.removeSlot(index + 1, label)}
        onclick={() => !pending && ondelete()}><Icon name="trash" size={16} />{m.program.removeShort}</button>
      <button type="button" class="btn btn-primary btn-lg ok" onclick={onclose}>{m.program.done}</button>
    </div>
    <p class="note end">{note}</p>
  {/snippet}
</Sheet>

<style>
  .body {
    display: grid;
    gap: 16px;
    min-width: 0;
  }
  .edges {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .edge {
    display: grid;
    gap: 6px;
    padding: 10px 6px;
    border-radius: var(--r-group);
    background: var(--s2);
    min-width: 0;
  }
  /* The narrowest phones: one edge per line, its name left of − time +. */
  @media (max-width: 359px) {
    .edges {
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
    }
    .edge {
      grid-template-columns: auto minmax(0, 11rem);
      justify-content: space-between;
      align-items: center;
      padding: 6px 6px 6px 8px;
    }
  }
  .k {
    padding-left: 6px;
    font-size: 13px;
    color: var(--mu);
  }
  .ctl {
    display: grid;
    grid-template-columns: 34px minmax(0, 1fr) 34px;
    align-items: center;
    gap: 2px;
  }
  /* − / +: the Stepper's raised discs, a little smaller. */
  .pm {
    position: relative;
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--face-raised);
    box-shadow: var(--shadow-raised);
    color: var(--tx);
    cursor: pointer;
    touch-action: manipulation;
    transition: transform var(--t-press) ease;
  }
  .pm::before {
    content: '';
    position: absolute;
    inset: -5px;
  }
  .pm:active:not([aria-disabled='true']) {
    transform: scale(0.92);
    box-shadow: none;
  }
  .pm[aria-disabled='true'] {
    opacity: 0.4;
    cursor: default;
  }
  input {
    width: 100%;
    min-width: 0;
    height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--tx);
    font-size: clamp(19px, 6vw, 24px);
    font-weight: 700;
    letter-spacing: -0.01em;
    text-align: center;
  }
  input::-webkit-calendar-picker-indicator {
    display: none;
  }
  input::-webkit-datetime-edit {
    padding: 0;
  }
  input:focus-visible {
    outline: 2px solid var(--tx);
    outline-offset: 0;
    border-radius: 10px;
  }
  .bar {
    padding: 0 2px;
  }
  .step {
    margin: -8px 0 -4px;
    padding-left: 4px;
  }
  .days {
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
  }
  legend {
    padding: 0;
    margin-bottom: 8px;
    font-size: 13px;
    color: var(--mu);
  }
  .chips {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 6px;
  }
  /* Day chips: s2 discs, ink with the day picked; the day the period was opened from stays picked. */
  .dchip {
    display: grid;
    place-items: center;
    width: 100%;
    max-width: 44px;
    aspect-ratio: 1;
    justify-self: center;
    border-radius: 50%;
    background: var(--s2);
    color: var(--mu);
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    user-select: none;
    touch-action: manipulation;
    transition:
      background-color var(--t-state) ease,
      color var(--t-state) ease,
      transform var(--t-press) ease;
  }
  .dchip:has(:checked) {
    background: var(--tx);
    color: var(--bg);
  }
  .dchip.fixed {
    cursor: default;
  }
  .dchip:active:not(.fixed) {
    transform: scale(0.92);
  }
  .dchip:has(:focus-visible) {
    outline: 2px solid var(--tx);
    outline-offset: 2px;
  }
  .note {
    margin: 0;
    font-size: 12.5px;
  }
  .locked {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 10px;
  }
  .msg {
    min-height: 1.3em;
    margin: -6px 0 0;
    font-size: 13px;
    color: var(--mu);
  }
  .acts {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .ok {
    flex: 1;
  }
  .end {
    margin-top: 10px;
    text-align: center;
  }
  @media (prefers-reduced-motion: reduce) {
    .pm:active:not([aria-disabled='true']),
    .dchip:active:not(.fixed) {
      transform: none;
    }
  }
</style>
