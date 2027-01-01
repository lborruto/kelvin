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
     bottom: a fine track in s2, a white knob at the target, and between the two a line that says how far the room is:
     ink up to what the room has reached, pale for what is left to the target, in heat while the room heats (orange is
     the part still to gain). The room's measured temperature is marked on the arc itself, never as a second big
     number: the caller says it in words. The figure in the middle is the target (Nest, Home Assistant's default: the
     dial sets it, so it is the one that changes under the finger).
     The arc is a slider (role, ←/→/↑/↓ 0,5 °C, PageUp/PageDown 1 °C, Home/End, aria-valuetext in words). A finger
     drags the knob along the arc (`touch-action: none` on the ring only: the centre and the corners still scroll
     the sheet); a tap elsewhere on the ring steps 0,5 °C towards it on release (never a jump); the gap at the bottom does nothing;
     a cancelled touch puts back what was shown before. The knob follows the finger and snaps (60 ms) on release;
     the figure says the snapped value. −/+ in the arc's open gap step 0,5 °C on the release (a scroll starting on
     them changes nothing), hold to repeat. Both share one `SendDraft`: one send 1,5 s after the last touch,
     dashed until the radiator reports it, flushed when the sheet closes.
     While the room heats, a light climbs the orange part from the reading to the target, then rests: it says the
     radiators are working and which way the room is going. Gone under reduced motion and while a finger holds the
     knob. An absence draws the line in the cool tint. -->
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
  // Entering or leaving a preview hands the arc's colour over quickly (a room starting to heat keeps the slow --t-focal).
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
  /** What the room has reached: up to its reading, never past the target (the whole line when no reading is known). */
  let fR = $derived(measured == null ? fT : Math.min(fM, fT));
  // The reading's mark within reach of the knob (their two radii, along the arc) would sit half under it and read as a
  // glitch, so it fades out there (the reading is still said in words).
  let underKnob = $derived(
    measured != null && shown != null && !word && readout == null && Math.abs(fM - fT) * ((SWEEP_DEG * Math.PI) / 180) * 42 < 4.2 + 2.5
  );
  /** The climbing light's length along the arc; a gap too short for it to travel has none. */
  const CLIMB_DEG = 9;
  let climbs = $derived(heating && measured != null && !dragging && !preview && !dim && (fT - fM) * SWEEP_DEG > CLIMB_DEG * 1.6);
</script>

