<!-- One room on the Maison tableau (Tableau §4): the kit RoomTile fed from the house. `card` is the room on phone and
     desktop alike; given today's `points` (desktop) it also draws the MiniSpark. The card opens the room sheet; the
     −/+ changes Manuel's setpoint, or Confort in Programme (`primarySetpoint`), and sends once the owner stops
     (Stepper, `#lib/send.js`); during an Éco period the state line says the new Confort and when it applies (« Éco ·
     Confort à 21,0° dès 06:15 »). Beside the −/+, « Chauffer… » opens the room sheet on its chauffe temporaire form;
     it is absent where a room cannot take one, and while an override runs (the « En ce moment » card holds its end and
     « Arrêter »). The reading is named « dans la pièce », the −/+ value by its caption (« Confort »).
     While the owner edits, the state line becomes the command's cue, one stage at a time and in place: « Envoi dans un
     instant », « En attente du radiateur », « Consigne confirmée »; what needs a control (a failure, « 1 radiateur sur
     2 a répondu », offline) is the PendingTag under the −/+. No toast or announcement per tap: the house store
     announces each stage once. No stepper when a command cannot work (Arrêt, window, absence, offline, read-only): a
     note says why instead. `wall` (« Écran maison »): the RoomTile wall box, the 54 px −/+ (`xl`), the Éco line under
     it, no « Chauffer… », and −/+ paused until the stream is live again (`house.live`): after a sleep the screen never
     sends from a snapshot it has not verified (TABLET §4). -->
<script lang="ts">
  import type { Room } from '#lib/api/types.js';
  import { retry, run } from '#lib/actions.js';
  import { roomControls } from '#lib/capabilities.js';
  import { fmtTemp, fmtTempShort, fmtTime, fmtWeekdayTime } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { tileLine } from '#lib/dashboard.js';
  import { ROUTES, roomSheetHref } from '#lib/paths.js';
  import { comfortBands } from '#lib/program.js';
  import { commandStage, type DraftPhase } from '#lib/send.js';
  import { nextComfortAt, primaryLabel, primarySetpoint, sendPrimary } from '#lib/setpoint.js';
  import { roomName } from '#lib/setup.js';
  import { roomReading, roomStatus, sharedProgram } from '#lib/status.js';
  import type { StripPoint } from '#lib/stores/history.svelte.js';
  import { house } from '#lib/stores/house.svelte.js';
  import Icon from '../Icon.svelte';
  import MiniSpark from '../MiniSpark.svelte';
  import PendingTag from '../PendingTag.svelte';
  import RoomTile from '../RoomTile.svelte';
  import Stepper from '../Stepper.svelte';

  interface Props {
    room: Room;
    now: number;
    layout?: 'card' | 'wall';
    /** Today's readings: the MiniSpark is drawn when they are given (desktop). */
    points?: StripPoint[] | null;
    start?: number;
    end?: number;
    class?: string;
  }
  let { room, now, layout = 'card', points = null, start = 0, end = 0, class: cls = '' }: Props = $props();

  let rads = $derived(house.roomRadiators(room.id));
  let expected = $derived(house.roomExpected(room.id));
  let override = $derived(house.overrideFor(room.id));
  let status = $derived(roomStatus(room, rads, override, expected, now));
  let name = $derived(roomName(room));
  let reading = $derived(roomReading(room, rads));
  let rc = $derived(roomControls(rads));
  let readonly = $derived(rc.controllable === 0);
  let offline = $derived(status.kind === 'offline');
  let heating = $derived(!offline && status.kind !== 'off' && status.kind !== 'window' && house.roomHeating(room.id));
  let program = $derived(sharedProgram(rads) ?? rads[0]?.program ?? null);
  let pending = $derived(house.pendingFor(room.radiator_ids));
  let inFlight = $derived(pending?.status === 'sending' || pending?.status === 'pending');
  let p = $derived(readonly ? null : primarySetpoint(status, rads, override, expected, inFlight));
  // Programme in an Éco period: −/+ sets Confort, which applies at the next comfort slot.
  let waitAt = $derived(p?.waiting ? nextComfortAt(program, now) : null);
  let wall = $derived(layout === 'wall');
  let base = $derived(tileLine(status, heating, override, program, now));
  // A wall display writes only against what the open stream says now (never a snapshot from before a sleep).
  let paused = $derived(wall ? !house.live : !house.online);
  // The −/+ value on screen (sent or not) and its draft's phase, read out of the Stepper.
  let shownValue = $state<number | null>(null);
  let draftPhase = $state<DraftPhase>(null);
  let comfortFrom = $derived(
    m.room.comfortFrom((wall ? fmtTemp : fmtTempShort)(shownValue ?? p?.value ?? null), waitAt == null ? null : fmtTime(waitAt))
  );
  // The command's stage for this room: the cues without a control take the state line's place.
  let stage = $derived(p ? commandStage(pending, room.radiator_ids, draftPhase) : null);
  let cue = $derived(
    stage?.stage === 'unsent'
      ? m.pending.unsent
      : stage?.stage === 'waiting'
        ? m.pending.awaitRadiator(stage.total || room.radiator_ids.length)
        : stage?.stage === 'confirmed'
          ? pending?.label_code === 'setpoint'
            ? m.pending.setpointConfirmed
            : m.pending.confirmed
          : null
  );
  // A card during Éco says it in its state line, under the name: « Éco · Confort à 21,0° dès 06:15 » (« En chauffe ·
  // … »), the value the −/+ below sets and when it takes effect, instead of one more line.
  let said = $derived(
    !wall && p?.waiting
      ? { lead: heating ? m.room.heatingNow : m.level.eco, tone: heating ? ('warm' as const) : ('tx' as const), rest: comfortFrom }
      : base
  );
  let variant = $derived<'normal' | 'off' | 'absence' | 'readonly' | 'offline'>(
    offline ? 'offline' : readonly ? 'readonly' : status.kind === 'off' ? 'off' : status.kind === 'away' ? 'absence' : 'normal'
  );
  let note = $derived(
    wall && variant === 'offline'
      ? m.wall.offlineNote
      : variant === 'off'
      ? m.maison.offNote
      : variant === 'absence' && override?.kind === 'away'
        ? override.ends_at == null
          ? m.maison.awayUntilReturn
          : m.maison.awayUntil(fmtWeekdayTime(override.ends_at * 1000))
        : undefined
  );
  // A silent radiator in a room that still answers matters more than what comes next: it takes the line's second half
  // (« En chauffe · 1 radiateur sur 2 hors ligne »), so the card keeps its height.
  // During an absence nothing can be set from here: its end joins the state line and the card is one row.
  let line = $derived(
    cue
      ? { lead: cue, tone: 'tx' as const, rest: '' }
      : !wall && status.someOffline
        ? { ...said, rest: m.status.someOffline(status.someOffline.k, status.someOffline.n) }
        : !wall && variant === 'absence' && note
          ? { ...base, rest: `${base.rest} ${note}` }
          : said
  );
  // The PendingTag only for what needs a control or stays until dismissed (a failure, a partial answer, offline).
  let tagged = $derived(!!pending && !cue);
  // One sentence for screen readers (the tile body is one link): name, reading, status, consigne, en chauffe.
  let label = $derived(
    (offline
      ? [name, status.text, status.hint ?? '']
      : [
          name,
          fmtTemp(reading),
          status.text,
          status.target == null ? '' : m.room.target(fmtTemp(status.target)),
          heating ? m.room.heatingNow : '',
          status.someOffline ? m.status.someOffline(status.someOffline.k, status.someOffline.n) : ''
        ]
    )
      .filter(Boolean)
      .join(', ')
  );
  // « Chauffer… »: the boost form of the room sheet, where the room can take one and nothing overrides it yet.
  let canBoost = $derived(!wall && !readonly && rc.boost > 0 && !override && (variant === 'normal' || variant === 'off'));
  let setpoint = $derived(status.kind === 'off' ? null : (points ?? []).map((x) => ({ t: x.t, v: x.s })));
  let bands = $derived(
    status.kind === 'comfort' || status.kind === 'eco' ? comfortBands(program ?? {}, start, end).map((s) => ({ from: s.start, to: s.end })) : []
  );
