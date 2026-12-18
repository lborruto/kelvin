<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import { fmtTemp } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { pressable, T } from '#lib/motion.js';
  import { Settle } from '#lib/settle.svelte.js';
  import { announcer } from '#lib/stores/announcer.svelte.js';
  import Icon from './Icon.svelte';
  import PendingEdge from './PendingEdge.svelte';
  import Tick from './Tick.svelte';
  import { HOLD_DELAY_MS, HOLD_REPEAT_MS, SEND_IDLE_MS, type DraftPhase } from '#lib/send.js';
  import { SendDraft } from '#lib/sendDraft.svelte.js';

  interface Props {
    value: number | null;
    min: number;
    max: number;
    step?: number;
    label: string;
    pending?: boolean;
    disabled?: boolean;
    /** The idle time after the last tap (or the release of a hold) before the one send. 0 (a local value, nothing
     * sent): every step reports at once. */
    debounceMs?: number;
    format?: (v: number | null) => string;
    /** Announce each committed value; off where the command's own progress is announced. */
    announce?: boolean;
    /** May return the send's promise: a `null` result (rejected send) drops the unsent value at once. */
    onchange: (v: number) => unknown;
    /** A small muted word above the value (Tableau: « Confort », « Manuel »); visual only, `label` names it. */
    caption?: string;
    /** `md`: 36 px buttons (a 44 px pill); `sm`: 32 px (the phone room tile); `lg`: 56 px discs flanking a display
     * value (the room sheet); `xl`: 54 px discs in the pill (the wall display's room tiles, read from a step away). */
    size?: 'md' | 'sm' | 'lg' | 'xl';
    /** Stretch to the container's width (tiles, widgets). */
    block?: boolean;
    /** `lg` only (the room sheet): a line under the value (« Confort · actuellement 19,6 °C »), outside the output. */
    below?: Snippet;
    /** `lg` only (the phone room sheet): drawn between the − and + discs, the value and `below` above them (the slider). */
    between?: Snippet;
    /** The group's id (a « Modifier Confort » link focuses it). */
    id?: string;
    /** Read-out of the value on screen (sent or not): a caller's note follows the draft, not only the radiator. */
    shown?: number | null;
    /** A draft shared with another control of the same value (the room sheet's slider): both continue from the
     * value on screen and one send goes out, by the draft (`onchange` and `debounceMs` are then the draft's). */
    draft?: SendDraft;
    /** Read-out of the draft's phase (`#lib/send` DraftPhase): a value waiting for the idle send, or sent and not
     * answered yet; the caller says it in words (« Envoi dans un instant »). */
    phase?: DraftPhase;
  }
  let {
    value, min, max, step = 0.5, label, pending = false, disabled = false,
    debounceMs = SEND_IDLE_MS, format = (v) => fmtTemp(v), announce = true, onchange, caption, size = 'md', block = false, below, between,
    id, shown: shownOut = $bindable(null), draft, phase = $bindable(null)
  }: Props = $props();

  // The unsent value and its one timer: the caller's (shared with the room sheet's slider) or this stepper's own.
  const d =
    untrack(() => draft) ??
    new SendDraft({ value: () => value, pending: () => pending, debounceMs: () => debounceMs, send: (v) => onchange(v) });
  let shown = $derived(d.local ?? value);
  // A draft not yet sent is dashed too (« pas encore envoyé »).
  let unsent = $derived(d.local !== null && !d.committed && d.local !== value);
  $effect(() => {
    shownOut = shown;
  });
  $effect(() => {
    phase = d.phase;
  });
  // The figure rolls to its new value (Tick), one step at a time. A value that runs (quick taps, a held −/+ stepping
  // every 150 ms, the room sheet's slider dragged through ten steps in a breath) is written plainly instead: a roll
  // lasts --t-move, so rolls queued closer than that would pile up; the figure settles on the exact final value
  // once the run ends (a fresh Tick, nothing to roll).
  const RUN_MS = T.move + 20;
  let running = $state(false);
  let changedAt = 0;
  let runTimer: ReturnType<typeof setTimeout> | undefined;
  $effect.pre(() => {
    void shown;
    const t = performance.now();
    const fast = changedAt > 0 && t - changedAt < RUN_MS;
    changedAt = t;
    if (!fast) return;
    untrack(() => (running = true));
    clearTimeout(runTimer);
    runTimer = setTimeout(() => (running = false), RUN_MS * 2);
  });
  $effect(() => () => clearTimeout(runTimer));
  // The value the radiator was asked for; confirmed when it reports exactly that (shared rule).
  const settle = new Settle(() => (pending ? (d.local ?? value) : null), () => value);
  // At a bound the button stays focusable (aria-disabled): a disabled button would drop focus to <body>.
  let atMin = $derived(disabled || shown === null || shown <= min);
  let atMax = $derived(disabled || shown === null || shown >= max);
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let repeatTimer: ReturnType<typeof setInterval> | undefined;
  let holding = false;

  // Closing the sheet or leaving the page while a draft waits sends it now (the draft does); a held press ends first.
  $effect(() => {
    const off = d.onflush(() => {
      stopHold();
      holding = false;
    });
    return () => {
      off();
      stopHold();
    };
  });

  function clamp(v: number) {
    return Math.min(max, Math.max(min, Math.round(v / step) * step));
  }

  /** Restart the idle wait: the one send happens `debounceMs` after the last interaction. */
  const arm = () => d.arm();
  // One announcement per settled choice, not per tap or hold step.
  const say = (v: number) => announcer.say(m.stepper.announce(label, format(v)));

  function bump(dir: 1 | -1): boolean {
    if (disabled) return false;
    // No known value (e.g. radiators disagree and nothing aggregated it): nothing to step from.
    const base = d.local ?? value;
    if (base === null) return false;
    const next = clamp(base + dir * step);
    if (next === base) return false;
    // Nothing goes out while a press is held; the wait starts at its release.
    d.set(next, announce ? say : undefined);
    if (!holding || debounceMs <= 0) arm();
    return true;
  }

  // A touch is a step only once it is a tap: the step comes on the release, never on the touch itself. A finger
  // that starts a scroll on −/+ (the browser cancels the pointer) or slides off the button changes nothing
  // (2026-11-08: a scroll over « + » right after « Terminer » sent « Confort + 0,5 »). Holding still repeats.
  let heldSteps = 0;

  function startHold(e: PointerEvent, dir: 1 | -1) {
    if (e.button !== 0) return;
    stopHold();
    holding = true;
    heldSteps = 0;
    // Press and hold: after 500 ms, one step, then one every 150 ms; still one send, after the release.
    holdTimer = setTimeout(() => {
      if (!bump(dir)) return;
      heldSteps++;
      repeatTimer = setInterval(() => {
        if (bump(dir)) heldSteps++;
        else clearInterval(repeatTimer);
      }, HOLD_REPEAT_MS);
    }, HOLD_DELAY_MS);
  }

  function stopHold() {
    clearTimeout(holdTimer);
    clearInterval(repeatTimer);
  }

  /** The finger lifted on the button: a tap steps once; a hold has stepped already. */
  function lift(dir: 1 | -1) {
    if (!holding) return;
    const tapped = heldSteps === 0;
    holding = false;
    stopHold();
    if (tapped) bump(dir);
    arm();
  }

  /** The pointer left or the browser took it (a scroll): a tap that never was changes nothing. */
  function endHold() {
    if (!holding) return;
    holding = false;
    stopHold();
    if (heldSteps > 0) arm();
  }

  function key(e: KeyboardEvent, dir: 1 | -1) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      bump(dir);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      bump(1);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      bump(-1);
    }
  }
