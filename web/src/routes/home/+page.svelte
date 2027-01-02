<!-- Réglages (Tableau §4 « Réglages », mockups 5 « Vue d’ensemble »; was « Maison » before the Tableau): an
     overview in cards on a wide screen (3 columns), a grouped list on a phone, one per subject (Pièces et
     appareils, Tarif, Linky, Sources de données, Météo, Vacances scolaires, Compte), each with its state in one line and its freshness,
     then « Cet appareil » (this screen's own choices: Langue, Afficher les détails techniques, and the wall display
     switches of `#lib/stores/devicePrefs`; no theme: Kelvin is dark only) and the version.
     Above the cards (#alerts): only the alerts that need something done (bad, or with a link to fix them) in full;
     the routine ones (an offline radiator, a grid signal) are one compact row to Maison, which lists them, so
     this page never repeats Maison's list and « Cet appareil » stays close. What happens now (absence, temporary
     heating) and the house actions live on the Maison tableau. The old section anchors land on their new place
     (`homeAnchor`; #away opens the Absence sheet over Maison, spec §2). -->
<script lang="ts">
  import { afterNavigate, goto } from '$app/navigation';
  import { api } from '#lib/api/client.js';
  import type { HolidaySettings, LinkyStatus, McpTokenList, SessionInfo, SettingsView, Sources, WeatherSettings } from '#lib/api/types.js';
  import { alertText } from '#lib/alerts-text.js';
  import AlertsWidget from '#lib/components/dashboard/AlertsWidget.svelte';
  import CozytouchStatus from '#lib/components/CozytouchStatus.svelte';
  import HomeCard from '#lib/components/HomeCard.svelte';
  import ListRow from '#lib/components/ListRow.svelte';
  import Segmented from '#lib/components/Segmented.svelte';
  import SourceLine from '#lib/components/SourceLine.svelte';
  import Swatch from '#lib/components/Swatch.svelte';
  import TariffBand from '#lib/components/TariffBand.svelte';
  import TempoDot from '#lib/components/TempoDot.svelte';
  import Toggle from '#lib/components/Toggle.svelte';
  import SettingsHeader from '#lib/components/settings/SettingsHeader.svelte';
  import { canEditSetup } from '#lib/capabilities.js';
  import { fmtAgo, fmtCoord, fmtEurExact, fmtIsoWeekdayShort, fmtPrice, fmtWeekdayTime, parisTodayIso } from '#lib/format.js';
  import { isRunning, lastDay, periodRange } from '#lib/holidays.js';
  import { LOCALE_NAMES, LOCALES, locale, m, setLocale } from '#lib/i18n/index.js';
  import { stagger } from '#lib/motion.js';
  import { linkyFresh, linkyLine, linkyProblem } from '#lib/linky.js';
  import { dayBlocks, hcText, offpeakSlots } from '#lib/maintenant.js';
  import { navAlerts } from '#lib/navAlerts.js';
  import { ANCHORS, homeAnchor, ROUTES } from '#lib/paths.js';
  import { lateCount, sourceRows } from '#lib/sources.js';
  import { modelName, placeLine, viewModel, weatherFresh } from '#lib/weather.js';
  import { weather } from '#lib/stores/weather.svelte.js';
  import { alerts } from '#lib/stores/alerts.svelte.js';
  import { auth } from '#lib/stores/auth.svelte.js';
  import { awaySheet } from '#lib/stores/away.svelte.js';
  import { detail } from '#lib/stores/detail.svelte.js';
  import { devicePrefs } from '#lib/stores/devicePrefs.svelte.js';
  import { wakeLock, wakeSupport } from '#lib/wakeLock.svelte.js';
  import { house } from '#lib/stores/house.svelte.js';
  import { inForce, RATE_KEYS } from '#lib/tariff.js';
  import { VERSION } from '#lib/version.js';

  const TEMPO_COLOURS = ['blue', 'white', 'red'] as const;

  // An old anchor (/home#tariff, #linky, #sessions, #mcp) lands on its page; #away opens the sheet over Maison.
  let leaving = $state(typeof location !== 'undefined' && !!homeAnchor(location.hash));
  function land(hash: string) {
    const target = homeAnchor(hash);
    if (!target) return;
    leaving = true;
    if (target === 'away') {
      // The sheet lives in the layout: open it once Maison is the page under it.
      void goto(ROUTES.rooms, { replace: true }).then(() => awaySheet.show());
      return;
    }
    void goto(target, { replace: true });
  }
  afterNavigate(({ to }) => land(to?.url.hash ?? ''));
  // A hash typed or followed while already on Réglages is not a navigation for the router.
  $effect(() => {
    const on = () => land(location.hash);
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  });

  let now = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(t);
  });

  // The cards' summaries: each its own answer; a failure says « indisponible » in its card.
  let settings = $state<SettingsView | null | undefined>(undefined);
  let linky = $state<LinkyStatus | null | undefined>(undefined);
  let grid = $state<Sources | null | undefined>(undefined);
  let sessions = $state<SessionInfo[] | null | undefined>(undefined);
  let mcp = $state<McpTokenList | null | undefined>(undefined);
  let weatherSettings = $state<WeatherSettings | null | undefined>(undefined);
  let holidaySettings = $state<HolidaySettings | null | undefined>(undefined);
  $effect(() => {
    api.settings().then((s) => (settings = s), () => (settings = null));
    api.linkyStatus().then((s) => (linky = s), () => (linky = null));
    api.status().then((s) => (grid = s.sources ?? null), () => (grid = null));
    api.sessions().then((s) => (sessions = s), () => (sessions = null));
    // The token count only (the list is the Compte page's); never a secret.
    Promise.resolve()
      .then(() => api.mcpTokens())
      .then((t) => (mcp = t ?? null), () => (mcp = null));
    // Plan 14: the place (or « Désactivée »); an older backend without weather says « indisponible ».
    Promise.resolve()
      .then(() => api.weatherSettings())
      .then((w) => (weatherSettings = w ?? null), () => (weatherSettings = null));
    // School holidays: the zone (or « Désactivées ») and the holiday running or coming.
    Promise.resolve()
      .then(() => api.holidaySettings())
      .then((h) => (holidaySettings = h ?? null), () => (holidaySettings = null));
  });

  // Everything below the header comes in one frame, once the house and the alerts are known: an alert's height
  // depends on how its text wraps (the font), so nothing already on screen is pushed down when it lands.
  let ready = $derived(house.loaded && alerts.answered);
  // The cards arrive (a short stagger) only when they take the skeleton's place: on a return from a sub-page the
  // data is already there and the layout's page transition is the whole arrival.
  const arriving = !(house.loaded && alerts.answered);
  const arrive = (i: number) => (arriving ? stagger(i) : undefined);
  // The alerts are Maison's widget (one shape for both screens); it draws the store's list, which this page keeps fresh.
  $effect(() => {
    if (auth.loggedIn !== false && alerts.due) void alerts.load(); // not while signing out (a 401 would re-ask the login)
  });
  let shownAlerts = $derived((alerts.list ?? []).filter((a) => alertText(a) !== null));
  // What needs the owner here (a price to add, a consent to renew, a failure) vs what Maison already says.
  const actionable = (a: (typeof shownAlerts)[number]) => (a.severity === 'bad' && a.kind !== 'radiator_unreachable') || !!alertText(a)?.link;
  let fixAlerts = $derived(shownAlerts.filter(actionable));
  let routineCount = $derived(shownAlerts.length - fixAlerts.length);
  let alertsError = $derived(alerts.error && alerts.list === null);
  let alertsSection = $derived(alertsError || shownAlerts.length > 0);

  let dot = $derived(navAlerts(alerts.summary, alerts.list));
  let stateText = $derived(
    [dot.count ? m.home.stateAlerts(dot.count) : null, house.away
      ? house.away.ends_at == null
        ? m.home.stateAwayOpen
        : m.home.stateAway(fmtWeekdayTime(house.away.ends_at * 1000))
      : null]
      .filter(Boolean)
      .join(' · ') || m.home.allGood
  );

  let offlineRooms = $derived(house.rooms.filter((r) => r.radiator_ids.length && house.roomRadiators(r.id).every((x) => x.reachable === false)));

  // Cards.
  let radiatorCount = $derived(Object.keys(house.radiators).length);
  let devicesSummary = $derived(m.home.cardDevices(house.rooms.length, radiatorCount));
  let today = $derived(parisTodayIso(now));
  let tariffRow = $derived(settings?.tariff ? inForce(settings.tariff.prices, today) : null);
  let tariffBlocks = $derived(settings?.tariff && tariffRow && tariffRow.option !== 'base' ? dayBlocks(offpeakSlots(settings.tariff, tariffRow, today)) : null);
  let tariffSummary = $derived(
    settings === undefined
      ? null
      : settings === null
        ? m.home.unavailable
        : !settings.tariff || !tariffRow
          ? m.home.cardTariffNone
          : m.home.cardTariff(m.tariff.options[tariffRow.option], m.tariff.kvaValue(settings.tariff.kva), fmtEurExact(tariffRow.subscription_eur_month))
  );
  let linkySummary = $derived(
    linky === undefined ? null : linky === null ? m.home.unavailable : linky.state === 'off' ? m.home.cardLinkyOff : (linkyProblem(linky) ?? linkyLine(linky) ?? '—')
  );
  let sources = $derived(
    grid === undefined || linky === undefined ? null : sourceRows({ status: house.status, live: house.online, linky: linky ?? null, grid: grid ?? null }, now)
  );
  let late = $derived(sources ? lateCount(sources) : 0);
  let sourcesSummary = $derived(sources === null ? null : late ? m.home.cardSourcesLate(late) : m.home.cardSourcesOk);
  let weatherLoc = $derived(weatherSettings?.location ?? null);
  let weatherSummary = $derived(
    weatherSettings === undefined
      ? null
      : weatherSettings === null
        ? m.home.unavailable
        : !weatherLoc
          ? m.weather.off
          : weatherLoc.name
            ? placeLine(weatherLoc)
            : m.weather.manualName(fmtCoord(weatherLoc.lat), fmtCoord(weatherLoc.lon))
  );
  let weatherAt = $derived(weather.view?.fetched_at ? weather.view.fetched_at * 1000 : null);
  let holidaySummary = $derived(
    holidaySettings === undefined ? null : holidaySettings === null ? m.home.unavailable : (holidaySettings.zone ?? m.holidays.off)
  );
  let holidayLine = $derived.by(() => {
    const p = holidaySettings?.zone ? holidaySettings.periods[0] : undefined;
    if (!p) return null;
    return isRunning(p, today) ? m.holidays.card.running(p.name, fmtIsoWeekdayShort(lastDay(p))) : m.holidays.card.next(p.name, periodRange(p, false));
  });
  // The calendar's own freshness under the holidays card, as Linky and Météo have theirs.
  let calendar = $derived(sources?.find((r) => r.key === 'calendar') ?? null);
  // A shared display (« Écran maison » on this device) never shows the account's email at a glance: the Compte
  // page, one deliberate tap away, still does (TABLET §3: a presentation choice, not a permission).
  let accountSummary = $derived(devicePrefs.wallMode ? (auth.server?.name ?? m.account.cozytouch) : (auth.email ?? '—'));
  // « Garder l’écran allumé » says honestly whether this browser can (TABLET §4): https only, an API to have.
  const support = typeof window === 'undefined' ? 'ok' : wakeSupport();
  let awakeLine = $derived(
    support !== 'ok'
      ? m.wall.awake[support]
      : !devicePrefs.keepAwake
        ? m.wall.keepAwakeOff
        : wakeLock.state === 'denied'
          ? m.wall.awake.denied
          : m.wall.keepAwakeHint
  );
  let activeTokens = $derived(mcp?.enabled ? mcp.tokens.filter((t) => t.revoked_at === null).length : null);
  let accountLine = $derived(
    // (the server already heads the card on a shared display)
    [devicePrefs.wallMode ? null : (auth.server?.name ?? null), sessions ? m.home.cardSessions(sessions.length) : null, activeTokens ? m.home.cardMcp(activeTokens) : null]
      .filter(Boolean)
      .join(' · ')
  );
