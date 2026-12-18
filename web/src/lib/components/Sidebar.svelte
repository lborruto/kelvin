<!-- The desktop sidebar (Tableau spec §2): 220 px on --side. Maison, Programme, Énergie; the « PIÈCES » section
     (one row per room: a heat flame while heating and the reading on the right; offline rooms last, faint, a
     plug, no temperature), a glanceable status whose rows open the room's sheet over the page the user is on
     (`?sheet=<id>`, never a trip to Maison), absent on Maison itself (its tiles are the rooms); then Partir… (the
     Absence sheet; not on Maison, whose own entry it would repeat), Réglages and the Cozytouch SourceLine footer (dashed while reconnecting). The alert dot sits on
     Maison, only for a must-fix alert. -->
<script lang="ts">
  import { page } from '$app/state';
  import { fmtTemp, fmtTempShort, fmtWeekdayTime } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { thumb } from '#lib/motion.js';
  import { ALERT_KEY, NAV_BOTTOM, NAV_ICON, NAV_TOP, sidebarRooms } from '#lib/nav.js';
  import { navAlerts } from '#lib/navAlerts.js';
  import { isActive, ROUTES, roomSheetHref, roomSheetOf } from '#lib/paths.js';
  import { roomName } from '#lib/setup.js';
  import { alerts } from '#lib/stores/alerts.svelte.js';
  import { awaySheet } from '#lib/stores/away.svelte.js';
  import { house } from '#lib/stores/house.svelte.js';
  import CozytouchStatus from './CozytouchStatus.svelte';
  import Icon from './Icon.svelte';
  import Wordmark from './Wordmark.svelte';

  interface Props {
    /** The layout's clock, for the status footer's « il y a 1 min ». */
    now?: number;
  }
  let { now = Date.now() }: Props = $props();
  let dot = $derived(navAlerts(alerts.summary, alerts.list));
  let rooms = $derived(
    house.loaded ? sidebarRooms(house.rooms, (id) => house.roomRadiators(id), (id) => house.roomHeating(id), roomName) : []
  );
  let path = $derived(page.url.pathname);
  /** The room whose sheet is open over the page: its row is current; the page's own link stays current too. */
  let openRoom = $derived(roomSheetOf(page.url));
  /** On Maison the tiles are the rooms: no « Pièces » rows there. */
  let onMaison = $derived(path === ROUTES.rooms);
  let away = $derived(house.away);
  let awayLabel = $derived(away ? (away.ends_at == null ? m.away.shortOpen : m.away.short(fmtWeekdayTime(away.ends_at * 1000))) : m.nav.away);
  const current = (href: string) => isActive(path, href);
</script>