</script>

<div class="stepper {size}" class:pending={pending || unsent} class:block class:inert={disabled} class:around={!!between} class:with-below={!!below} role="group"
  aria-label={label} {id}>
  <button type="button" class="hit dec" use:pressable aria-label={m.stepper.decrease(label)} aria-disabled={atMin}
    onpointerdown={(e) => startHold(e, -1)} onpointerup={() => lift(-1)} onpointerleave={endHold} onpointercancel={endHold}
    onkeydown={(e) => key(e, -1)}><Icon name="minus" size={size === 'lg' ? 24 : size === 'xl' ? 22 : size === 'sm' ? 15 : 17} /></button>
  <output class="num">{#if caption}<small aria-hidden="true">{caption}</small>{/if}<span class="val">{#if running}{format(shown)}{:else}<Tick text={format(shown)} value={shown} />{/if}<PendingEdge pending={pending || unsent}
        confirmed={settle.confirmed} /></span></output>
  {#if below}<div class="below">{@render below()}</div>{/if}
  {#if between}<div class="mid">{@render between()}</div>{/if}
  <button type="button" class="hit inc" use:pressable aria-label={m.stepper.increase(label)} aria-disabled={atMax}
    onpointerdown={(e) => startHold(e, 1)} onpointerup={() => lift(1)} onpointerleave={endHold} onpointercancel={endHold}
    onkeydown={(e) => key(e, 1)}><Icon name="plus" size={size === 'lg' ? 24 : size === 'xl' ? 22 : size === 'sm' ? 15 : 17} /></button>
</div>

<style>
  /* Tableau « Stepper » (spec §3): an s2 pill (4 px inset) holding two s3 discs (36 px, 32 px small) around
     the value; each disc's hit area reaches 44 px (.hit). The value cross-fades; its underline is the pending
     signal (PendingEdge): dashed while the radiator has not reported it, closing solid when it does. At a
     bound the disc is aria-disabled (focus stays). Inert (reconnecting, offline): the whole pill dims. */
  .stepper {
    --b: 36px;
    display: inline-grid;
    grid-template-columns: var(--b) minmax(64px, 1fr) var(--b);
    align-items: center;
    gap: 6px;
    flex: none;
    padding: 4px;
    border-radius: var(--r-pill);
    background: var(--s2);
    transition: opacity var(--t-state) ease;
  }
  .stepper.sm {
    --b: 32px;
    padding: 3px;
  }
  /* The wall display (« Écran maison »): visibly larger discs and value, the setting's name over the value. */
  .stepper.xl {
    --b: 54px;
    padding: 5px;
    gap: 10px;
  }
  .stepper.lg {
    --b: 56px;
    padding: 0;
    gap: 12px;
    background: transparent;
  }
  /* The room sheet's layouts: the line under the value; on the phone the value and its line on top, the
     slider between the discs. */
  .stepper.lg.with-below {
    grid-template-areas: 'dec out inc' 'below below below';
    row-gap: 6px;
  }
  .stepper.lg.around {
    grid-template-columns: var(--b) minmax(0, 1fr) var(--b);
    grid-template-areas: 'out out out' 'below below below' 'dec mid inc';
    row-gap: 6px;
  }
  .lg .dec {
    grid-area: dec;
  }
  .lg .inc {
    grid-area: inc;
  }
  .lg output {
    grid-area: out;
  }
  .below {
    grid-area: below;
    min-width: 0;
    text-align: center;
  }
  .mid {
    grid-area: mid;
    display: grid;
    justify-items: center;
    min-width: 0;
    margin-top: 12px;
  }
  /* A phone tile at 320 px leaves ~115 px: the value column may shrink below 64 px (« 19,5° » needs ~40). */
  .stepper.sm.block {
    grid-template-columns: var(--b) minmax(0, 1fr) var(--b);
    gap: 4px;
  }
  .stepper.block {
    display: grid;
    width: 100%;
  }
  .stepper.inert {
    opacity: 0.4;
  }
  button {
    display: grid;
    place-items: center;
    width: var(--b);
    height: var(--b);
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--s3);
    color: var(--tx);
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    /* Raised and touchable: a top light and a short offset shadow, which the press flattens. */
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.07),
      0 2px 5px -2px rgba(0, 0, 0, 0.55);
    /* The release comes back over --t-state, ease-out; the press itself is quicker (below). */
    transition:
      background-color var(--t-state) ease,
      opacity var(--t-state) ease,
      box-shadow var(--t-state) var(--ease-out),
      transform var(--t-state) var(--ease-out);
    --ctl-h: var(--b);
    --hit-x: min(0px, calc((var(--b) - var(--ctl-hit)) / 2));
  }
  .lg button {
    background: var(--s2);
  }
  @media (hover: hover) {
    button:hover:not([aria-disabled='true']) {
      background: color-mix(in srgb, var(--s3) 70%, var(--tx));
    }
  }
  /* The press acknowledges at once (the step itself comes on the release): the disc sinks and lights up. */
  button:active:not([aria-disabled='true']),
  button:global([data-pressed]):not([aria-disabled='true']) {
    transition:
      background-color var(--t-press) ease,
      opacity var(--t-state) ease,
      box-shadow var(--t-press) var(--ease-out),
      transform var(--t-press) var(--ease-out);
    transform: scale(0.94);
    background: color-mix(in srgb, var(--s3) 60%, var(--tx));
    box-shadow:
      inset 0 1px 2px rgba(0, 0, 0, 0.5),
      0 0 0 0 rgba(0, 0, 0, 0);
  }
  .lg button {
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.07),
      0 6px 14px -8px rgba(0, 0, 0, 0.7);
  }
  .lg button:active:not([aria-disabled='true']),
  .lg button:global([data-pressed]):not([aria-disabled='true']) {
    transform: scale(0.95);
    box-shadow:
      inset 0 1px 2px rgba(0, 0, 0, 0.5),
      0 0 0 0 rgba(0, 0, 0, 0);
  }
  button[aria-disabled='true'] {
    opacity: 0.35;
    cursor: default;
    box-shadow: none;
  }
  output {
    display: grid;
    justify-items: center;
    min-width: 0;
    text-align: center;
    font-size: 16px;
    font-weight: 600;
    line-height: 1.1;
    white-space: nowrap;
  }
  .sm output {
    font-size: 15px;
  }
  .xl output {
    font-size: 21px;
  }
  .xl small {
    font-size: 14px;
  }
  .lg output {
    font-size: var(--fs-display);
    letter-spacing: -0.03em;
    line-height: 1;
  }
  small {
    font-size: 11px;
    font-weight: 500;
    color: var(--mu);
    line-height: 1.2;
  }
  /* The underline belongs to the value, so it is as wide as the figure: transparent at rest, dashed while
     pending, closing solid on confirmation (PendingEdge). */
  .val {
    position: relative;
    display: inline-block;
    padding-bottom: 2px;
    --edge-rest: transparent;
  }
  /* Reduced motion: the press still lights and flattens the disc, nothing scales. The selectors match the press
     rules above one for one (`.lg` included), so they win by order, not by a weaker specificity. */
  @media (prefers-reduced-motion: reduce) {
    button:active:not([aria-disabled='true']),
    button:global([data-pressed]):not([aria-disabled='true']),
    .lg button:active:not([aria-disabled='true']),
    .lg button:global([data-pressed]):not([aria-disabled='true']) {
      transform: none;
    }
  }
</style>