<div class="dial" class:fitted={!!fit} class:dim class:paused class:dragging class:snapping class:heating class:away class:pending={pending || unsent} class:steppers class:boost={boost || preview} class:quick
  role={steppers ? 'group' : undefined} aria-label={steppers ? label : undefined} style:--size="{size}px" style:--fit={fit}>
  <div class="face">
    <div bind:this={ring} class="ring" role="slider" tabindex="0" aria-label={label} aria-valuemin={min} aria-valuemax={max}
      aria-valuenow={shown ?? undefined} aria-valuetext={valueText(shown)} aria-disabled={inert}
      onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel} onlostpointercapture={cancel}
      onkeydown={key} onkeyup={keyUp}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <path class="track" d={ARC} />
        {#if shown != null && !word && readout == null}
          <path class="rest" d={ARC} pathLength="100" style:stroke-dashoffset={100 - fT * 100} />
          <path class="value" d={ARC} pathLength="100" style:stroke-dashoffset={100 - fR * 100} />
          {#if climbs}
            <g class="climb" style:--from="{fM * SWEEP_DEG}deg" style:--to="{fT * SWEEP_DEG - CLIMB_DEG}deg"><path d={ARC} pathLength="270" stroke-dasharray="{CLIMB_DEG} 540" /></g>
          {/if}
        {/if}
        {#if measured != null}
          <g class="rot meas" class:hidden={underKnob} style:transform="rotate({fM * SWEEP_DEG}deg)"><circle cx="20.302" cy="79.698" r="2.5" /></g>
        {/if}
        {#if shown != null && !word && readout == null}
          <g class="rot knob" style:transform="rotate({fT * SWEEP_DEG}deg)">
            <circle class="halo" cx="20.302" cy="79.698" r="7" />
            <circle bind:this={cap} class="cap" cx="20.302" cy="79.698" r="4.2" />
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
    stroke-width: 2.8;
    stroke-linecap: round;
  }
  .track {
    stroke: var(--s2);
  }
  .value,
  .rest {
    --line-c: var(--tx);
    stroke: var(--line-c);
    stroke-dasharray: 100 200;
    transition:
      stroke var(--t-focal) var(--ease-out),
      opacity var(--t-state) ease;
  }
  /* What is left to the target: pale ink; heat while the radiators work on it (full strength: pale heat is a brown).
     What the room already has then steps back, so the orange part is what the eye reads. */
  .rest {
    stroke: color-mix(in srgb, var(--line-c) 32%, var(--s2));
  }
  :is(.heating, .boost) .rest {
    stroke: var(--heat);
  }
  :is(.heating, .boost) .value {
    --line-c: color-mix(in srgb, var(--tx) 58%, var(--s2));
  }
  .away .value {
    --line-c: var(--cool);
  }
  /* The light on its way to the target: transform and opacity only, then a rest before the next one. */
  .climb {
    transform-box: view-box;
    transform-origin: 50px 50px;
    opacity: 0;
    animation: dial-climb 3.2s var(--ease-in-out, ease-in-out) infinite;
  }
  .climb path {
    stroke: #ffe3c4;
    stroke-width: 2.8;
  }
  @keyframes dial-climb {
    0% {
      transform: rotate(var(--from));
      opacity: 0;
    }
    18% {
      opacity: 0.85;
    }
    48% {
      opacity: 0.85;
    }
    66%,
    100% {
      transform: rotate(var(--to));
      opacity: 0;
    }
  }
  .rot {
    transform-box: view-box;
    transform-origin: 50px 50px;
  }
  /* A value stepped from elsewhere (−/+, keys, the radiator's answer) glides along the arc; a held knob follows the
     finger with no easing and snaps on release. */
  .dial:not(.dragging, .snapping) :is(.value, .rest, .rot) {
    transition:
      stroke-dashoffset var(--t-move) var(--ease-out),
      transform var(--t-move) var(--ease-out),
      stroke var(--t-focal) var(--ease-out),
      opacity var(--t-state) ease;
  }
  .dial.quick:not(.dragging, .snapping) :is(.value, .rest) {
    transition:
      stroke-dashoffset var(--t-move) var(--ease-out),
      stroke var(--t-move) ease,
      opacity var(--t-state) ease;
  }
  .snapping :is(.value, .rest, .rot) {
    transition:
      stroke-dashoffset var(--t-snap) linear,
      transform var(--t-snap) linear;
  }
  /* The room's reading: a mark on the arc, cut out of it by a ring of the surface it lies on. */
  .meas circle {
    fill: var(--tx);
    stroke: var(--dial-bg, var(--s1));
    stroke-width: 1.5;
    transition:
      opacity var(--t-state) ease,
      fill var(--t-focal) var(--ease-out);
  }
  .heating .meas circle {
    fill: var(--heat);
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
  .dim:not(.away) :is(.value, .rest) {
    --line-c: var(--mu);
  }
  .core {
    position: absolute;
    z-index: 2;
    /* The disc inside the ring: −/+ sit under it, in the arc's open gap. */
    inset: 18.5%;
    display: grid;
    /* The figure stays at the exact centre whatever stands above and below it. */
    grid-template-rows: minmax(0, 1fr) auto minmax(0, 1fr);
    justify-items: center;
    row-gap: 2px;
    border-radius: 50%;
    text-align: center;
  }
  .top {
    grid-row: 1;
    align-self: end;
    color: var(--mu);
    font-size: 14px;
    line-height: 20px;
  }
  .big {
    grid-row: 2;
    position: relative;
    display: inline-block;
    padding-bottom: 2px;
    font-size: clamp(40px, 24cqi, 84px);
    font-weight: 500;
    letter-spacing: -0.05em;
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
    grid-row: 3;
    align-self: start;
    max-width: 100%;
    margin-top: 4px;
    color: var(--mu);
    font-size: 14px;
    line-height: 20px;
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
    top: calc(min(88%, 100% - var(--step) / 2) - var(--step) / 2);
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
    right: calc(50% + 6cqi);
  }
  .inc {
    left: calc(50% + 6cqi);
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
  @media (prefers-reduced-motion: reduce) {
    .climb {
      animation: none;
    }
    .dial :is(.value, .rest, .rot) {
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
