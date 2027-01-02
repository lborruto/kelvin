<!-- The alert rows (Tableau §3 « AlertsWidget »): « Alertes · n », « Masquer tout », then one row per alert with its
     glyph, its words (`alertText`), its link and × (Masquer). An offline radiator is a calm row, never red; only what
     the user must fix is in bad text. A failed load says so with Réessayer, never « no alerts ». Drawn in Réglages and
     in Maison's alert summary card (`AlertSummary`, which orders them most urgent first and keeps them live: the card
     lies over the page, so a row arriving or leaving moves nothing under it). -->
<script lang="ts">
  import type { Alert } from '#lib/api/types.js';
  import { alertText } from '#lib/alerts-text.js';
  import { m } from '#lib/i18n/index.js';
  import { mustFix } from '#lib/navAlerts.js';
  import { alerts } from '#lib/stores/alerts.svelte.js';
  import Icon, { type IconName } from '../Icon.svelte';
  import { collapse } from './collapse.js';

  interface Props {
    /** The rows to draw. */
    list: Alert[];
    /** The list failed to load (nothing to draw but the error and Réessayer). */
    error?: boolean;
  }
  let { list, error = false }: Props = $props();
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
  // A dismissal empties the row at once (the store is optimistic).
  const dismissAll = () => {
    for (const x of shown) void alerts.dismiss(x.a.id);
  };
</script>

{#if error && !shown.length}
  <div class="w err" role="alert">
    <p>{m.alerts.loadError}</p>
    <button type="button" class="btn btn-sm" onclick={() => void alerts.load()}>{m.common.retry}</button>
  </div>
{:else if shown.length}
  <section class="w" aria-labelledby="{uid}-h">
    <div class="head">
      <h2 id="{uid}-h">{m.maison.alerts(shown.length)}</h2>
      <button type="button" class="all" onclick={dismissAll}>{m.maison.dismissAll}</button>
    </div>
    <ul>
      {#each shown as { a, t } (a.id)}
        <!-- A dismissed row fades, then closes its row; one arriving opens its row (`collapse`). -->
        <li class="nslot" class:bad={mustFix(a)} in:collapse out:collapse><div class="row">
          <span class="ic" aria-hidden="true"><Icon name={glyph(a)} size={17} /></span>
          <p>{t!.text}{#if t!.link}&nbsp;<a href={t!.link.href} rel={t!.link.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                target={t!.link.href.startsWith('http') ? '_blank' : undefined}>{t!.link.label}&nbsp;›</a>{/if}</p>
          <button type="button" class="x hit" aria-label={m.alerts.dismissLabel(t!.text)} onclick={() => void alerts.dismiss(a.id)}><Icon
              name="x" size={16} /></button>
        </div></li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .w {
    padding: 14px 18px;
    border-radius: var(--r-widget);
    background: var(--sheen) var(--s1);
    box-shadow: var(--card-edge);
  }
  .w {
    position: relative;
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
