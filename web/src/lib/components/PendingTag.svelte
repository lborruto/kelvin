<script lang="ts">
  import { fade } from 'svelte/transition';
  import type { Pending } from '#lib/api/types.js';
  import { m, pendingError } from '#lib/i18n/index.js';
  import { dur, T } from '#lib/motion.js';
  import { commandStage, type DraftPhase } from '#lib/send.js';
  import { house } from '#lib/stores/house.svelte.js';
  import Icon from './Icon.svelte';

  interface Props {
    pending?: Pending;
    /** Shown once the request is out and the radiators' answer is awaited (status `pending`). */
    waiting?: string;
    /** The radiators this tag speaks for (a room). Without it the tag speaks for the whole command. With it the tag
     * speaks the room's words: « En attente du radiateur », « Consigne confirmée », « 1 radiateur sur 2 a répondu ». */
    radiators?: string[];
    /** The caller's own setpoint draft (`#lib/send` DraftPhase): « Envoi dans un instant » while the idle send waits,
     * and the waiting cue from the send until the command shows up. */
    local?: DraftPhase;
    onretry: (id: string) => void;
    ondismiss: (id: string) => void;
  }
  let { pending, waiting, radiators, local = null, onretry, ondismiss }: Props = $props();
  let st = $derived(commandStage(pending, radiators, local));
  // Offline radiators that did not take a confirmed command: all of them, or this room's.
  let offline = $derived(
    pending?.status === 'confirmed' ? (pending.offline ?? []).filter((i) => !radiators || radiators.includes(i)) : []
  );
  // The room is back online since: it still did not get the setting, it was offline when sent.
  let backOnline = $derived(offline.length > 0 && offline.every((i) => house.radiators[i]?.reachable === true));
  // Sending and pending read the same: one state, so the tag does not blink between them.
  let phase = $derived(st?.stage === 'waiting' ? 'sending' : (st?.stage ?? null));
  let sendingText = $derived(
    radiators ? m.pending.awaitRadiator(st?.total || radiators.length) : waiting && pending?.status === 'pending' ? waiting : m.pending.sending
  );
  let confirmedText = $derived(radiators && pending?.label_code === 'setpoint' ? m.pending.setpointConfirmed : m.pending.confirmed);
</script>

<!-- Screen readers hear the progress from the app's announcer (house store); the tag is visual.
     The failure stays readable because it carries its own controls. -->
<span class="slot">
  {#key phase}
    {#if phase === 'unsent'}
      <!-- A value shown, not sent yet: a still dashed dot (nothing travels yet). -->
      <span class="tag" aria-hidden="true" in:fade={{ duration: dur(T.state) }} out:fade={{ duration: dur(T.exit) }}><span
          class="dot still"></span>{m.pending.unsent}</span>
    {:else if phase === 'sending'}
      <span class="tag" aria-hidden="true" in:fade={{ duration: dur(T.state) }} out:fade={{ duration: dur(T.exit) }}><span
          class="dot"></span>{sendingText}</span>
    {:else if pending && phase === 'confirmed'}
      <span class="tag ok" aria-hidden="true" in:fade={{ duration: dur(T.state) }} out:fade={{ duration: dur(T.move) }}><svg
          class="check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"
          stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1" /></svg>{confirmedText}</span>
    {:else if pending && phase === 'partial' && st}
      {@const p = pending}
      <!-- Confirmed for some of the room's radiators: the exact count (the server's offline list), kept until dismissed. -->
      <span class="tag wait" in:fade={{ duration: dur(T.state) }}>
        <span class="dot still"></span>
        <span>{m.pending.answered(st.total - st.missed, st.total)}</span>
        <button type="button" class="btn btn-icon x" aria-label={m.common.dismiss} onclick={() => ondismiss(p.id)}><Icon name="x" size={16} /></button>
      </span>
    {:else if pending && phase === 'offline'}
      {@const p = pending}
      <!-- Confirmed for the reachable radiators; these were offline and did not get it. Not an
           error (no Réessayer: the room is offline), it stays until dismissed or re-sent. -->
      <span class="tag wait" in:fade={{ duration: dur(T.state) }}>
        <span class="dot still"></span>
        <span>{radiators ? (backOnline ? m.pending.missedWhileOffline : m.pending.offlineHere) : m.pending.confirmedOffline(offline.length)}</span>
        <button type="button" class="btn btn-icon x" aria-label={m.common.dismiss} onclick={() => ondismiss(p.id)}><Icon name="x" size={16} /></button>
      </span>
    {:else if pending && phase === 'unconfirmed'}
      {@const p = pending}
      <!-- Accepted by Cozytouch, not confirmed in time: not an error, it may still apply (the
           next full read settles it). No Réessayer: a second write could duplicate it. -->
      <span class="tag wait" in:fade={{ duration: dur(T.state) }}>
        <span class="dot still"></span>
        <span>{m.pending.unconfirmed}</span>
        <span class="why">{pendingError(p)}</span>
        <button type="button" class="btn btn-icon x" aria-label={m.common.dismiss} onclick={() => ondismiss(p.id)}><Icon name="x" size={16} /></button>
      </span>
    {:else if pending && phase === 'failed'}
      {@const p = pending}
      <span class="tag bad" in:fade={{ duration: dur(T.state) }}>
        <Icon name="alert" size={14} />
        <span>{pendingError(p)}</span>
        <button type="button" class="btn btn-ghost" onclick={() => onretry(p.id)}>{m.common.retry}</button>
        <button type="button" class="btn btn-icon x" aria-label={m.common.dismiss} onclick={() => ondismiss(p.id)}><Icon name="x" size={16} /></button>
      </span>
    {/if}
  {/key}
</span>

<style>
  /* States cross-fade in place: the leaving one and the arriving one share a cell. */
  .slot {
    display: inline-grid;
    align-items: center;
  }
  .slot > :global(*) {
    grid-area: 1 / 1;
  }
  .tag {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--mu);
  }
  .ok {
    color: var(--ok);
  }
  .bad {
    color: var(--bad);
    flex-wrap: wrap;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1.5px dashed var(--mu);
    animation: spin 1.2s linear infinite;
  }
  /* Confirmé: the check draws itself, the same gesture as the dash closing. */
  .check path {
    stroke-dasharray: 1;
    stroke-dashoffset: 1;
    animation: draw var(--t-morph) var(--ease-out) 60ms forwards;
  }
  @keyframes draw {
    to {
      stroke-dashoffset: 0;
    }
  }
  .wait {
    flex-wrap: wrap;
  }
  .why {
    flex-basis: 100%;
  }
  .dot.still {
    animation: none;
  }
  .bad .btn {
    color: var(--tx);
    font-size: 12px;
  }
  .x {
    color: var(--tx);
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .dot {
      animation: none;
    }
    .check path {
      animation: none;
      stroke-dashoffset: 0;
    }
  }
</style>
