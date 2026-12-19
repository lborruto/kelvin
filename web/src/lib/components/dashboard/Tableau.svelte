<!-- Maison, the dashboard at « / » (Tableau spec §4, fixed layout). Desktop: the title with the date and the house
     actions, the summary chips (Climat, the month, Réseau, Absence, then Dehors with a weather place and Vacances while a holiday programme runs), the alerts / « Tout est éteint » / absence
     widgets, then one column per room that answers (rows of two), the offline rooms' column, the « Énergie et
     réseau » column (month, Maintenant, Demain, Hier) and « Programme d’aujourd’hui » under the rooms. Phone: one
     column with two-column room tiles. Skeletons at the final shapes until the house is in; then the rooms, while
     each energy part keeps its own skeleton until it answers (or says it failed, with « Réessayer », in its place):
     a slow bill never hides a room (FRONTEND §1.1). The alert summary is one line that always exists, so an alert
     raised or resolved later changes its words, never the rooms' places (DESIGN « Maison »). The room sheet opens
     over it (`?sheet=<id>`, the root layout). The room grid and the summary slot are snippets a wall view can reuse. -->
<script lang="ts" module>
  // The arrival (tiles rising, bars filling) plays once per app session, on Maison's first data frame; coming back
  // from another tab finds the screen already there (DESIGN « Motion »: data marks arrive once).
  let arrived = false;
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import { fade } from 'svelte/transition';
  import type { Room } from '#lib/api/types.js';
  import { historyKey } from '#lib/cacheKeys.js';
  import { roomControls } from '#lib/capabilities.js';
  import { fmtEurHero, fmtKwhHero, fmtTime, fmtWeekdayDate, monthTitle } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import {
    climate,
    climateText,
    gridNext,
    gridNextText,
    monthSpan,
    type RoomFacts
  } from '#lib/dashboard.js';
  import { desktop } from '#lib/media.svelte.js';
  import { dur, T } from '#lib/motion.js';
  import { ROUTES } from '#lib/paths.js';
  import { roomName } from '#lib/setup.js';
  import { isOffline, roomReading, roomStatus } from '#lib/status.js';
  import { alerts } from '#lib/stores/alerts.svelte.js';
  import { auth } from '#lib/stores/auth.svelte.js';
  import { grid } from '#lib/stores/grid.svelte.js';
  import { history } from '#lib/stores/history.svelte.js';
  import { house } from '#lib/stores/house.svelte.js';
  import { weather } from '#lib/stores/weather.svelte.js';
  import { chipValue, weatherFiche } from '#lib/weather.js';
  import { chipValue as holidayChip } from '#lib/holidays.js';
  import { holidays } from '#lib/stores/holidays.svelte.js';
  import { dashboardEnergy as energy } from '#lib/stores/dashboardEnergy.svelte.js';
  import { addParisDays, parisMidnight } from '#lib/time.js';
  import { today } from '#lib/today.svelte.js';
  import HouseActions from '../HouseActions.svelte';
  import Icon from '../Icon.svelte';
  import MaintenantCard from '../MaintenantCard.svelte';
  import Notice from '../Notice.svelte';
  import Skeleton from '../Skeleton.svelte';
  import SummaryChip from '../SummaryChip.svelte';
  import AlertSummary from './AlertSummary.svelte';
  import AllOffBanner from './AllOffBanner.svelte';
  import NowWidget from './NowWidget.svelte';
  import BillWidget from './BillWidget.svelte';
  import { collapse } from './collapse.js';
  import MaisonColumn from './MaisonColumn.svelte';
  import MaisonRoom from './MaisonRoom.svelte';
  import TodayProgram from './TodayProgram.svelte';
  import TomorrowWidget from './TomorrowWidget.svelte';
  import YesterdayWidget from './YesterdayWidget.svelte';

  let now = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(t);
  });
  $effect(() => {
    if (auth.loggedIn !== false && alerts.due && alerts.summary.active > 0) void alerts.load();
  });
  $effect(() => {
    if (house.loaded) energy.load(today.iso, untrack(() => weather.on));
  });
  // A display left open for days: the supplementary figures refresh on their own once stale (TABLET §4), in place.
  $effect(() => energy.watch(() => today.iso, () => weather.on));
  // Plan 15: tomorrow's heating cost with a weather place; asked again on a new forecast (throttled in the store).
  // Another place (or none): tomorrow's line was the previous place's.
  let shownPlace = untrack(() => weather.place);
  $effect(() => {
    const p = weather.place;
    // Tracked too: a reading that arrives after the house (a place saved meanwhile) must ask for the forecast, or
    // Demain's weather line would stay a skeleton.
    const on = weather.on;
    if (!house.loaded) return;
    const moved = p !== shownPlace;
    shownPlace = p;
    untrack(() => {
      if (moved || !on) energy.clearForecast();
      if (on) energy.loadForecast();
    });
  });
  $effect(() => {
    const at = weather.view?.fetched_at ?? null;
    untrack(() => energy.refreshForecast(at));
  });

  let start = $derived(parisMidnight(now));
  let end = $derived(addParisDays(start, 1));
  // Cozytouch order; rooms whose radiators are all offline (switched off at the mains: normal here) go last.
  let groups = $derived.by(() => {
    const on: Room[] = [];
    const off: Room[] = [];
    for (const r of house.rooms) (isOffline(house.roomRadiators(r.id)) ? off : on).push(r);
    return { on, off };
  });
  let offNames = $derived(groups.off.map((r) => roomName(r)));
  let facts = $derived(
    house.rooms.map((r): RoomFacts => {
      const rads = house.roomRadiators(r.id);
      const status = roomStatus(r, rads, house.overrideFor(r.id), house.roomExpected(r.id), now);
      return {
        reading: roomReading(r, rads),
        offline: status.kind === 'offline',
        heating: house.roomHeating(r.id) && status.kind !== 'off',
        controllable: roomControls(rads).controllable > 0,
        off: status.kind === 'off'
      };
    })
  );
  let c = $derived(climate(facts));
  // The day sparkline of each online room (desktop only), under the room sheet's own day key (`#lib/cacheKeys`), so
  // the sheet opened over Maison reuses the request. Each room's day series keeps today and yesterday at most
  // (`#lib/stores/retention`), and the keys drawn here are held while Maison shows them.
  const key = (r: Room) => historyKey({ room: r.id, window: 'day', anchor: start, step: 900, radiators: r.radiator_ids });
  let shown = $derived(desktop.matches ? groups.on.map(key) : []);
  $effect(() => {
    if (!desktop.matches) return;
    for (const r of groups.on) history.load(key(r), r.radiator_ids, start, Math.min(end, now), 900);
  });
  $effect(() => {
    const release = shown.map((k) => history.hold(k));
    return () => release.forEach((f) => f());
  });

  // The rooms draw as soon as the house is known (FRONTEND §1.1): the alert summary is one line whatever it says, and
  // each energy part holds its own place until it answers.
  let ready = $derived(house.loaded);
  // Seen before in this session: no arrival on this visit.
  const seen = arrived;
  // The arrival plays once, on the first frame; what mounts later (a room back online, a notice, a late energy part)
  // never rises again (DESIGN « Motion »: no entrance replayed on a live update).
  let settled = $state(arrived);
  $effect(() => {
    if (!ready) return;
    arrived = true;
    if (settled) return;
    const t = setTimeout(() => (settled = true), dur(T.focal));
    return () => clearTimeout(t);
  });
  // The house did not load (the stream failed before its first snapshot) or nothing came for 10 s: the skeleton gives
  // way to a notice at the skeleton's height (nothing jumps); it leaves as soon as the data is in.
  let waited = $state(false);
  $effect(() => {
    if (ready) return;
    waited = false;
    const t = setTimeout(() => (waited = true), 10_000);
    return () => clearTimeout(t);
  });
  let failed = $derived(!ready && (waited || (!house.loaded && house.connection === 'reconnecting')));
  let skHeight = $state(0);
  // The command tag's row under the date (phone): its grid row opens around the arriving tag (CSS), but once the tag
  // has faded out its node is gone and the row would close in one frame; hold its last height and let it close over
  // --t-exit instead.
  function holdTagRow(node: HTMLElement) {
    const row = node.querySelector<HTMLElement>('.tagrow');
    const slot = row?.querySelector('.slot');
    if (!row || !slot) return;
    let h = 0;
    let done: (() => void) | null = null;
    const ro = new ResizeObserver(() => {
      if (slot.childElementCount) h = row.offsetHeight;
    });
    ro.observe(row);
    const mo = new MutationObserver(() => {
      done?.();
      if (slot.childElementCount || !h || !dur(T.exit)) return;
      row.style.minHeight = `${h}px`;
      void row.offsetHeight;
      row.style.transition = `min-height ${dur(T.exit)}ms var(--ease-out), margin-top ${dur(T.exit)}ms var(--ease-out)`;
      row.style.minHeight = '0px';
      const t = setTimeout(() => done?.(), dur(T.exit) + 50);
      done = () => {
        clearTimeout(t);
        row.style.minHeight = '';
        row.style.transition = '';
        done = null;
      };
      h = 0;
    });
    mo.observe(slot, { childList: true });
    return {
      destroy() {
        ro.disconnect();
        mo.disconnect();
        done?.();
      }
    };
  }
  // Each energy part only under the period it answers for (CODE §1): December's report is never drawn under
  // January's title, even in the frame before the new day's `load` runs.
  let eMonth = $derived(energy.get('month', today.iso));
  let eYesterday = $derived(energy.get('yesterday', today.iso));
  let eCurve = $derived(energy.get('curve', today.iso));
  let month = $derived(eMonth && eMonth.linky ? eMonth : null);
  /** The bill's last good reading kept while its refresh fails: said with its age. */
  let monthAsOf = $derived(energy.stale.month ? energy.okAt.month : null);
  let span = $derived(monthSpan(today.iso));
  let monthValue = $derived(
    !month || month.period?.from !== span.from
      ? '—'
      : month.tariff && month.period.eur != null
        ? fmtEurHero(month.period.eur)
        : fmtKwhHero(month.period.kwh)
  );

  let alertList = $derived(alerts.list);
  let alertsError = $derived(alerts.error && alerts.list === null);

  // The summary chips scroll inside the page when they overflow: the edge that hides more fades, with a chevron, so
  // a cut chip reads as « more this way » (FRONTEND §1.3).
  function edges(node: HTMLElement) {
    const update = () => {
      const end = node.scrollLeft + node.clientWidth < node.scrollWidth - 2;
      node.toggleAttribute('data-more-end', end);
      node.toggleAttribute('data-more-start', node.scrollLeft > 2);
    };
    const ro = new ResizeObserver(update);
    ro.observe(node);
    const mo = new MutationObserver(update);
    mo.observe(node, { childList: true, subtree: true, characterData: true });
    node.addEventListener('scroll', update, { passive: true });
    update();
    return {
      destroy() {
        ro.disconnect();
        mo.disconnect();
        node.removeEventListener('scroll', update);
      }
    };
  }
  let holidayValue = $derived(holidayChip(holidays.view));
