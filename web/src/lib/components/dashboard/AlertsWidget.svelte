<!-- Maison's alerts (Tableau §3 « AlertsWidget »): « Alertes · n », « Masquer tout », then one row per alert with
     its glyph, its words (`alertText`), its link and × (Masquer). An offline radiator is a calm row, never red;
     only what the user must fix is in bad text. A failed load says so with Réessayer, never « no alerts ».
     It draws the rows Maison gives it (`list`, the first frame's until the owner asks); while the server's list
     differs (`changed`), « Mettre à jour » takes the place of « Masquer tout » on the same line, so nothing moves.
     Phone (`compact`, 2026-12 round 2): folded to one card, « Alertes · 2 › » over a one-line peek of the words, so
     the rooms stay in the first screen; the whole card unfolds the rows (a grid-row disclosure, the owner's tap).
     It starts unfolded when an alert must be fixed (bad), never for calm ones (an offline radiator, a grid signal). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { Alert } from '#lib/api/types.js';
  import { alertText } from '#lib/alerts-text.js';
  import { m } from '#lib/i18n/index.js';
  import { alerts } from '#lib/stores/alerts.svelte.js';
  import Icon, { type IconName } from '../Icon.svelte';
  import { collapse } from './collapse.js';

  interface Props {
    /** The rows to draw. */
    list: Alert[];
    /** The list failed to load (nothing to draw but the error and Réessayer). */
    error?: boolean;
    /** The server's list differs from `list`: « Mettre à jour » draws it. */
    changed?: boolean;
    /** Draw the server's list now (the owner asked: a dismissal, Réessayer, « Mettre à jour »). */
    onsync?: () => void;
    compact?: boolean;
  }
  let { list, error = false, changed = false, onsync = () => {}, compact = false }: Props = $props();
  const uid = $props.id();
  let shown = $derived(list.map((a) => ({ a, t: alertText(a) })).filter((x) => x.t !== null));
  const GLYPH: Record<string, IconName> = {
    price_change: 'tag',
    hc_changed: 'tag',
    radiator_unreachable: 'plug-off',
    linky_stalled: 'clock',
    consent_expiring: 'key',
    command_failed: 'alert',
    away_open_long: 'away'
  };
  const glyph = (a: Alert): IconName => GLYPH[a.kind] ?? 'alert';
  const bad = (a: Alert) => a.severity === 'bad' && a.kind !== 'radiator_unreachable';
  // A dismissal empties the row at once (the store is optimistic), so the redraw follows the owner's tap.
  const dismiss = (id: number) => {
    void alerts.dismiss(id);
    onsync();
  };
  const dismissAll = () => {
    for (const x of shown) void alerts.dismiss(x.a.id);
    onsync();
  };
  // Folded on a phone unless something must be fixed; afterwards it is the owner's.
  let open = $state(untrack(() => !compact || list.some((a) => bad(a) && alertText(a) !== null)));
  let folded = $derived(compact && !open);
  let mustFix = $derived(shown.some((x) => bad(x.a)));
  let peek = $derived(shown.map((x) => x.t!.text).join(' · '));
  const retry = async () => {
    await alerts.load();
    onsync();
  };
</script>

{#if error}
  <div class="w err" role="alert">
    <p>{m.alerts.loadError}</p>
    <button type="button" class="btn btn-sm" onclick={retry}>{m.common.retry}</button>
  </div>
{:else if shown.length}
  <section class="w" class:compact class:folded aria-labelledby="{uid}-h">
    <div class="head">
      {#if compact}
        <h2 id="{uid}-h" class:bad={mustFix}><button type="button" class="tog" aria-expanded={open} aria-controls="{uid}-rows"
            onclick={() => (open = !open)}>{m.maison.alerts(shown.length)}<span class="chev" aria-hidden="true"><Icon name="chevron" size={14} /></span></button></h2>
      {:else}
        <h2 id="{uid}-h">{m.maison.alerts(shown.length)}</h2>
      {/if}
      {#if changed}
        <button type="button" class="all" aria-label={m.maison.alertsUpdateLabel} onclick={onsync}>{m.maison.alertsUpdate}</button>
      {:else if !folded}
        <button type="button" class="all" onclick={dismissAll}>{m.maison.dismissAll}</button>
      {/if}
    </div>
    {#if compact}<p class="peek" aria-hidden="true">{peek}</p>{/if}
    <div class="rows" id="{uid}-rows" inert={folded}>
    <ul>
      {#each shown as { a, t } (a.id)}
        <!-- A dismissed row fades, then closes its row; one drawn by « Afficher » opens its row (`collapse`). -->
        <li class="nslot" class:bad={bad(a)} in:collapse out:collapse><div class="row">
          <span class="ic" aria-hidden="true"><Icon name={glyph(a)} size={17} /></span>
          <p>{t!.text}{#if t!.link}&nbsp;<a href={t!.link.href} rel={t!.link.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                target={t!.link.href.startsWith('http') ? '_blank' : undefined}>{t!.link.label}&nbsp;›</a>{/if}</p>
          <button type="button" class="x hit" aria-label={m.alerts.dismissLabel(t!.text)} onclick={() => dismiss(a.id)}><Icon
              name="x" size={16} /></button>
        </div></li>
      {/each}
    </ul>
    </div>
  </section>
{/if}

<style>
  .w {
    padding: 14px 18px;
    border-radius: var(--r-widget);
    background: var(--s1);
  }
  .w.compact {
    padding: 12px 14px;
  }
  .w {
    position: relative;
  }
  /* Folded: the toggle covers the card (one tap anywhere unfolds it); « Mettre à jour » stays above it. */
  .folded .tog::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
  }
  .all {
    z-index: 1;
  }
  .tog {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .tog::before {
    content: '';
    position: absolute;
    inset: -12px -8px;
  }
  .tog {
    position: relative;
  }
  .folded .tog {
    position: static;
  }
  .folded .tog::before {
    content: none;
  }
  .tog:focus-visible {
    outline: none;
  }
  .w:has(.tog:focus-visible) {
    outline: 2px solid var(--tx);
    outline-offset: 2px;
  }
  h2.bad {
    color: var(--bad);
  }
  .chev {
    display: inline-grid;
    color: var(--mu);
    transform: rotate(90deg);
    transition: transform var(--t-enter) var(--ease-out);
  }
  .folded .chev {
    transform: none;
  }
  @media (hover: hover) {
    .folded:hover {
      background: color-mix(in srgb, var(--s1) 75%, var(--s2));
    }
  }
  /* Press: the folded card gives under the finger like a room tile (--t-press in, --t-state back); never while
     « Mettre à jour » is the one pressed. Reduced motion: the colour alone. */
  .folded:has(.tog:active) {
    background: var(--s2);
    transform: scale(0.97);
    transition-duration: var(--t-state), var(--t-press);
  }
  .w.compact {
    transition:
      background-color var(--t-state) ease,
      transform var(--t-state) var(--ease-out);
  }
  @media (prefers-reduced-motion: reduce) {
    .folded:has(.tog:active) {
      transform: none;
    }
  }
  /* The peek: every alert's words on one line, only while folded (its row closes as the list opens). */
  .peek {
    display: block;
    margin: 2px 0 0;
    overflow: hidden;
    color: var(--mu);
    font-size: 13px;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .w.compact:not(.folded) .peek {
    display: none;
  }
  .rows {
    display: grid;
    grid-template-rows: 1fr;
    transition: grid-template-rows var(--t-enter) var(--ease-out);
  }
  .rows > ul {
    min-height: 0;
    overflow: hidden;
  }
  .folded .rows {
    grid-template-rows: 0fr;
    transition-duration: var(--t-exit);
  }
  .w.compact:not(.folded) .rows > ul {
    animation: kv-fade-in var(--t-enter) var(--ease-out);
  }
  @media (prefers-reduced-motion: reduce) {
    .rows,
    .chev {
      transition: none;
    }
  }
  .err {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .err p {
    margin: 0;
    font-size: 14px;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 2px;
  }
  h2 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }
  .all {
    position: relative;
    flex: none;
    white-space: nowrap;
    padding: 0;
    border: 0;
    background: none;
    color: var(--mu);
    font: inherit;
    font-size: var(--fs-label);
    font-weight: 600;
    cursor: pointer;
  }
  .all::before {
    content: '';
    position: absolute;
    inset: -14px -6px;
  }
  @media (hover: hover) {
    .all:hover {
      color: var(--tx);
    }
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 1fr;
  }
  .row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
    gap: 12px;
    min-height: 0;
    padding: 9px 0;
  }
  li + li .row {
    border-top: 1px solid var(--line);
  }
  .ic {
    display: grid;
    margin-top: 1px;
    color: var(--mu);
  }
  li.bad .ic,
  li.bad p {
    color: var(--bad);
  }
  p {
    margin: 0;
    font-size: 14px;
    overflow-wrap: anywhere;
  }
  a {
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;
    white-space: nowrap;
  }
  .x {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--fa);
    cursor: pointer;
  }
  @media (hover: hover) {
    .x:hover {
      color: var(--tx);
    }
  }
</style>
