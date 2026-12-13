<script lang="ts" generics="T extends string">
  import { flushSync } from 'svelte';
  import { thumb } from '#lib/motion.js';
  interface Props {
    /** `hint`: a muted word after the label, part of its name (Programme: « hors ligne »). */
    options: { value: T; label: string; lang?: string; ariaLabel?: string; hint?: string }[];
    value: T;
    label: string;
    onchange: (v: T) => void;
    /** Stretch the segments to the container's width (equal parts). */
    block?: boolean;
    /** `chips`: separate pills, the checked one ink (Programme's room chips); a `hint` there reads « · hors ligne »,
     *  and `hideHints` keeps it for assistive tech only (a phone). Same radio-group behaviour. */
    variant?: 'track' | 'chips';
    hideHints?: boolean;
    /** `chips` only: the pills wrap onto further lines instead of one scrolling line (Réglages' school zones). */
    wrap?: boolean;
  }
  let { options, value, label, onchange, block = false, variant = 'track', hideHints = false, wrap = false }: Props = $props();
  let buttons: HTMLButtonElement[] = $state([]);

  /** `thumb`, measured once more when a surface around the group has finished arriving: a desktop modal scales
   *  in from 0.98, and a box measured during that is 2 % short. */
  function mark(node: HTMLElement, selector: string) {
    const t = thumb(node, selector);
    let sel = selector;
    let alive = true;
    const raf =
      typeof requestAnimationFrame === 'function' && typeof document.getAnimations === 'function'
        ? requestAnimationFrame(() => {
            const around = document.getAnimations().filter((a) => {
              const el = (a.effect as KeyframeEffect | null)?.target;
              return !!el && el !== node && el.contains(node);
            });
            if (around.length) void Promise.allSettled(around.map((a) => a.finished)).then(() => alive && t.update(sel));
          })
        : 0;
    return {
      update(s: string) {
        sel = s;
        t.update(s);
      },
      destroy() {
        alive = false;
        if (raf) cancelAnimationFrame(raf);
        t.destroy();
      }
    };
  }

  // A choice, not a device command: arrows move AND select (WAI-ARIA radio group).
  function key(e: KeyboardEvent, i: number) {
    const n = options.length;
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % n;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + n) % n;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    if (next < 0) return;
    e.preventDefault();
    onchange(options[next].value);
    flushSync();
    // A refused change (Programme asks before dropping edits) keeps focus on the checked choice.
    if (value === options[next].value) buttons[next]?.focus();
  }
</script>