</script>

{#snippet stepper()}{#if p}<Stepper size={wall ? 'xl' : 'md'} block caption={primaryLabel(p.kind)}
    label={`${name} · ${primaryLabel(p.kind)}`} value={p.value} min={p.min} max={p.max} pending={p.pending} disabled={paused}
    announce={false} format={wall ? undefined : (v) => fmtTempShort(v)} bind:shown={shownValue} bind:phase={draftPhase}
    onchange={(v) => run(() => sendPrimary(room.id, p!, v, Date.now()))} />{/if}{/snippet}
{#snippet heat()}<a class="btn heat" href={roomSheetHref(ROUTES.rooms, room.id, { boost: true })}
    aria-label={`${m.maison.heat} · ${m.boost.title} · ${name}`}><Icon name="flame" size={16} />{m.maison.heat}</a>{/snippet}
{#snippet pendingTag()}<PendingTag {pending} radiators={room.radiator_ids} onretry={retry} ondismiss={(id) => house.dismiss(id)} />{/snippet}
{#snippet sparkLine()}<MiniSpark points={(points ?? []).map((x) => ({ t: x.t, v: x.v }))} {setpoint} {bands} {start} {end} {now} dim={variant !== 'normal'} />{/snippet}

<!-- Opening the sheet keeps the tableau's scroll and the tile's focus (the sheet gives it back on close); only the
     room links do: every other link on Maison lands at the top of its page. -->
<div class="keep" data-sveltekit-noscroll data-sveltekit-keepfocus>
<RoomTile {name} href={ROUTES.room(room.id)} ariaLabel={label} {reading} lead={line.lead} tone={line.tone} rest={line.rest}
  pending={status.pending} {heating} {variant} {layout} note={wall || variant !== 'absence' ? note : undefined} hint={status.hint} chip={readonly ? m.support.readonly : undefined}
  glyph={variant === 'off' ? 'power' : undefined} class={cls}
  control={p && variant === 'normal' ? stepper : undefined} tag={tagged ? pendingTag : undefined}
  readingCaption={offline ? undefined : m.roomSheet.inRoom}
  action={canBoost ? heat : undefined} spark={points && !offline ? sparkLine : undefined} foot={wall && p?.waiting && variant === 'normal' ? comfortFrom : undefined} />
</div>

<style>
  .keep {
    display: contents;
  }
  /* As tall as the −/+ beside it, one size down in weight: the −/+ stays the card's first control. */
  .heat {
    min-height: 44px;
    padding: 0 14px 0 12px;
    gap: 6px;
    font-size: 14px;
    text-decoration: none;
  }
  /* A 320 px phone: the word alone, so the −/+ keeps its room. */
  @media (max-width: 359px) {
    .heat {
      padding: 0 13px;
    }
    .heat :global(svg) {
      display: none;
    }
  }
</style>
