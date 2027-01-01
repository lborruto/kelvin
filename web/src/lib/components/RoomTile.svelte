<!-- A room on the Maison tableau (spec §3 « RoomTile », §4 « Tile gestures »). Two layouts:
     `card` (phone and desktop): one full-width card per room. Top row: the glyph disc, the name over the state words,
     then the measured reading, named « dans la pièce ». Under it one row: the −/+ (or the note that replaces it)
     and, right, the room's one action (`action`: « Chauffer… »). `spark` adds today's sparkline (desktop). The top
     row keeps its height whatever the state says, so the −/+ never moves under a finger. Tapping the card opens the
     room sheet (one link stretched over it, named by `ariaLabel`); the −/+ and the action sit above that link and act
     directly. Variants: `off` (the `note` « La pièce ne chauffe pas. » in the −/+'s place), `absence` (cool, no −/+),
     `readonly` (no control, the chip), `offline` (the calm one-line variant: plug, faint name, « Hors ligne depuis
     04:07 », the hint; never red, no temperature). The screen composes the status words (`roomStatus`) and the
     control (`primarySetpoint` + Stepper); the card only lays them out. The reading rolls to its new value (`Tick`),
     never on first render. While the room heats its flame is lit: filled, in heat, moving a little like a flame does;
     nothing else loops.
     `wall` (« Écran maison », TABLET §2): one box per room in a stable grid, the same places for every state: the
     name (two lines) with the glyph, the measured reading (48 px) « dans la pièce », the state words (two lines
     held), the −/+ (or a note), then one line under it (`foot`: « Confort à 21,0 °C dès 06:15 », or the command's
     tag). Calm at rest: the flame lights up once (one colour transition) and stays still, with words; nothing loops.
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
    layout?: 'card' | 'wall';
    /** Wall layout: the line under the control (the Éco « Confort à … dès … »), held empty so nothing moves. */
    foot?: string;
    /** Replaces the control (« La pièce ne chauffe pas. », « jusqu’à dim. 18:00 »). */
    note?: string;
    /** Offline: the second sentence (« Radiateur hors tension ou hors de portée »). */
    hint?: string;
    /** The chip of a read-only room (« Lecture seule »). */
    chip?: string;
    /** The −/+ (a Stepper, `block`). */
    control?: Snippet;
    /** Card: the room's one action, right of the −/+ or the note (« Chauffer… »). */
    action?: Snippet;
    /** Card, last: the MiniSpark. */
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
    variant = 'normal', layout = 'card', note, hint, chip, control, action, spark, tag, readingCaption, foot, class: cls = ''
  }: Props = $props();
  // The dot stays at the end of the words before it: a wrapped state line never starts with « · ».
  const NB = '\u00a0';
  let icon = $derived<IconName>(glyph ?? (variant === 'off' ? 'power' : variant === 'absence' ? 'away' : variant === 'offline' ? 'plug-off' : 'flame'));
  let disc = $derived(heating && variant === 'normal' ? 'heat' : variant === 'absence' ? 'cool' : '');
</script>

