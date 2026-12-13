<script lang="ts">
  import { fade } from 'svelte/transition';
  import { flip } from 'svelte/animate';
  import { m } from '#lib/i18n/index.js';
  import { dur, easeOut, rise, T } from '#lib/motion.js';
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
</script>

<div class="toasts" popover={canPop ? 'manual' : undefined} bind:this={host}>
  {#each [errors, infos] as list, r (r)}
    <div class="stack" aria-live={r === 0 ? 'assertive' : 'polite'}>
      {#each list as t (t.id)}
        <!-- Pausing on hover is a reading aid, not an interaction: the close button is the control. -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="toast" class:error={t.kind === 'error'} in:rise={{ y: 12 }} out:fade={{ duration: dur(T.exit) }}
          animate:flip={{ duration: dur(T.move), easing: easeOut }}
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
  @media (min-width: 1024px) {
    .toasts,
    .toasts[popover] {
      bottom: 24px;
    }
  }
  :global(html:has(dialog:modal)) .toasts[popover] {
    top: calc(8px + env(safe-area-inset-top));
    bottom: auto;
  }
  /* Inert there: no × that cannot be pressed (the toast still leaves on its timer). */
  :global(html:has(dialog:modal)) .toasts[popover] .btn-icon {
    visibility: hidden;
  }
</style>