<div class="seg" data-kit="segmented" class:block class:chips={variant === 'chips'} class:wrap={wrap && variant === 'chips'} role="radiogroup" aria-label={label}
  use:mark={variant === 'chips' ? '[data-no-thumb]' : '[aria-checked="true"]'}>
  {#each options as o, i (o.value)}
    <button
      bind:this={buttons[i]}
      type="button"
      class="hit"
      class:offhint={!!o.hint}
      role="radio"
      lang={o.lang}
      aria-label={o.ariaLabel}
      aria-checked={o.value === value}
      tabindex={o.value === value ? 0 : -1}
      onclick={() => onchange(o.value)}
      onkeydown={(e) => key(e, i)}>{o.label}{#if o.hint}{#if variant === 'chips'}<span class="sep" class:visually-hidden={hideHints} aria-hidden="true">&nbsp;·</span>{/if}{' '}<em
          class:visually-hidden={hideHints}>{o.hint}</em>{/if}</button>
  {/each}
</div>

<style>
  /* Tableau « Segmented » (spec §3): an s2 well (radius 10, 2 px inset and gap) of 32 px segments (radius 8),
     ink 500 text; the checked one is 600 (not colour alone) under ONE raised thumb that slides to it
     (`thumb` in #lib/motion: placed without travel on first paint, moving only on a change). Before the first
     measure, and wherever nothing can be measured, the checked segment paints the same raised face itself.
     Each segment's hit area reaches 44 px (.hit). A view choice: arrows select (the Command Keyboard Rule). */
  .seg {
    /* Raised and touchable: a top highlight, a tight contact shadow and a soft one below. Never a halo. */
    --seg-face: linear-gradient(#404047, var(--s3));
    --seg-raise: inset 0 1px 0 rgba(255, 255, 255, 0.09), 0 1px 1px rgba(0, 0, 0, 0.4), 0 4px 10px -3px rgba(0, 0, 0, 0.65);
    position: relative;
    display: inline-flex;
    gap: 2px;
    max-width: 100%;
    padding: 2px;
    border-radius: var(--r-seg);
    background: var(--s2);
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.3);
  }
  .seg.block {
    display: flex;
    width: 100%;
  }
  .block button {
    flex: 1;
  }
  .seg:not(.chips)::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    width: var(--th-w, 0);
    height: var(--th-h, 0);
    border-radius: 8px;
    background: var(--seg-face);
    box-shadow: var(--seg-raise);
    transform: translate(var(--th-x, 0), var(--th-y, 0));
    opacity: 0;
    pointer-events: none;
  }
  .seg:global([data-thumb='set'])::before,
  .seg:global([data-thumb='live'])::before {
    opacity: 1;
  }
  .seg:global([data-thumb='live'])::before {
    transition:
      transform var(--t-move) var(--ease-out),
      width var(--t-move) var(--ease-out);
  }
  button {
    --ctl-h: 32px;
    min-height: 32px;
    padding: 0 10px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--tx);
    font: inherit;
    font-size: 13.5px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-user-select: none;
    user-select: none;
    transition:
      background-color var(--t-state) ease,
      color var(--t-state) ease,
      box-shadow var(--t-state) ease,
      transform var(--t-press) ease;
  }
  @media (hover: hover) {
    button[aria-checked='false']:hover {
      background: color-mix(in srgb, var(--s3) 50%, transparent);
    }
  }
  /* A press is acknowledged at once, before the thumb arrives. */
  button[aria-checked='false']:active {
    background: color-mix(in srgb, var(--s3) 70%, transparent);
    transform: scale(0.97);
  }
  em {
    margin-left: 4px;
    font-style: normal;
    font-size: 12px;
    font-weight: 500;
    color: var(--mu);
  }
  button[aria-checked='true'] {
    background: var(--seg-face);
    box-shadow: var(--seg-raise);
    font-weight: 600;
  }
  /* The thumb is placed: it is the face, the segment keeps its weight. */
  .seg:global([data-thumb='set']) button[aria-checked='true'],
  .seg:global([data-thumb='live']) button[aria-checked='true'] {
    background: none;
    box-shadow: none;
  }
  button:focus-visible {
    outline-offset: -2px;
  }
  @media (prefers-reduced-motion: reduce) {
    .seg:global([data-thumb='live'])::before {
      transition: none;
    }
    button[aria-checked='false']:active {
      transform: none;
    }
  }
  /* Chips (Programme's rooms, Tableau §4): separate 32 px pills on s2, 8 px apart; the checked one is ink on
     bg (not colour alone: 600 weight); a room with a hint (offline) reads faint. */
  .chips {
    gap: 8px;
    padding: 0;
    background: none;
    border-radius: 0;
    box-shadow: none;
  }
  .chips.wrap {
    flex-wrap: wrap;
    gap: 12px 8px;
  }
  .chips button {
    padding: 0 12px;
    border-radius: var(--r-pill);
    background: var(--s2);
  }
  /* Faint text needs s1 under it (≥ 4.5:1; on s2 it reads 4.1:1). */
  .chips button.offhint[aria-checked='false'] {
    background: var(--s1);
    color: var(--fa);
  }
  .chips .sep,
  .chips em {
    margin: 0;
    font-size: inherit;
    color: inherit;
  }
  @media (hover: hover) {
    .chips button[aria-checked='false']:hover {
      background: var(--s3);
    }
  }
  .chips button[aria-checked='true'] {
    background: var(--tx);
    color: var(--bg);
    box-shadow: none;
  }
  .chips button[aria-checked='false']:active {
    background: var(--s3);
  }
  .chips button:focus-visible {
    outline-offset: 2px;
  }
</style>