{#if layout === 'wall'}
  <article class="rt wall {variant} {cls}">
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
            out:fade={{ duration: dur(T.state) }}>{#if tone === 'warm'}<Icon name="flame" size={16} />{/if}<span class="lead {tone}">{lead}</span>{#if rest}<span class="sep">{`${NB}· `}</span>{rest}{/if}</span>{/key}</span>
    {/if}
    {#if chip}<span class="chip solid above">{chip}</span>{/if}
    <div class="wctl">
      {#if control && variant === 'normal'}<div class="ctl above">{@render control()}</div>
      {:else if note}<p class="note-line">{note}</p>{/if}
    </div>
    <div class="wfoot">{#if tag}<div class="above">{@render tag()}</div>{:else if foot}<p>{foot}</p>{/if}</div>
  </article>
{:else if variant === 'offline'}
  <article class="rt offline card {cls}">
    <span class="ti" aria-hidden="true"><Icon name="plug-off" size={18} /></span>
    <div class="who">
      <a class="cover n" {href} aria-label={ariaLabel}>{name}</a>
      <span class="s faint">{lead}{#if hint}<span class="sep">{`${NB}· `}</span><span class="hint">{hint}</span>{/if}</span>
      {#if tag}<div class="above">{@render tag()}</div>{/if}
    </div>
  </article>
{:else}
  <article class="rt card {variant} {cls}">
    <div class="top">
      <span class="ti {disc}" aria-hidden="true"><Icon name={icon} size={disc === 'heat' ? 22 : 20} /></span>
      <div class="who">
        <a class="cover n" {href} aria-label={ariaLabel}>{name}</a>
        <!-- New state words (« Éco… » → « En chauffe… ») cross-fade in place over the old ones; never on first render. -->
        <span class="sw" aria-hidden="true">{#key `${lead}|${rest}`}<span class="s" class:pending in:fade={{ duration: dur(T.state) }}
              out:fade={{ duration: dur(T.state) }}><span class="lead {tone}">{lead}</span>{#if rest}<span class="sep">{`${NB}· `}</span>{rest}{/if}</span>{/key}</span>
      </div>
      <span class="t num" aria-hidden="true"><Tick text={fmtTempShort(reading)} value={reading} />{#if readingCaption}<small
          class="rc">{readingCaption}</small>{/if}</span>
    </div>
    {#if chip}<span class="chip solid above">{chip}</span>{/if}
    <!-- Only a normal room takes −/+: off, absence and read-only never render a control, even if one is passed
         (a command that cannot work is absent). Offline renders neither control nor note. -->
    {#if (control && variant === 'normal') || note}
      <div class="row">
        {#if control && variant === 'normal'}<div class="ctl above">{@render control()}</div>
        {:else}<p class="note-line">{note}</p>{/if}
        {#if action}<div class="act above">{@render action()}</div>{/if}
      </div>
    {/if}
    {#if tag}<div class="above">{@render tag()}</div>{/if}
    {#if spark}<div class="spark">{@render spark()}</div>{/if}
  </article>
{/if}

<style>
  .rt {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    padding: 14px 16px 16px 14px;
    border-radius: var(--r-widget);
    background: var(--sheen) var(--s1);
    box-shadow: var(--card-edge);
    transition:
      background-color var(--t-state) ease,
      transform var(--t-state) var(--ease-out);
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
  /* The top row: 56 px whatever the state says (a name and two lines of state words), so the −/+ under it keeps its
     place when a command's cue (« En attente du radiateur ») takes the state line. */
  .top {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
    min-height: 56px;
  }
  .who {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .ti {
    display: grid;
    place-items: center;
    flex: none;
    width: 46px;
    height: 46px;
    border-radius: 50%;
    background: var(--s2);
    color: var(--mu);
    position: relative;
    transition:
      background-color var(--t-focal) var(--ease-out),
      color var(--t-focal) var(--ease-out);
  }
  /* Heat at work: the flame is filled and sways a little from its base (transform only, a few per cent). Never on a
     room that is not heating; still under reduced motion and on the wall display. */
  .ti.heat {
    color: var(--heat);
  }
  .ti.heat > :global(svg) {
    fill: currentColor;
    transform-origin: 50% 88%;
  }
  .card .ti.heat > :global(svg) {
    animation: tile-flame 2.8s ease-in-out infinite;
  }
  @keyframes tile-flame {
    0%,
    100% {
      transform: none;
    }
    30% {
      transform: scale(0.96, 1.07) rotate(-1.5deg);
    }
    62% {
      transform: scale(1.03, 0.96) rotate(1.5deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .card .ti.heat > :global(svg) {
      animation: none;
    }
  }
  .ti.cool {
    color: var(--cool);
  }
  /* The measured value named where it stands, right-aligned with its word. */
  .t {
    display: grid;
    justify-items: end;
    font-size: 32px;
    font-weight: 600;
    letter-spacing: -0.03em;
    line-height: 1;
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
  /* A long name (« Chambre des enfants ») and a long state (« En chauffe · Confort à 21,0° dès 06:15 ») take a second
     line on a phone rather than losing their end. */
  .card .n {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-size: 16px;
    font-weight: 600;
    line-height: 1.2;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .card .s {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    white-space: normal;
    text-wrap: balance;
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
    font-size: 13px;
    line-height: 1.3;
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
  /* The −/+ takes the width, the action its own. */
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
  }
  .ctl,
  .note-line {
    flex: 1;
    min-width: 0;
  }
  .act {
    flex: none;
  }
  .note-line {
    margin: 0;
    color: var(--mu);
    font-size: 13px;
    line-height: 1.3;
  }
  .chip {
    align-self: flex-start;
  }
  /* Offline: calm, full width, faint; never red, no temperature. */
  .rt.offline {
    flex-direction: row;
    align-items: center;
    gap: 12px;
    padding: 10px 16px 10px 14px;
    background: transparent;
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .offline .ti {
    color: var(--fa);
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
  /* Calm at rest: the flame lights up once and stays still. */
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