</script>

<svelte:head><title>{m.page.title(m.nav.home)}</title></svelte:head>

{#if !leaving}
<div class="page">
  <SettingsHeader title={m.nav.home} state={ready ? stateText : null} />

  {#if !ready}
    <div class="cards-wrap" aria-busy="true"><div class="cards">
      <div class="list">{#each [0, 1, 2, 3, 4, 5, 6] as i (i)}<div class="skeleton sk-widget card-sk" aria-hidden="true"></div>{/each}</div>
      <div class="skeleton sk-widget card-sk display-sk" aria-hidden="true"></div>
    </div></div>
  {:else}
    {#if alertsSection}
      <div id={ANCHORS.alerts} class="alerts" role="group" aria-label={m.alerts.title}>
        {#if alertsError || fixAlerts.length}<AlertsWidget list={fixAlerts} error={alertsError} />{/if}
        {#if !alertsError && routineCount}
          <div class="grp routine">
            <ListRow href={ROUTES.rooms} icon="info" label={m.home.routineAlerts(routineCount)} sub={m.home.routineSee} />
          </div>
        {/if}
      </div>
    {/if}

    <div class="cards-wrap">
      <div class="cards">
        <div class="list">
          <HomeCard href={ROUTES.devices} icon="grid" title={m.devices.title} summary={devicesSummary} vt="home-devices" arrive={arrive(0)}>
            {#if offlineRooms.length}<p>{m.home.cardDevicesOff(offlineRooms.length)}</p>{/if}
            {#if auth.server && !canEditSetup(auth.server)}<p>{m.home.readOnlyServer}</p>{/if}
            {#snippet foot()}<CozytouchStatus {now} />{/snippet}
          </HomeCard>
          <HomeCard href={ROUTES.tariff} icon="tag" title={m.tariff.title} summary={tariffSummary} vt="home-tariff" arrive={arrive(1)}>
            {#if tariffRow}
              <p class="prices">
                {#each RATE_KEYS[tariffRow.option].slice(0, tariffRow.option === 'tempo' ? 0 : 2) as k (k)}
                  <span class="price">{#if k === 'hc' || k === 'hp'}<Swatch series={k} size={10} />{/if}{tariffRow.option === 'base'
                      ? fmtPrice(tariffRow.rates[k])
                      : `${m.tariff.rateShort[k]} ${fmtPrice(tariffRow.rates[k])}`}</span>
                {/each}
                <!-- Tempo in force (decision 3): its colours as a legend, never the HC/HP blues. -->
                {#if tariffRow.option === 'tempo'}{#each TEMPO_COLOURS as c (c)}<span class="price"><TempoDot colour={c} />{m.grid.colour[c]}</span>{/each}{/if}
              </p>
            {:else if settings && !settings.tariff}
              <p>{m.home.cardTariffSet}</p>
            {/if}
            {#snippet foot()}
              {#if tariffBlocks && tariffRow?.option === 'tempo'}<p class="tempo-hours">{m.home.cardTempoHours(hcText(tariffBlocks))}</p>
              {:else if tariffBlocks}<TariffBand blocks={tariffBlocks} label={m.tariffSummary.hoursLabel(hcText(tariffBlocks))} ticks={false} height={8} />{/if}
            {/snippet}
          </HomeCard>
          <HomeCard href={ROUTES.linky} icon="meter" title="Linky" summary={linkySummary} vt="home-linky" arrive={arrive(2)}>
            {#if linky?.last_ok_at}<p>{m.linky.sync(fmtAgo(linky.last_ok_at * 1000, now))}</p>
            {:else if linky && linky.state !== 'off'}<p>{m.home.cardLinkyWhat}</p>{/if}
            {#snippet foot()}
              {#if linky && linky.state !== 'off'}<SourceLine source="Linky" text={linky.last_ok_at ? fmtAgo(linky.last_ok_at * 1000, now) : '—'} state={linkyFresh(linky, now)} />{/if}
            {/snippet}
          </HomeCard>
          <HomeCard href={ROUTES.sources} icon="sync" title={m.sources.title} summary={sourcesSummary} vt="home-sources" arrive={arrive(3)}>
            {#if sources}<p>{sources.map((s) => s.name).join(', ')}</p>{/if}
          </HomeCard>
          <HomeCard href={ROUTES.weather} icon="weather" title={m.weather.title} summary={weatherSummary} vt="home-weather" arrive={arrive(4)}>
            {#snippet foot()}
              {#if weatherLoc && weather.view}<SourceLine source={modelName(viewModel(weather.view))} text={weatherAt ? fmtAgo(weatherAt, now) : '—'}
                  state={weatherFresh(weather.view, now)} />{/if}
            {/snippet}
          </HomeCard>
          <HomeCard href={ROUTES.holidays} icon="school" title={m.holidays.title} summary={holidaySummary} vt="home-holidays" arrive={arrive(5)}>
            {#if holidayLine}<p>{holidayLine}</p>{/if}
            {#snippet foot()}
              {#if holidaySettings?.zone && calendar?.at}<SourceLine source={calendar.name} text={fmtAgo(calendar.at, now)} state={calendar.state} />{/if}
            {/snippet}
          </HomeCard>
          <HomeCard href={ROUTES.account} icon="user" title={m.account.title} summary={accountSummary} vt="home-account" arrive={arrive(6)}>
            {#if accountLine}<p>{accountLine}</p>{/if}
          </HomeCard>
        </div>
        <section class="display" class:arrive={arriving} style:--arrive="{stagger(7)}ms" aria-labelledby="display-title">
          <h2 id="display-title" class="grph">{m.home.display}</h2>
          <!-- Every row here is kept on this screen only (localStorage): the wall display's switches join them. -->
          <div class="grp">
            <div class="li setrow">
              <span class="lbl">{m.settings.language}</span>
              <Segmented options={LOCALES.map((l) => ({ value: l, label: LOCALE_NAMES[l], lang: l }))} value={locale.current} label={m.settings.language}
                onchange={setLocale} />
            </div>
            <div class="li"><Toggle checked={detail.on} label={m.detail.label} onchange={(v) => detail.set(v)} /></div>
            <!-- « Écran maison » (TABLET.md): Maison as a wall display on this device only, never forced by the width. -->
            <div class="li col"><Toggle checked={devicePrefs.wallMode} label={m.wall.label} onchange={(v) => devicePrefs.set({ wallMode: v })} /><span
                class="sub">{m.wall.hint}</span></div>
            {#if devicePrefs.wallMode}
              <div class="li col"><Toggle checked={devicePrefs.keepAwake} label={m.wall.keepAwake} onchange={(v) => devicePrefs.set({ keepAwake: v })} /><span
                  class="sub" role="status">{awakeLine}</span></div>
              <div class="li col"><Toggle checked={devicePrefs.wallNight} label={m.wall.night} onchange={(v) => devicePrefs.set({ wallNight: v })} /><span
                  class="sub">{m.wall.nightHint}</span></div>
            {/if}
          </div>
          <p class="note">{m.home.displayNote} {m.detail.hint} {m.home.darkOnly}</p>
        </section>
      </div>
    </div>

    <p class="ver mono">Kelvin {VERSION}</p>
  {/if}
</div>
{/if}

<style>
  .page {
    display: grid;
    gap: 16px;
    max-width: 1100px;
    min-width: 0;
  }
  .page > :global(.sh) {
    margin-bottom: 6px;
  }
  .alerts {
    display: grid;
    gap: 10px;
    min-width: 0;
  }
  .routine {
    margin: 0;
  }
  .cards-wrap {
    container: home-cards / inline-size;
    min-width: 0;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
  }
  .list {
    display: contents;
  }
  .card-sk {
    min-height: 150px;
  }
  .prices {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
    margin: 0;
  }
  .tempo-hours {
    margin: 0;
    font-size: 13px;
    color: var(--mu);
  }
  .price {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .cards :global(.more p) {
    margin: 0;
  }
  /* Affichage is not a link card: a labelled grouped list (the kit's `.grph` + `.grp`), beside Compte on a wide
     screen and under the list on a phone. */
  .display {
    grid-column: span 2;
    min-width: 0;
  }
  .display.arrive {
    animation: kv-rise var(--t-enter) var(--ease-out) var(--arrive, 0ms) backwards;
  }
  @media (prefers-reduced-motion: reduce) {
    .display.arrive {
      animation-name: kv-fade-in;
    }
  }
  .display h2 {
    margin-top: 0;
  }
  .setrow {
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 6px 12px;
  }
  .setrow,
  .display :global(.toggle) {
    font-size: 15px;
  }
  /* A label that takes two lines (320 px) keeps air above and below. */
  .display .li {
    padding: 8px 0;
  }
  .note {
    margin: 6px 16px 0;
  }
  .display .li.col {
    display: grid;
    gap: 2px;
    padding-bottom: 12px;
  }
  .sub {
    color: var(--mu);
    font-size: 13px;
    line-height: 1.4;
  }
  .display-sk {
    grid-column: span 2;
  }
  .ver {
    margin: 12px 0 0;
    font-size: 12px;
    color: var(--mu);
    text-align: center;
  }
  @container home-cards (max-width: 959px) {
    .cards {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .display,
    .display-sk {
      grid-column: auto;
    }
  }
  /* The list form: one grouped list of 64 px rows (iPhone Réglages density), then Affichage on its own. */
  @container home-cards (max-width: 719px) {
    .cards {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }
    .list {
      display: grid;
      padding: 0 16px;
      border-radius: var(--r-group);
      background: var(--sheen) var(--s1);
      box-shadow: var(--card-edge);
      overflow: hidden;
    }
    .list > :global(.hcard:not(:first-child)) {
      border-top: 1px solid var(--line);
    }
    .list > .card-sk {
      min-height: 64px;
      border-radius: 0;
    }
    .display h2 {
      margin-top: 18px;
    }
    .display-sk {
      min-height: 160px;
      margin-top: 24px;
    }
  }
</style>
