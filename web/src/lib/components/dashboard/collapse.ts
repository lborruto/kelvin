/**
 * Maison's notices and alert rows arrive and leave without a jump (DESIGN « Motion »: rows rise in, fade out; the
 * banner closes in `--t-exit`). Leaving: the content fades (`T.exit`), then its row closes (`grid-template-rows` 1fr →
 * 0fr over `T.exit`, the Banner pattern), so what is below follows instead of snapping. Arriving: the row opens
 * (`T.enter`), the content fading in (`T.state`) from halfway. Only for what the owner's own tap adds or removes (a dismissal,
 * Tout éteindre, a chauffe temporaire) and alert rows inside the summary's card (over the page): Tableau never adds a row to
 * its own flow for what the server pushes after the first frame. Under reduced motion `dur()` is 0: it appears and goes at once.
 *
 * The node is a one-cell grid (`.nslot`) whose child has `min-height: 0`; it clips only while it moves (a control's
 * hit area reaches past it at rest). Its spacing is its own
 * `margin-bottom` (`gap` when a slot follows it, `end` when it is the last), so closing also gives back the space it
 * held: `gap` when it has a neighbour slot, `end` (the stack's bottom margin) when it is alone.
 */
import type { TransitionConfig } from 'svelte/transition';
import { dur, easeOut, T } from '#lib/motion.js';

const isSlot = (el: Element | null): boolean => !!el && el.classList.contains('nslot');
const clamp = (x: number) => Math.min(1, Math.max(0, x));

export function collapse(
  node: Element,
  { gap = 0, end = 0 }: { gap?: number; end?: number } = {},
  opts: { direction?: 'in' | 'out' | 'both' } = {}
): TransitionConfig {
  const arriving = opts.direction === 'in';
  const row = dur(arriving ? T.enter : T.exit);
  const fade = dur(arriving ? T.state : T.exit);
  if (!row) return { duration: 0 };
  const mb = parseFloat(getComputedStyle(node).marginBottom) || 0;
  const near = isSlot(node.previousElementSibling) || isSlot(node.nextElementSibling);
  const give = near ? gap : end;
  // Arriving, the content starts to show halfway through the opening; leaving, the row waits for the fade.
  const lag = arriving ? row / 2 : fade;
  const total = arriving ? Math.max(row, lag + fade) : fade + row;
  // Svelte runs t 0 → 1 arriving and 1 → 0 leaving; `s` is the elapsed share either way.
  return {
    duration: total,
    css: (t) => {
      const s = arriving ? t : 1 - t;
      const ms = s * total;
      // Arriving: the row opens first, then the content fades in. Leaving: the content fades first, then the row closes.
      const open = arriving ? easeOut(clamp(ms / row)) : 1 - easeOut(clamp((ms - lag) / row));
      const seen = arriving ? easeOut(clamp((ms - lag) / fade)) : 1 - clamp(ms / fade);
      return `grid-template-rows: ${open}fr; margin-bottom: ${mb - give * (1 - open)}px; opacity: ${seen}; overflow: hidden`;
    }
  };
}
