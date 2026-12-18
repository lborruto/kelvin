<script lang="ts" module>
  /** The arc starts bottom-left (135°, clockwise from 3 o'clock, y down) and sweeps 270° to bottom-right. */
  export const START_DEG = 135;
  export const SWEEP_DEG = 270;

  /** Where a point falls along the arc (0 at the start, 1 at the end), or null in the open gap at the bottom. */
  export function arcFraction(x: number, y: number, cx: number, cy: number): number | null {
    const a = (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
    const rel = (((a - START_DEG) % 360) + 360) % 360;
    return rel <= SWEEP_DEG ? rel / SWEEP_DEG : null;
  }

  /** Snap to the step (0,5 °C) inside the bounds. */
  export function snapStep(v: number, step: number, min: number, max: number): number {
    const s = Math.round(v / step) * step;
    return Math.min(max, Math.max(min, Math.round(s * 100) / 100));
  }

  /** A drag that crosses the open gap would jump from one end to the other: it stays at the end it left. */
  export function followArc(f: number | null, last: number): number {
    if (f == null || Math.abs(f - last) > 0.5) return last > 0.5 ? 1 : 0;
    return f;
  }
</script>

<!-- The room sheet's dial (round 2, mockups-v2 screen 1): ONE focal object for the setpoint. A 270° arc open at the
     bottom: the track in s2, the target filled from the scale's start (ink; heat while the room heats), a white knob
     at the target, the room's measured temperature a small dot just inside the arc (never the heat colour, never a
     second big number: the caller says it in words under the figure). The figure in the middle is the target (Nest,
     Home Assistant's default: the dial sets it, so it is the one that changes under the finger).
     The arc is a slider (role, ←/→/↑/↓ 0,5 °C, PageUp/PageDown 1 °C, Home/End, aria-valuetext in words). A finger
     drags the knob along the arc (`touch-action: none` on the ring only: the centre and the corners still scroll
     the sheet); a tap elsewhere on the ring steps 0,5 °C towards it on release (never a jump); the gap at the bottom does nothing;
     a cancelled touch puts back what was shown before. The knob follows the finger and snaps (60 ms) on release;
     the figure says the snapped value. −/+ in the arc's open gap step 0,5 °C on the release (a scroll starting on
     them changes nothing), hold to repeat. Both share one `SendDraft`: one send 1,5 s after the last touch,
     dashed until the radiator reports it, flushed when the sheet closes.
     Heat lives inside: a glow behind the figure breathes while the room heats (rings leaving it), still under
     reduced motion; an absence is a still cool tint. -->
