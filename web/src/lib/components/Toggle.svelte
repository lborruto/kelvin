<script lang="ts">
  import { Settle, SETTLE_MS } from '#lib/settle.svelte.js';
  import PendingEdge from './PendingEdge.svelte';

  interface Props {
    checked: boolean;
    label: string;
    pending?: boolean;
    disabled?: boolean;
    onchange: (v: boolean) => void;
  }
  let { checked, label, pending = false, disabled = false, onchange }: Props = $props();

  // The state this toggle asked for: dashed around the track until the radiator reports it.
  let sent = $state<boolean | null>(null);
  // Held a little longer than the morph, so the solid outline is seen before it fades.
  const settle = new Settle<boolean>(() => (pending ? sent : null), () => checked, SETTLE_MS + 150);

  function click() {
    if (disabled) return;
    sent = !checked;
    onchange(!checked);
  }
</script>

<button type="button" role="switch" aria-checked={checked} aria-busy={pending} class="toggle" class:pending aria-disabled={disabled}
  onclick={click}>
  <span class="label">{label}</span>
  <span class="track" aria-hidden="true">
    <span class="knob"></span>
    {#if pending || settle.confirmed}
      <span class="ring" class:settled={settle.confirmed}><PendingEdge shape="rect" rx={16} {pending} confirmed={settle.confirmed} /></span>
    {/if}
  </span>
</button>

<style>
  .toggle {
    display: flex;
    width: 100%;
    min-height: 44px;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 0;
    background: none;
    border: 0;
    cursor: pointer;
    text-align: left;
    touch-action: manipulation;
  }
  /* Tableau: a 46 × 28 track; off is an s3 well with a muted knob, on is ink with a ground knob. Never blue.
     The knob is a raised thing (a lit top edge, an offset soft shadow) that travels 18 px in --t-move and
     dips under the finger. */
  .track {
    width: 46px;
    height: 28px;
    border-radius: 14px;
    background: var(--s3);
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.35);
    position: relative;
    transition: background-color var(--t-move) ease;
    flex: none;
  }
  .knob {
    --kx: 0px;
    --ks: 1;
    position: absolute;
    top: 3px;
    left: 3px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--mu);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.22),
      0 1px 1px rgba(0, 0, 0, 0.35),
      0 3px 6px -1px rgba(0, 0, 0, 0.45);
    transform: translateX(var(--kx)) scale(var(--ks));
    transition:
      transform var(--t-move) var(--ease-out),
      background-color var(--t-move) ease;
  }
  .toggle:not([aria-disabled='true']):active .knob {
    --ks: 0.9;
  }
  /* Heat colours only mean heat: "on" is the foreground, not blue. */
  [aria-checked='true'] .track {
    background: var(--tx);
  }
  [aria-checked='true'] .track {
    box-shadow: none;
  }
  [aria-checked='true'] .knob {
    --kx: 18px;
    background: var(--bg);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.1),
      0 1px 1px rgba(0, 0, 0, 0.3),
      0 3px 6px -1px rgba(0, 0, 0, 0.4);
  }
  /* The pending outline sits 2 px around the track (a 42 × 26 box): the shared dashed → solid mark. */
  .ring {
    position: absolute;
    inset: -2px;
  }
  .ring.settled {
    animation: ring-out var(--t-exit) ease var(--t-morph) forwards;
  }
  @keyframes ring-out {
    to {
      opacity: 0;
    }
  }
  .toggle[aria-disabled='true'] {
    cursor: default;
    color: var(--fa);
  }
  .toggle[aria-disabled='true'] .track {
    opacity: 0.6;
  }
  @media (prefers-reduced-motion: reduce) {
    .knob {
      --ks: 1 !important;
      transition: none;
    }
  }
</style>
