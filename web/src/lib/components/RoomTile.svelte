<!-- A room on the Maison tableau (spec §3 « RoomTile » / « RoomWidget », §4 « Tile gestures »). Two layouts:
     `tile` (phone, 2 columns: a 36 px glyph disc and the 26 px reading on top, the name, one status line, then
     the compact −/+) and `widget` (desktop column: the glyph, the name and a 32 px reading, the status, the
     −/+ and the mini sparkline). Tapping the tile body opens the room sheet (one link stretched over it, named
     by `ariaLabel`); the −/+ and any action sit above that link and act directly. The glyph disc is heat only
     while the room heats. Variants: `off` (no stepper: `note` « La pièce ne chauffe pas. »), `absence` (cool,
     no stepper), `readonly` (no control, the chip), `offline` (the calm full-width variant: plug, faint name,
     « Hors ligne depuis 04:07 », the hint; never red, no temperature). The screen composes the status words
     (`roomStatus`) and the control (`primarySetpoint` + Stepper); the tile only lays them out. The reading rolls
     to its new value (`Tick`), never on first render. Heat lives: while the room heats, the disc carries an aura
     (a soft glow that breathes and one ring that leaves it), fading in and out with the state; nothing else loops.
     `wall` (« Écran maison », TABLET §2): one box per room in a stable grid, the same places for every state: the
     name (two lines) with the glyph, the measured reading (48 px) « dans la pièce », the state words (two lines
     held), the −/+ (or a note), then one line under it (`foot`: « Confort à 21,0 °C dès 06:15 », or the command's
     tag). Calm at rest: the disc turns heat once (one colour transition) and stays still, with words; no aura loops.
     Offline keeps its box and place (plug, faint name, « Hors ligne depuis … », no reading, no −/+). -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fade } from 'svelte/transition';
  import { dur, T } from '#lib/motion.js';
  import { fmtTempShort } from '#lib/format.js';
  import Tick from './Tick.svelte';
  import type { Tone } from '#lib/status.js';
  import Icon, { type IconName } from './Icon.svelte';

  interface Props {
    name: string;
    href: string;
    /** The cover link's accessible name: one sentence (name, reading, status, consigne, en chauffe). */
    ariaLabel: string;
    reading: number | null;
    /** The status line's lead (in its tone) and rest (« En chauffe » · « → 23:00 »). */
    lead?: string;
    tone?: Tone;
    rest?: string;
    /** Dash the status while a request is not confirmed (the shared pending mark). */
    pending?: boolean;
    heating?: boolean;
    glyph?: IconName;
    variant?: 'normal' | 'off' | 'absence' | 'readonly' | 'offline';
    layout?: 'tile' | 'widget' | 'wall';
    /** Wall layout: the line under the control (the Éco « Confort à … dès … »), held empty so nothing moves. */
    foot?: string;
    /** Replaces the control (« Ne chauffe pas », « jusqu’à dim. 18:00 »). */
    note?: string;
    /** Offline: the second sentence (« Radiateur hors tension ou hors de portée »). */
    hint?: string;
    /** The chip of a read-only room (« Lecture seule »). */
    chip?: string;
    /** The −/+ (a Stepper, `size="sm"` on tiles, `block`). */
    control?: Snippet;
    /** Under the control (widget): the MiniSpark. */
    spark?: Snippet;
    /** A PendingTag (sending, confirmed, failed with Réessayer), above the link. */
    tag?: Snippet;
    /** What the big reading is, in a small muted word under it (« dans la pièce »): the measured value is never read
     * as the setting the −/+ changes. */
    readingCaption?: string;
    class?: string;
  }
  let {
    name, href, ariaLabel, reading, lead = '', tone = 'tx', rest = '', pending = false, heating = false, glyph,
    variant = 'normal', layout = 'tile', note, hint, chip, control, spark, tag, readingCaption, foot, class: cls = ''
  }: Props = $props();
  let icon = $derived<IconName>(glyph ?? (variant === 'off' ? 'power' : variant === 'absence' ? 'away' : variant === 'offline' ? 'plug-off' : 'flame'));
  let disc = $derived(heating && variant === 'normal' ? 'heat' : variant === 'absence' ? 'cool' : '');
</script>

