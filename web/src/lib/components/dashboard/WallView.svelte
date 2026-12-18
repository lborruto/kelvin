<!-- « Écran maison » (TABLET.md §2): Maison as a room-first wall display, on the devices where the owner turned it on
     (Réglages › Cet appareil; never chosen from the viewport). The header (Maison, the time, whether what is shown is
     current, the outside temperature, « Partir… » and « Actions maison »), the one-line alert summary, then the rooms
     in a stable grid: this device's order (`wallRoomOrder`, seeded from the house's), an unreachable room keeping its
     place, the same box at every width and orientation (two columns, one on a narrow split screen, three in
     landscape for more than four rooms when each keeps 280 px). Under them a running absence (with « Terminer
     l’absence »), then Programme · Énergie · « Quitter l’écran maison ». No spending, tariff, history, account or
     place details here: one deliberate tap away (TABLET §3 privacy). Calm at rest: nothing loops; the clock and the
     words change in place. Trust: until the stream is live again (after a sleep, a lost connection) the header says
     the last reading's time and the −/+ wait (`house.live`). The quiet night dims the screen; a first touch there
     only wakes it. -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fade } from 'svelte/transition';
  import type { Room } from '#lib/api/types.js';
  import { roomControls } from '#lib/capabilities.js';
  import { climate, type RoomFacts } from '#lib/dashboard.js';
  import { fmtTime } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { dur, T } from '#lib/motion.js';
  import { ROUTES } from '#lib/paths.js';
  import { roomReading, roomStatus } from '#lib/status.js';
  import { alerts } from '#lib/stores/alerts.svelte.js';
  import { auth } from '#lib/stores/auth.svelte.js';
  import { devicePrefs } from '#lib/stores/devicePrefs.svelte.js';
  import { house } from '#lib/stores/house.svelte.js';
  import { weather } from '#lib/stores/weather.svelte.js';
  import { wakeLock } from '#lib/wakeLock.svelte.js';
  import { isNight, wallFresh, wallOrder } from '#lib/wall.js';
  import { chipValue } from '#lib/weather.js';
  import HouseActions from '../HouseActions.svelte';
  import Icon from '../Icon.svelte';
  import Notice from '../Notice.svelte';
  import Skeleton from '../Skeleton.svelte';
  import AlertSummary from './AlertSummary.svelte';
  import MaisonRoom from './MaisonRoom.svelte';
  import NowWidget from './NowWidget.svelte';

  // One clock for the header's time and the rooms' words: a 15 s step, so the minute shown is never a minute late.
  let now = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (now = Date.now()), 15_000);
    return () => clearInterval(t);
  });
  $effect(() => {
    if (auth.loggedIn !== false && alerts.due && alerts.summary.active > 0) void alerts.load();
  });

  // This device's order: saved once seeded, a new room last; reachability never moves a room.
  let ordered = $derived(wallOrder(house.rooms.map((r) => r.id), devicePrefs.wallRoomOrder));
  $effect(() => {
    const save = ordered.save;
    if (save && house.loaded) untrack(() => devicePrefs.set({ wallRoomOrder: save }));
  });
  let rooms = $derived(ordered.order.map((id) => house.room(id)).filter((r): r is Room => !!r));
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
  let allOff = $derived(house.loaded && climate(facts).allOff);
  let away = $derived(house.overrides.filter((o) => o.kind === 'away'));

  // What the header says about the data on screen (a fresh clock alone never says the radiators are current).
  let fresh = $derived(wallFresh({ connection: house.connection, readingAt: house.readingAt }, now));
  let at = $derived(house.readingAt != null ? fmtTime(house.readingAt) : null);
  let freshText = $derived(
    fresh === 'live'
      ? m.wall.fresh
      : fresh === 'old'
        ? at
          ? m.wall.old(at)
          : m.wall.fresh
        : fresh === 'checking'
          ? at
            ? m.wall.checking(at)
            : m.wall.checkingNone
          : at
            ? m.wall.lost(at)
            : m.wall.lostNone
  );
  let held = $derived(house.loaded && !house.live);
  let outside = $derived(weather.view?.now ? m.wall.outside(chipValue(weather.view)) : null);

  // The quiet night: dimmed once nobody touched the screen for a minute; the first touch only wakes it.
  let night = $derived(devicePrefs.wallNight && isNight(now));
  let touchedAt = $state(Date.now());
  let dim = $derived(night && now - touchedAt >= 60_000);
  let swallow = false;
  function wake(e: Event) {
    const was = dim;
    touchedAt = Date.now();
    now = touchedAt;
    if (e.type === 'pointerdown' && was) swallow = true;
    if (!swallow) return;
    // A touch on the dimmed screen wakes it and does nothing else (never a −/+ or a room opened in the dark).
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'click') swallow = false;
  }

  // « Garder l’écran allumé »: only here, only when chosen, never at night; let go when the view leaves.
  $effect(() => wakeLock.attach());
  $effect(() => {
    wakeLock.set(devicePrefs.keepAwake && !night);
  });
  let awake = $derived(devicePrefs.keepAwake ? (night ? m.wall.nightOn : wakeLock.state === 'off' ? null : m.wall.awake[wakeLock.state]) : night ? m.wall.nightOn : null);

  // The house did not load within 10 s: the skeletons give way to a notice at their place.
  let waited = $state(false);
  $effect(() => {
    if (house.loaded) return;
    waited = false;
    const t = setTimeout(() => (waited = true), 10_000);
    return () => clearTimeout(t);
  });
  let skCount = $derived(Math.max(2, Math.min(6, devicePrefs.wallRoomOrder.length || 4)));
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="wall-view" class:dim onpointerdowncapture={wake} onclickcapture={wake} onkeydowncapture={() => (touchedAt = Date.now())}>
  <header class="whead">
    <h1 class="t-page">{m.nav.rooms}</h1>
    <p class="meta">
      <span class="clock num">{fmtTime(now)}</span>
      <span class="fresh" class:warn={fresh !== 'live'} role="status">{freshText}{#if held}<span class="sep">{' · '}</span>{m.wall.held}{/if}</span>
      {#if outside}<span class="out num">{outside}</span>{/if}
    </p>
    <div class="acts"><HouseActions maison {allOff} /></div>
  </header>

  <div class="sum"><AlertSummary list={alerts.list} count={alerts.summary.active} error={!!alerts.error && alerts.list === null} {now} /></div>

  <section class="rooms" aria-labelledby="wall-rooms">
    <h2 id="wall-rooms" class="visually-hidden">{m.nav.roomsHead}</h2>
    <div class="stage">
      {#if !house.loaded && !waited}
        <div class="grid" class:many={skCount > 4} aria-hidden="true" out:fade={{ duration: dur(T.exit) }}>
          {#each Array.from({ length: skCount }, (_, i) => i) as i (i)}<Skeleton h={300} shape="widget" />{/each}
        </div>
      {:else if !house.loaded}
        <div class="fail" in:fade={{ duration: dur(T.state) }}>
          <Notice title={m.maison.loadFailed} icon="wifi-off">
            <p>{m.maison.loadFailedHint}</p>
            <button type="button" class="btn btn-sm" onclick={() => location.reload()}>{m.common.retry}</button>
          </Notice>
        </div>
      {:else}
        <div class="grid" class:many={rooms.length > 4} in:fade={{ duration: dur(T.state) }}>
          {#each rooms as room (room.id)}<div class="cell"><MaisonRoom {room} {now} layout="wall" /></div>{/each}
        </div>
      {/if}
    </div>
  </section>

  {#if away.length}<div class="away"><NowWidget overrides={away} offline={[]} {now} /></div>{/if}

  <footer class="wfoot">
    <nav class="links" aria-label={m.wall.links}>
      <a class="btn" href={ROUTES.schedule}><Icon name="program" size={18} />{m.nav.schedule}</a>
      <a class="btn" href={ROUTES.energy}><Icon name="chart" size={18} />{m.nav.energy}</a>
    </nav>
    {#if awake}<span class="awake">{awake}</span>{/if}
    <button type="button" class="btn exit" onclick={() => devicePrefs.set({ wallMode: false })}>{m.wall.exit}</button>
  </footer>
  {#if dim}<p class="visually-hidden" role="status">{m.wall.wake}</p>{/if}
</div>

<style>
  .wall-view {
    container: wall / inline-size;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    min-width: 0;
    transition: filter var(--t-focal) var(--ease-out);
  }
  .wall-view.dim {
    filter: brightness(0.35);
  }
  @media (prefers-reduced-motion: reduce) {
    .wall-view {
      transition: none;
    }
  }
  .whead {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'title acts' 'meta acts';
    align-items: center;
    column-gap: 16px;
  }
  .whead h1 {
    grid-area: title;
  }
  .meta {
    grid-area: meta;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 16px;
    margin: 4px 0 0;
    color: var(--mu);
    font-size: 16px;
  }
  .clock {
    color: var(--tx);
    font-size: 22px;
    font-weight: 600;
  }
  .fresh.warn {
    color: var(--tx);
  }
  .acts {
    grid-area: acts;
  }
  /* A narrow split screen: the actions go under the time rather than squeezing the title. */
  @container wall (max-width: 575px) {
    .whead {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'title' 'meta' 'acts';
      row-gap: 10px;
    }
  }
  .stage {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .stage > * {
    grid-area: 1 / 1;
    min-width: 0;
  }
  .stage > :global(:not(:last-child)) {
    pointer-events: none;
  }
  /* The rooms: two columns at every tablet width and orientation (never a swap under the finger), one on a narrow
     split screen, three in landscape for more than four rooms once each keeps 280 px; a long house scrolls. */
  .grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
    align-items: stretch;
  }
  .cell {
    display: grid;
    min-width: 0;
  }
  @container wall (max-width: 575px) {
    .grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (orientation: landscape) {
    @container wall (min-width: 872px) {
      .grid.many {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
    }
  }
  .fail p {
    margin: 0 0 10px;
  }
  .wfoot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    padding-top: 4px;
  }
  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .awake {
    color: var(--mu);
    font-size: 15px;
  }
  .exit {
    margin-left: auto;
  }
</style>
