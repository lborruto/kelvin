<!-- « Partir en absence » (Tableau §4 « Absence », mockups 6, DESIGN « AwaySheet »): one sheet, mounted once in
     the layout and opened where the user is (sidebar « Partir… », Maison, phone, /home#away). A bottom sheet on a
     phone with « Partir » alone under the thumb (× and the grab bar close it), a 460 px dialog on desktop (Sheet, --pop). Three choices: « Demain 18:00 », « Jusqu’à mon
     retour » (no end date: only « Terminer » ends it) and a precise date, the temperature,
     and the preview written out before anything is sent: its scope (« Consigne demandée pour 2 pièces · Chambre 2
     hors ligne », a room with only some radiators reachable, a room that stays off), then the outcome (the end date, or
     none). While an absence runs, the same sheet shows it
     with « Prolonger… » and « Terminer maintenant ». The send goes through the house command path (the
     sidebar's PendingTag shows « Envoi… »); a toast confirms with « Annuler l’absence ». -->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { run, runHouse } from '#lib/actions.js';
  import { api } from '#lib/api/client.js';
  import type { Radiator } from '#lib/api/types.js';
  import { AWAY_TEMP, awayPresets, isOpenEnded, parisLocal, parisLocalMs, type AwayPreset } from '#lib/away.js';
  import { capsOf, isReadOnly } from '#lib/capabilities.js';
  import { fmtDateTime, fmtTemp, fmtTime } from '#lib/format.js';
  import { apiMessage, m } from '#lib/i18n/index.js';
  import { roomName } from '#lib/setup.js';
  import { awaySheet } from '#lib/stores/away.svelte.js';
  import { house } from '#lib/stores/house.svelte.js';
  import { toasts } from '#lib/stores/toasts.svelte.js';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';
  import Skeleton from './Skeleton.svelte';
  import Stepper from './Stepper.svelte';

  interface Props {
    /** The clock (tests inject one): the presets are computed when the sheet opens. */
    clock?: () => number;
  }
  let { clock = Date.now }: Props = $props();
  const uid = $props.id();

  let presets = $state(untrack(() => awayPresets(clock())));
  let preset = $state<AwayPreset>('tomorrow');
  let picked = $state('');
  let temp = $state<number>(AWAY_TEMP.default);
  let extending = $state(false);
  let error = $state<(() => string) | null>(null);
  let sending = $state(false);
  let body = $state<HTMLDivElement>();

  // The sheet opens once the house state is known, so a direct load of /home#away draws the right form once
  // (a running absence is not the « Partir » form first). If the snapshot is slow, it opens after 2.5 s on a
  // skeleton, never on a form that may be the wrong one.
  const WAIT_MS = 2500;
  let waited = $state(false);
  $effect(() => {
    if (!awaySheet.open || house.loaded) {
      waited = false;
      return;
    }
    const t = setTimeout(() => (waited = true), WAIT_MS);
    return () => clearTimeout(t);
  });
  // Known stays known while the sheet is open (a dropped stream keeps the form, « En attente de la connexion »).
  let latched = $state(false);
  $effect(() => {
    if (!awaySheet.open) latched = false;
    else if (house.loaded) latched = true;
  });
  let known = $derived(house.loaded || latched);
  let shown = $derived(awaySheet.open && (known || waited));

  let active = $derived(house.away);
  let form = $derived(!active || extending);

  // Every opening starts from now: the presets, the default, the field's minimum.
  $effect(() => {
    if (!shown) return;
    untrack(() => {
      const now = clock();
      const p = awayPresets(now);
      presets = p;
      preset = p.preset;
      picked = parisLocal(p[p.preset]);
      temp = house.away?.temperature ?? AWAY_TEMP.default;
      extending = false;
      error = null;
    });
    // Initial focus: the selected preset (or, active, the first action).
    void tick().then(() => (body?.closest('dialog') ?? body)?.querySelector<HTMLElement>('[aria-pressed="true"], .first')?.focus());
  });

  // « Jusqu’à mon retour »: no end date (the backend keeps the absence until « Terminer »).
  let openEnded = $derived(preset === 'return');
  let until = $derived(preset === 'tomorrow' ? presets.tomorrow : openEnded ? null : parisLocalMs(picked));

  // An away sets a temperature: it reaches the radiators that take one (backend `_capable(…, boost)`) and are not
  // off (the backend leaves a radiator in Arrêt as it is, `overrides._start`).
  const takes = (r: Radiator) => capsOf(r).boost && !isReadOnly(r);
  const heats = (r: Radiator) => takes(r) && r.mode !== 'off';
  let capable = $derived(house.rooms.filter((r) => house.roomRadiators(r.id).some(takes)));
  let rooms = $derived(capable.filter((r) => house.roomRadiators(r.id).some(heats)));
  let offline = $derived(rooms.filter((r) => house.roomRadiators(r.id).filter(heats).every((x) => x.reachable === false)));
  // The preview says what is asked and of which rooms before anything is sent, never a promise for a room that
  // cannot hear it (audit 2026-12-18 §2.3): « Consigne demandée pour 2 pièces · Chambre 2 hors ligne ·
  // Chambre 1 : 1 radiateur sur 2 hors ligne · Bureau reste à l’arrêt ». The outcome (the temperature, the end date
  // or none, then each room's own setting) is its own sentence.
  let reached = $derived(rooms.filter((r) => !offline.includes(r)));
  let partial = $derived(
    reached
      .map((r) => {
        const hs = house.roomRadiators(r.id).filter(heats);
        return { name: roomName(r), k: hs.filter((x) => x.reachable === false).length, n: hs.length };
      })
      .filter((x) => x.k > 0)
  );
  let stayOff = $derived(capable.filter((r) => !rooms.includes(r)));
  let scope = $derived(rooms.length ? m.away.scope(reached.length) : null);
  let scopeRest = $derived([
    ...partial.map((x) => m.away.scopePartial(x.name, x.k, x.n)),
    ...(stayOff.length ? [m.away.scopeOff(stayOff.map((r) => roomName(r)), stayOff.length)] : [])
  ]);
  let offlineText = $derived(offline.length && rooms.length ? m.away.scopeOffline(offline.map((r) => roomName(r))) : null);
  let consequence = $derived(
    !capable.length
      ? m.away.noRoom
      : !rooms.length
        ? m.away.allOff
        : openEnded
          ? m.away.outcomeOpen(fmtTemp(temp))
          : until === null
            ? null
            : m.away.outcome(fmtTemp(temp), fmtDateTime(until))
  );
  // Another house-wide command on its way (« Tout éteindre », « Tout remettre en programme »): one at a time.
  let houseBusy = $derived(house.houseCommand?.status === 'sending' || house.houseCommand?.status === 'pending');
  let why = $derived(!house.online ? m.away.waiting : houseBusy ? m.away.busy : null);
  let blocked = $derived(sending || !!why || !rooms.length);

  function choose(p: AwayPreset) {
    preset = p;
    error = null;
    if (p === 'pick') void tick().then(() => body?.querySelector<HTMLInputElement>('input[type="datetime-local"]')?.focus());
  }

  async function go() {
    if (blocked) return;
    if (!openEnded && (until === null || until <= clock())) {
      error = () => apiMessage('end_in_past');
      return;
    }
    error = null;
    sending = true;
    const end = openEnded ? null : until;
    const toastsBefore = toasts.items.length;
    try {
      const p = await runHouse(() => api.houseAway(end === null ? null : parisLocal(end), temp));
      if (!p) {
        // An error is already a toast; no toast means another house command was still on its way.
        if (toasts.items.length === toastsBefore) error = () => m.away.busy;
        return; // the sheet stays open with the choice
      }
      awaySheet.close();
      undoWanted = false;
      toasts.push(() => (end === null ? m.away.startedOpen : m.away.started(fmtDateTime(end))), 'info', undefined, { label: () => m.away.undo, run: undo });
    } finally {
      sending = false;
    }
  }

  // « Annuler l’absence » works at once: the override may not be known yet (it comes with the stream), so the
  // wish is kept and carried out as soon as it arrives (within a minute).
  let undoWanted = $state(false);
  let undoTimer: ReturnType<typeof setTimeout> | undefined;
  function undo() {
    undoWanted = true;
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => (undoWanted = false), 60_000);
  }
  $effect(() => {
    const o = house.away;
    if (!undoWanted || !o) return;
    undoWanted = false;
    clearTimeout(undoTimer);
    void run(() => api.cancelOverride(o.id));
  });

  function endNow() {
    const o = house.away;
    if (!o || !house.online) return;
    awaySheet.close();
    void run(() => api.cancelOverride(o.id));
  }
</script>

<Sheet title={known && active && !extending ? m.away.activeTitle : m.away.title} open={shown} trigger={awaySheet.trigger} width={460}
  onclose={() => awaySheet.close()}>
  <div class="away" bind:this={body}>
    {#if !known}
      <Skeleton h={400} shape="block" />
    {:else if !form && active}
      <p class="state"><span class="glyph" aria-hidden="true"><Icon name="away" size={18} /></span><span
          >{active.ends_at == null
            ? m.away.activeOpen(fmtTemp(active.temperature))
            : m.away.active(fmtDateTime(active.ends_at * 1000), fmtTemp(active.temperature))}</span></p>
      <p class="lead">{active.restoring ? m.home.restoring : isOpenEnded(active) ? m.away.activeLeadOpen : m.away.activeLead}</p>
    {:else}
      <p class="lead">{m.away.lead}</p>
      <fieldset>
        <legend>{m.away.until} {m.away.parisTime}</legend>
        <div class="chips">
          <button type="button" class="dchip hit" aria-pressed={preset === 'tomorrow'} onclick={() => choose('tomorrow')}>{m.away.tomorrow(fmtTime(presets.tomorrow))}</button>
          <button type="button" class="dchip hit" aria-pressed={preset === 'return'} onclick={() => choose('return')}>{m.away.untilReturn}</button>
          <button type="button" class="dchip hit" aria-pressed={preset === 'pick'} onclick={() => choose('pick')}>{m.away.pick}</button>
        </div>
        {#if preset === 'pick'}
          <label class="field"><span>{m.away.pickField}</span><input class="when" type="datetime-local" min={presets.min} bind:value={picked}
              oninput={() => (error = null)} /></label>
        {/if}
      </fieldset>
      <div class="temp">
        <p class="cap">{m.away.temperature}</p>
        <Stepper label={m.away.tempLabel} caption={m.away.during} block value={temp} min={AWAY_TEMP.min} max={AWAY_TEMP.max} debounceMs={0}
          announce={false} onchange={(v) => (temp = v)} />
        <p class="note">{m.away.frost}</p>
      </div>
      <div class="consequence" aria-live="polite">
        {#if scope}<p class="scope">{scope}{#if offlineText}<span class="off">{' · '}<Icon name="plug-off" size={14} />{offlineText}</span>{/if}{#each scopeRest as x (x)}<span
              >{' · '}{x}</span>{/each}</p>{/if}
        {#if consequence}<p>{consequence}</p>{/if}
      </div>
      {#if error}<p class="error" role="alert">{error()}</p>{/if}
    {/if}
  </div>
  {#snippet footer()}
    <div class="stack">
      {#if !known}
        <Skeleton h={52} shape="pill" />
      {:else if !form && active}
        <button type="button" class="btn btn-lg first" onclick={() => (extending = true)}>{m.away.extend}</button>
        <button type="button" class="btn btn-ghost btn-lg" aria-disabled={!house.online} onclick={endNow}>{m.away.endNow}</button>
      {:else}
        <button type="button" class="btn btn-primary btn-lg" aria-disabled={blocked}
          aria-describedby={why ? `${uid}-why` : undefined} onclick={go}><Icon name="away" size={18} />{extending ? m.away.extendGo : m.away.go}</button>
        {#if why}<p class="why" id="{uid}-why">{why}</p>{/if}
        <!-- « Annuler » only steps back out of « Prolonger »; closing is the × (and the grab bar on a phone), so a
             phone keeps one button and the frost note and the consequence above the fold from 320 px. -->
        {#if extending}
          <button type="button" class="btn btn-lg" onclick={() => (extending ? (extending = false) : awaySheet.close())}>{m.common.cancel}</button>
        {/if}
      {/if}
    </div>
  {/snippet}
</Sheet>

<style>
  .away {
    display: grid;
    gap: 16px;
    margin-top: -4px;
    padding-top: 4px;
  }
  p {
    margin: 0;
  }
  .lead {
    color: var(--mu);
    font-size: 13.5px;
  }
  .state {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    font-size: 15px;
    font-weight: 600;
  }
  .glyph {
    display: inline-flex;
    color: var(--cool);
  }
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
    min-width: 0;
  }
  legend,
  .cap {
    padding: 0;
    font-size: 13px;
    color: var(--fa);
  }
  legend {
    margin-bottom: 8px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  /* The day chips (spec « dchip »): 40 px, radius 12, s2; the chosen one is ink. */
  .dchip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 1 1 auto;
    min-height: 40px;
    padding: 0 12px;
    border: 0;
    border-radius: var(--r-input);
    background: var(--s2);
    color: var(--tx);
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color var(--t-state) ease,
      color var(--t-state) ease;
    --hit-y: -2px;
  }
  @media (hover: hover) {
    .dchip:not([aria-pressed='true']):hover {
      background: var(--s3);
    }
  }
  .dchip[aria-pressed='true'] {
    background: var(--tx);
    color: var(--bg);
  }
  .field {
    display: grid;
    justify-items: start;
    gap: 6px;
    font-size: 13px;
    color: var(--mu);
  }
  /* « 18/10/2026 18:00 » and its picker glyph, never stretched. */
  .when {
    width: min(100%, 14.5rem);
  }
  .temp {
    display: grid;
    gap: 8px;
  }
  .temp .note {
    margin-top: -2px;
  }
  .consequence {
    display: grid;
    gap: 8px;
    padding: 12px 16px;
    border-radius: var(--r-group);
    /* A group one step up from the sheet (--sheet and --s1 are nearly equal on a phone). */
    background: color-mix(in srgb, var(--s2) 70%, transparent);
    font-size: 14.5px;
  }
  .consequence:empty {
    display: none;
  }
  /* The scope: what is asked and of which rooms; the outcome follows as its own sentence. */
  .scope {
    color: var(--mu);
    font-size: 13.5px;
  }
  .off :global(svg) {
    display: inline-block;
    margin: 0 4px 0 0;
    vertical-align: -2px;
  }
  .error {
    color: var(--bad);
    font-size: 13.5px;
  }
  .stack {
    display: grid;
    gap: 8px;
  }
  .stack .btn {
    width: 100%;
  }
  .why {
    font-size: var(--fs-note);
    color: var(--mu);
    text-align: center;
  }
</style>
