<!-- What runs now (Tableau §4, « En ce moment » moved from Réglages to Maison): an absence — « Absence · 12,0 °C
     jusqu’à dim. 18:00 » (open-ended: « Absence · 12,0 °C · jusqu’à votre retour »), which rooms (offline ones named), « Terminer » — and each chauffe temporaire — its rooms,
     temperature and end, « Arrêter ». « Absence » is cool; a running boost's glyph is heat. A boost whose
     radiators are all offline cannot be stopped (nothing would answer): its button pauses, like the room's.
     Each runs in its own card (2026-12 round 2): a running absence is a cool-tinted card with a cool edge, the one
     place on Maison that says « the house is away » before anything else, and its one entry while it runs:
     « Prolonger… » (the Absence sheet) and « Terminer l’absence » one tap away. -->
<script lang="ts">
  import type { Override } from '#lib/api/types.js';
  import { run } from '#lib/actions.js';
  import { api } from '#lib/api/client.js';
  import { fmtTemp, fmtTime, fmtWeekdayTime, parisTodayIso } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { roomName } from '#lib/setup.js';
  import { awaySheet } from '#lib/stores/away.svelte.js';
  import { house } from '#lib/stores/house.svelte.js';
  import Icon from '../Icon.svelte';
  import { collapse } from './collapse.js';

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
    <!-- A card opens its row as it arrives and fades before closing it (`collapse`): the rooms below follow. -->
    <li class="nslot" in:collapse={{ gap: 10 }} out:collapse={{ gap: 10 }}><div class="card {o.kind}">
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
      <div class="acts">
        <!-- An absence: Maison's one entry while it runs (FRONTEND §1.3): « Prolonger… » opens its sheet, the return is
             the explicit « Terminer l’absence ». -->
        {#if o.kind === 'away'}<button type="button" class="btn btn-sm ghost" aria-disabled={o.restoring}
            onclick={(e) => !o.restoring && awaySheet.show(e.currentTarget as HTMLElement)}>{m.maison.awayExtend}</button>{/if}
        <button type="button" class="btn btn-sm" aria-label={o.kind === 'away' ? undefined : m.maison.boostStopLabel(roomsOf(o.radiator_ids))}
          aria-disabled={paused(o)} onclick={() => !paused(o) && run(() => api.cancelOverride(o.id))}>{o.kind === 'away' ? m.maison.awayEnd : m.maison.boostStop}</button>
      </div>
    </div></li>
  {/each}
</ul>

<style>
  .w {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  /* One slot per card, 10 px apart as its own margin (`collapse` gives it back as the card closes). */
  /* One column that may shrink: a nowrap child (the alerts' peek) never widens the page. */
  .nslot {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 1fr;
  }
  .nslot:has(+ .nslot) {
    margin-bottom: 10px;
  }
  /* A narrow phone: the words keep a readable measure and the button takes the next line, at its end. */
  .card {
    min-height: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 12px;
    padding: 12px 16px;
    border-radius: var(--r-widget);
    background: var(--sheen) var(--s1);
    box-shadow: var(--card-edge);
  }
  .card.away {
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
  /* A boost: the lit flame on a graphite disc, as on a heating room's card. */
  .pm.boost {
    background: var(--s2);
    color: var(--heat);
  }
  .pm.boost > :global(svg) {
    fill: currentColor;
  }
  .tx {
    display: grid;
    flex: 1 1 170px;
    min-width: 0;
  }
  .acts {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    gap: 8px;
    margin-left: auto;
  }
  .ghost {
    background: none;
    box-shadow: inset 0 0 0 1px var(--line);
  }
  /* On the absence's blue, graphite reads as brown: its buttons are a lighter step of the card itself. */
  .away .btn {
    background: color-mix(in srgb, var(--cool) 18%, var(--s2));
  }
  .away .ghost {
    background: none;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--cool) 32%, transparent);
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
