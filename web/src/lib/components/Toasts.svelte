<script lang="ts">
  import { fade } from 'svelte/transition';
  import { flip } from 'svelte/animate';
  import { m } from '#lib/i18n/index.js';
  import { dur, easeOut, reducedMotion, rise, T } from '#lib/motion.js';
  import { toasts } from '#lib/stores/toasts.svelte.js';
  import Icon from './Icon.svelte';

  // Two regions that are always present: errors interrupt, information waits its turn.
  let errors = $derived(toasts.items.filter((t) => t.kind === 'error'));
  let infos = $derived(toasts.items.filter((t) => t.kind === 'info'));

  // A modal sheet or dialog sits in the top layer, above any z-index: a toast pushed while one is open (a send
  // that failed in the room sheet) would be drawn under its scrim. The stack is a manual popover, raised to the
  // top of the top layer whenever a toast arrives, so it is seen over whatever is open. Outside the open modal it
  // is inert: a tap goes through it. So while a modal is open the stack moves to the top edge, over the scrim,
  // never over a sheet's footer, where a tap would land on an action the reader cannot see.
  let host = $state<HTMLDivElement>();
  let count = 0;
  /** Only where the browser has the popover API (a bare `popover` attribute would hide the stack). */
  const canPop =
    typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype && typeof CSS !== 'undefined' &&
    CSS.supports?.('selector(:popover-open)');
  $effect(() => {
    const n = toasts.items.length;
    const el = host;
    const grew = n > count;
    count = n;
    if (!el || !canPop) return;
    try {
      if (grew && el.matches(':popover-open')) el.hidePopover();
      if (!el.matches(':popover-open')) el.showPopover();
    } catch {
      // A browser without the popover API keeps the fixed stack as before.
    }
  });

  const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)'; // --ease-out

  /**
   * Swipe to dismiss, on a touch screen: a drag sideways or down follows the finger (a drag up resists); let go past
   * a third of the toast's width (half its height down) or with a flick in that direction and it leaves the way it
   * was thrown, fading; otherwise it springs back. Under reduced motion nothing travels: the toast only fades with
   * the distance. The × stays the control for everyone else.
   */
  function swipe(node: HTMLElement, id: number) {
    let start: { x: number; y: number; id: number } | null = null;
    let axis: 'x' | 'y' | null = null;
    let dragged = false;
    let samples: { d: number; t: number }[] = [];
    const size = () => (axis === 'x' ? node.offsetWidth : node.offsetHeight);
    const paint = (d: number) => {
      node.style.opacity = String(1 - Math.min(1, Math.abs(d) / size()) * 0.7);
      if (!reducedMotion()) node.style.transform = axis === 'x' ? `translateX(${d}px)` : `translateY(${d}px)`;
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || start) return;
      for (const a of node.getAnimations()) if (a.id === 'swipe') a.cancel();
      start = { x: e.clientX, y: e.clientY, id: e.pointerId };
      axis = null;
      dragged = false;
      samples = [];
    };
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!axis) {
        if (Math.hypot(dx, dy) < 8) return;
        axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
        dragged = true;
        node.setPointerCapture(e.pointerId);
      }
      const d = axis === 'x' ? dx : dy > 0 ? dy : dy * 0.2;
      const now = performance.now();
      samples = [...samples.filter((s) => now - s.t < 100), { d, t: now }];
      paint(d);
    };
    const up = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      start = null;
      if (!axis) return;
      const last = samples.at(-1);
      const first = samples[0];
      const d = last?.d ?? 0;
      // The speed over the last 100 ms of the drag; a finger that stopped before lifting throws nothing.
      const v = last && first && last.t > first.t && performance.now() - last.t < 100 ? (last.d - first.d) / (last.t - first.t) : 0;
      const far = axis === 'x' ? Math.abs(d) > size() / 3 : d > size() / 2;
      const flick = Math.abs(v) > 0.5 && Math.sign(v) === Math.sign(d) && (axis === 'x' || d > 0);
      const from = { transform: node.style.transform || 'none', opacity: node.style.opacity || '1' };
      node.style.transform = '';
      node.style.opacity = '';
      if (e.type !== 'pointercancel' && (far || flick)) {
        const to = axis === 'x' ? `translateX(${Math.sign(d) * (size() + 24)}px)` : `translateY(${size() + 24}px)`;
        const leave = node.animate([from, { transform: reducedMotion() ? 'none' : to, opacity: 0 }], {
          id: 'swipe', duration: dur(T.exit), easing: EASE_OUT, fill: 'forwards'
        });
        void leave.finished.then(() => toasts.remove(id), () => {});
      } else {
        node.animate([from, { transform: 'none', opacity: 1 }], { id: 'swipe', duration: dur(T.move), easing: EASE_OUT });
      }
    };
    // A drag is not a press: the button the finger started on is not clicked.
    const click = (e: MouseEvent) => {
      if (!dragged) return;
      dragged = false;
      e.preventDefault();
      e.stopPropagation();
    };
    node.addEventListener('pointerdown', down);
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', up);
    node.addEventListener('click', click, true);
    return {
      destroy() {
        node.removeEventListener('pointerdown', down);
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', up);
        node.removeEventListener('pointercancel', up);
        node.removeEventListener('click', click, true);
      }
    };
  }