{#snippet link(l: (typeof NAV_TOP)[number])}
  {@const flag = l.key === ALERT_KEY && dot.count > 0}
  <!-- The dot never changes the link's width (absolutely placed); the count is in the name. -->
  <a class="nav" href={l.href} aria-current={current(l.href) ? 'page' : undefined}
    aria-label={flag ? m.nav.alerts(m.nav[l.key], dot.count) : undefined}><span class="ic"><Icon name={NAV_ICON[l.key]} size={20} />{#if flag && dot.bad}<span
          class="dot" aria-hidden="true"></span>{/if}</span>{m.nav[l.key]}</a>
{/snippet}

<!-- One s2 mark sits under the current page's link and slides to the next (`thumb`, no travel on first paint);
     a room row whose sheet is open keeps its own ground. -->
<nav class="sidebar" aria-label={m.nav.label} use:thumb={'.nav[aria-current="page"]'}>
  <div class="brand"><Wordmark /></div>
  {#each NAV_TOP as l (l.href)}{@render link(l)}{/each}
  {#if !onMaison}<div class="rooms" role="group" aria-labelledby="side-rooms">
    {#if rooms.length}
      <h2 class="head" id="side-rooms">{m.nav.roomsHead}</h2>
      <ul>
        {#each rooms as r (r.id)}
          <li>
            <!-- A link (the URL is the sheet's state): the page under it keeps its scroll and its focus. -->
            <a class="nav room" class:off={r.offline} href={roomSheetHref(page.url, r.id)} data-sveltekit-noscroll data-sveltekit-keepfocus
              aria-current={openRoom === r.id ? 'true' : undefined}
              aria-label={m.nav.roomRow(r.name, r.reading == null ? null : fmtTemp(r.reading), r.heating, r.offline)}>
              <span class="ic" class:heat={r.heating}><Icon name={r.offline ? 'plug-off' : r.heating ? 'flame' : 'grid'} size={18} /></span>
              <span class="nm">{r.name}</span>
              {#if !r.offline && r.reading != null}<span class="t num" aria-hidden="true">{fmtTempShort(r.reading)}</span>{/if}
            </a>
          </li>
        {/each}
      </ul>
    {:else}
      <span class="visually-hidden" id="side-rooms">{m.nav.roomsLabel}</span>
    {/if}
  </div>{/if}
  <div class="foot">
    <!-- Not on Maison: its header (« Partir… ») or its « En ce moment » card is the one absence entry there. -->
    {#if !onMaison}<button type="button" class="nav" class:cool={!!away} onclick={(e) => awaySheet.show(e.currentTarget)}><span class="ic"><Icon
          name="away" size={20} /></span><span class="nm">{awayLabel}</span></button>{/if}
    {#each NAV_BOTTOM as l (l.href)}{@render link(l)}{/each}
    <div class="status"><CozytouchStatus {now} /></div>
  </div>
</nav>

<style>
  .sidebar {
    position: sticky;
    top: 0;
    height: 100dvh;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 20px 12px 16px;
    border-right: 1px solid var(--line);
    background: var(--side);
    /* Chrome, not content: a long press or a drag-select never highlights the nav. */
    -webkit-user-select: none;
    user-select: none;
  }
  .brand {
    display: flex;
    align-items: center;
    min-height: 44px;
    margin: -8px 10px 14px;
  }
  .nav {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 40px;
    padding: 0 12px;
    border: 0;
    border-radius: var(--r-seg);
    background: transparent;
    color: var(--mu);
    font: inherit;
    font-weight: 500;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
    transition:
      background-color var(--t-state) ease,
      color var(--t-state) ease;
  }
  /* 40 px painted rows, 44 px hit areas that never overlap (2 px gap + 2 px each way). */
  .nav::before {
    content: '';
    position: absolute;
    inset: -2px 0;
  }
  @media (hover: hover) {
    .nav:not([aria-current]):hover {
      background: color-mix(in srgb, var(--s2) 50%, transparent);
      color: var(--tx);
    }
  }
  .nav[aria-current] {
    background: var(--s2);
    color: var(--tx);
  }
  .nav:active:not([aria-current]) {
    background: color-mix(in srgb, var(--s2) 75%, transparent);
    color: var(--tx);
  }
  /* The sliding mark of the current page. Until it is placed, the link paints its own ground (above). */
  .sidebar::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    width: var(--th-w, 0);
    height: var(--th-h, 0);
    border-radius: var(--r-seg);
    background: var(--s2);
    transform: translate(var(--th-x, 0), var(--th-y, 0));
    opacity: 0;
    pointer-events: none;
  }
  .sidebar:global([data-thumb='set'])::before,
  .sidebar:global([data-thumb='live'])::before {
    opacity: 1;
  }
  .sidebar:global([data-thumb='live'])::before {
    transition: transform var(--t-move) var(--ease-out);
  }
  .sidebar:global([data-thumb='set']) .nav[aria-current='page'],
  .sidebar:global([data-thumb='live']) .nav[aria-current='page'] {
    background: transparent;
  }
  @media (prefers-reduced-motion: reduce) {
    .sidebar:global([data-thumb='live'])::before {
      transition: none;
    }
  }
  .ic {
    position: relative;
    display: grid;
    flex: none;
  }
  .ic.heat {
    color: var(--heat);
  }
  .dot {
    position: absolute;
    top: -2px;
    right: -3px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--bad);
    box-shadow: 0 0 0 2px var(--side);
  }
  .rooms {
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: none;
  }
  .head {
    margin: 18px 12px 6px;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--fa);
  }
  ul {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 2px 0;
    list-style: none;
  }
  .nm {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .t {
    margin-left: auto;
    color: var(--fa);
    font-size: 14px;
  }
  .room.off {
    color: var(--fa);
  }
  /* Faint reads under 4.5:1 on s2: the current row's reading is muted. */
  .nav[aria-current] .t,
  .room.off[aria-current] {
    color: var(--mu);
  }
  .foot {
    display: grid;
    gap: 2px;
    margin-top: auto;
    padding-top: 12px;
  }
  .nav.cool,
  .nav.cool .ic {
    color: var(--cool);
  }
  /* The status footer: under a hairline, the app's one always-visible freshness signal. */
  .status {
    margin: 10px 4px 0;
    padding: 10px 8px 0;
    border-top: 1px solid var(--line);
  }

  /* 1024–1279 px: a rail (Material: a permanent drawer only from the large window class), so the page keeps
     140 px more. Same DOM, same order and names: each item stacks its glyph over an 11 px label, a room row
     shows its glyph and reading over its name, the status footer wraps under its ring. The sliding mark
     measures whatever box is current, so it follows. */
  @media (min-width: 1024px) and (max-width: 1279px) {
    .sidebar {
      padding: 16px 8px 12px;
    }
    .brand {
      justify-content: center;
      margin: -4px 0 10px;
    }
    .brand :global(.wordmark > span) {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .nav {
      flex-direction: column;
      justify-content: center;
      gap: 3px;
      min-height: 54px;
      padding: 6px 2px;
      font-size: 11px;
      line-height: 1.2;
      text-align: center;
    }
    .nav .nm {
      max-width: 100%;
    }
    .head {
      margin: 14px 0 4px;
      font-size: 10px;
      text-align: center;
    }
    .room {
      display: grid;
      grid-template-areas: 'ic t' 'nm nm';
      grid-template-columns: auto auto;
      justify-content: center;
      align-items: center;
      column-gap: 3px;
      row-gap: 2px;
      min-height: 50px;
    }
    .room .ic {
      grid-area: ic;
    }
    .room .ic :global(svg) {
      width: 14px;
      height: 14px;
    }
    .room .t {
      grid-area: t;
      margin: 0;
      color: var(--tx);
      font-size: 12.5px;
      font-weight: 600;
    }
    .room .nm {
      grid-area: nm;
      font-size: 10.5px;
    }
    .room:not([aria-current]) .nm {
      color: var(--mu);
    }
    .room.off .nm {
      color: var(--fa);
    }
    .status {
      margin: 8px 0 0;
      padding: 8px 0 0;
    }
    .status :global(.source-line) {
      flex-direction: column;
      gap: 4px;
      font-size: 10.5px;
      text-align: center;
    }
    .status :global(.words) {
      white-space: normal;
    }
  }
</style>
