<!-- Réglages › Tarif (Tableau §4, mockups 5 « Tarif »): « Tarif en vigueur » read without one input
     (TariffSummary and its band), then « Historique des prix » (each dated row, newest first). « Nouveau prix… »
     (a new dated row, from today) and « Corriger le tarif en vigueur » (the row in force, its date locked) open
     the editor beside them on a wide screen and right under the summary on a phone (before the history), the
     date field first and focused (by a finger: the form's heading); a
     mistyped price is flagged before saving (PriceFields). Enedis' notices (new off-peak hours, a price change)
     sit above. No tariff yet: the editor is the page. -->
<script lang="ts">
  import { tick } from 'svelte';
  import { fade } from 'svelte/transition';
  import { dur, rise, T } from '#lib/motion.js';
  import { api } from '#lib/api/client.js';
  import type { SettingsView, Slot, Tariff } from '#lib/api/types.js';
  import AlertCallout from '#lib/components/AlertCallout.svelte';
  import PriceHistory from '#lib/components/PriceHistory.svelte';
  import TariffForm from '#lib/components/TariffForm.svelte';
  import TariffSummary from '#lib/components/TariffSummary.svelte';
  import SettingsHeader from '#lib/components/settings/SettingsHeader.svelte';
  import { fmtDateLong, parisTodayIso } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { desktop } from '#lib/media.svelte.js';
  import { ROUTES } from '#lib/paths.js';
  import { alerts } from '#lib/stores/alerts.svelte.js';
  import { inForce, tariffDiff } from '#lib/tariff.js';
  import { loadDraft } from '#lib/tariffDraft.js';

  let settings = $state<SettingsView | null>(null);
  let failed = $state(false);
  function load() {
    failed = false;
    api.settings().then(
      (s) => {
        settings = s;
        // An unsaved draft from an earlier visit (another page, a rotation, a reload) reopens its editor.
        const d = s.tariff ? loadDraft(s.tariff) : null;
        if (d && !editing) editing = d.mode;
      },
      () => (failed = true)
    );
  }
  $effect(() => load());

  const today = parisTodayIso();
  let editing = $state<'new' | 'fix' | null>(null);
  let changed = $state(new Set<string>());
  let savedShown = $state(false);
  let savedTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(savedTimer));

  let tariff = $derived(settings?.tariff ?? null);
  let row = $derived(tariff ? inForce(tariff.prices, today) : null);
  // No tariff yet: the editor is the page (nothing to go back to).
  let mode = $derived(tariff ? editing : 'new');
  let notices = $derived(alerts.of(['price_change', 'hc_changed']));
  let stateText = $derived(settings ? (row ? m.tariff.sinceLine(m.tariff.options[row.option], fmtDateLong(row.valid_from)) : m.tariff.none) : null);

  let formEl = $state<HTMLElement>();
  let formTitle = $state<HTMLElement>();
  function open(next: 'new' | 'fix') {
    changed = new Set();
    savedShown = false;
    editing = next;
    // Opened by a finger, focus rests on the form's heading (no ring, no native date wheel); keys and a mouse start
    // on the date field (TariffForm's autofocus).
    const finger = !!window.matchMedia?.('(pointer: coarse)')?.matches;
    void tick().then(() => {
      if (finger) formTitle?.focus({ preventScroll: true });
      // A phone: the editor opens under the summary, mostly below the fold; bring its top up so the pinned
      // « Enregistrer » never sits over the first fields.
      if (!desktop.matches) formEl?.scrollIntoView?.({ block: 'start', behavior: dur(T.move) ? 'smooth' : 'auto' });
    });
  }

  function saved(s: SettingsView) {
    const before: Tariff | null = settings?.tariff ?? null;
    if (s.tariff) changed = tariffDiff(before, s.tariff, today);
    settings = s;
    editing = null;
    savedShown = true;
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => (savedShown = false), 6000);
  }

  // A notice's « Ajouter les prix » / « Ajouter ces heures creuses » points here: open the editor instead.
  function noticeClick(e: MouseEvent) {
    const a = (e.target as HTMLElement).closest('a');
    if (!a || a.getAttribute('href') !== ROUTES.tariff) return;
    e.preventDefault();
    open('new');
  }
</script>

<svelte:head><title>{m.page.title(m.tariff.title)}</title></svelte:head>

<SettingsHeader back title={m.tariff.title} state={stateText} vt="home-tariff" />

