<script lang="ts">
  import Icon from './Icon.svelte';
  import type { TransitionConfig } from 'svelte/transition';
  import { fade } from 'svelte/transition';
  import { m } from '#lib/i18n/index.js';
  import { dur, easeOut, reducedMotion, T } from '#lib/motion.js';

  interface Props {
    title: string;
    canPrev: boolean;
    canNext: boolean;
    /** The same period in a form that holds on one line of a phone (« Sem. 49 · 30/11–6/12 »): shown below 480 px, the
     *  heading's accessible name staying `title`. */
    short?: string;
    /** True when the period holds the last day with data: the return button is hidden. */
    latest: boolean;
    /** The return button's words for the view (« Dernier jour », « Dernière semaine »…). */
    latestLabel?: string;
    onstep: (d: -1 | 1) => void;
    onlatest: () => void;
    /** Where the new period lies: +1 after ›, −1 after ‹ (its label comes from that side), 0 for another view (a fade). */
    dir?: -1 | 0 | 1;
  }
  let { title, short, canPrev, canNext, latest, latestLabel, onstep, onlatest, dir = 0 }: Props = $props();

  // Read at once (no wide first frame on a phone); jsdom has no matchMedia.
  const NARROW = '(max-width: 479px)';
  let narrow = $state(typeof matchMedia === 'function' && matchMedia(NARROW).matches);
  $effect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(NARROW);
    const on = () => (narrow = mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  });
  let shown = $derived(narrow && short ? short : title);

  // The label changes in place: the new one arrives from the side of the period it names while the old one leaves the
  // other way (opacity and 8 px of travel; a fade for another view). Both share one grid cell, so the row never moves.
  const SHIFT = 8;
  function labelIn(_n: Element, { d }: { d: number }): TransitionConfig {
    if (reducedMotion()) return { duration: 0 };
    return { duration: T.enter, easing: easeOut, css: (t, u) => `opacity: ${t}; transform: translateX(${d * u * SHIFT}px)` };
  }
  /** The leaving label is hidden from assistive technology while it leaves, and only then: a period that comes straight
   *  back (a failed change returns to the period on screen) reverses this transition on the same node, which must keep
   *  its name. */
  function labelOut(n: Element, { d }: { d: number }): TransitionConfig {
    const hide = (t: number) => (t < 1 ? n.setAttribute('aria-hidden', 'true') : n.removeAttribute('aria-hidden'));
    if (reducedMotion()) return { duration: 0, tick: hide };
    return { duration: T.exit, easing: easeOut, tick: hide, css: (t, u) => `opacity: ${t}; transform: translateX(${-d * u * SHIFT}px)` };
  }
  let nextBtn: HTMLButtonElement | undefined = $state();

  function go(d: -1 | 1) {
    if (d < 0 ? canPrev : canNext) onstep(d);
  }
  function toLatest() {
    if (latest) return;
    onlatest();
    // The return button disappears with the latest period: focus stays in the row, never on <body>.
    nextBtn?.focus();
  }
  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      toLatest();
    }
  }
</script>

<div class="nav" role="group" aria-label={m.periodNav.group}>
  <!-- aria-disabled at the ends: a focused button stays focused. -->
  <button type="button" class="btn btn-icon edged" aria-label={m.periodNav.prev} aria-disabled={!canPrev} onclick={() => go(-1)} {onkeydown}>
    <span class="flip"><Icon name="chevron" /></span>
  </button>
  <h2 id="period-label" class="label" class:up={!latest} aria-label={shown === title ? undefined : title}>{#key shown}<span class="t" in:labelIn={{ d: dir }} out:labelOut={{ d: dir }}>{shown}</span>{/key}</h2>
  <button bind:this={nextBtn} type="button" class="btn btn-icon edged" aria-label={m.periodNav.next} aria-disabled={!canNext} onclick={() => go(1)} {onkeydown}>
    <Icon name="chevron" />
  </button>
  {#if !latest}
    <button type="button" class="btn btn-ghost latest" onclick={toLatest} {onkeydown} in:fade={{ duration: dur(T.enter) }} out:fade={{ duration: dur(T.exit) }}>{latestLabel ?? m.periodNav.latest.day}</button>
  {/if}
</div>

<style>
  .nav {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 8px;
    min-height: 44px;
    margin-top: 12px;
    max-width: 1180px;
  }
  .label {
    flex: 1 1 10rem;
    min-width: 0;
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    text-align: center;
    text-wrap: balance;
    display: grid;
  }
  .t {
    grid-area: 1 / 1;
    min-width: 0;
  }
  .edged {
    border-color: var(--line);
  }
  .flip {
    display: grid;
    transform: scaleX(-1);
  }
  .latest {
    margin-left: auto;
  }
  /* A phone: one 44 px row whatever the period. The return pill sits under the label inside the row (the label slides up
     11 px to make room), so stepping away from the latest period never moves the board below. Desktop keeps one flat row. */
  @media (max-width: 559px) {
    .nav {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      height: 44px;
      column-gap: 8px;
    }
    .label {
      grid-area: 1 / 2;
      align-self: center;
      transition: transform var(--t-move) var(--ease-out);
    }
    .label.up {
      transform: translateY(-11px);
    }
    .latest {
      --btn-h: 22px;
      grid-area: 1 / 2;
      align-self: end;
      justify-self: center;
      margin: 0;
      padding: 0 10px;
      font-size: 12px;
      white-space: nowrap;
    }
  }
  @media (max-width: 559px) and (prefers-reduced-motion: reduce) {
    .label {
      transition: none;
    }
  }
</style>