</script>

{#snippet chips(compact: boolean)}
  <!-- No Absence chip: Maison has one absence entry (« Partir… » in the header, then the « En ce moment » card with
       « Terminer l’absence » while one runs; FRONTEND §1.3). The month's chip holds its place as a skeleton pill until
       its report answers. -->
  <div class="chipwrap">
  <div class="chip-row chips" role="group" aria-label={m.maison.chips} use:edges>
    <SummaryChip icon="flame" label={m.maison.climate} value={climateText(c, compact)} />
    {#if eMonth === undefined}<SummaryChip icon="euro" label="" skeleton width={130} />
    {:else if month}<SummaryChip icon="euro" label={monthTitle(span.from)} value={monthValue} href={ROUTES.energy} />{/if}
    <SummaryChip icon="alert" label={m.maison.grid} value={gridNextText(gridNext(grid.view, today.iso))} href={ROUTES.energy} />
    <!-- Plan 14: only with a place; its words are built here so a language switch rewords the Fiche. Last: its first
         reading (« — » → « 4,2 °C ») and a place saved elsewhere arrive over the SSE after the first frame, and a
         late chip moves no other chip from the end of the row (CLS, DESIGN « Maison »). -->
    {#if weather.view}<SummaryChip icon="weather" label={m.weather.chip} value={chipValue(weather.view)} fiche={weatherFiche(weather.view, now)} />{/if}
    <!-- School holidays: only while a holiday runs and a radiator follows its holiday programme. After « Dehors », last
         of all: it comes and goes with the SSE `holidays` event (a holiday beginning at midnight, the swap confirmed a
         minute later), and from the end of the row it moves no other chip. Never heat: it is a programme, not heating. -->
    {#if holidayValue}<SummaryChip icon="school" label={m.holidays.chip} value={holidayValue} href={ROUTES.schedule} />{/if}
  </div>
  <span class="cue" aria-hidden="true"><Icon name="chevron" size={14} /></span>
  </div>
{/snippet}

<!-- Each notice sits in its own slot, whose row opens and closes around it (`collapse`): a dismissal, « Afficher »,
     Tout éteindre or a chauffe temporaire move the rooms smoothly. The slots carry the stack's spacing (14 px between,
     18 px under the last) as their own margins, so a closing slot gives it back. -->
<!-- The alert summary comes first and always (one line: what it says changes, never its height). -->
{#snippet notices(phone: boolean)}
  <AlertSummary list={alertList} count={alerts.summary.active} error={alertsError} {now} />
  {#if c.allOff}<div class="nslot" in:collapse={{ gap: 14, end: 18 }} out:collapse={{ gap: 14, end: 18 }}><div><AllOffBanner offline={offNames} {phone} /></div></div>{/if}
  {#if house.overrides.length}<div class="nslot" in:collapse={{ gap: 14, end: 18 }} out:collapse={{ gap: 14, end: 18 }}><div><NowWidget overrides={house.overrides} offline={offNames} {now} /></div></div>{/if}
{/snippet}

<!-- One energy part that did not answer: what failed, that the rooms still work, « Réessayer » for that part alone. -->
{#snippet missing(part: 'month' | 'tariff', title: string, cls = '')}
  <div class="miss {cls}" in:fade={{ duration: dur(T.state) }}>
    <Notice {title} icon="wifi-off" role={null}>
      <p>{m.maison.energyMissingHint}</p>
      <button type="button" class="btn btn-sm retry" onclick={() => energy.retry(part)}>{m.common.retry}</button>
    </Notice>
  </div>
{/snippet}

<!-- Each part in its own place: a skeleton at its final shape until it answers, then the widget fading in over it
     (a late part never moves a room: the energy column is beside or under the rooms). Without Linky the bill and Hier
     are not drawn. -->
{#snippet energyWidgets(phone: boolean)}
  {#if phone}
    {#if energy.tariff === undefined}<Skeleton h="var(--sk-now)" shape="widget" class="sk-now" />
    {:else if energy.failed.tariff}{@render missing('tariff', m.maison.energyMissing.tariff)}
    {:else}<div class="late" in:fade={{ duration: dur(T.state) }}><MaintenantCard tariff={energy.tariff ?? null} grid={grid.view} {now} /></div>{/if}
    <div class="pair">
      <!-- As tall as « Demain » beside it, so the bill arriving never changes the row. -->
      {#if eMonth === undefined}<Skeleton h="100%" shape="widget" />
      {:else if energy.failed.month}{@render missing('month', m.maison.energyMissing.month, 'span2')}
      {:else if month}<div class="late" in:fade={{ duration: dur(T.state) }}><BillWidget report={month} todayIso={today.iso} {now} asOf={monthAsOf} compact /></div>{/if}
      <TomorrowWidget grid={grid.view} todayIso={today.iso} compact forecast={energy.forecast} weatherOn={weather.on} />
    </div>
  {:else}
    <div class="egrid">
      {#if eMonth === undefined}<div class="span2"><Skeleton h={143} shape="widget" /></div>
      {:else if energy.failed.month}{@render missing('month', m.maison.energyMissing.month, 'span2')}
      {:else if month}<div class="late span2" in:fade={{ duration: dur(T.state) }}><BillWidget report={month} todayIso={today.iso} {now} asOf={monthAsOf} span={2} /></div>{/if}
      {#if energy.tariff === undefined}<div class="span2"><Skeleton h={161} shape="widget" /></div>
      {:else if energy.failed.tariff}{@render missing('tariff', m.maison.energyMissing.tariff, 'span2')}
      {:else}<div class="late span2" in:fade={{ duration: dur(T.state) }}><MaintenantCard tariff={energy.tariff ?? null} grid={grid.view} {now} span={2} /></div>{/if}
      <TomorrowWidget grid={grid.view} todayIso={today.iso} forecast={energy.forecast} weatherOn={weather.on} />
      {#if eMonth === undefined}<Skeleton h="100%" shape="widget" />
      {:else if month}<YesterdayWidget report={eYesterday} curve={eCurve} {now} />{/if}
    </div>
  {/if}
{/snippet}

<div class="maison" class:seen class:settled>
  <!-- Phone: the title and the house actions share one row (« Partir… » named in words, ⋯ for the two house
       commands), the date under them; nothing above the title. Desktop: the title and date left, the actions right. -->
  <header class="head">
    <h1 class="t-page">{m.nav.rooms}</h1>
    <p class="date">{m.maison.dateLine(fmtWeekdayDate(now), fmtTime(now))}</p>
    <div class="phone-actions" use:holdTagRow><HouseActions menu /></div>
    <div class="desk-actions"><HouseActions maison allOff={ready && c.allOff} /></div>
  </header>

  <!-- The skeleton, the notice and the tableau share one cell: the leaving one fades over the arriving one, so the
       hand-off is an opacity change, never a hard swap, and nothing below moves (CLS). -->
  <div class="stage">
  {#if !ready && !failed}
    <div class="sk" aria-hidden="true" bind:clientHeight={skHeight} out:fade={{ duration: dur(T.exit) }}>
      <!-- The real chips' widths at 390 px (Climat, the month, Réseau, Dehors), so they do not slide sideways. -->
      <div class="sk-chips">{#each [124, 130, 196, ...(weather.on ? [110] : []), ...(holidayValue ? [250] : [])] as w, i (i)}<Skeleton h={46} w={w} shape="pill" />{/each}</div>
      {#if desktop.matches}
        <div class="board">
          <div class="left">
            <div class="rooms">
              <div class="rooms-h"><Skeleton h={22} w={152} shape="line" /></div>
              {#each [0, 1] as i (i)}<div class="skcol"><Skeleton h={214} shape="widget" /><Skeleton h={68} shape="tile" /></div>{/each}
            </div>
            <div class="wide"><Skeleton h={150} shape="widget" /></div>
          </div>
          <!-- With a place, Demain (beside Hier) holds its two-line weather line: the pair is taller by it. -->
          <div class="skcol"><Skeleton h={22} w={196} shape="line" /><Skeleton h={128} shape="widget" /><Skeleton h={150} shape="widget" />
            <div class="two">{#each [0, 1] as i (i)}<Skeleton h={weather.on ? 154 : 110} shape="widget" />{/each}</div></div>
        </div>
      {:else}
        <div class="skcol"><Skeleton h={22} w={90} shape="line" /><div class="two"><Skeleton h={150} shape="tile" /><Skeleton h={150} shape="tile" /></div>
          <Skeleton h={64} shape="tile" /><Skeleton h={22} w={90} shape="line" /><Skeleton h={170} shape="widget" />
          <!-- The Bill + Demain pair: with a place, Demain's compact weather line (two lines) makes it taller. -->
          <div class="two">{#each [0, 1] as i (i)}<Skeleton h={weather.on ? 164 : 120} shape="widget" />{/each}</div></div>
      {/if}
    </div>
  {:else if !ready}
    <!-- Kelvin did not answer: what happened, then what to do; held at the skeleton's height. -->
    <div class="fail" style:min-height={skHeight ? `${skHeight}px` : undefined} in:fade={{ duration: dur(T.state) }} out:fade={{ duration: dur(T.exit) }}>
      <Notice title={m.maison.loadFailed} icon="wifi-off">
        <p>{m.maison.loadFailedHint}</p>
        <button type="button" class="btn btn-sm retry" onclick={() => location.reload()}>{m.common.retry}</button>
      </Notice>
    </div>
  {:else}
  <div class="body">
  {#if desktop.matches}
    {@render chips(false)}
    <div class="stack">{@render notices(false)}</div>
    <div class="board">
      <div class="left">
        <!-- One « Pièces » head over the room columns (the tiles carry their own names), level with « Énergie et
             réseau ». The columns of a row end level (their last tile stretches). -->
        <div class="rooms">
          <div class="areah rooms-h"><h2>{m.nav.roomsHead}</h2><span>{m.maison.roomsSummary(c.heating, c.offline, c.allOff)}</span></div>
          {#each groups.on as room (room.id)}
            <MaisonColumn {room} {now} points={history.data[key(room)] ?? []} {start} {end} />
          {/each}
        </div>
        <!-- Offline rooms (switched off at the mains: normal here): one calm full-width row each under the rooms, as on
             the phone (glyph, name, « Hors ligne depuis … · reason »), a link to the room sheet; never red. The
             « Pièces » head already counts them; their heading is for screen readers. -->
        {#if groups.off.length}
          <section class="offcol" aria-labelledby="maison-off">
            <h2 id="maison-off" class="visually-hidden">{m.rooms.offlineGroup(groups.off.length)}</h2>
            {#each groups.off as room (room.id)}<MaisonRoom {room} {now} />{/each}
          </section>
        {/if}
        <div class="wide"><TodayProgram {now} /></div>
      </div>
      <section class="energy" aria-labelledby="maison-energy">
        <div class="areah"><h2 id="maison-energy">{m.maison.energyHead}</h2><a class="more" href={ROUTES.energy}>{m.maison.energyLink}<Icon
              name="chevron" size={13} /></a></div>
        {@render energyWidgets(false)}
      </section>
    </div>
  {:else}
    {@render chips(true)}
    <div class="stack">{@render notices(true)}</div>
    <section aria-labelledby="maison-rooms">
      <div class="areah"><h2 id="maison-rooms">{m.nav.roomsHead}</h2><span>{m.maison.roomsSummary(c.heating, c.offline, c.allOff)}</span></div>
      <div class="tiles">
        {#each groups.on as room (room.id)}<MaisonRoom {room} {now} />{/each}
        {#each groups.off as room (room.id)}<MaisonRoom {room} {now} class="span2" />{/each}
      </div>
    </section>
    <section class="phone-energy" aria-labelledby="maison-energy">
      <div class="areah"><h2 id="maison-energy">{m.nav.energy}</h2><a class="more" href={ROUTES.energy}>{m.maison.energyLink}<Icon name="chevron"
            size={13} /></a></div>
      {@render energyWidgets(true)}
    </section>
    <TodayProgram {now} phone />
  {/if}
  </div>
  {/if}
  </div>
</div>

<style>
  .maison {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
    min-width: 0;
    container-type: inline-size;
  }
  .head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'title pa' 'date date' 'tag tag';
    align-items: center;
    column-gap: 12px;
  }
  .head h1 {
    grid-area: title;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* The phone actions' wrappers step aside: the buttons sit beside the title, a command's tag under the date. */
  .phone-actions {
    display: contents;
  }
  .phone-actions :global(.actions) {
    grid-area: pa;
    justify-content: flex-end;
    align-items: center;
    min-height: 44px;
  }
  /* A command's tag opens its row under the date (the owner's tap) and closes it once its fade is over, instead of
     appearing and leaving in one frame (the Banner's grid-row pattern). */
  .phone-actions :global(.tagrow) {
    grid-area: tag;
    display: grid;
    grid-template-rows: 1fr;
    min-width: 0;
    margin-top: 6px;
    transition:
      grid-template-rows var(--t-enter) var(--ease-out),
      margin-top var(--t-enter) var(--ease-out);
  }
  .phone-actions :global(.tagrow > .slot) {
    min-height: 0;
    margin: -4px;
    padding: 4px;
    overflow: hidden;
  }
  /* No command on its way: the row is closed (the empty slot would hold a line's height under the date). */
  .phone-actions :global(.tagrow:not(:has(.slot > *))) {
    grid-template-rows: 0fr;
    margin-top: 0;
    transition-duration: var(--t-exit);
  }
  @media (prefers-reduced-motion: reduce) {
    .phone-actions :global(.tagrow) {
      transition: none;
    }
  }

  .date {
    grid-area: date;
    margin: 2px 0 0;
    color: var(--mu);
    font-size: 14px;
  }
  .desk-actions {
    display: none;
  }
  /* One line of 46 px chips at every width (scrolling inside the page when they overflow), so a chip whose value
     or presence arrives late never changes the page's height; the 4 px above and below hold the focus ring. */
  .chips {
    margin-top: 8px;
    margin-bottom: 12px;
    padding-block: 4px;
  }
  .stage {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .stage > * {
    grid-area: 1 / 1;
    min-width: 0;
  }
  /* The leaving skeleton or notice lies over the arriving tableau while it fades: it never takes a tap. */
  .stage > .sk,
  .stage > .fail {
    align-self: start;
  }
  .stage > :global(:not(:last-child)) {
    pointer-events: none;
  }
  .body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .fail {
    padding-top: 12px;
  }
  .fail :global(.notice) {
    flex-wrap: wrap;
  }
  .fail p {
    margin: 0;
  }
  .retry {
    margin-top: 10px;
  }
  /* The notices: one slot each, 14 px apart and 18 px above the rooms, as their own margins (see `collapse`). */
  .stack {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  /* One column that may shrink: a nowrap child (the alerts' peek) never widens the page. */
  .nslot {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 1fr;
    margin-bottom: 18px;
  }
  .nslot:has(+ .nslot) {
    margin-bottom: 14px;
  }
  .nslot > div {
    min-height: 0;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--gap-w);
  }
  .tiles :global(.span2) {
    grid-column: span 2;
  }
  /* « Maintenant »'s height at each phone width (French, default text size), so its arrival moves nothing below. */
  .maison {
    --sk-now: 202px;
  }
  @media (min-width: 340px) {
    .maison {
      --sk-now: 179px;
    }
  }
  @media (min-width: 430px) {
    .maison {
      --sk-now: 160px;
    }
  }
  .phone-energy {
    display: grid;
    gap: var(--gap-w);
    margin: 22px 0;
  }
  .phone-energy .areah {
    margin-bottom: 0;
  }
  .pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--gap-w);
  }
  .pair > :global(:only-child) {
    grid-column: span 2;
  }
  .more {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    color: var(--mu);
    text-decoration: none;
  }
  .more::before {
    content: '';
    position: absolute;
    inset: -12px -6px;
  }
  .sk {
    display: grid;
    gap: 18px;
  }
  .sk-chips {
    display: flex;
    gap: 10px;
    margin-top: 12px;
    overflow: hidden;
  }
  .skcol {
    display: grid;
    gap: 10px;
    align-content: start;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }

  /* Desktop board: the rooms (two columns, then the offline rows and today's programme under them), energy (the
     rest). */
  .board {
    display: grid;
    grid-template-columns: minmax(0, 762px) minmax(320px, 1fr);
    gap: 18px;
    align-items: start;
  }
  .left {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    align-items: start;
  }
  .rooms {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px;
  }

  .rooms-h {
    grid-column: 1 / -1;
    margin-bottom: -8px;
  }
  .offcol {
    display: grid;
    gap: 10px;
  }
  .wide {
    grid-column: 1 / -1;
  }
  .energy {
    min-width: 0;
  }
  .egrid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .egrid > .span2 {
    grid-column: span 2;
  }
  /* A part that answered after the rooms: its widget fills the place its skeleton held. */
  .late {
    display: grid;
    min-width: 0;
  }
  .late > :global(*) {
    grid-column: auto;
  }
  .miss :global(.notice) {
    flex-wrap: wrap;
    height: 100%;
    box-sizing: border-box;
  }
  .miss p {
    margin: 0;
  }
  /* The chips' row hides more past an edge: that edge fades and a chevron says « more this way » (the row still
     scrolls; nothing else moves). */
  .chips:global([data-more-end]) {
    -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 44px), transparent);
    mask-image: linear-gradient(to right, #000 calc(100% - 44px), transparent);
  }
  .chips:global([data-more-start][data-more-end]) {
    -webkit-mask-image: linear-gradient(to right, transparent, #000 28px, #000 calc(100% - 44px), transparent);
    mask-image: linear-gradient(to right, transparent, #000 28px, #000 calc(100% - 44px), transparent);
  }
  .chips:global([data-more-start]:not([data-more-end])) {
    -webkit-mask-image: linear-gradient(to right, transparent, #000 28px);
    mask-image: linear-gradient(to right, transparent, #000 28px);
  }
  .chipwrap {
    position: relative;
    min-width: 0;
  }
  .cue {
    position: absolute;
    top: 50%;
    right: 0;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    margin-top: -12px;
    border-radius: 50%;
    background: var(--s2);
    color: var(--mu);
    pointer-events: none;
    opacity: 0;
    transition: opacity var(--t-state) ease;
  }
  .chipwrap:has(:global(.chips[data-more-end])) .cue {
    opacity: 1;
  }
  /* The phone row runs edge to edge: the chevron sits at the screen's edge, inside the fade. */
  @media (max-width: 1023px) {
    .cue {
      right: calc(6px - var(--gutter));
    }
  }
  @media (min-width: 1024px) {
    .head {
      grid-template-areas: 'title actions' 'date actions';
    }
    .phone-actions {
      display: none;
    }
    .desk-actions {
      display: block;
      grid-area: actions;
    }
    .chips {
      flex-wrap: nowrap;
      margin: 14px 0 18px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .sk-chips {
      margin-top: 18px;
    }
  }
  /* The first frame after the skeletons: the chips and the notices with the first rooms, then the rest of the rooms,
     the energy column and the day a few tens of ms apart (transform and opacity only: the layout is final from the
     first frame, CLS). They fade in over the leaving skeleton. These nodes mount once, with the first data; what the
     server pushes later changes in place and never replays this. */
  .chips,
  .stack,
  .tiles > :global(.keep > *),
  .rooms > :global(section),
  .offcol,
  .energy,
  .phone-energy,
  .wide,
  .body > :global(section.tp) {
    animation: kv-rise var(--t-enter) var(--ease-out) backwards;
  }
  .tiles > :global(.keep:nth-child(2) > *),
  .rooms > :global(section:nth-of-type(2)) {
    animation-delay: 28ms;
  }
  .tiles > :global(.keep:nth-child(3) > *),
  .rooms > :global(section:nth-of-type(3)) {
    animation-delay: 56ms;
  }
  .tiles > :global(.keep:nth-child(n + 4) > *),
  .rooms > :global(section:nth-of-type(n + 4)),
  .offcol {
    animation-delay: 84ms;
  }
  .energy,
  /* « Maintenant »'s height at each phone width (French, default text size), so its arrival moves nothing below. */
  .maison {
    --sk-now: 202px;
  }
  @media (min-width: 340px) {
    .maison {
      --sk-now: 179px;
    }
  }
  @media (min-width: 430px) {
    .maison {
      --sk-now: 160px;
    }
  }
  .phone-energy {
    animation-delay: 112ms;
  }
  .wide,
  .body > :global(section.tp) {
    animation-delay: 140ms;
  }
  /* Reduced motion: the skeleton gives way at once (`dur()` is 0), so the tableau is simply there (a fade here would
     show an empty page between them). */
  @media (prefers-reduced-motion: reduce) {
    .chips,
    .stack,
    .tiles > :global(.keep > *),
    .rooms > :global(section),
    .offcol,
    .energy,
    .phone-energy,
    .wide,
    .body > :global(section.tp) {
      animation: none;
    }
  }
  /* Back on Maison later in the session: the screen is already there. No arrival, and the data marks inside (the
     month's bar, the tariff band and its now mark, the sparklines, yesterday's bars) do not fill again. */
  .seen .chips,
  .seen .stack,
  .seen .tiles > :global(.keep > *),
  .seen .rooms > :global(section),
  .seen .offcol,
  .seen .energy,
  .seen .phone-energy,
  .seen .wide,
  .seen .body > :global(section.tp),
  .seen :global(.bill .bar i),
  .seen :global(.band .bar),
  .seen :global(.band .now),
  .seen :global(.band .nowl),
  .seen :global(.spark .t.drawn),
  .seen :global(.spark ~ .dot),
  .seen :global(.mini .bars) {
    animation: none;
  }
  /* After the arrival: what mounts later (a room back online, a notice, the energy parts) never rises again. */
  .settled .chips,
  .settled .stack,
  .settled .tiles > :global(.keep > *),
  .settled .rooms > :global(section),
  .settled .offcol,
  .settled .energy,
  .settled .phone-energy,
  .settled .wide,
  .settled .body > :global(section.tp) {
    animation: none;
  }
  /* « Maintenant »: the next price stays with its period (balanced lines). */
  .body :global(.w .then) {
    text-wrap: balance;
  }
  /* A narrower desktop: the energy column goes under the rooms. 1127 px is the widest Maison gets beside the 88 px
     rail (1279 px), so from 1024 to 1411 px the board stays stacked and switches once, past the full sidebar (TABLET
     §1: it used to go beside at 1253, back under at 1280 and beside again at 1385). */
  @container (max-width: 1127px) {
    .board {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