{#if settings}
  {#if notices.length}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events (the links inside are the controls) -->
    <ul class="notices" onclick={noticeClick}>{#each notices as a (a.id)}<li><AlertCallout alert={a} /></li>{/each}</ul>
  {/if}
  <div class="cols" class:solo={!tariff} class:editing={!!mode && !!tariff}>
    {#if tariff}
      <section class="w sum" aria-labelledby="tariff-title">
        <div class="wh">
          <h2 id="tariff-title">{m.tariff.inForce}</h2>
          {#if savedShown}<p class="ok" role="status" in:fade={{ duration: dur(T.state) }} out:fade={{ duration: dur(T.exit) }}>{m.tariff.saved}</p>{/if}
        </div>
        <TariffSummary {tariff} {today} {changed} />
        {#if !mode}
          <div class="actions" in:fade={{ duration: dur(T.state) }}>
            <button type="button" class="btn btn-primary" onclick={() => open('new')}>{m.tariff.newPrice}</button>
            <button type="button" class="btn" onclick={() => open('fix')}>{m.tariff.fix}</button>
          </div>
        {/if}
      </section>
    {/if}
    <!-- The editor comes right after what it edits: beside the summary on a wide screen, under it on a phone (before
         the history), so « Nouveau prix… » opens where the thumb already is. -->
    {#if mode}
      <section class="w form" bind:this={formEl} aria-labelledby="form-title" in:rise out:fade={{ duration: dur(T.exit) }}>
        <div class="wh">
          <h2 id="form-title" tabindex="-1" bind:this={formTitle}>{mode === 'fix' ? m.tariff.fix : m.tariff.newTitle}</h2>
          <span class="aside">{m.tariff.draft}</span>
        </div>
        {#key mode}
          <TariffForm {settings} mode={mode} autofocus={!!tariff} onsaved={saved} oncancel={tariff ? () => (editing = null) : null}
            contractSlots={(alerts.of(['hc_changed'])[0]?.params.slots as Slot[] | undefined) ?? null} />
        {/key}
      </section>
    {/if}
    {#if tariff}
      <section class="w hist" aria-labelledby="history-title">
        <div class="wh">
          <h2 id="history-title">{m.tariff.history}</h2>
          <span class="aside">{m.tariff.historyMeta(tariff.prices.length)}</span>
        </div>
        <PriceHistory {tariff} />
      </section>
    {/if}
  </div>
{:else if failed}
  <div class="notice bad" role="alert">
    <p class="err">{m.home.tariffLoadFailed}</p>
    <button type="button" class="btn btn-sm" onclick={load}>{m.common.retry}</button>
  </div>
{:else}
  <div class="cols solo" aria-busy="true">
    <div class="left">
      <div class="skeleton sk-widget" style:height="380px" aria-hidden="true"></div>
      <div class="skeleton sk-widget" style:height="150px" aria-hidden="true"></div>
    </div>
  </div>
{/if}

<style>
  .notices {
    display: grid;
    gap: 8px;
    max-width: 1100px;
    margin: 0 0 16px;
    padding: 0;
    list-style: none;
  }
  /* Wide: the summary and the history in a 400 px column, the editor beside them (it spans both rows); a phone
     stacks summary, editor, history in DOM order. */
  .cols {
    display: grid;
    grid-template-columns: minmax(0, 400px) minmax(0, 1fr);
    grid-template-areas: 'sum form' 'hist form';
    grid-template-rows: auto 1fr;
    align-items: start;
    gap: 14px 18px;
    max-width: 1100px;
  }
  .sum {
    grid-area: sum;
  }
  .hist {
    grid-area: hist;
  }
  .form {
    grid-area: form;
    scroll-margin-top: 12px;
  }
  .cols.solo {
    grid-template-columns: minmax(0, 720px);
    grid-template-areas: 'form';
  }
  .left {
    display: grid;
    gap: 14px;
    min-width: 0;
  }
  .w {
    padding: 16px 20px;
    border-radius: var(--r-widget);
    background: var(--sheen) var(--s1);
    box-shadow: var(--card-edge);
    min-width: 0;
  }
  .form {
    padding: 18px 20px;
    box-shadow: inset 0 0 0 1px var(--field);
  }
  .wh {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px 12px;
    margin-bottom: 6px;
  }
  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }
  .form h2 {
    font-size: 16px;
  }
  /* Focus rests here when a finger opens the editor: a place to start from, not a control (no ring). */
  .form h2:focus {
    outline: none;
  }
  .aside {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--mu);
  }
  .ok {
    margin: 0;
    font-size: 13px;
    color: var(--ok);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 14px;
  }
  .notice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    max-width: 720px;
  }
  .err {
    margin: 0;
    font-size: 14px;
  }
  @media (max-width: 1023px) {
    .cols,
    .cols.solo {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: none;
      grid-template-rows: none;
      gap: 12px;
    }
    .sum,
    .hist,
    .form {
      grid-area: auto;
    }
    .w {
      padding: 14px 16px;
    }
  }
</style>
