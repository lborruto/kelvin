<!-- Réglages › Vacances scolaires' body. One sentence on what it does; the school zone as wrapping chips
     (« Aucune » turns it off; mainland zones first, the overseas ones once the calendar names them) over the
     académies of zones A, B and C; then, with a zone, the upcoming holidays (first to last holiday day, the one
     running marked « en cours »), the calendar's source with its Freshness, and « Programme vacances par pièce »: each
     room's state (in use, ready, none) leading to Programme, where it is created (one sentence says so). A holiday's name is the calendar's own (French data in both languages).
     Right after a zone is first set the calendar is still being fetched: the list holds its place until the SSE
     `holidays` event (or a short retry) brings it. It reports the header's state line through `onstate`. -->
<script lang="ts">
  import { rise } from '#lib/motion.js';
  import { untrack } from 'svelte';
  import { api } from '#lib/api/client.js';
  import type { HolidayPeriod, HolidaySettings } from '#lib/api/types.js';
  import { fmtDateTime, fmtTime, parisTodayIso } from '#lib/format.js';
  import { freshness } from '#lib/freshness.js';
  import { DATASET_URL, isRunning, OFFICIAL_SOURCE, periodRange, roomKind, settingsState } from '#lib/holidays.js';
  import { errorText, m } from '#lib/i18n/index.js';
  import { ROUTES } from '#lib/paths.js';
  import { holidays } from '#lib/stores/holidays.svelte.js';
  import { house } from '#lib/stores/house.svelte.js';
  import { toasts } from '#lib/stores/toasts.svelte.js';
  import Disclosure from '../Disclosure.svelte';
  import Freshness from '../Freshness.svelte';
  import GroupedList from '../GroupedList.svelte';
  import ListRow from '../ListRow.svelte';
  import Segmented from '../Segmented.svelte';

  interface Props {
    /** The header's state line: « Zone A · prochaines vacances le sam. 19 déc. » | « Désactivées »; null while loading. */
    onstate?: (s: string | null) => void;
  }
  let { onstate }: Props = $props();

  /** « Aucune »: the Segmented's value for no zone. */
  const NONE = '';
  /** Holidays in view before « Plus tard ». */
  const SOON = 3;
  let settings = $state<HolidaySettings | null | undefined>(undefined);
  let failed = $state(false);
  let busy = $state(false);
  /** The zone just chosen, shown checked while its save is on its way. */
  let choosing = $state<string | null>(null);
  let now = $state(Date.now());
  let seq = 0;

  function load() {
    const n = ++seq;
    api.holidaySettings().then(
      (s) => {
        if (n !== seq) return;
        settings = s;
        failed = false;
      },
      () => {
        if (n !== seq || settings) return; // a failed refresh keeps what is on screen
        settings = null;
        failed = true;
      }
    );
  }
  $effect(() => load());
  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(t);
  });
  // The calendar arrived, a holiday began or ended: the server says so on the stream.
  let heard = false;
  $effect(() => {
    void holidays.view;
    if (!heard) {
      heard = true;
      return;
    }
    untrack(load);
  });

  let today = $derived(parisTodayIso(now));
  let zone = $derived(settings?.zone ?? null);
  let periods = $derived(settings?.periods ?? []);
  let fetching = $derived(!!zone && !periods.length && settings?.fetched_at == null);
  // Should the stream's word be missed, ask again a few times while the first calendar is on its way.
  $effect(() => {
    if (!fetching) return;
    let tries = 0;
    const t = setInterval(() => {
      if (++tries > 10) clearInterval(t);
      else load();
    }, 2000);
    return () => clearInterval(t);
  });

  // The rooms that hold a programme (radiators in them), in Cozytouch order.
  let rooms = $derived(house.rooms.filter((r) => r.radiator_ids.length));
  let options = $derived([{ value: NONE, label: m.holidays.none }, ...(settings?.zones ?? []).map((z) => ({ value: z, label: z }))]);
  let fetchedAt = $derived(settings?.fetched_at ? settings.fetched_at * 1000 : null);
  let official = $derived(settings?.source === OFFICIAL_SOURCE);
  let sourceText = $derived(
    [
      official ? m.holidays.sourceOfficial : m.holidays.sourceOther,
      settings?.source,
      official ? m.holidays.licence : null,
      fetchedAt ? m.holidays.fetchedAt(parisTodayIso(fetchedAt) === today ? fmtTime(fetchedAt) : fmtDateTime(fetchedAt)) : m.holidays.notFetched
    ]
      .filter(Boolean)
      .join(' · ')
  );
  $effect(() => onstate?.(settingsState(settings, today)));

  async function pick(v: string) {
    const next = v === NONE ? null : v;
    if (busy || !settings || next === zone) return;
    busy = true;
    choosing = v;
    try {
      seq++; // an answer asked before the change is the old zone's
      settings = await api.putHolidayZone(next);
      toasts.push(() => (next ? m.holidays.zoneSaved(next) : m.holidays.turnedOff), 'info');
    } catch (e) {
      toasts.push(() => errorText(e));
    } finally {
      busy = false;
      choosing = null;
    }
  }
</script>

