<!-- The Tableau sheet (spec §1 « Motion », §3 « RoomSheet », « Menu / ActionSheet »): one modal surface for the
     whole app. A native modal <dialog>, so focus stays inside, the page behind is inert, Esc closes, and focus
     goes back to the trigger (or whatever held it before). Phone (< 1024 px, or `variant="sheet"`): a bottom
     sheet on --sheet, radius 28 on top, a grab bar; it rises in 280 ms on the sheet curve and falls in 200 ms.
     Dragged down by its grab bar or its title row it follows the finger; released past 30 % of its height, or
     flicked down, it closes, otherwise it springs back (a cancelled touch always springs back). Desktop (or
     `variant="modal"`): a centred modal on --modal (or --pop with `tone="pop"`), radius 28, fading and scaling
     from 0.98 in 180 ms. The scrim is black at 60 % over a lightly blurred page (a fixed radius, faded in by
     opacity). Reduced motion: no travel or scale, opacity only; a drag moves nothing and its release closes. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { m } from '#lib/i18n/index.js';
  import { reducedMotion } from '#lib/motion.js';
  import Icon from './Icon.svelte';

  interface Props {
    open: boolean;
    /** The dialog's name: its visible heading, or only its accessible name with `hideTitle`. */
    title: string;
    hideTitle?: boolean;
    onclose: () => void;
    /** Focus goes back here on close (else to the element focused when it opened). */
    trigger?: HTMLElement | null;
    /** `auto`: a bottom sheet below 1024 px, a modal above. */
    variant?: 'auto' | 'sheet' | 'modal';
    /** Desktop modal width (px), at most the viewport minus 32. */
    width?: number;
    /** Phone: a full-height sheet from 56 px under the top (the room sheet). */
    tall?: boolean;
    /** Surface of the desktop modal: `modal` (the room sheet) or `pop` (dialogs, the Absence sheet). */
    tone?: 'modal' | 'pop';
    /** No × button in the header (a sheet whose actions close it, or an action sheet with « Annuler »). */
    noClose?: boolean;
    /** Replaces the default header (title + ×); the dialog stays named by `title`. */
    header?: Snippet;
    footer?: Snippet;
    children: Snippet;
    class?: string;
  }
  let {
    open, title, hideTitle = false, onclose, trigger = null, variant = 'auto', width = 460, tall = false, tone = 'pop',
    noClose = false, header, footer, children, class: cls = ''
  }: Props = $props();
  const uid = $props.id();
  let dialog = $state<HTMLDialogElement>();
  let returnTo: HTMLElement | null = null;
  // Drag to dismiss (phone sheet): the offset follows the finger, no easing.
  let drag = $state(0);
  let dragging = $state(false);
  /** The one pointer that drags, where it started, and its recent speed (px/ms, downwards positive). */
  let grip: { id: number; y: number; lastY: number; lastT: number; v: number } | null = null;

  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) {
      returnTo = trigger ?? (document.activeElement as HTMLElement | null);
      drag = 0;
      dialog.showModal();
      // A finger opened it: focus rests on the sheet itself, not as a ring on its first button (keys still start there).
      if (window.matchMedia?.('(pointer: coarse)')?.matches) dialog.focus();
    } else if (!open && dialog.open) dialog.close?.();
  });

  function closed() {
    dragging = false;
    grip = null;
    if (open) onclose();
    const to = trigger ?? returnTo;
    if (to?.isConnected) to.focus();
    returnTo = null;
  }

  /** Only a tap on the real backdrop closes: the point must lie outside the dialog's box (a tap in a tall
   * sheet's blank area also targets the dialog itself, and must not close it). */
  function onBackdrop(e: MouseEvent, d: HTMLDialogElement | undefined) {
    if (!d || e.target !== d) return false;
    const r = d.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  }

  /** Where a press is the control's, never the sheet's: buttons, fields, sliders (a dial), radios, tabs, and anything
   * a caller marks `data-no-drag`. */
  const NO_DRAG =
    'button, a, input, select, textarea, label, [role="button"], [role="slider"], [role="radio"], [role="tab"], [role="switch"], [contenteditable="true"], [data-no-drag]';

  const isSheet = () => variant === 'sheet' || (variant === 'auto' && !matchMedia('(min-width: 1024px)').matches);

  /** A drag starts on the grab bar or the title row, never on a control inside them. */
  function down(e: PointerEvent) {
    if (grip || !isSheet() || e.button !== 0 || !e.isPrimary) return;
    if ((e.target as Element | null)?.closest?.(NO_DRAG)) return;
    const now = performance.now();
    grip = { id: e.pointerId, y: e.clientY, lastY: e.clientY, lastT: now, v: 0 };
    dragging = true;
    // The wrapper of a custom header has no box: capture on what was pressed (its moves bubble to the wrapper).
    const el = e.currentTarget as HTMLElement;
    const at = getComputedStyle(el).display === 'contents' ? (e.target as HTMLElement) : el;
    at.setPointerCapture?.(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!grip || e.pointerId !== grip.id) return;
    const now = performance.now();
    const dt = now - grip.lastT;
    // Speed over the last moves (smoothed), so a flick counts and a long slow drag does not.
    if (dt > 0) grip.v = 0.6 * ((e.clientY - grip.lastY) / dt) + 0.4 * grip.v;
    grip.lastY = e.clientY;
    grip.lastT = now;
    drag = Math.max(0, e.clientY - grip.y);
  }
  function release(e: PointerEvent, cancelled: boolean) {
    if (!grip || e.pointerId !== grip.id) return;
    const g = grip;
    grip = null;
    dragging = false;
    const h = dialog?.getBoundingClientRect().height ?? 1;
    const dy = Math.max(0, e.clientY - g.y);
    // A finger resting before it lifts has no speed left.
    const v = performance.now() - g.lastT > 90 ? 0 : g.v;
    if (!cancelled && (dy > h * 0.3 || (v > 0.5 && dy > 24))) {
      if (reducedMotion()) drag = 0;
      dialog?.close?.();
    } else drag = 0;
  }
  const up = (e: PointerEvent) => release(e, false);
  // The browser took the touch back (a scroll, a system gesture, a second finger): never a close.
  const cancel = (e: PointerEvent) => release(e, true);
