<script lang="ts" module>
  /** What rolls when `prev` becomes `next`: digit by digit when the two have the same length and only digits differ
   *  (« 19,5° » → « 20,0° »: three digits roll, « , » and « ° » stay), else the whole text as one cell. */
  export function rollCells(prev: string, next: string): { a: string; b: string }[] {
    const a = [...prev];
    const b = [...next];
    const digit = (c: string) => c >= '0' && c <= '9';
    if (a.length !== b.length || a.some((c, i) => c !== b[i] && !(digit(c) && digit(b[i])))) return [{ a: prev, b: next }];
    return b.map((c, i) => ({ a: a[i], b: c }));
  }
</script>

<script lang="ts">
  /**
   * A figure that changes in place (a setpoint, a temperature). The glyphs that changed roll: the new one arrives
   * from the side the value moved to while the old one leaves the other way; when the text changes length the whole
   * text rolls. At rest the figure is ONE text node (what assistive tech and tests read); during a roll that node is
   * transparent and an aria-hidden copy, cell by cell, plays over it in the same grid cell, so the line never
   * reflows. Nothing plays on the first render, and under reduced motion the text simply changes. `value` orders the
   * texts (up or down); without it the new text arrives from below.
   */
  import { untrack } from 'svelte';
  import { reducedMotion, T } from '#lib/motion.js';
  interface Props {
    text: string;
    value?: number | null;
  }
  let { text, value = null }: Props = $props();
  let dir = 1;
  let last: number | null = null;
  let prevText: string | null = null;
  let roll = $state<{ id: number; dir: number; cells: { a: string; b: string }[] } | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let n = 0;
  $effect.pre(() => {
    const t = text;
    const v = value;
    untrack(() => {
      if (v != null && last != null && v !== last) dir = v > last ? 1 : -1;
      else if (v == null) dir = 1;
      if (v != null) last = v;
      const before = prevText;
      prevText = t;
      if (before == null || before === t || reducedMotion()) {
        if (before !== t) roll = null;
        return;
      }
      roll = { id: ++n, dir, cells: rollCells(before, t) };
      clearTimeout(timer);
      timer = setTimeout(() => (roll = null), T.move);
    });
  });
  $effect(() => () => clearTimeout(timer));
</script>

<span class="tick" data-kit="tick" class:rolling={!!roll} style:--dir={roll?.dir ?? 1}
  ><span class="t">{text}</span>{#if roll}{#key roll.id}<span class="cells" aria-hidden="true"
        >{#each roll.cells as c, i (i)}{#if c.a === c.b}<span class="c">{c.b}</span>{:else}<span class="c"
              ><span class="g out">{c.a}</span><span class="g in">{c.b}</span></span
            >{/if}{/each}</span
      >{/key}{/if}</span>

<style>
  .tick {
    display: inline-grid;
    vertical-align: baseline;
  }
  .t,
  .cells {
    grid-area: 1 / 1;
    white-space: nowrap;
  }
  /* During a roll the real text keeps its box (and its name) but is not painted; the cells play over it. */
  .rolling .t {
    opacity: 0;
  }
  .cells {
    pointer-events: none;
  }
  .c {
    display: inline-grid;
    vertical-align: baseline;
  }
  .g {
    grid-area: 1 / 1;
  }
  /* The new glyph from the side the value moved to (0,45em), the old one leaving the other way: transform and
     opacity only, --t-move in and --t-exit out. */
  .in {
    animation: tick-in var(--t-move) var(--ease-out) both;
  }
  .out {
    animation: tick-out var(--t-exit) var(--ease-out) both;
  }
  @keyframes tick-in {
    from {
      opacity: 0;
      transform: translateY(calc(var(--dir) * 0.45em));
    }
  }
  @keyframes tick-out {
    to {
      opacity: 0;
      transform: translateY(calc(var(--dir) * -0.45em));
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .rolling .t {
      opacity: 1;
    }
    .cells {
      display: none;
    }
  }
</style>
