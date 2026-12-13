<script lang="ts">
  /**
   * A figure that changes in place (a setpoint, a temperature). The new text arrives from the side the value moved
   * to while the old one leaves the other way; both share one grid cell, so the line never reflows. Nothing plays on
   * the first render, and under reduced motion the text simply changes. `value` orders the texts (up or down);
   * without it the new text arrives from below.
   */
  import { roll, T } from '#lib/motion.js';
  interface Props {
    text: string;
    value?: number | null;
  }
  let { text, value = null }: Props = $props();
  let dir = $state(1);
  let last: number | null = null;
  $effect.pre(() => {
    if (value != null && last != null && value !== last) dir = value > last ? 1 : -1;
    if (value != null) last = value;
  });
</script>

<span class="tick" data-kit="tick"
  >{#key text}<span class="t" in:roll={{ dir, duration: T.move }} out:roll={{ dir, duration: T.exit, leaving: true }}>{text}</span>{/key}</span>

<style>
  .tick {
    display: inline-grid;
    vertical-align: baseline;
  }
  .t {
    grid-area: 1 / 1;
    white-space: nowrap;
  }
</style>