{#if layout === 'wall'}
  <article class="rt wall {variant} {cls}" class:heat={disc === 'heat'}>
    <div class="wtop">
      <a class="cover n" {href} aria-label={ariaLabel}>{name}</a>
      <span class="ti {disc}" aria-hidden="true"><Icon name={icon} size={22} /></span>
    </div>
    {#if variant === 'offline'}
      <span class="wt off" aria-hidden="true">{lead}</span>
      <span class="ws faint" aria-hidden="true">{hint ?? ''}</span>
    {:else}
      <span class="wt num" aria-hidden="true"><Tick text={fmtTempShort(reading)} value={reading} />{#if readingCaption}<small class="rc">{readingCaption}</small>{/if}</span>
      <span class="ws sw" aria-hidden="true">{#key `${lead}|${rest}`}<span class="s" class:pending in:fade={{ duration: dur(T.state) }}
            out:fade={{ duration: dur(T.state) }}>{#if tone === 'warm'}<Icon name="flame" size={16} />{/if}<span class="lead {tone}">{lead}</span>{#if rest}<span class="sep">{' · '}</span>{rest}{/if}</span>{/key}</span>
    {/if}
    {#if chip}<span class="chip solid above">{chip}</span>{/if}
    <div class="wctl">
      {#if control && variant === 'normal'}<div class="ctl above">{@render control()}</div>
      {:else if note}<p class="note-line">{note}</p>{/if}
    </div>
    <div class="wfoot">{#if tag}<div class="above">{@render tag()}</div>{:else if foot}<p>{foot}</p>{/if}</div>
  </article>
{:else if variant === 'offline'}
  <article class="rt offline {layout} {cls}">
    <span class="ti" aria-hidden="true"><Icon name="plug-off" size={18} /></span>
    <div class="tx">
      <a class="cover n" {href} aria-label={ariaLabel}>{name}</a>
      <span class="s faint">{lead}{#if hint}<span class="sep">{' · '}</span><span class="hint">{hint}</span>{/if}</span>
      {#if tag}<div class="above">{@render tag()}</div>{/if}
    </div>
  </article>
{:else}
  <article class="rt {layout} {variant} {cls}" class:has-ctl={!!control && variant === 'normal'}>
    <div class="top">
      <span class="ti {disc}" aria-hidden="true"><span class="aura"></span><Icon name={icon} size={layout === 'widget' ? 18 : 17} /></span>
      {#if layout === 'widget'}<a class="cover n" {href} aria-label={ariaLabel}>{name}</a>{/if}
      <span class="t num" class:t-widget={layout === 'widget'} aria-hidden="true"><Tick text={fmtTempShort(reading)} value={reading} />{#if readingCaption}<small
          class="rc">{readingCaption}</small>{/if}</span>
    </div>
    <div class="mid">
      {#if layout === 'tile'}<a class="cover n" {href} aria-label={ariaLabel}>{name}</a>{/if}
      <!-- New state words (« Éco… » → « En chauffe… ») cross-fade in place over the old ones; never on first render. -->
      <span class="sw" aria-hidden="true">{#key `${lead}|${rest}`}<span class="s" class:pending in:fade={{ duration: dur(T.state) }}
            out:fade={{ duration: dur(T.state) }}><span class="lead {tone}">{lead}</span>{#if rest}<span class="sep">{' · '}</span>{rest}{/if}</span>{/key}</span>
    </div>
    {#if chip}<span class="chip solid above">{chip}</span>{/if}
    <!-- Only a normal room takes −/+: off, absence and read-only never render a control, even if one is passed
         (a command that cannot work is absent). Offline renders neither control nor note. -->
    {#if control && variant === 'normal'}<div class="ctl above">{@render control()}</div>
    {:else if note}<p class="note-line">{note}</p>{/if}
    {#if tag}<div class="above">{@render tag()}</div>{/if}
    {#if spark}<div class="spark">{@render spark()}</div>{/if}
  </article>
{/if}

<style>
  .rt {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: 12px;
    border-radius: var(--r-tile);
    background: var(--s1);
    transition:
      background-color var(--t-state) ease,
      transform var(--t-state) var(--ease-out);
  }
  .rt.widget {
    gap: 0;
    padding: 16px;
    border-radius: var(--r-widget);
  }
  @media (hover: hover) {
    .rt:has(.cover:hover) {
      background: color-mix(in srgb, var(--s1) 75%, var(--s2));
    }
  }
  .rt:has(.cover:active) {
    background: var(--s2);
  }
  /* Press: the tile gives under the finger (--t-press) and comes back (--t-state); only for the tile's own link, never
     for −/+ or a tag above it. Reduced motion: the colour alone. */
  .rt:has(.cover:active) {
    transform: scale(0.97);
    transition-duration: var(--t-state), var(--t-press);
  }
  @media (prefers-reduced-motion: reduce) {
    .rt:has(.cover:active) {
      transform: none;
    }
  }
  /* The whole tile is the link to the room sheet; controls sit above it. */
  .cover {
    color: inherit;
    text-decoration: none;
  }
  .cover::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
  }
  .cover:focus-visible {
    outline: none;
  }
  .rt:has(.cover:focus-visible) {
    outline: 2px solid var(--tx);
    outline-offset: 2px;
  }
  .above {
    position: relative;
    z-index: 1;
  }
  .top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
  }
  .widget .top {
    align-items: center;
  }
  .ti {
    display: grid;
    place-items: center;
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--s2);
    color: var(--mu);
    position: relative;
    transition:
      background-color var(--t-focal) var(--ease-out),
      color var(--t-focal) var(--ease-out);
  }
  .ti > :global(svg) {
    position: relative;
  }
  /* Heat at work (the room sheet's aura in small): a glow behind the disc that breathes and one ring leaving it.
     Opacity and scale only, on pseudo-elements; the wrapper fades with the state. Never on a room that is not
     heating; under reduced motion a still glow remains. */
  .aura {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--t-focal) var(--ease-out);
  }
  .aura::before,
  .aura::after {
    content: '';
    position: absolute;
    border-radius: 50%;
  }
  /* The ember and the ring keep their place in the breath while the aura fades out (paused, never reset), so a room
     stopping to heat fades over --t-focal instead of popping to a still glow first. */
  .aura::before {
    inset: -10px;
    animation: kv-ember 3.6s ease-in-out infinite paused;
    background: radial-gradient(closest-side, color-mix(in srgb, var(--heat) 55%, transparent) 55%, transparent);
  }
  .aura::after {
    inset: 0;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--heat) 70%, transparent);
    opacity: 0;
    animation: rt-ring 3.6s var(--ease-out) infinite paused;
  }
  .ti.heat .aura {
    opacity: 1;
  }
  .ti.heat .aura::before,
  .ti.heat .aura::after {
    animation-play-state: running;
  }
  @keyframes rt-ring {
    0% {
      opacity: 0.7;
      transform: scale(1);
    }
    70%,
    100% {
      opacity: 0;
      transform: scale(1.55);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .aura::before {
      animation: none;
      opacity: 0.7;
    }
    .aura::after {
      animation: none;
    }
  }
  .widget .ti {
    width: 40px;
    height: 40px;
  }
  .ti.heat {
    background: var(--heat);
    color: var(--heat-ink);
  }
  .ti.cool {
    color: var(--cool);
  }
  .t {
    font-size: 26px;
    font-weight: 600;
    letter-spacing: -0.03em;
    line-height: 1;
  }
  .t.t-widget {
    margin-left: auto;
    font-size: 32px;
  }
  /* « dans la pièce » under the reading: the measured value named where it stands (right-aligned with it). */
  .t:has(.rc) {
    display: grid;
    justify-items: end;
  }
  .rc {
    margin-top: 3px;
    color: var(--mu);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0;
    line-height: 1.2;
    white-space: nowrap;
  }
  /* A tile with −/+ keeps two lines for its state words: the command's cue (« Envoi dans un instant », « En attente
     du radiateur », « Consigne confirmée ») takes the state line's place and never moves the control. */
  .tile.has-ctl .sw {
    min-height: calc(2 * 1.3 * 12.5px);
  }
  .widget .n {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }
  .mid {
    display: grid;
    min-width: 0;
  }
  /* A long name (« Chambre des enfants ») and a long state (« En chauffe · Confort à 06:15 ») take a second line on
     a phone tile rather than losing their end; the control sits at the tile's foot, so the −/+ of a row stay level. */
  .tile .n {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-size: 15px;
    font-weight: 600;
    line-height: 1.2;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .tile .s {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    white-space: normal;
  }
  .tile .ctl,
  .tile .note-line {
    margin-top: auto;
  }
  /* The state words' cell: the leaving and the arriving words share it while they cross-fade. */
  .sw {
    display: grid;
    min-width: 0;
  }
  .sw > .s {
    grid-area: 1 / 1;
  }
  .s {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--mu);
    font-size: 12.5px;
    line-height: 1.3;
  }
  .widget .s {
    margin-top: 6px;
    font-size: 13px;
  }
  .s.pending {
    text-decoration: underline dashed var(--mu);
    text-underline-offset: 3px;
  }
  .lead {
    transition: color var(--t-focal) var(--ease-out);
  }
  .lead.warm {
    color: var(--heat);
  }
  .lead.cool {
    color: var(--cool);
  }
  .lead.bad {
    color: var(--bad);
  }
  .lead.tx {
    color: var(--mu);
  }
  .ctl {
    min-width: 0;
  }
  .widget .ctl,
  .widget .note-line {
    margin-top: 14px;
  }
  .note-line {
    display: flex;
    align-items: center;
    height: 40px;
    margin: 0;
    color: var(--mu);
    font-size: 12.5px;
  }
  .widget .note-line {
    height: 44px;
    font-size: 13px;
  }
  .spark {
    margin-top: 12px;
  }
  .chip {
    align-self: flex-start;
  }
  /* Offline: calm, full width, faint; never red, no temperature. */
  .rt.offline {
    flex-direction: row;
    align-items: center;
    gap: 12px;
    min-height: 64px;
    padding: 14px;
    background: transparent;
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .rt.offline.widget {
    flex-direction: column;
    align-items: flex-start;
    padding: 16px;
  }
  .offline .ti {
    width: 40px;
    height: 40px;
    color: var(--fa);
  }
  .offline .tx {
    display: grid;
    min-width: 0;
  }
  .offline .n {
    color: var(--fa);
    font-weight: 600;
  }
  .offline .s {
    white-space: normal;
  }
  .faint {
    color: var(--fa);
  }
  /* The wall display's room: rows at fixed heights, so the reading, the state, the −/+ and the line under it sit in
     the same place in every room and never move when a state or a command changes. */
  .rt.wall {
    display: grid;
    grid-template-rows: auto auto minmax(calc(2 * 1.35 * 17px), auto) 64px minmax(24px, auto);
    gap: 10px;
    min-height: 100%;
    padding: 20px 22px 18px;
    border-radius: var(--r-widget);
    box-sizing: border-box;
  }
  .rt.wall .chip {
    display: none;
  }
  .wtop {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
  }
  .wall .n {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
    font-size: 22px;
    font-weight: 600;
    line-height: 1.2;
  }
  .rt.wall .ti {
    width: 44px;
    height: 44px;
  }
  /* Calm at rest: the disc's colour changes once (its own transition) and the flame stays still. */
  .wall .aura {
    display: none;
  }
  .wt {
    display: flex;
    align-items: baseline;
    gap: 10px;
    font-size: 48px;
    font-weight: 600;
    letter-spacing: -0.03em;
    line-height: 1;
  }
  .wt .rc {
    margin: 0;
    font-size: 15px;
  }
  .wt.off {
    color: var(--fa);
    font-size: 24px;
    letter-spacing: 0;
    line-height: 48px;
  }
  .wall .s {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    white-space: normal;
    font-size: 17px;
    line-height: 1.35;
  }
  .wall .s > :global(svg) {
    margin-right: 6px;
    color: var(--heat);
    vertical-align: -2px;
  }
  .wall .ws.faint {
    font-size: 16px;
    line-height: 1.35;
  }
  .wctl {
    display: grid;
    align-items: center;
    min-width: 0;
  }
  .wall .note-line {
    height: auto;
    font-size: 16px;
  }
  .wfoot {
    min-width: 0;
    color: var(--mu);
    font-size: 15px;
    line-height: 1.4;
  }
  .wfoot p {
    margin: 0;
  }
  .rt.wall.offline {
    align-items: stretch;
    gap: 10px;
    min-height: 100%;
    padding: 20px 22px 18px;
    background: transparent;
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .wall.offline .n {
    color: var(--fa);
  }
</style>
