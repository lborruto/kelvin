<!-- A Réglages page header (Tableau §4 « Réglages », mockups section 5): on a sub-page « ‹ Réglages » above
     the title; the title is the page h1 (`.t-page`: 32 phone / 30 desktop); one muted line under it (a plain
     state, or a SourceLine-like snippet) that holds its height from the first paint; actions on the right.
     On a sub-page the back link lives in a sticky 44 px bar (the iOS large title): at rest it is only the link, where
     it always was; once the page scrolls the bar takes the page ground and a hairline, and when the h1 has gone
     under it the page's small title fades in beside the link (aria-hidden: the h1 stays the heading). The link
     goes back in history when the previous entry is the overview (its scroll comes back), else it is a plain link.
     The bar and the header share the first row of the page's grid, so the bar adds no gap and no height. -->
<script lang="ts" module>
  import { ROUTES } from '#lib/paths.js';

  // « ‹ Réglages » is Back when the entry before this one is the overview: the sub-page was entered from /home in
  // this session (a link, or Back then Forward) and the reader is still on that entry (a room sheet opened and
  // closed over it is fine). A cold open, a reload, an entry from elsewhere (a Maison chip) or a later entry of its
  // own keep the plain link. The root layout reports every navigation (its afterNavigate): the header itself mounts
  // after the navigation that brought it.
  let entry: string | null = null;
  const nav = $state({ overviewBehind: false });
  export function settingsNav(from: URL | null, to: URL, type: string) {
    if (type !== 'enter' && from?.pathname === ROUTES.home && to.pathname.startsWith(`${ROUTES.home}/`)) entry = to.href;
    else if (entry && new URL(entry).pathname !== to.pathname) entry = null;
    nav.overviewBehind = entry === to.href;
  }
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { onNavigate } from '$app/navigation';
  import { m } from '#lib/i18n/index.js';
  import Icon from '../Icon.svelte';

  interface Props {
    title: string;
    /** A sub-page: the way back to the overview first. */
    back?: boolean;
    /** The one-line state under the title (null keeps the line's height: a skeleton). */
    state?: string | null;
    /** Replaces the plain state line. */
    stateLine?: Snippet;
    actions?: Snippet;
    /** `home-<section>`: the title travels from the overview card (view transition). */
    vt?: string;
    /** No state line at all (Compte). */
    bare?: boolean;
  }
  let { title, back = false, state: stateText = null, stateLine, actions, vt, bare = false }: Props = $props();

  // A page that leaves may stay in the DOM for a moment (a child's exit transition holds it), next to the page
  // that arrives: two elements would then carry the same view-transition-name and the browser would drop the whole
  // page transition. Once the DOM has changed, the one that is leaving gives its name up.
  let named: HTMLElement | undefined;
  onNavigate((nav) => {
    if (nav.from?.url.pathname === nav.to?.url.pathname) return;
    return () => {
      named?.style.setProperty('view-transition-name', 'none');
    };
  });

  function backClick(e: MouseEvent) {
    if (!nav.overviewBehind || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    history.back();
  }

  // A grid page puts its row gap after the bar too: the header takes it back, so the bar adds no height at all.
  // (Sticky needs the bar as the page's own child: a grid area or the header would hold it in place.)
  function netZero(bar: HTMLElement) {
    const set = () => {
      const p = bar.parentElement;
      const g = p && getComputedStyle(p).display.includes('grid') ? parseFloat(getComputedStyle(p).rowGap) || 0 : 0;
      (bar.nextElementSibling as HTMLElement | null)?.style.setProperty('--after-gap', `${g}px`);
    };
    set();
    addEventListener('resize', set);
    return { destroy: () => removeEventListener('resize', set) };
  }

  // The bar: stuck once the header reaches it, the small title once the h1 has gone under it. Both are read against
  // the bar's own top (under the Banner: --banner-h), and read again when the Banner opens or closes.
  let headerEl = $state<HTMLElement>();
  let stuck = $state(false);
  let titled = $state(false);
  $effect(() => {
    const sh = headerEl;
    const h1 = named;
    if (!back || !sh || !h1 || typeof IntersectionObserver === 'undefined') return;
    let ios: IntersectionObserver[] = [];
    const watch = () => {
      for (const io of ios) io.disconnect();
      const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--banner-h')) || 0;
      const stick = new IntersectionObserver(
        ([e]) => (stuck = e.intersectionRatio < 1 && e.boundingClientRect.top < (e.rootBounds?.top ?? 0) + 1),
        { rootMargin: `${-(top + 12)}px 0px 0px 0px`, threshold: [0, 1] }
      );
      const name = new IntersectionObserver(
        ([e]) => (titled = !e.isIntersecting && e.boundingClientRect.bottom <= (e.rootBounds?.top ?? 0) + 1),
        { rootMargin: `${-(top + 44)}px 0px 0px 0px`, threshold: 0 }
      );
      stick.observe(sh);
      name.observe(h1);
      ios = [stick, name];
    };
    watch();
    const banner = new MutationObserver(watch);
    banner.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    return () => {
      banner.disconnect();
      for (const io of ios) io.disconnect();
    };
  });

</script>

{#if back}
  <div class="bar" class:stuck class:titled use:netZero>
    <a class="back" href={ROUTES.home} onclick={backClick}><Icon name="chevron-left" size={18} />{m.nav.home}</a>
    <span class="small" aria-hidden="true">{title}</span>
  </div>
{/if}
<header class="sh" class:sub={back} bind:this={headerEl}>
  <div class="row">
    <h1 bind:this={named} class="t-page" style:view-transition-name={vt}>{title}</h1>
    {#if actions}<div class="actions">{@render actions()}</div>{/if}
  </div>
  {#if stateLine}<div class="state">{@render stateLine()}</div>
  {:else if !bare}<p class="state">{#if stateText !== null}<span class="in">{stateText}</span>{:else}<span class="skeleton sk-line" aria-hidden="true"></span>{/if}</p>{/if}
</header>

<style>
  .sh {
    display: grid;
    gap: 4px;
    margin-bottom: 20px;
    min-width: 0;
  }
  /* The bar's margins cancel its height and the header takes back the page's row gap after it (`netZero`), so the
     header keeps the room the link always took (32 px, 6 px up, then the 4 px gap): the link sits where it sat. */
  .sh.sub {
    margin-top: calc(-1 * var(--after-gap, 0px));
    padding-top: 30px;
  }
  .bar {
    --bar-l: max(var(--gutter), env(safe-area-inset-left));
    --bar-r: max(var(--gutter), env(safe-area-inset-right));
    position: sticky;
    top: var(--banner-h, 0px);
    z-index: 10;
    align-self: start;
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    height: calc(44px + env(safe-area-inset-top));
    margin: calc(-12px - env(safe-area-inset-top)) calc(-1 * var(--bar-r)) -32px calc(-1 * var(--bar-l));
    padding: env(safe-area-inset-top) var(--bar-r) 0 var(--bar-l);
    pointer-events: none;
  }
  /* The ground and its hairline, only once stuck (the page scrolls under it). */
  .bar::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    background: var(--bg);
    box-shadow: 0 1px 0 var(--line);
    opacity: 0;
    transition: opacity var(--t-state) ease;
  }
  .bar.stuck::before {
    opacity: 1;
  }
  .bar > * {
    pointer-events: auto;
  }
  .small {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--tx);
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
    opacity: 0;
    transition: opacity var(--t-state) ease;
    pointer-events: none;
  }
  .bar.titled .small {
    opacity: 1;
  }
  .back {
    position: relative;
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    justify-self: start;
    min-height: 32px;
    margin: -6px 0 0 -4px;
    color: var(--mu);
    font-size: 15px;
    text-decoration: none;
  }
  .back::before {
    content: '';
    position: absolute;
    inset: -6px 0;
  }
  .bar .back {
    margin: 0 0 0 -4px;
  }
  .back:focus-visible {
    outline-offset: 0;
    border-radius: var(--r-input);
  }
  @media (hover: hover) {
    .back:hover {
      color: var(--tx);
    }
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
  }
  h1 {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
  }
  .state {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    min-height: 21px;
    margin: 0;
    color: var(--mu);
    font-size: 15px;
    line-height: 21px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  p.state {
    display: block;
  }
  /* The state takes the skeleton's place with a quiet fade (opacity only: the line never moves). */
  .in,
  .state > :global(:not(.skeleton)) {
    animation: kv-fade-in var(--t-enter) var(--ease-out) backwards;
  }
  .state .skeleton {
    display: inline-block;
    width: 12rem;
    height: 14px;
  }
  /* Desktop: the page's own 32 px sides. */
  @media (min-width: 1024px) {
    .bar {
      --bar-l: var(--page-pad-x);
      --bar-r: var(--page-pad-x);
    }
  }
  @media (max-width: 1023px) {
    .sh {
      margin-bottom: 14px;
    }
    .state {
      font-size: 13.5px;
    }
  }
</style>
