/**
 * The motion system for Svelte transitions. CSS reads the same values from the tokens in app.css
 * (--ease-out, --t-state, --t-enter, --t-exit, --t-morph, --t-data).
 *
 * Svelte transitions run on the Web Animations API, so a CSS media query cannot reach them: every
 * transition takes its duration through `dur()`, which is 0 under reduced motion (and where the
 * browser has no Web Animations API at all).
 */
import type { TransitionConfig } from 'svelte/transition';

export const T = { press: 100, state: 160, modal: 180, move: 200, enter: 220, exit: 150, morph: 250, data: 360, focal: 520 } as const;

const REDUCE = '(prefers-reduced-motion: reduce)';

/** True when animations should not move: the user asked for reduced motion, or nothing can animate. */
export function reducedMotion(): boolean {
  if (typeof matchMedia !== 'function' || typeof Element === 'undefined') return true;
  if (typeof Element.prototype.animate !== 'function') return true;
  return matchMedia(REDUCE).matches;
}

/** A Svelte transition duration: `ms`, or 0 under reduced motion. */
export const dur = (ms: number): number => (reducedMotion() ? 0 : ms);

/** cubic-bezier(x1, y1, x2, y2) as an easing function (Newton–Raphson on x, then y). */
function bezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const x = (t: number) => ((ax * t + bx) * t + cx) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  const y = (t: number) => ((ay * t + by) * t + cy) * t;
  return (p: number) => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    let t = p;
    for (let i = 0; i < 6; i++) {
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= (x(t) - p) / d;
    }
    return y(Math.min(1, Math.max(0, t)));
  };
}

/** --ease-out: a confident deceleration for arrivals. */
export const easeOut = bezier(0.16, 1, 0.3, 1);

/** Enter by rising `y` px while fading in; exits use `fade`. Opacity only under reduced motion. */
export function rise(_node: Element, { y = 8, duration = T.enter, delay = 0 } = {}): TransitionConfig {
  if (reducedMotion()) return { duration: 0 };
  return { delay, duration, easing: easeOut, css: (t, u) => `opacity: ${t}; transform: translateY(${u * y}px)` };
}

/** A live figure acknowledging an update: dips to 45 % and comes back. Never on first render. */
export function flash(_node: Element, { duration = 400 } = {}): TransitionConfig {
  return { duration: dur(duration), easing: easeOut, css: (t) => `opacity: ${0.45 + 0.55 * t}` };
}

/** The delay of the `i`-th sibling of a list that arrives as a list: `step` ms apart, never past `cap` in total. */
export function stagger(i: number, step = 28, cap = 168): number {
  return reducedMotion() ? 0 : Math.min(Math.max(0, i) * step, cap);
}

/**
 * A figure changing value: the new one arrives from the side it moved to (`dir` 1 up, −1 down) while the old one
 * leaves the other way. Used by `Tick`; opacity only under reduced motion (duration 0).
 */
export function roll(
  _node: Element,
  { dir = 1, duration = T.move, leaving = false }: { dir?: number; duration?: number; leaving?: boolean } = {}
): TransitionConfig {
  if (reducedMotion()) return { duration: 0 };
  const sign = (dir >= 0 ? 1 : -1) * (leaving ? -1 : 1);
  return { duration, easing: easeOut, css: (t, u) => `opacity: ${t}; transform: translateY(${sign * u * 0.45}em)` };
}

/**
 * A sliding selection mark. The action measures the child matching `selector` (the checked segment, the current
 * nav item) and writes its box on the node as `--th-x`, `--th-y`, `--th-w`, `--th-h` (px, relative to the node);
 * the component draws one absolutely positioned mark from them and transitions its transform. `data-thumb` is
 * `none` when nothing matches, `set` on the first measure (place it without travel) and `live` afterwards.
 */
export function thumb(node: HTMLElement, selector: string): { update: (s: string) => void; destroy: () => void } {
  let sel = selector;
  let seen = false;
  let box = '';
  const measure = () => {
    const el = node.querySelector<HTMLElement>(sel);
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      node.dataset.thumb = 'none';
      seen = false;
      return;
    }
    // Offsets ignore transforms (a modal scaling in); a child positioned by another box falls back to rects.
    let x: number, y: number, w: number, h: number;
    if (el.offsetParent === node) {
      [x, y, w, h] = [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight];
    } else {
      const a = node.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      [x, y, w, h] = [b.left - a.left + node.scrollLeft, b.top - a.top + node.scrollTop, b.width, b.height];
    }
    if (!w && !h) return;
    const next = `${x},${y},${w},${h}`;
    if (next === box && seen) return;
    box = next;
    node.style.setProperty('--th-x', `${x}px`);
    node.style.setProperty('--th-y', `${y}px`);
    node.style.setProperty('--th-w', `${w}px`);
    node.style.setProperty('--th-h', `${h}px`);
    node.dataset.thumb = seen ? 'live' : 'set';
    seen = true;
  };
  measure();
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
  ro?.observe(node);
  const mo =
    typeof MutationObserver === 'function'
      ? new MutationObserver(measure)
      : null;
  mo?.observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-checked', 'aria-current', 'aria-selected', 'class'] });
  return {
    update(s: string) {
      sel = s;
      measure();
    },
    destroy() {
      ro?.disconnect();
      mo?.disconnect();
    }
  };
}

/** A floating card arriving: fades and grows from `origin` (the corner nearest its trigger). Fade only when leaving. */
export function pop(_node: Element, { from = 0.96, duration = T.modal, origin = 'top' }: { from?: number; duration?: number; origin?: string } = {}): TransitionConfig {
  if (reducedMotion()) return { duration: 0 };
  return { duration, easing: easeOut, css: (t) => `opacity: ${t}; transform: scale(${from + (1 - from) * t}); transform-origin: ${origin}` };
}

/** The held dial knob's detent: one pulse of its cap each time the value crosses a step (ms). */
export const DETENT_MS = 90;

/**
 * Marks a press on touch DOWN: `data-pressed` from `pointerdown` until the pointer lifts, leaves or the browser takes
 * it (a scroll), so the press style shows at once on a finger too, where `:active` may wait. Styling only: what the
 * press does stays with the caller (a −/+ step still comes on the release).
 */
export function pressable(node: HTMLElement): { destroy: () => void } {
  const on = (e: PointerEvent) => {
    if (e.button !== 0 || node.getAttribute('aria-disabled') === 'true') return;
    node.dataset.pressed = '';
  };
  const off = () => delete node.dataset.pressed;
  const ends = ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture', 'blur'] as const;
  node.addEventListener('pointerdown', on);
  for (const t of ends) node.addEventListener(t, off);
  return {
    destroy() {
      node.removeEventListener('pointerdown', on);
      for (const t of ends) node.removeEventListener(t, off);
    }
  };
}