</script>

<div class="toasts" popover={canPop ? 'manual' : undefined} bind:this={host}>
  {#each [errors, infos] as list, r (r)}
    <div class="stack" aria-live={r === 0 ? 'assertive' : 'polite'}>
      {#each list as t (t.id)}
        <!-- Pausing on hover is a reading aid, not an interaction: the close button is the control. -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="toast" class:error={t.kind === 'error'} in:rise={{ y: 12 }} out:fade={{ duration: dur(T.exit) }}
          animate:flip={{ duration: dur(T.move), easing: easeOut }} use:swipe={t.id}
          onpointerenter={() => toasts.pause(t.id)} onpointerleave={() => toasts.resume(t.id)}
          onfocusin={() => toasts.pause(t.id)} onfocusout={() => toasts.resume(t.id)}>
          <span>{t.text()}</span>
          {#if t.action}
            {@const action = t.action}
            <button type="button" class="btn btn-ghost" onclick={() => { action.run(); toasts.remove(t.id); }}>{action.label()}</button>
          {/if}
          <button type="button" class="btn btn-icon" aria-label={m.common.close} onclick={() => toasts.remove(t.id)}><Icon name="x" size={18} /></button>
        </div>
      {/each}
    </div>
  {/each}
</div>

<style>
  .toasts {
    position: fixed;
    left: 50%;
    bottom: calc(76px + env(safe-area-inset-bottom));
    transform: translateX(-50%);
    display: grid;
    z-index: 30;
    width: min(92vw, 420px);
    pointer-events: none;
    view-transition-name: toasts;
  }
  /* The popover's own box (UA styles) undone: it is only a layer. */
  .toasts[popover] {
    inset: auto;
    left: 50%;
    bottom: calc(76px + env(safe-area-inset-bottom));
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    overflow: visible;
  }
  /* Shown before the popover opens, and where the API is missing (the attribute alone would hide it). */
  .toasts[popover]:not(:popover-open) {
    display: grid;
  }
  .stack {
    display: grid;
    gap: 8px;
  }
  /* Both live regions stay rendered while empty (an empty grid has no height): a region that
     appears with its first toast is often not announced. */
  .stack:not(:empty) + .stack:not(:empty) {
    margin-top: 8px;
  }
  .toast {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 6px 6px 14px;
    min-height: 56px;
    border-radius: var(--radius);
    background: var(--s2);
    border: 1px solid var(--line);
    font-size: 13px;
    pointer-events: auto;
    /* The finger drives a swipe (sideways or down) from the toast; the page never scrolls under it. */
    touch-action: none;
    /* It floats over the page: a lit top edge and an offset soft shadow. */
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.05),
      0 10px 28px -6px rgba(0, 0, 0, 0.65);
  }
  .error {
    border-color: color-mix(in srgb, var(--bad) 60%, var(--line));
  }
  .toast .btn-icon {
    flex: none;
    color: var(--tx);
  }
  /* Desktop: centred on the content column (right of the sidebar, main at most 1480 px), not on the viewport. */
  @media (min-width: 1024px) {
    .toasts,
    .toasts[popover] {
      bottom: 24px;
      left: calc(var(--side-w) + min(1480px, 100% - var(--side-w)) / 2);
    }
  }
  @media (min-width: 1024px) and (max-width: 1279px) {
    .toasts,
    .toasts[popover] {
      left: calc(var(--rail-w) + (100% - var(--rail-w)) / 2);
    }
  }
  /* Over a modal (centred in the viewport), the stack is centred with it. */
  :global(html:has(dialog:modal)) .toasts[popover] {
    top: calc(8px + env(safe-area-inset-top));
    bottom: auto;
    left: 50%;
  }
  /* Inert there: no × that cannot be pressed (the toast still leaves on its timer). */
  :global(html:has(dialog:modal)) .toasts[popover] .btn-icon {
    visibility: hidden;
  }
</style>
