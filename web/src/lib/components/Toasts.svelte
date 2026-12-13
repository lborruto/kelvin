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
</script>

<div class="toasts">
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
    .toasts {
      bottom: 24px;
    }
  }
</style>