<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import { fmtTemp, fmtTempShort } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { HOLD_DELAY_MS, HOLD_REPEAT_MS, SEND_IDLE_MS } from '#lib/send.js';
  import { SendDraft } from '#lib/sendDraft.svelte.js';
  import { Settle } from '#lib/settle.svelte.js';
  import { announcer } from '#lib/stores/announcer.svelte.js';
  import { DETENT_MS, pressable, reducedMotion, T } from '#lib/motion.js';
  import Icon from './Icon.svelte';
  import PendingEdge from './PendingEdge.svelte';
  import Tick from './Tick.svelte';

  interface Props {
    /** The target the radiators report (null: none known). */
    value: number | null;
    /** Names the group, the slider and −/+ (« Consigne Confort »). */
    label: string;
    /** The bounds a value may take (the setpoint's range). */
    min?: number;
    max?: number;
    step?: number;
    /** The arc's scale: wider than the bounds so the same temperature sits at the same place in every mode. */
    scaleMin?: number;
    scaleMax?: number;
    /** The room's reading, a dot on the arc. */
    measured?: number | null;
    /** Faded and inert (off, a window open, an absence, offline): aria-disabled, focus kept. */
    dim?: boolean;
    /** −/+ under the arc (a setpoint that can be changed). */
    steppers?: boolean;
    /** Reconnecting: −/+ and the arc pause (aria-disabled). */
    paused?: boolean;
    pending?: boolean;
    heating?: boolean;
    /** A running chauffe temporaire: the arc in heat (DESIGN: orange for a running chauffe temporaire), no glow
     * unless the room also heats. */
    boost?: boolean;
    away?: boolean;
    /** A word instead of the figure (« Arrêt »), muted. */
    word?: string | null;
    /** A figure that is not a target (the room's reading when off), at figure size, muted; no knob, no fill. */
    readout?: string | null;
    /** The figure, muted (a setpoint kept while a window is open). */
    muted?: boolean;
    /** The largest diameter, px (the phone narrows it to its width and height). */
    size?: number;
    /** A CSS length that also caps the diameter (a short phone). */
    fit?: string;
    format?: (v: number | null) => string;
    /** aria-valuetext: the target in words (and the room's reading). */
    valueText?: (v: number | null) => string;
    debounceMs?: number;
    onchange?: (v: number) => unknown;
    /** A draft shared with another control of the same value; by default the dial owns one. The caller may swap it
     * (the room sheet's boost preview edits the boost temperature through its own draft, never the setpoint's). */
    draft?: SendDraft;
    /** A chauffe temporaire being chosen: the arc in heat, its colour handed over in --t-move (in and out). */
    preview?: boolean;
    /** Read-out of the target on screen (sent or not). */
    shown?: number | null;
    /** Announce the value once it is sent (one announcement per settled choice); off where the command's own progress
     * is announced (the room sheet's setpoint: the house store says « envoi… », « confirmé »). */
    announce?: boolean;
    /** A small line above the figure: what it is (« Confort »). */
    top?: Snippet;
    /** The line under the figure (« En chauffe · 20,8° dans la pièce »). */
    under?: Snippet;
  }
  let {
    value, label, min = 7, max = 28, step = 0.5, scaleMin = 10, scaleMax = 26, measured = null, dim = false, steppers = true,
    paused = false, pending = false, heating = false, boost = false, away = false, word = null, readout = null, muted = false, size = 280, fit,
    format = (v) => fmtTempShort(v), valueText = (v) => fmtTemp(v), debounceMs = SEND_IDLE_MS, onchange, draft, preview = false,
    shown: shownOut = $bindable(null), announce = true, top, under
  }: Props = $props();

  const own = untrack(() => draft)
    ? null
    : new SendDraft({ value: () => value, pending: () => pending, debounceMs: () => debounceMs, send: (v) => onchange?.(v) });
  let d = $derived(draft ?? own!);
  // Entering or leaving a preview hands the arc's colour over quickly (the heat aura keeps its slow --t-focal).
  let quick = $state(false);
  let lastPreview = untrack(() => preview);
  $effect(() => {
    if (preview === lastPreview) return;
    lastPreview = preview;
    quick = true;
    const t = setTimeout(() => (quick = false), 400);
    return () => clearTimeout(t);
  });
  let shown = $derived(d.local ?? value);
  let unsent = $derived(d.local !== null && !d.committed && d.local !== value);
  $effect(() => {
    shownOut = shown;
  });
  const settle = new Settle(() => (pending ? (d.local ?? value) : null), () => value);

  let lo = $derived(Math.min(scaleMin, min));
  let hi = $derived(Math.max(scaleMax, max));
  const frac = (v: number | null) => (v == null ? 0 : (Math.min(hi, Math.max(lo, v)) - lo) / Math.max(0.5, hi - lo));
  let inert = $derived(dim || paused);

  // The figure rolls (Tick) one step at a time; a value that runs (quick taps, a held −/+ every 150 ms, a drag) is
  // written plainly: no roll queued behind another (each lasts --t-move), the exact final value once it stops.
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

  const say = (v: number) => announcer.say(m.stepper.announce(label, fmtTemp(v)));
  function show(v: number) {
    d.set(snapStep(v, step, min, max), announce ? say : undefined);
  }

  // --- The arc (pointer) ---------------------------------------------------------------------------------------
  let ring = $state<HTMLElement>();
  let dragging = $state(false);
  let snapping = $state(false);
  /** The knob's place while a finger holds it (unsnapped: it follows the finger exactly). */
  let raw = $state<number | null>(null);
  let touch: {
    id: number;
    x: number;
    y: number;
    grab: boolean;
    moved: boolean;
    last: number;
    before: { local: number | null; committed: boolean };
  } | null = null;

  function at(e: PointerEvent): { f: number | null; r: number } {
    const b = ring!.getBoundingClientRect();
    return { f: arcFraction(e.clientX, e.clientY, b.left + b.width / 2, b.top + b.height / 2), r: b.width * 0.42 };
  }
  const valueAt = (f: number) => lo + f * (hi - lo);

  // A detent: each 0,5 °C the held knob crosses, its cap pulses once (1.18 → 1.26 → 1.18 in 90 ms, transform only).
  // It is a tick under the finger, never an easing of the knob's place, which follows the finger raw.
  let cap = $state<SVGCircleElement>();
  let detentFrom: number | null = null;
  $effect.pre(() => {
    const v = shown;
    if (!dragging) {
      detentFrom = null;
      return;
    }
    if (detentFrom != null && v !== detentFrom && !reducedMotion()) {
      cap?.animate?.([{ transform: 'scale(1.18)' }, { transform: 'scale(1.26)', offset: 0.4 }, { transform: 'scale(1.18)' }], {
        duration: DETENT_MS,
        easing: 'ease-out'
      });
    }
    detentFrom = v;
  });

  function down(e: PointerEvent) {
    if (inert || e.button !== 0 || !ring || touch) return;
    const { f, r } = at(e);
    if (f == null) return;
    // Grabbing the knob (within ~30 px along the arc) drags it; anywhere else on the ring is a tap, taken on release.
    const knob = frac(shown);
    const grab = shown != null && Math.abs(f - knob) * ((SWEEP_DEG * Math.PI) / 180) * r <= 30;
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY, grab, moved: false, last: grab ? knob : f, before: { local: d.local, committed: d.committed } };
    try {
      ring.setPointerCapture?.(e.pointerId);
    } catch {
      // A pointer the browser no longer tracks: the move events still come to the ring.
    }
    if (grab) {
      dragging = true;
      snapping = false;
      d.hold();
    }
  }
  function move(e: PointerEvent) {
    if (!touch || e.pointerId !== touch.id) return;
    if (Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > 8) touch.moved = true;
    if (!touch.grab) return;
    const f = followArc(at(e).f, touch.last);
    touch.last = f;
    raw = f;
    show(valueAt(f));
  }
  function up(e: PointerEvent) {
    if (!touch || e.pointerId !== touch.id) return;
    const t = touch;
    touch = null;
    if (t.grab) {
      dragging = false;
      raw = null;
      snapping = true;
      setTimeout(() => (snapping = false), 60);
      d.arm();
    } else if (!t.moved) {
      // A tap on the ring away from the knob steps 0,5 °C towards it (a stray tap never jumps several degrees).
      const f = at(e).f;
      if (f != null && shown != null && f !== frac(shown)) {
        show(shown + (f > frac(shown) ? step : -step));
        d.arm();
      }
    }
  }
  /** The browser took the touch (or it left): what was shown before comes back, nothing new is sent. */
  function cancel(e: PointerEvent) {
    if (!touch || e.pointerId !== touch.id) return;
    const t = touch;
    touch = null;
    if (!t.grab) return;
    dragging = false;
    raw = null;
    d.hold();
    d.local = t.before.local;
    d.committed = t.before.committed;
    if (d.unsent) d.arm();
  }

  function key(e: KeyboardEvent) {
    if (inert) return;
    const base = shown ?? min;
    const by: Record<string, number> = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: 1, PageDown: -1 };
    let next: number | null = null;
    if (e.key in by) next = snapStep(base + by[e.key], step, min, max);
    else if (e.key === 'Home') next = min;
    else if (e.key === 'End') next = max;
    if (next == null) return;
    e.preventDefault();
    show(next);
    d.arm();
  }
  function keyUp() {
    if (d.armed) d.arm();
  }

  // --- −/+ (the step comes on the release; a scroll or a slide off changes nothing; hold repeats) -------------
  let atMin = $derived(inert || shown === null || shown <= min);
  let atMax = $derived(inert || shown === null || shown >= max);
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let repeatTimer: ReturnType<typeof setInterval> | undefined;
  let holding = false;
  let heldSteps = 0;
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
  function bump(dir: 1 | -1): boolean {
    if (inert) return false;
    const base = d.local ?? value;
    if (base === null) return false;
    const next = snapStep(base + dir * step, step, min, max);
    if (next === base) return false;
    d.set(next, announce ? say : undefined);
    if (!holding) d.arm();
    return true;
  }
  function stopHold() {
    clearTimeout(holdTimer);
    clearInterval(repeatTimer);
  }
  function press(e: PointerEvent, dir: 1 | -1) {
    if (e.button !== 0) return;
    stopHold();
    holding = true;
    heldSteps = 0;
    holdTimer = setTimeout(() => {
      if (!bump(dir)) return;
      heldSteps++;
      repeatTimer = setInterval(() => {
        if (bump(dir)) heldSteps++;
        else clearInterval(repeatTimer);
      }, HOLD_REPEAT_MS);
    }, HOLD_DELAY_MS);
  }
  function lift(dir: 1 | -1) {
    if (!holding) return;
    const tapped = heldSteps === 0;
    holding = false;
    stopHold();
    if (tapped) bump(dir);
    d.arm();
  }
  function leave() {
    if (!holding) return;
    holding = false;
    stopHold();
    if (heldSteps > 0) d.arm();
  }
  function stepKey(e: KeyboardEvent, dir: 1 | -1) {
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

  // The arc in a 100 × 100 box: radius 42 around the centre, from 135° clockwise to 45°.
  const ARC = 'M 20.302 79.698 A 42 42 0 1 1 79.698 79.698';
  let fT = $derived(raw ?? frac(shown));
  let fM = $derived(frac(measured));
  // The reading's dot within one knob radius (4,6 of 100) of the knob, along the arc: it would sit half under the
  // knob and read as a glitch, so it fades out there (the reading is still said under the figure).
  let underKnob = $derived(
    measured != null && shown != null && !word && readout == null && Math.abs(fM - fT) * ((SWEEP_DEG * Math.PI) / 180) * 42 < 4.6 * 1.18
  );
</script>

<div class="dial" class:fitted={!!fit} class:dim class:paused class:dragging class:snapping class:heating class:away class:pending={pending || unsent} class:steppers class:boost={boost || preview} class:quick
  role={steppers ? 'group' : undefined} aria-label={steppers ? label : undefined} style:--size="{size}px" style:--fit={fit}>
  <div class="face">
    <span class="glow" aria-hidden="true"><i></i><i></i><i></i></span>
    <div bind:this={ring} class="ring" role="slider" tabindex="0" aria-label={label} aria-valuemin={min} aria-valuemax={max}
      aria-valuenow={shown ?? undefined} aria-valuetext={valueText(shown)} aria-disabled={inert}
      onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel} onlostpointercapture={cancel}
      onkeydown={key} onkeyup={keyUp}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <path class="track" d={ARC} />
        {#if shown != null && !word && readout == null}
          <path class="value" d={ARC} pathLength="100" style:stroke-dashoffset={100 - fT * 100} />
        {/if}
        {#if measured != null}
          <g class="rot meas" class:hidden={underKnob} style:transform="rotate({fM * SWEEP_DEG}deg)"><circle cx="25.251" cy="74.749" r="1.7" /></g>
        {/if}
        {#if shown != null && !word && readout == null}
          <g class="rot knob" style:transform="rotate({fT * SWEEP_DEG}deg)">
            <circle class="halo" cx="20.302" cy="79.698" r="7" />
            <circle bind:this={cap} class="cap" cx="20.302" cy="79.698" r="4.6" />
          </g>
        {/if}
      </svg>
    </div>
    <div class="core">
      {#if top}<div class="top">{@render top()}</div>{/if}
      <output class="big num" class:word={!!word} class:muted={muted || readout != null}>{#if word}{word}{:else if readout != null}{readout}{:else if running || dragging}{format(shown)}{:else}<Tick text={format(shown)}
            value={shown} />{/if}{#if !word && readout == null}<PendingEdge pending={pending || unsent} confirmed={settle.confirmed} />{/if}</output>
      {#if under}<div class="under">{@render under()}</div>{/if}
    </div>
    {#if steppers}
      <button type="button" class="hit step dec" use:pressable aria-label={m.stepper.decrease(label)} aria-disabled={atMin}
        onpointerdown={(e) => press(e, -1)} onpointerup={() => lift(-1)} onpointerleave={leave} onpointercancel={leave}
        onkeydown={(e) => stepKey(e, -1)}><Icon name="minus" size={22} /></button>
      <button type="button" class="hit step inc" use:pressable aria-label={m.stepper.increase(label)} aria-disabled={atMax}
        onpointerdown={(e) => press(e, 1)} onpointerup={() => lift(1)} onpointerleave={leave} onpointercancel={leave}
        onkeydown={(e) => stepKey(e, 1)}><Icon name="plus" size={22} /></button>
    {/if}
  </div>
</div>

<style>
  /* The diameter: `size` at most, never wider than the column, and on a short phone `fit` (never under `--fit-min`,
     200 px by default; the room sheet allows 168 px on a short phone once its blank space is gone). */
  .dial {
    --d: min(var(--size), 100%);
    width: 100%;
    display: grid;
    justify-items: center;
    isolation: isolate;
  }
  .dial.fitted {
    --d: max(var(--fit-min, 200px), min(var(--size), 100%, var(--fit)));
  }
  .face {
    position: relative;
    width: var(--d);
    aspect-ratio: 1;
    container-type: inline-size;
  }
  .steppers .face {
    /* −/+ sit in the arc's open gap; the face ends just under them. */
    margin-bottom: 0;
  }
  /* The ring is a disc (its corners are free for −/+ and scrolling); its centre is covered by .core, which is a
     sibling, so a finger there scrolls the sheet: `touch-action: none` is on the ring alone. */
  .ring {
    position: absolute;
    inset: 0;
    z-index: 1;
    border-radius: 50%;
    clip-path: circle(50%);
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
    cursor: pointer;
  }
  /* Focus: a ring around the dial's edge (an outline would be clipped with the disc). */
  .ring:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 2px var(--tx);
  }
  .ring[aria-disabled='true'] {
    cursor: default;
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  path {
    fill: none;
    stroke-width: 4.4;
    stroke-linecap: round;
  }
  .track {
    stroke: var(--s2);
  }
  .value {
    stroke: var(--tx);
    stroke-dasharray: 100 200;
    transition:
      stroke var(--t-focal) var(--ease-out),
      opacity var(--t-state) ease;
  }
  .heating .value,
  .boost .value {
    stroke: var(--heat);
  }
  .rot {
    transform-box: view-box;
    transform-origin: 50px 50px;
  }
  /* A value stepped from elsewhere (−/+, keys, the radiator's answer) glides along the arc; a held knob follows the
     finger with no easing and snaps on release. */
  .dial:not(.dragging, .snapping) .value,
  .dial:not(.dragging, .snapping) .rot {
    transition:
      stroke-dashoffset var(--t-move) var(--ease-out),
      transform var(--t-move) var(--ease-out),
      stroke var(--t-focal) var(--ease-out),
      opacity var(--t-state) ease;
  }
  .dial.quick:not(.dragging, .snapping) .value {
    transition:
      stroke-dashoffset var(--t-move) var(--ease-out),
      stroke var(--t-move) ease,
      opacity var(--t-state) ease;
  }
  .snapping .value,
  .snapping .rot {
    transition:
      stroke-dashoffset var(--t-snap) linear,
      transform var(--t-snap) linear;
  }
  /* The room's reading: a small dot just inside the arc, so it never sits on the fill or under the knob. */
  .meas circle {
    fill: var(--tx);
    opacity: 0.7;
    transition: opacity var(--t-state) ease;
  }
  .meas.hidden circle {
    opacity: 0;
  }
  .knob .cap {
    fill: var(--tx);
    filter: drop-shadow(0 1.2px 1.6px rgba(0, 0, 0, 0.55));
    transition: transform var(--t-press) ease;
    transform-box: fill-box;
    transform-origin: center;
  }
  .knob .halo {
    fill: none;
    stroke: var(--tx);
    stroke-width: 1;
    opacity: 0;
    transition: opacity var(--t-state) ease;
  }
  /* Held: the knob answers the finger (a little larger, its halo shown). */
  .dragging .knob .cap {
    transform: scale(1.18);
  }
  .dragging .knob .halo {
    opacity: 0.35;
  }
  .dim .ring,
  .paused .ring {
    opacity: 0.45;
  }
  .dim .value {
    stroke: var(--mu);
  }
  .core {
    position: absolute;
    z-index: 2;
    /* The disc inside the ring, its content lifted a little: −/+ sit under it, in the arc's open gap. */
    inset: 14% 15% 27%;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 2px;
    border-radius: 50%;
    text-align: center;
  }
  .top {
    color: var(--mu);
    font-size: 13px;
    line-height: 18px;
  }
  .big {
    position: relative;
    display: inline-block;
    padding-bottom: 2px;
    font-size: clamp(40px, 22cqi, 64px);
    font-weight: 600;
    letter-spacing: -0.03em;
    line-height: 1;
    white-space: nowrap;
    --edge-rest: transparent;
    animation: kv-fade-in var(--t-enter) var(--ease-out) backwards;
  }
  .big.word {
    font-size: clamp(32px, 15cqi, 48px);
    color: var(--mu);
  }
  .big.muted {
    color: var(--mu);
  }
  .under {
    max-width: 100%;
    margin-top: 6px;
    color: var(--mu);
    font-size: 13px;
    line-height: 18px;
    text-wrap: balance;
  }
  /* −/+ side by side in the arc's open gap: raised discs (44 to 56 px with the dial), the press acknowledged at
     once (the step comes on release). */
  .face {
    --step: clamp(44px, 17cqi, 56px);
  }
  .step {
    position: absolute;
    z-index: 3;
    top: calc(84% - var(--step) / 2);
    display: grid;
    place-items: center;
    width: var(--step);
    height: var(--step);
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--face-raised, var(--s2));
    color: var(--tx);
    box-shadow: var(--shadow-raised);
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
    /* The release springs back over --t-state, ease-out; the press itself is quicker (below). */
    transition:
      opacity var(--t-state) ease,
      box-shadow var(--t-state) var(--ease-out),
      transform var(--t-state) var(--ease-out);
  }
  .dec {
    right: calc(50% + 5cqi);
  }
  .inc {
    left: calc(50% + 5cqi);
  }
  @media (hover: hover) {
    .step:hover:not([aria-disabled='true']) {
      background: color-mix(in srgb, var(--s3) 75%, var(--tx));
    }
  }
  /* Pressed: on touch down (`data-pressed`, set by `pressable`) or `:active`; sinks in --t-press. */
  .step:active:not([aria-disabled='true']),
  .step:global([data-pressed]):not([aria-disabled='true']) {
    transition:
      opacity var(--t-state) ease,
      box-shadow var(--t-press) var(--ease-out),
      transform var(--t-press) var(--ease-out);
    transform: scale(0.95);
    box-shadow:
      inset 0 1px 2px rgba(0, 0, 0, 0.5),
      0 0 0 0 rgba(0, 0, 0, 0);
  }
  .step[aria-disabled='true'] {
    opacity: 0.35;
    cursor: default;
    box-shadow: none;
  }
  /* Heat inside the dial: a glow behind the figure breathing (kv-ember) and three rings leaving it, while the room
     heats; an absence: a still cool tint. Opacity and scale only, on one isolated layer; it fades with the state. */
  .glow {
    position: absolute;
    z-index: 0;
    inset: 12%;
    border-radius: 50%;
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--t-focal) var(--ease-out);
  }
  .glow::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: radial-gradient(
      closest-side,
      color-mix(in srgb, var(--heat) 30%, transparent),
      color-mix(in srgb, var(--heat) 12%, transparent) 55%,
      transparent
    );
  }
  .glow i {
    position: absolute;
    inset: 18%;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--heat) 45%, transparent);
    opacity: 0;
  }
  .heating .glow,
  .away .glow {
    opacity: 1;
  }
  .heating .glow::before {
    animation: kv-ember 4.8s ease-in-out infinite;
  }
  .heating .glow i {
    animation: dial-ring 4.8s cubic-bezier(0.2, 0.6, 0.35, 1) infinite;
  }
  .heating .glow i:nth-child(2) {
    animation-delay: 1.6s;
  }
  .heating .glow i:nth-child(3) {
    animation-delay: 3.2s;
  }
  @keyframes dial-ring {
    0% {
      opacity: 0;
      transform: scale(0.55);
    }
    20% {
      opacity: 0.55;
    }
    100% {
      opacity: 0;
      transform: scale(1.3);
    }
  }
  .away:not(.heating) .glow::before {
    background: radial-gradient(closest-side, color-mix(in srgb, var(--cool) 16%, transparent), transparent);
  }
  @media (prefers-reduced-motion: reduce) {
    .heating .glow::before {
      animation: none;
    }
    .heating .glow i {
      animation: none;
      opacity: 0.25;
      transform: scale(0.8);
    }
    .heating .glow i:nth-child(2) {
      opacity: 0.14;
      transform: scale(1.1);
    }
    .heating .glow i:nth-child(3) {
      opacity: 0;
    }
    .dial .value,
    .dial .rot {
      transition: opacity var(--t-state) ease !important;
    }
    .dragging .knob .cap,
    .step:active:not([aria-disabled='true']),
    .step:global([data-pressed]):not([aria-disabled='true']) {
      transform: none;
    }
    .knob .cap,
    .step,
    .step:active:not([aria-disabled='true']),
    .step:global([data-pressed]):not([aria-disabled='true']) {
      transition:
        opacity var(--t-state) ease,
        box-shadow var(--t-state) ease;
    }
  }
</style>
