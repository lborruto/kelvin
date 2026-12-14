<!-- The room's mode as ONE segmented switch (round 2, mockups-v2 screen 1): Arrêt | Programme | Manuel. « Arrêt » is a
     mode, not a temperature, so it sits with the others; a mode a room cannot take is absent. A real device command:
     the manual-activation radio model (arrows move focus, Enter/Space sends). ONE raised thumb slides to the
     selected mode (`thumb`, no travel at first paint); while the radiators have not reported a requested mode the
     thumb's edge is dashed, closing solid when they do. A running chauffe temporaire leaves no mode selected (the
     boost card says it). `dim` pauses it (offline, reconnecting): aria-disabled, focus kept. -->
<script lang="ts">
  import type { Mode, RoomMode, SettableMode } from '#lib/api/types.js';
  import { m } from '#lib/i18n/index.js';
  import { thumb } from '#lib/motion.js';
  import { Settle } from '#lib/settle.svelte.js';
  import Icon from '../Icon.svelte';
  import PendingEdge from '../PendingEdge.svelte';

  interface Props {
    value: RoomMode | null;
    pending?: Mode | null;
    modes: SettableMode[];
    label: string;
    dim?: boolean;
    /** No mode reads as selected (a chauffe temporaire runs). */
    none?: boolean;
    onchange: (mode: SettableMode) => void;
  }
  let { value, pending = null, modes, label, dim = false, none = false, onchange }: Props = $props();
  let options = $derived((['off', 'program', 'manual'] as const).filter((v) => modes.includes(v)));
  let current = $derived(none ? null : (pending ?? value));
  let waiting = $derived(pending !== null && pending !== value);
  const settle = new Settle<Mode>(() => (waiting ? pending : null), () => value as Mode | null);
  let tabStop = $derived(options.find((o) => o === current) ?? options[0]);
  let buttons = $state<HTMLButtonElement[]>([]);
  function key(e: KeyboardEvent, i: number) {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    buttons[(i + d + options.length) % options.length]?.focus();
  }
</script>

<div class="modes" class:dim role="radiogroup" aria-label={label} aria-busy={waiting} style:--n={options.length}
  use:thumb={'[aria-checked="true"]'}>
  {#each options as o, i (o)}
    {@const on = current === o}
    {@const isPending = waiting && pending === o}
    <button type="button" role="radio" class="hit" aria-checked={on} bind:this={buttons[i]} tabindex={tabStop === o ? 0 : -1}
      aria-label={isPending ? m.modeSwitch.pending(m.mode[o]) : m.mode[o]} aria-disabled={dim} onkeydown={(e) => key(e, i)}
      onclick={() => !dim && current !== o && onchange(o)}>{#if o === 'off'}<Icon name="power" size={15} />{/if}<span>{m.mode[o]}</span>{#if on}<PendingEdge
          shape="rect" rx={19.5} pending={isPending} confirmed={settle.confirmed && settle.held?.v === o} />{/if}</button>
  {/each}
</div>

<style>
  /* An s2 pill well (48 px, 4 px inset) of equal segments; the selected one lies under ONE raised thumb (the
     Segmented face) that slides to it. Each segment is 40 px tall with a 44 px hit area. */
  .modes {
    position: relative;
    display: grid;
    grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    gap: 2px;
    width: 100%;
    padding: 4px;
    border-radius: var(--r-pill);
    background: var(--s2);
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.3);
    transition: opacity var(--t-state) ease;
  }
  .modes::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    width: var(--th-w, 0);
    height: var(--th-h, 0);
    border-radius: var(--r-pill);
    background: var(--face-raised);
    box-shadow: var(--shadow-raised);
    transform: translate(var(--th-x, 0), var(--th-y, 0));
    opacity: 0;
    pointer-events: none;
  }
  .modes:global([data-thumb='set'])::before,
  .modes:global([data-thumb='live'])::before {
    opacity: 1;
  }
  /* The segments are equal (one grid track each), so the thumb keeps its width: only its transform slides. A
     resize re-measures it without travel worth animating. */
  .modes:global([data-thumb='live'])::before {
    transition:
      transform var(--t-move) var(--ease-out),
      opacity var(--t-state) ease;
  }
  .modes.dim {
    opacity: 0.45;
  }
  button {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-width: 0;
    height: 40px;
    padding: 0 8px;
    border: 0;
    border-radius: var(--r-pill);
    background: none;
    color: var(--mu);
    font: inherit;
    font-size: 14.5px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-user-select: none;
    user-select: none;
    --ctl-h: 40px;
    --edge-rest: transparent;
    transition:
      color var(--t-state) ease,
      background-color var(--t-state) ease,
      transform var(--t-press) ease;
  }
  button > span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  button[aria-checked='true'] {
    color: var(--tx);
    font-weight: 600;
  }
  /* Before the thumb is measured (first paint, a test DOM) the selected segment paints the face itself. */
  .modes:not(:global([data-thumb='set'], [data-thumb='live'])) button[aria-checked='true'] {
    background: var(--face-raised);
    box-shadow: var(--shadow-raised);
  }
  @media (hover: hover) {
    button[aria-checked='false']:not([aria-disabled='true']):hover {
      color: var(--tx);
    }
  }
  /* A press is acknowledged at once, before the command answers. */
  button[aria-checked='false']:not([aria-disabled='true']):active {
    background: color-mix(in srgb, var(--s3) 70%, transparent);
    transform: scale(0.97);
  }
  button[aria-disabled='true'] {
    cursor: default;
  }
  button:focus-visible {
    outline: 2px solid var(--tx);
    outline-offset: 1px;
  }
  @media (max-width: 359px) {
    button {
      font-size: 13.5px;
      gap: 4px;
      padding: 0 4px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .modes:global([data-thumb='live'])::before {
      transition: opacity var(--t-state) ease;
    }
    /* The same selector as the press rule above, so this one wins by order. */
    button[aria-checked='false']:not([aria-disabled='true']):active {
      transform: none;
    }
  }
</style>
