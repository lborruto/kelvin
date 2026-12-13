<!-- What runs now (Tableau §4, « En ce moment » moved from Réglages to Maison): an absence — « Absence · 12,0 °C
     jusqu’à dim. 18:00 » (open-ended: « Absence · 12,0 °C · jusqu’à votre retour »), which rooms (offline ones named), « Terminer » — and each chauffe temporaire — its rooms,
     temperature and end, « Arrêter ». « Absence » is cool; a running boost's glyph is heat. A boost whose
     radiators are all offline cannot be stopped (nothing would answer): its button pauses, like the room's.
     Each runs in its own card (2026-12 round 2): a running absence is a cool-tinted card with a cool edge, the one
     place on Maison that says « the house is away » before anything else, « Terminer » one tap away. -->
<script lang="ts">
  import type { Override } from '#lib/api/types.js';
  import { run } from '#lib/actions.js';
  import { api } from '#lib/api/client.js';
  import { fmtTemp, fmtTime, fmtWeekdayTime, parisTodayIso } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { roomName } from '#lib/setup.js';
  import { house } from '#lib/stores/house.svelte.js';
  import { dur, rise, T } from '#lib/motion.js';
  import { fade } from 'svelte/transition';
  import Icon from '../Icon.svelte';

  interface Props {
    overrides: Override[];
    offline: string[];
    now: number;
  }
  let { overrides, offline, now }: Props = $props();
  const end = (o: Override) => {
    const at = (o.ends_at ?? 0) * 1000;
    return parisTodayIso(at) === parisTodayIso(now) ? fmtTime(at) : fmtWeekdayTime(at);
  };
  const roomsOf = (ids: string[]) =>
    house.rooms.filter((r) => r.radiator_ids.some((i) => ids.includes(i))).map((r) => roomName(r)).join(', ') || m.maison.wholeHome;
  const paused = (o: Override) =>
    !house.online || o.restoring || (o.kind === 'boost' && o.radiator_ids.length > 0 && o.radiator_ids.every((id) => house.radiators[id]?.reachable === false));
</script>

<ul class="w">
  {#each overrides as o (o.id)}
    <li class={o.kind} in:rise|global out:fade|global={{ duration: dur(T.exit) }}>
      <span class="pm {o.kind}" aria-hidden="true"><Icon name={o.kind === 'away' ? 'away' : 'flame'} size={18} /></span>
      <div class="tx">
        {#if o.kind === 'away'}
          <b><span class="cool">{m.maison.away}</span> · {o.ends_at == null
              ? m.maison.awayLineOpen(fmtTemp(o.temperature))
              : m.maison.awayLine(fmtTemp(o.temperature), end(o))}</b>
          <span>{o.restoring ? m.maison.awayRestoring : offline.length ? m.maison.awayEveryBut(offline) : m.maison.awayEvery}</span>
        {:else}
          <b><span class="heat">{m.boost.title}</span> · {m.maison.boostLine(roomsOf(o.radiator_ids), fmtTemp(o.temperature), end(o))}</b>
          <span>{o.restoring ? m.maison.awayRestoring : m.maison.boostThen}</span>
        {/if}
      </div>
      <button type="button" class="btn btn-sm" aria-label={o.kind === 'away' ? m.maison.awayEndLabel : m.maison.boostStopLabel(roomsOf(o.radiator_ids))}
        aria-disabled={paused(o)} onclick={() => !paused(o) && run(() => api.cancelOverride(o.id))}>{o.kind === 'away' ? m.maison.awayEnd : m.maison.boostStop}</button>
    </li>
  {/each}
</ul>

<style>
  .w {
    display: grid;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  /* A narrow phone: the words keep a readable measure and the button takes the next line, at its end. */
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 12px;
    padding: 12px 16px;
    border-radius: var(--r-widget);
    background: var(--s1);
  }
  li.away {
    background: color-mix(in srgb, var(--cool) 9%, var(--s1));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--cool) 32%, transparent);
  }
  .pm {
    display: grid;
    place-items: center;
    flex: none;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--cool) 18%, var(--s2));
    color: var(--cool);
  }
  .pm.boost {
    background: var(--heat);
    color: var(--heat-ink);
  }
  .tx {
    display: grid;
    flex: 1 1 170px;
    min-width: 0;
  }
  li > .btn {
    flex: none;
    margin-left: auto;
  }
  b {
    font-weight: 600;
  }
  .cool {
    color: var(--cool);
  }
  .heat {
    color: var(--heat);
  }
  .tx > span {
    color: var(--mu);
    font-size: 13px;
  }
</style>
