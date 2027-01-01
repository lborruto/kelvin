<!-- Maison's alert summary (FRONTEND §1.2, TABLET §4): one line that is always there, at one height, so what the
     server raises or resolves changes its words in place and never moves a room. With alerts: the most urgent one in
     a few words and « +n » for the others (« Chambre 2 hors ligne · +1 »), bad only for what must be fixed; a tap
     opens the rows (`AlertsWidget`: full words, links, Masquer) in a card over the page, so opening them moves
     nothing either. With none: how current the house is (« Aucune alerte · relevé à 18:53 », « Actualisation… ·
     relevé de 18:08 » while a stream back from sleep waits for its snapshot). A new alert is said once to screen
     readers (the announcer), never again on later updates. A wall view can reuse it as it is. -->
<script lang="ts">
  import type { Alert } from '#lib/api/types.js';
  import { alertText } from '#lib/alerts-text.js';
  import { freshnessText, houseFreshness } from '#lib/dashboard.js';
  import { fmtTime, fmtWeekdayTime, parisTodayIso } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { dur, T } from '#lib/motion.js';
  import { byPriority, mustFix } from '#lib/navAlerts.js';
  import { alerts } from '#lib/stores/alerts.svelte.js';
  import { announcer } from '#lib/stores/announcer.svelte.js';
  import { house } from '#lib/stores/house.svelte.js';
  import { fade } from 'svelte/transition';
  import Icon, { type IconName } from '../Icon.svelte';
  import AlertsWidget from './AlertsWidget.svelte';
  import { alertShort } from './alertShort.js';

  interface Props {
    /** The server's active alerts (null until loaded). */
    list: Alert[] | null;
    /** How many the server counts (the stream's summary): known before the list. */
    count: number;
    /** The list failed to load. */
    error?: boolean;
    now: number;
  }
  let { list, count, error = false, now }: Props = $props();
  const uid = $props.id();

  const GLYPH: Record<string, IconName> = {
    radiator_unreachable: 'plug-off',
    linky_stalled: 'clock',
    away_open_long: 'away'
  };
  let todayIso = $derived(parisTodayIso(now));
  let shown = $derived(byPriority((list ?? []).filter((a) => alertText(a) !== null)));
  let top = $derived(shown[0]);
  let topText = $derived(top ? (alertShort(top, todayIso) ?? '') : '');
  let kind = $derived<'alerts' | 'loading' | 'error' | 'calm'>(
    shown.length ? 'alerts' : error && list === null ? 'error' : count > 0 && list === null ? 'loading' : 'calm'
  );
  let reading = $derived(house.readingAt != null ? (parisTodayIso(house.readingAt) === todayIso ? fmtTime(house.readingAt) : fmtWeekdayTime(house.readingAt)) : null);
  let freshness = $derived(houseFreshness(house.connection, house.status.connected));
  let calmText = $derived(freshnessText(freshness, reading));

  let open = $state(false);
  let line = $state<HTMLButtonElement>();
  let root = $state<HTMLDivElement>();
  // Nothing left to show: the card closes (its rows went with the last alert).
  $effect(() => {
    if (kind !== 'alerts' && open) open = false;
  });
  const close = (refocus = false) => {
    open = false;
    if (refocus) line?.focus();
  };
  $effect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (root && !root.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(true);
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key);
    };
  });

  // Said once per new alert: what the first frame showed is the baseline (no alert at all, or the first list),
  // later ones are news; a resolved one is never said again.
  let known: Set<number> | null = null;
  $effect(() => {
    const now = shown;
    if (known === null) {
      if (list === null && count > 0) return;
      known = new Set(now.map((a) => a.id));
      return;
    }
    const fresh = now.filter((a) => !known!.has(a.id));
    for (const a of fresh) known.add(a.id);
    if (fresh.length) announcer.say(m.maison.alertsNewSay(fresh.length, alertShort(fresh[0], todayIso) ?? ''));
  });
</script>

