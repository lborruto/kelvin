<!-- An alert on the screen it concerns (Énergie, Tarif): the Notice's shape (radius 16, s2 60 % with a hairline;
     bad tint and edge for a must-fix one), its words from `alertText`, « Masquer » at the end. Réglages and Maison
     list every alert in Maison's AlertsWidget. -->
<script lang="ts">
  import { fade } from 'svelte/transition';
  import type { Alert } from '#lib/api/types.js';
  import { alertText } from '#lib/alerts-text.js';
  import { m } from '#lib/i18n/index.js';
  import { dur, T } from '#lib/motion.js';
  import { alerts } from '#lib/stores/alerts.svelte.js';
  import Icon from './Icon.svelte';

  interface Props {
    alert: Alert;
  }
  let { alert }: Props = $props();
  let t = $derived(alertText(alert));
  // An offline radiator is a normal state here (switched off at the mains): calm, never red, whatever the backend severity.
  let tone = $derived(alert.kind === 'radiator_unreachable' ? 'info' : alert.severity);
</script>

{#if t}
  <div class="callout {tone}" role={tone === 'bad' ? 'alert' : 'status'} out:fade|global={{ duration: dur(T.exit) }}>
    <Icon name="alert" size={14} />
    <p>{t.text}{#if t.link}&nbsp;<a href={t.link.href} rel={t.link.href.startsWith('http') ? 'noopener noreferrer' : undefined}
          target={t.link.href.startsWith('http') ? '_blank' : undefined}>{t.link.label}</a>{/if}</p>
    <button type="button" class="btn btn-icon" aria-label={m.alerts.dismissLabel(t.text)} onclick={() => alerts.dismiss(alert.id)}>
      <Icon name="x" size={16} />
    </button>
  </div>
{/if}

<style>
  .callout {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
    gap: 8px;
    padding: 8px 4px 8px 14px;
    border-radius: var(--r-group);
    background: color-mix(in srgb, var(--s2) 60%, transparent);
    box-shadow: inset 0 0 0 1px var(--line);
    font-size: 13px;
  }
  .callout :global(svg:first-child) {
    margin-top: 3px;
    color: var(--mu);
  }
  /* The Notice's shape and tones (DESIGN « Notice »): one look for every calm message on a screen. */
  .callout.bad {
    background: var(--bad-tint);
    box-shadow: inset 0 0 0 1px var(--bad-edge);
  }
  .callout.bad :global(svg:first-child) {
    color: var(--bad);
  }
  p {
    margin: 0;
    padding-top: 1px;
    overflow-wrap: anywhere;
  }
  a {
    text-decoration: underline;
  }
  .btn-icon {
    margin: -2px 0;
  }
</style>
