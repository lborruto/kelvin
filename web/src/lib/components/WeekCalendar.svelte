<!-- The week as an agenda (Programme, Tableau §4): days are columns, the hours run down, comfort blocks are
     heat. Each day's header is a button named as a sentence (its periods, comfort total, today, edited, lock).
     Desktop (`onedit`): drag a block, or its top or bottom edge, in the room's steps (30 minutes on Sauter) with a time bubble; a click
     selects it; dragging on an empty area of a day with fewer than 3 periods draws out a 1 h period. Every
     change goes through `#lib/program.js` (snap, one step before midnight at the latest, neighbours never overlap). The compact
     agenda (a phone, for an offline room: the day strip and agenda replace it otherwise) is a picture. Locked days are hatched and never take an edit.
     Drag is for a mouse only (audit 2026-12-18 §3.4, TABLET §5.3): on a touch screen or a pen a block, an empty area
     or an edge is a tap target that selects the day (and the block) on release, and a vertical gesture starting
     anywhere is the page's scroll (`touch-action: pan-y`), so it never draws, moves or resizes a period. The day
     editor beside the agenda edits without dragging (times, keyboard). -->
<script lang="ts">
  import { DAYS, type Day, type DayLock } from '#lib/api/types.js';
  import { m } from '#lib/i18n/index.js';
  import { DEFAULT_STEP, drawSlot, fromMin, moveSlot, resizeSlot, type Seg, type Week } from '#lib/program.js';
  import { untrack } from 'svelte';
  import { fade } from 'svelte/transition';
  import { dur, easeOut, reducedMotion, T, thumb } from '#lib/motion.js';
  import Icon from './Icon.svelte';
  import { slotKeys } from './slotKeys.js';
  import { dayButtonName, daySentence, type DayFacts } from './dayName.js';

  interface Props {
    week: Week;
    today: Day;
    nowMinute: number;
    /** The day in the editor beside the agenda (desktop); null when a day opens its own view (phone). */
    selected?: Day | null;
    changed?: Day[];
    locks?: Partial<Record<Day, DayLock>>;
    /** Days just copied onto: their columns pulse once. `n` changes on every copy. */
    pulse?: { days: Day[]; n: number } | null;
    pending?: boolean;
    /** false: an offline room's last known week, read only (headers are not buttons). */
    interactive?: boolean;
    /** The phone agenda: letters, a 6 h scale, no labels in the blocks, no drag. */
    compact?: boolean;
    /** The room's programme step in minutes: drags move by it. */
    slotStep?: number;
    onselect?: (day: Day) => void;
    /** Desktop drag edits; absent, the agenda only selects. */
    onedit?: (day: Day, segs: Seg[]) => void;
    /** The week's blocks grow in, day after day, when this agenda is first drawn (the caller asks once per visit). */
    intro?: boolean;
    /** The week as last sent (or saved): a block not in it is an unsent edit and wears the dashed signature. */
    base?: Week | null;
  }
  let {
    week, today, nowMinute, selected = null, changed = [], locks = {}, pulse = null, pending = false, interactive = true,
    compact = false, slotStep = DEFAULT_STEP, onselect, onedit, intro = false, base = null
  }: Props = $props();

  // First data: the blocks grow once (a class the timer takes away, so a period added later never replays it).
  let growing = $state(untrack(() => intro));
  $effect(() => {
    if (!growing) return;
    const t = setTimeout(() => (growing = false), 560);
    return () => clearTimeout(t);
  });
  // A block keeps its element from one render to the next (another room, the other programme, a drag): it
  // travels to its new times; only a period added or removed arrives or leaves.
  const keysOf = Object.fromEntries(DAYS.map((d) => [d, slotKeys()])) as Record<Day, ReturnType<typeof slotKeys>>;
  // Nothing arrives with the component itself: only what is added once it is on screen.
  let ready = false;
  $effect(() => {
    const t = setTimeout(() => (ready = true));
    return () => clearTimeout(t);
  });
  function pop(_node: Element, { duration = T.enter as number } = {}) {
    if (!ready || reducedMotion()) return { duration: 0 };
    return { duration, easing: easeOut, css: (t: number) => `opacity: ${t}; transform: scale(${0.92 + 0.08 * t})` };
  }

  type Kind = 'move' | 'start' | 'end' | 'new';
  let heads = $state<HTMLButtonElement[]>([]);
  let bodies: Partial<Record<Day, HTMLElement>> = {};
  let bodyH = $state(0);
  // `base`: the day when the drag began (a cancelled drag puts it back).
  let drag = $state<{ day: Day; i: number; kind: Kind; origin: number; base: Seg[]; y0: number; moved: boolean } | null>(null);
  let sel = $state<{ day: Day; i: number } | null>(null);
  let bubble = $state<{ day: Day; at: number; text: string } | null>(null);
  // A touch or pen press: it selects on release unless it travelled (a scroll) or the browser took it.
  let tap: { id: number; day: Day; i: number; x: number; y: number } | null = null;

  const pct = (min: number) => `${(min / 1440) * 100}%`;
  let hours = $derived(compact ? [0, 6, 12, 18, 24] : [0, 3, 6, 9, 12, 15, 18, 21, 24]);
  let stop = $derived(selected ?? today);
  const canEdit = (d: Day) => !!onedit && interactive && !compact && !pending && !locks[d];
  // A block writes « Confort » and its times when it is tall enough, its times alone a little shorter.
  const px = (s: Seg) => ((s.end - s.start) / 1440) * bodyH;

  // What the header shows (« lun. », « lun. modifié »): the accessible name starts with it (WCAG 2.5.3).
  const shown = (d: Day) => `${compact ? m.daysLetter[d] : m.daysAbbr[d]}${changed.includes(d) ? ` ${m.program.edited}` : ''}`;

  // `head`: the header button's name, « lun. modifié (Lundi, …) »: what it shows first, then the day in full
  // (« modifié » is already in what it shows, so the details leave it out).
  let facts = $derived<DayFacts>({ week, today, changed, locks });
  const name = (d: Day, head = false): string => (head ? dayButtonName(d, shown(d), facts) : daySentence(d, facts));

  // Arrows move between days (and, beside an editor, select the day at once).
  function key(e: KeyboardEvent, i: number) {
    const n = DAYS.length;
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = Math.min(n - 1, i + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = Math.max(0, i - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    if (next < 0) return;
    e.preventDefault();
    heads[next]?.focus();
    if (selected) onselect?.(DAYS[next]);
  }

  const minuteAt = (d: Day, clientY: number) => {
    const r = bodies[d]?.getBoundingClientRect();
    return r && r.height ? ((clientY - r.top) / r.height) * 1440 : 0;
  };

  function grab(e: PointerEvent, d: Day, i: number, kind: Kind) {
    if (!interactive || e.button !== 0) return;
    e.stopPropagation();
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      tap = { id: e.pointerId, day: d, i, x: e.clientX, y: e.clientY };
      return;
    }
    if (!compact) onselect?.(d);
    if (i >= 0) sel = { day: d, i };
    else sel = null;
    if (!canEdit(d) || (kind === 'new' && week[d].length >= 3)) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag = { day: d, i, kind, origin: minuteAt(d, e.clientY), base: week[d], y0: e.clientY, moved: false };
  }

  function move(e: PointerEvent, d: Day) {
    if (tap && e.pointerId === tap.id && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap = null;
    const g = drag;
    if (!g || g.day !== d || !canEdit(d)) return;
    if (!g.moved && Math.abs(e.clientY - g.y0) < 4) return;
    g.moved = true;
    const at = minuteAt(d, e.clientY);
    if (g.kind === 'new') {
      // A period drawn from where the drag began, down or up (1 h at least while the gap allows).
      const made = drawSlot(g.base, g.origin, at, 60, slotStep);
      if (!made) {
        if (g.i < 0) drag = null;
        return;
      }
      const up = at < g.origin;
      const i = made.findIndex((s) => !g.base.some((b) => b.start === s.start && b.end === s.end));
      g.i = i;
      sel = { day: d, i };
      show(d, made[i], up ? 'start' : 'end');
      onedit?.(d, made);
      return;
    }
    const next =
      g.kind === 'move' ? moveSlot(g.base, g.i, at - g.origin, slotStep) : resizeSlot(g.base, g.i, g.kind, at, slotStep);
    show(d, next[g.i], g.kind);
    onedit?.(d, next);
  }
  function show(d: Day, s: Seg, kind: Kind) {
    const text =
      kind === 'start' ? m.program.bubbleStart(fromMin(s.start)) : kind === 'end' ? m.program.bubbleEnd(fromMin(s.end)) : `${fromMin(s.start)}–${fromMin(s.end)}`;
    bubble = { day: d, at: kind === 'end' ? s.end : s.start, text };
  }
  function up(e?: PointerEvent) {
    const t = tap;
    tap = null;
    if (t && e && e.pointerId === t.id && Math.hypot(e.clientX - t.x, e.clientY - t.y) <= 10) {
      if (!compact) onselect?.(t.day);
      sel = t.i >= 0 && week[t.day]?.[t.i] ? { day: t.day, i: t.i } : null;
    }
    drag = null;
    bubble = null;
  }
  // The system took the pointer (a scroll, a gesture): the day goes back to how the drag found it.
  function cancel() {
    tap = null;
    const g = drag;
    if (g?.moved) onedit?.(g.day, g.base);
    if (g?.kind === 'new') sel = null;
    up();
  }
  // A selection belongs to its day: another day in the editor, or a period removed, clears it.
  $effect(() => {
    if (sel && (sel.day !== selected || !week[sel.day]?.[sel.i])) sel = null;
  });
</script>

<div class="cal" class:compact class:pending class:growing class:dragging={!!drag}>
  <div class="axis" aria-hidden="true">
    <span class="hd"></span>
    <span class="hours num" bind:clientHeight={bodyH}>
      {#each hours as h (h)}<span style:top={pct(h * 60)}>{String(h).padStart(2, '0')}{compact ? '' : ':00'}</span>{/each}
    </span>
  </div>
  <ol class="days" aria-label={m.program.week} use:thumb={'.col.sel'}>
    {#each DAYS as d, i (d)}
      {@const lock = locks[d] ?? null}
      {@const segs = lock === 'unrecognised' ? [] : week[d]}
      {@const ids = keysOf[d](segs)}
      {@const pulsing = !!pulse && pulse.days.includes(d)}
      <li class="col" class:sel={selected === d} class:is-today={d === today} class:locked={!!lock} data-day={d} style:--i={i}>
        {#snippet head()}
          <span class="dn">{compact ? m.daysLetter[d] : m.daysAbbr[d]}</span>
          {#if changed.includes(d)}<span class="ed">{m.program.edited}</span>{:else if d === today}<span class="dot"></span>{/if}
        {/snippet}
        {#if interactive}
          <button bind:this={heads[i]} type="button" class="hd" aria-pressed={selected ? selected === d : undefined} aria-label={name(d, true)}
            tabindex={d === stop ? 0 : -1} onclick={() => onselect?.(d)} onkeydown={(e) => key(e, i)}>{@render head()}</button>
        {:else}
          <span class="hd" aria-hidden="true">{@render head()}</span><span class="visually-hidden">{name(d)}</span>
        {/if}
        <!-- The pointer path; the header button and the editor are the keyboard path. -->
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div class="bar" class:edit={canEdit(d) && segs.length < 3} bind:this={bodies[d]} aria-hidden="true"
          style:animation-name={pulsing ? (pulse!.n % 2 ? 'kv-pulse-a' : 'kv-pulse-b') : 'none'}
          onpointerdown={(e) => grab(e, d, -1, 'new')} onpointermove={(e) => move(e, d)} onpointerup={up} onpointercancel={cancel}
          onclick={() => interactive && compact && onselect?.(d)}>
          {#each hours.slice(1, -1) as h (h)}<span class="gl" class:minor={h % 6 !== 0} style:top={pct(h * 60)}></span>{/each}
          {#if lock}
            <span class="hatch"></span>
            <span class="why"><Icon name="lock" size={compact ? 13 : 15} />{#if !compact}<span>{m.program.lockedShort[lock]}</span>{/if}</span>
          {/if}
          {#each segs as s, j (ids[j])}
            {@const isSel = sel?.day === d && sel.i === j}
            {@const h = px(s)}
            <span class="blk" class:sel={isSel} class:unsent={!!base && !base[d].some((b) => b.start === s.start && b.end === s.end)} class:grab={canEdit(d)} class:held={isSel && drag?.kind === 'move' && drag.day === d}
              style:top={pct(s.start)} style:height={pct(s.end - s.start)}
              in:pop out:fade={{ duration: dur(T.exit) }} onpointerdown={(e) => grab(e, d, j, 'move')}>
              {#if !compact && h >= 34}<b>{m.level.comfort}</b>{/if}
              {#if !compact && h >= 18}<span class="t num">{fromMin(s.start)}–{fromMin(s.end)}</span>{/if}
              {#if canEdit(d)}
                <span class="edge top" onpointerdown={(e) => grab(e, d, j, 'start')}></span>
                <span class="edge bottom" onpointerdown={(e) => grab(e, d, j, 'end')}></span>
              {/if}
              {#if isSel && !compact}<span class="hdl top"></span><span class="hdl bottom"></span>{/if}
            </span>
          {/each}
          {#if d === today}<span class="now" style:top={pct(nowMinute)}></span>{/if}
          {#if bubble && bubble.day === d}<span in:fade={{ duration: dur(T.press) }} class="bubble num" style:top={pct(bubble.at)}>{bubble.text}</span>{/if}
        </div>
      </li>
    {/each}
  </ol>
</div>

<style>
  /* The agenda's height is fixed (no layout shift as periods change): 600 px on desktop, 320 on a phone. */
  .cal {
    --hd: 50px;
    --body: 600px;
    --axis: 44px;
    display: grid;
    grid-template-columns: var(--axis) minmax(0, 1fr);
    min-width: 0;
    user-select: none;
    -webkit-user-select: none;
  }
  .compact {
    --hd: 34px;
    --body: 300px;
    --axis: 24px;
  }
  .axis {
    display: grid;
    grid-template-rows: var(--hd) var(--body);
  }
  .hours {
    position: relative;
    font-size: var(--fs-axis);
    color: var(--fa);
  }
  .hours span {
    position: absolute;
    right: 6px;
    transform: translateY(-50%);
    line-height: 1;
  }
  .days {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .col {
    position: relative;
    display: grid;
    grid-template-rows: var(--hd) var(--body);
    min-width: 0;
    border-radius: 10px;
  }
  /* The selected day: one mark that slides to the day picked (`thumb` measures the column). Until it has been
     measured, the column itself carries the tint. */
  .days {
    position: relative;
  }
  .days::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    width: var(--th-w, 0);
    height: var(--th-h, 0);
    border-radius: 10px;
    background: color-mix(in srgb, var(--s2) 55%, transparent);
    transform: translateX(var(--th-x, 0));
    pointer-events: none;
  }
  .days:global([data-thumb='live'])::before {
    transition: transform var(--t-move) var(--ease-out);
  }
  .days:global([data-thumb='none'])::before {
    display: none;
  }
  .days:not(:global([data-thumb='set']), :global([data-thumb='live'])) .col.sel {
    background: color-mix(in srgb, var(--s2) 55%, transparent);
  }
  .hd {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    gap: 3px;
    min-width: 0;
    margin: 0;
    padding: 8px 2px 0;
    border: 0;
    border-radius: 10px 10px 0 0;
    background: none;
    color: var(--mu);
    font: inherit;
    cursor: pointer;
    touch-action: manipulation;
  }
  span.hd {
    cursor: default;
  }
  .compact .hd {
    padding-top: 4px;
    gap: 2px;
  }
  .hd:focus-visible {
    outline-offset: -2px;
  }
  .dn {
    font-size: 12px;
    font-weight: 600;
    line-height: 1.2;
  }
  .compact .dn {
    font-size: 11px;
  }
  .sel .hd,
  .is-today .hd {
    color: var(--tx);
  }
  .ed {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    overflow: hidden;
    color: var(--tx);
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
  }
  .ed::before {
    content: '';
    flex: none;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--tx);
  }
  .compact .ed {
    gap: 3px;
    font-size: 9px;
    letter-spacing: -0.01em;
  }
  .dot {
    width: 6px;
    height: 6px;
    margin-top: 3px;
    border-radius: 50%;
    background: var(--tx);
  }
  /* A day's body: hairline left edge, gridlines every 6 h (dashed every 3 h). */
  .bar {
    position: relative;
    border-left: 1px solid var(--line);
    animation-duration: var(--t-data);
    animation-timing-function: ease-in-out;
    touch-action: pan-y;
  }
  .bar.edit {
    cursor: crosshair;
  }
  .cal.dragging .bar {
    touch-action: none;
  }
  .gl {
    position: absolute;
    left: 0;
    right: 0;
    height: 0;
    border-top: 1px solid var(--line);
    pointer-events: none;
  }
  .gl.minor {
    border-top-style: dashed;
    opacity: 0.8;
  }
  .hatch {
    position: absolute;
    inset: 3px 3px 6px;
    border-radius: 8px;
    background: repeating-linear-gradient(45deg, transparent 0 4px, color-mix(in srgb, var(--fa-mark) 55%, transparent) 4px 5.5px);
    pointer-events: none;
  }
  .compact .hatch {
    border-radius: 5px;
  }
  .why {
    position: absolute;
    top: 50%;
    left: 0;
    right: 0;
    display: grid;
    justify-items: center;
    gap: 6px;
    padding: 0 2px;
    transform: translateY(-50%);
    color: var(--mu);
    font-size: var(--fs-axis);
    text-align: center;
    pointer-events: none;
  }
  .why span {
    padding: 1px 4px;
    border-radius: 4px;
    background: var(--sheen) var(--s1);
    box-shadow: var(--card-edge);
  }
  /* Comfort blocks (heat at 78 %; the selected one full, with an ink edge and its two handles). */
  .blk {
    position: absolute;
    left: 3px;
    right: 3px;
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 5px 6px 0;
    overflow: hidden;
    border-radius: 8px;
    background: color-mix(in srgb, var(--heat) 93%, var(--s1));
    color: var(--heat-ink);
    font-size: 11.5px;
    line-height: 1.25;
    white-space: nowrap;
    /* Another room or the other programme: the blocks travel to their new times; a confirmed send fills them in. */
    transition:
      top var(--t-morph) var(--ease-out),
      height var(--t-morph) var(--ease-out),
      background-color var(--t-morph) ease,
      box-shadow var(--t-state) ease;
  }
  /* Under the pointer nothing is eased. */
  .dragging .blk {
    transition:
      background-color var(--t-state) ease,
      box-shadow var(--t-state) ease;
  }
  /* First data: each day's blocks grow down from their start, a day after the other (≤ 144 ms of delay). */
  .growing .blk {
    transform-origin: 50% 0;
    animation: kv-grow var(--t-data) var(--ease-out) backwards;
    animation-delay: calc(var(--i) * 24ms);
  }
  .compact .blk {
    left: 2px;
    right: 2px;
    padding: 0;
    border-radius: 5px;
  }
  .blk b {
    font-size: 12px;
    font-weight: 600;
  }
  .blk .t {
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* pan-y: a vertical gesture from a block is the page's scroll on a touch screen (drag is for a mouse). */
  .blk.grab {
    cursor: grab;
    touch-action: pan-y;
  }
  .dragging .blk.grab {
    cursor: grabbing;
  }
  .blk.sel {
    background: var(--heat);
    overflow: visible;
    box-shadow: 0 0 0 2px var(--tx);
  }
  /* Held: picked up over the agenda. */
  .blk.sel.held {
    z-index: 1;
    box-shadow:
      0 0 0 2px var(--tx),
      0 8px 18px rgba(0, 0, 0, 0.5);
  }
  /* Not sent yet: the dashed signature, inside the block so neighbours never touch it. */
  .blk.unsent {
    outline: 1.5px dashed var(--tx);
    outline-offset: -3px;
  }
  .locked .blk {
    background: transparent;
    box-shadow: inset 0 0 0 1.5px var(--heat);
    color: var(--tx);
  }
  .pending .blk {
    background: transparent;
    outline: 1.5px dashed var(--mu);
    outline-offset: -1.5px;
    color: var(--mu);
  }
  .edge {
    position: absolute;
    left: 0;
    right: 0;
    height: 8px;
    cursor: ns-resize;
    touch-action: pan-y;
  }
  .edge.top {
    top: -2px;
  }
  .edge.bottom {
    bottom: -2px;
  }
  .hdl {
    position: absolute;
    left: 50%;
    width: 28px;
    height: 5px;
    margin-left: -14px;
    border-radius: 3px;
    background: var(--tx);
    pointer-events: none;
  }
  .hdl.top {
    top: -4px;
  }
  .hdl.bottom {
    bottom: -4px;
  }
  .now {
    position: absolute;
    z-index: 2;
    left: 0;
    right: 0;
    height: 2px;
    margin-top: -1px;
    background: var(--tx);
    pointer-events: none;
  }
  .now::before {
    content: '';
    position: absolute;
    left: -4px;
    top: -3px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--tx);
  }
  .bubble {
    position: absolute;
    z-index: 3;
    left: 50%;
    padding: 3px 8px;
    border-radius: 8px;
    background: var(--tx);
    color: var(--bg);
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
    transform: translate(-50%, calc(-100% - 8px));
    pointer-events: none;
  }
  @keyframes -global-kv-pulse-a {
    50% {
      opacity: 0.55;
    }
  }
  @keyframes -global-kv-pulse-b {
    50% {
      opacity: 0.55;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .bar {
      animation: none !important;
    }
    .days::before {
      transition: none !important;
    }
    .blk {
      transition:
        background-color var(--t-morph) ease,
        box-shadow var(--t-state) ease;
    }
    .growing .blk {
      animation-name: kv-fade-in;
      animation-delay: 0s;
    }
  }
</style>
