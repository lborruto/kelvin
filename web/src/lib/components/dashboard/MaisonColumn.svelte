<!-- A room's desktop column on Maison (Tableau §4 « Grid »): the room widget (its name, reading, state, −/+ and
     today's sparkline), then what the widget does not already say: « Chauffe temporaire » (launch, or its end in heat
     while it runs) and, for a room of several radiators, « Radiateurs » (each one's reading, a heat disc while one
     heats). One row each, words in full. Not drawn (2026-12, round 2): the room's name as a column head (the widget
     names it), « Programme → Éco 23:00 » (the widget's state line and « Programme d’aujourd’hui » say it) and
     « Fenêtre · Fermée » (an open window is the room's state; a closed one is no news). A tile a room cannot use is
     absent, never greyed (capability gating). The column is a three-row subgrid of Tableau's room grid, so the two
     rooms of a row share their rows: both widgets (names, readings, −/+) and both « Chauffe temporaire » tiles sit
     level, every tile at its natural height, any surplus outside the tiles (FRONTEND §1.3). -->
<script lang="ts">
  import type { Room } from '#lib/api/types.js';
  import { boostEndMs } from '#lib/away.js';
  import { roomControls } from '#lib/capabilities.js';
  import { fmtTime, fmtWeekdayTime, parisTodayIso } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { radiatorsText } from '#lib/dashboard.js';
  import { ROUTES, roomSheetHref } from '#lib/paths.js';
  import { roomName } from '#lib/setup.js';
  import { roomStatus } from '#lib/status.js';
  import type { StripPoint } from '#lib/stores/history.svelte.js';
  import { house } from '#lib/stores/house.svelte.js';
  import IconTile from '../IconTile.svelte';
  import MaisonRoom from './MaisonRoom.svelte';

  interface Props {
    room: Room;
    now: number;
    points: StripPoint[];
    start: number;
    end: number;
  }
  let { room, now, points, start, end }: Props = $props();

  let rads = $derived(house.roomRadiators(room.id));
  let rc = $derived(roomControls(rads));
  let override = $derived(house.overrideFor(room.id));
  let status = $derived(roomStatus(room, rads, override, house.roomExpected(room.id), now));
  let name = $derived(roomName(room));
  let href = $derived(ROUTES.room(room.id));
  let boosting = $derived(override?.kind === 'boost' && !override.restoring);
  let boostEnd = $derived(
    override?.kind === 'boost'
      ? parisTodayIso(boostEndMs(override)) === parisTodayIso(now)
        ? fmtTime(boostEndMs(override))
        : fmtWeekdayTime(boostEndMs(override))
      : ''
  );
  let boostSub = $derived(boosting ? m.maison.boostUntil(boostEnd) : m.maison.boostLaunch);
  let heatingRads = $derived(rads.some((r) => r.reachable !== false && (r.working_rate ?? 0) > 0) && status.kind !== 'off');
  let radsSub = $derived(radiatorsText(rads, name, status.kind === 'off'));
</script>

<section class="col" aria-label={name}>
  <MaisonRoom {room} {now} layout="widget" {points} {start} {end} />
  {#if rc.controllable > 0 && rc.boost > 0}
    <div class="keep" data-sveltekit-noscroll data-sveltekit-keepfocus><IconTile icon="bolt" tone={boosting ? 'heat' : null} title={m.boost.title}
      sub={boostSub} href={boosting ? href : roomSheetHref(ROUTES.rooms, room.id, { boost: true })}
      ariaLabel={`${m.boost.title} · ${boostSub} · ${name}`} inert={!house.online} /></div>
  {/if}
  {#if rads.length > 1}
    <IconTile icon="rad" tone={heatingRads ? 'heat' : null} title={m.maison.radiators} sub={radsSub} {href}
      ariaLabel={`${m.maison.radiators} · ${radsSub} · ${name}`} />
  {/if}
</section>

<style>
  .col {
    display: grid;
    grid-row: span 3;
    grid-template-rows: subgrid;
    row-gap: 10px;
    align-content: start;
    align-items: start;
    min-width: 0;
  }
  /* The room widget fills its row (the taller of the pair), so both columns' tiles start level. */
  .col > :global(:first-child) {
    align-self: stretch;
  }
  .keep {
    display: contents;
  }
</style>