</script>

<dialog bind:this={dialog} tabindex="-1" class="ksheet v-{variant} tone-{tone} {cls}" class:tall class:dragging aria-labelledby="{uid}-title"
  style:--w="{width}px" style:--drag="{drag}px" onclose={closed} oncancel={() => (drag = 0)}
  onclick={(e) => onBackdrop(e, dialog) && dialog?.close?.()}>
  <!-- Only the backdrop closes: a tap anywhere in the sheet (its padding too) lands on .body. -->
  {#if open}<div class="body">
    <div class="grab-zone" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel}
      onlostpointercapture={cancel} aria-hidden="true">
      <span class="grab"></span>
    </div>
    {#if header}
      <h2 id="{uid}-title" class="visually-hidden">{title}</h2>
      <!-- A custom header drags the sheet like the default title row (outside its controls). The wrapper has no
           box (`display: contents`), so the caller's header lays out exactly as before; the pointer is captured on
           the pressed element and its moves bubble here. -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="head-drag" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel}
        onlostpointercapture={cancel}>{@render header()}</div>
    {:else}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="head" class:hidden-title={hideTitle} onpointerdown={down} onpointermove={move} onpointerup={up}
        onpointercancel={cancel} onlostpointercapture={cancel}>
        <h2 id="{uid}-title" class:visually-hidden={hideTitle}>{title}</h2>
        {#if !noClose}<button type="button" class="btn btn-icon" aria-label={m.common.close} onclick={() => dialog?.close?.()}><Icon
              name="x" size={18} /></button>{/if}
      </div>
    {/if}
    <div class="content scroll-quiet">{@render children()}</div>
    {#if footer}<div class="foot">{@render footer()}</div>{/if}
  </div>{/if}
</dialog>

<style>
  dialog:focus {
    outline: none;
  }
  dialog {
    width: min(var(--w), calc(100vw - 32px));
    max-width: none;
    max-height: calc(100dvh - 48px);
    padding: 0;
    overflow: hidden;
    border: 0;
    border-radius: var(--r-sheet);
    background: var(--pop);
    color: var(--tx);
    box-shadow: var(--shadow-pop);
    opacity: 0;
    transform: scale(0.98);
    transition:
      opacity var(--t-exit) var(--ease-in),
      transform var(--t-exit) var(--ease-in),
      overlay var(--t-exit) allow-discrete,
      display var(--t-exit) allow-discrete;
  }
  dialog.tone-modal {
    background: var(--modal);
  }
  dialog[open] {
    opacity: 1;
    transform: none;
    transition-duration: var(--t-modal);
    transition-timing-function: var(--ease-out);
  }
  @starting-style {
    dialog[open] {
      opacity: 0;
      transform: scale(0.98);
    }
  }
  /* The scrim: its colour and a small fixed blur, faded in and out as one layer by opacity (the blur radius
     itself never animates). */
  dialog::backdrop {
    background: var(--scrim);
    -webkit-backdrop-filter: blur(4px);
    backdrop-filter: blur(4px);
    opacity: 0;
    transition:
      opacity var(--t-exit) ease,
      overlay var(--t-exit) allow-discrete,
      display var(--t-exit) allow-discrete;
  }
  dialog[open]::backdrop {
    opacity: 1;
    transition-duration: var(--t-enter);
  }
  @starting-style {
    dialog[open]::backdrop {
      opacity: 0;
    }
  }
  .body {
    display: flex;
    flex-direction: column;
    height: 100%;
    max-height: inherit;
    padding: 22px 24px 24px;
  }
  .grab-zone {
    display: none;
  }
  .head-drag {
    display: contents;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin: 0 -4px 12px 0;
  }
  .head.hidden-title {
    justify-content: flex-end;
    margin-bottom: 4px;
  }
  h2 {
    margin: 0;
    font-size: 20px;
    font-weight: 600;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
  }
  .content {
    flex: 1;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    /* Room for focus rings at the edges of a scrolling region. */
    margin: 0 -4px;
    padding: 0 4px 2px;
  }
  /* A scroller the browser focuses on open (short phones) says so quietly, inside its box: never a ring round the sheet. */
  .content:focus-visible {
    outline: 1px solid var(--line);
    outline-offset: -1px;
    box-shadow: none;
  }
  .foot {
    padding-top: 16px;
  }

  /* The phone bottom sheet. */
  @media (max-width: 1023px) {
    dialog.v-auto,
    dialog.v-sheet {
      width: 100%;
      max-height: calc(100dvh - 56px);
      margin: auto 0 0;
      border-radius: var(--r-sheet) var(--r-sheet) 0 0;
      background: var(--sheet);
      /* Lifted off the page: a lit top edge and a soft shadow thrown upwards. */
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.06),
        0 -12px 40px rgba(0, 0, 0, 0.5);
      opacity: 1;
      transform: translateY(100%);
      transition:
        transform var(--t-sheet-out) var(--ease-in),
        overlay var(--t-sheet-out) allow-discrete,
        display var(--t-sheet-out) allow-discrete;
    }
    dialog.v-auto[open],
    dialog.v-sheet[open] {
      transform: translateY(var(--drag));
      transition-duration: var(--t-sheet-in);
      transition-timing-function: var(--ease-sheet);
    }
    @starting-style {
      dialog.v-auto[open],
      dialog.v-sheet[open] {
        transform: translateY(100%);
      }
    }
    dialog.tall {
      height: calc(100dvh - 56px);
    }
    dialog.dragging[open] {
      transition: none;
    }
    .body {
      /* Footer actions sit above the home indicator; a landscape notch never covers the edges. */
      padding: 0 max(18px, env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) max(18px, env(safe-area-inset-left));
    }
    .head-drag {
      display: contents;
    }
    /* A vertical pan on a custom header is the sheet's (a horizontal one stays the content's: a chip row). */
    .head-drag > :global(*) {
      touch-action: pan-x;
    }
    .grab-zone {
      display: grid;
      place-items: center;
      height: 28px;
      margin: 0 -18px 4px;
      touch-action: none;
      cursor: grab;
    }
    .grab {
      width: 40px;
      height: 5px;
      border-radius: 3px;
      background: var(--field);
      transition:
        background-color var(--t-state) ease,
        transform var(--t-state) var(--ease-out);
    }
    /* Held: the bar lights and widens a little, so the sheet is felt to be in hand. */
    dialog.dragging .grab {
      background: var(--mu);
      transform: scaleX(1.15);
    }
    /* The title row drags too; a vertical pan there never scrolls anything. */
    .head {
      touch-action: none;
    }
    h2 {
      font-size: 17px;
    }
  }
  @media (min-width: 1024px) {
    dialog.v-sheet {
      margin: auto auto 0;
      border-radius: var(--r-sheet) var(--r-sheet) 0 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    dialog.dragging .grab {
      transform: none;
    }
    dialog,
    dialog[open],
    dialog.v-auto,
    dialog.v-sheet {
      transform: none !important;
      transition-property: opacity, overlay, display;
    }
  }
</style>