{#if settings === undefined}
  <div class="sk" aria-busy="true">
    <div class="skeleton" style:height="44px" aria-hidden="true"></div>
    <div class="skeleton sk-line head-sk" aria-hidden="true"></div>
    <div class="skeleton" style:height="206px" aria-hidden="true"></div>
  </div>
{:else if failed || !settings}
  <div class="notice bad fail" role="alert">
    <p>{m.holidays.loadFailed}</p>
    <button type="button" class="btn btn-sm" onclick={load}>{m.common.retry}</button>
  </div>
{:else}
  <p class="lead">{m.holidays.lead}</p>

  <section aria-labelledby="hol-zone">
    <h2 class="grph" id="hol-zone">{m.holidays.zone}</h2>
    <div class="grp pad" aria-busy={busy}>
      <Segmented variant="chips" wrap {options} value={choosing ?? zone ?? NONE} label={m.holidays.zone} onchange={pick} />
      <div class="acad">
        <p>{m.holidays.academies.a}</p>
        <p>{m.holidays.academies.b}</p>
        <p>{m.holidays.academies.c}</p>
      </div>
    </div>
  </section>

  {#if zone}
    <section in:rise>
      {#if periods.length}
        <!-- The next three in view; the rest of the calendar (a year and more ahead) folds under « Plus tard ». -->
        <h2 class="grph">{m.holidays.upcoming}</h2>
        <div class="grp">
          <ul class="plist" aria-label={m.holidays.upcoming}>{#each periods.slice(0, SOON) as p (p.start)}{@render period(p)}{/each}</ul>
          {#if periods.length > SOON}
            <div class="later">
              <Disclosure title={m.holidays.later} meta={m.holidays.laterMeta(periods.length - SOON)}>
                <ul class="plist" aria-label={m.holidays.later}>{#each periods.slice(SOON) as p (p.start)}{@render period(p)}{/each}</ul>
              </Disclosure>
            </div>
          {/if}
        </div>
      {:else}
        <h2 class="grph">{m.holidays.upcoming}</h2>
        {#if fetching}
          <div class="grp wait" aria-busy="true"><p class="visually-hidden" role="status">{m.holidays.fetching}</p>
            {#each [0, 1, 2, 3, 4] as i (i)}<div class="li"><span class="skeleton sk-line" aria-hidden="true"></span></div>{/each}</div>
        {:else}
          <div class="grp"><p class="li none">{m.holidays.noPeriods}</p></div>
        {/if}
      {/if}
      <p class="note src">
        <Freshness state={freshness('school-calendar', { at: fetchedAt, waiting: fetching }, now)} /><span>{sourceText}</span>
        {#if official}<a href={DATASET_URL} target="_blank" rel="noopener noreferrer">{m.holidays.dataset}</a>{/if}
      </p>
    </section>

    <!-- Which rooms will switch, and the one way to give a room its holiday programme: Programme, « Vacances ». -->
    <section class="rooms" in:rise={{ delay: 28 }} aria-labelledby="hol-rooms">
      <h2 class="grph" id="hol-rooms">{m.holidays.rooms}</h2>
      <p class="note rooms-lead">{m.holidays.roomsLead}</p>
      <GroupedList>
        {#each rooms as r (r.id)}
          {@const k = roomKind(holidays.view, r.radiator_ids)}
          <ListRow href="{ROUTES.schedule}?room={encodeURIComponent(r.id)}" icon="cal" iconTone={k.hasHoliday ? 'muted' : 'faint'} tall label={r.name}
            sub={k.on === 'holiday' ? m.holidays.roomOn : k.hasHoliday ? m.holidays.roomReady : m.holidays.roomNone} />
        {/each}
      </GroupedList>
    </section>
  {/if}
{/if}

{#snippet period(p: HolidayPeriod)}
  <li class="li per">
    <span class="who">
      <span class="name">{p.name}</span>
      <span class="when num">{periodRange(p, true, today)}</span>
    </span>
    {#if isRunning(p, today)}<span class="chip solid">{m.holidays.current}</span>{/if}
  </li>
{/snippet}

<style>
  section,
  .sk {
    display: grid;
    gap: 0;
    min-width: 0;
  }
  .sk {
    gap: 12px;
  }
  .lead {
    margin: 0;
    font-size: 15px;
    max-width: 62ch;
  }
  .grph {
    margin-top: 8px;
  }
  .pad {
    display: grid;
    gap: 14px;
    padding: 16px;
  }
  .acad {
    display: grid;
    gap: 4px;
  }
  .acad p {
    margin: 0;
    font-size: 13px;
    color: var(--mu);
  }
  .plist {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .plist > .li {
    border-top: 1px solid var(--line);
  }
  .plist > .li:first-child {
    border-top: 0;
  }
  .later {
    border-top: 1px solid var(--line);
  }
  .later .plist > .li:first-child {
    border-top: 1px solid var(--line);
  }
  .per {
    justify-content: space-between;
    min-height: 64px;
    padding: 8px 0;
  }
  .who {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .name {
    font-size: 15px;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .when {
    font-size: 13px;
    color: var(--mu);
  }
  .wait .li {
    min-height: 64px;
  }
  .wait .skeleton {
    width: min(100%, 15rem);
    height: 14px;
  }
  .none {
    margin: 0;
    font-size: 14px;
    color: var(--mu);
  }
  /* The ring stays beside the first line of its words; the link sits under them. */
  .src {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: baseline;
    gap: 0 7px;
    margin: 8px 16px 0;
    font-size: 12px;
    color: var(--mu);
  }
  .src span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .src a {
    grid-column: 2;
    justify-self: start;
    display: inline-block;
    padding-block: 12px;
    color: var(--tx);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .rooms {
    margin-top: 8px;
  }
  .rooms-lead {
    margin: -2px 16px 8px;
  }
  .head-sk {
    width: 7rem;
    height: 14px;
    margin: 18px 16px 0;
  }
  .fail {
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
  }
  .fail p {
    margin: 0;
    font-size: 14px;
  }
</style>