<div class="as nslot" bind:this={root}>
  {#if kind === 'alerts'}
    <button type="button" class="line" class:bad={mustFix(top)} bind:this={line} aria-expanded={open} aria-controls="{uid}-pop"
      onclick={() => (open = !open)}>
      <span class="ic" aria-hidden="true"><Icon name={GLYPH[top.kind] ?? 'alert'} size={17} /></span>
      <!-- Its name is its words with the count around them (no aria-label: what is seen is what is said). -->
      <span class="t"><span class="visually-hidden">{m.maison.alertsLead(shown.length)}</span>{topText}{#if shown.length > 1}<span class="visually-hidden">{m.maison.alertsOthers(shown.length - 1)}</span>{/if}</span>{#if shown.length > 1}<span class="more" aria-hidden="true">·&nbsp;{m.maison.alertsMore(shown.length - 1)}</span>{/if}
      <span class="chev" class:up={open} aria-hidden="true"><Icon name="chevron" size={14} /></span>
    </button>
  {:else if kind === 'error'}
    <button type="button" class="line" onclick={() => void alerts.load()}>
      <span class="ic" aria-hidden="true"><Icon name="alert" size={17} /></span>
      <span class="t">{m.maison.alertsError}</span><span class="act">{m.common.retry}</span>
    </button>
  {:else if kind === 'loading'}
    <p class="line calm" aria-busy="true">
      <span class="ic" aria-hidden="true"><Icon name="alert" size={17} /></span>
      <span class="n">{m.maison.alertsCount(count)}</span><span class="skeleton sk-line ph" aria-hidden="true"></span>
    </p>
  {:else}
    <p class="line calm">
      <span class="ic" aria-hidden="true"><Icon name={freshness === 'ok' ? 'check' : freshness === 'refreshing' ? 'sync' : 'wifi-off'} size={17} /></span>
      <span class="t">{calmText}</span>
    </p>
  {/if}
  {#if open}
    <div class="pop" id="{uid}-pop" role="region" aria-label={m.maison.alertsDetails} in:fade={{ duration: dur(T.state) }}
      out:fade={{ duration: dur(T.exit) }}>
      <AlertsWidget list={shown} {error} />
    </div>
  {/if}
</div>

<style>
  /* One line at every width: the slot never changes height with its words (grows only with the text size). */
  /* Its place in Maison's notice stack: 18 px above the rooms, 14 px above another notice (as `.nslot`). */
  .as {
    position: relative;
    z-index: 3;
    margin-bottom: 18px;
  }
  .as:has(+ :global(.nslot)) {
    margin-bottom: 14px;
  }
  .line {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    margin: 0;
    padding: 10px 14px;
    border: 0;
    border-radius: 16px;
    background: var(--sheen) var(--s1);
    box-shadow: var(--card-edge);
    color: var(--tx);
    font: inherit;
    font-size: 14px;
    line-height: 20px;
    text-align: left;
  }
  button.line {
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color var(--t-state) ease,
      transform var(--t-state) var(--ease-out);
  }
  button.line:active {
    background: var(--s2);
    transform: scale(0.985);
    transition-duration: var(--t-press);
  }
  @media (hover: hover) {
    button.line:hover {
      background: color-mix(in srgb, var(--s1) 60%, var(--s2));
    }
  }
  @media (prefers-reduced-motion: reduce) {
    button.line:active {
      transform: none;
    }
  }
  /* Calm: the house's freshness, quieter than an alert (no surface of its own, a hairline). */
  .calm {
    background: none;
    box-shadow: inset 0 0 0 1px var(--line);
    color: var(--mu);
  }
  .ic {
    display: grid;
    flex: none;
    color: var(--mu);
  }
  .bad .ic,
  .bad .t {
    color: var(--bad);
  }
  .t {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .n,
  .more,
  .act {
    flex: none;
    white-space: nowrap;
  }
  .more {
    margin-left: -5px;
    color: var(--mu);
  }
  .act {
    margin-left: auto;
    color: var(--mu);
    font-weight: 600;
  }
  .ph {
    flex: 1 1 auto;
    max-width: 180px;
    height: 12px;
  }
  .chev {
    display: grid;
    flex: none;
    margin-left: auto;
    color: var(--mu);
    transform: rotate(90deg);
    transition: transform var(--t-state) var(--ease-out);
  }
  .chev.up {
    transform: rotate(-90deg);
  }
  @media (prefers-reduced-motion: reduce) {
    .chev {
      transition: none;
    }
  }
  /* The rows over the page (never pushing it): under the line, as wide, scrolling when long. */
  .pop {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    max-height: min(60vh, 420px);
    overflow: auto;
    border-radius: var(--r-widget);
    background: var(--pop);
    box-shadow: var(--shadow-pop);
  }
  .pop :global(.w) {
    background: none;
  }
</style>
