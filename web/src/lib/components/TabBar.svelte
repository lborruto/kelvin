<!-- The phone tab bar (Tableau spec §2): Maison · Programme · Énergie · Réglages, 24 px glyphs over 11 px labels, the
     current tab in ink (and heavier: not colour alone). One pill floating over the page, 12 px in from the edges and
     clear of the home indicator, so the page runs on under it; a raised pill concentric with it sits behind the
     current tab and slides to the next one (`thumb` in #lib/motion: no travel on first paint). The alert dot sits on
     Maison's glyph, only for a must-fix alert; the count is in the name. Rooms are reached from the Maison cards. It
     carries the view-transition name itself (its wrapper has no box), so it stays put, and live, through a page
     change. -->
<script lang="ts">
  import { page } from '$app/state';
  import { m } from '#lib/i18n/index.js';
  import { thumb } from '#lib/motion.js';
  import { ALERT_KEY, NAV_ICON } from '#lib/nav.js';
  import { navAlerts } from '#lib/navAlerts.js';
  import { isActive, NAV } from '#lib/paths.js';
  import { alerts } from '#lib/stores/alerts.svelte.js';
  import Icon from './Icon.svelte';

  let dot = $derived(navAlerts(alerts.summary, alerts.list));
</script>

<!-- The page fades out under the bar, so no half-cut line shows around it. -->
<div class="fade" aria-hidden="true"></div>
<nav class="tabbar" aria-label={m.nav.label} use:thumb={'[aria-current="page"]'}>
  {#each NAV as t (t.href)}
    {@const flag = t.key === ALERT_KEY && dot.count > 0}
    <a href={t.href} aria-current={isActive(page.url.pathname, t.href) ? 'page' : undefined}
      aria-label={flag ? m.nav.alerts(m.nav[t.key], dot.count) : undefined}><span class="ic"><Icon name={NAV_ICON[t.key]} size={24} />{#if flag && dot.bad}<span
            class="dot" aria-hidden="true"></span>{/if}</span><span class="lb">{m.nav[t.key]}</span></a>
  {/each}
</nav>

<style>
  .fade {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 19;
    height: calc(var(--tabbar-h) + 22px + env(safe-area-inset-bottom));
    background: linear-gradient(to top, var(--bg) 22%, transparent);
    pointer-events: none;
  }
  .tabbar {
    position: fixed;
    /* Standalone (home-screen) iPhones: above the home indicator, without the full inset under a floating bar. */
    bottom: max(12px, calc(env(safe-area-inset-bottom) - 8px));
    left: max(12px, env(safe-area-inset-left));
    right: max(12px, env(safe-area-inset-right));
    z-index: 20;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    max-width: 460px;
    margin-inline: auto;
    padding: 4px;
    border-radius: var(--r-pill);
    background: color-mix(in srgb, var(--s1) 86%, transparent);
    -webkit-backdrop-filter: blur(18px);
    backdrop-filter: blur(18px);
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.06),
      inset 0 1px 0 rgba(255, 255, 255, 0.05),
      0 12px 32px rgba(0, 0, 0, 0.6);
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    view-transition-name: tabbar;
  }
  /* The selection pill: the current tab's own box, raised (top highlight, offset soft shadow). */
  .tabbar::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    width: var(--th-w, 0);
    height: var(--th-h, 0);
    border-radius: var(--r-pill);
    background: var(--s3);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.07),
      0 4px 12px -4px rgba(0, 0, 0, 0.6);
    transform: translate(var(--th-x, 0), var(--th-y, 0));
    opacity: 0;
    pointer-events: none;
  }
  .tabbar:global([data-thumb='set'])::before,
  .tabbar:global([data-thumb='live'])::before {
    opacity: 1;
  }
  .tabbar:global([data-thumb='live'])::before {
    transition: transform var(--t-move) var(--ease-out);
  }
  a {
    position: relative;
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 3px;
    min-width: 0;
    min-height: 54px;
    border-radius: var(--r-pill);
    color: var(--mu);
    text-decoration: none;
    font-size: 11px;
    font-weight: 500;
    touch-action: manipulation;
    transition: color var(--t-state) ease;
  }
  a[aria-current='page'] {
    color: var(--tx);
    font-weight: 600;
  }
  /* A touch answers at once: the glyph dips, the label lights. */
  a:active {
    color: var(--tx);
  }
  a:active .ic {
    transform: scale(0.9);
  }
  a:focus-visible {
    outline-offset: -3px;
  }
  .lb {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* The alert dot at the glyph's top-right, ringed in the bar's colour: the item never changes size. */
  .ic {
    position: relative;
    display: grid;
    transition: transform var(--t-press) ease;
  }
  .dot {
    position: absolute;
    top: 0;
    right: -4px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--bad);
    box-shadow: 0 0 0 2px var(--s1);
  }
  /* Typing: iOS keeps the layout viewport under the keyboard, so a fixed bar would ride up over the field or
     float mid-screen. While a text field has focus the bar steps down out of the way (fixed: nothing reflows)
     and comes back when the keyboard goes. Pickers (date, time, select) keep it. */
  .tabbar {
    transition: transform var(--t-enter) var(--ease-out), visibility 0s;
  }
  :global(
      html:has(
          :is(
              input:not([type='checkbox'], [type='radio'], [type='range'], [type='button'], [type='submit'], [type='date'], [type='time'], [type='color'], [type='file']),
              textarea,
              [contenteditable='true']
            ):focus
        )
    )
    .tabbar {
    transform: translateY(calc(100% + 40px));
    visibility: hidden;
    transition:
      transform var(--t-exit) var(--ease-in),
      visibility 0s var(--t-exit);
  }
  /* A phone on its side (short viewport): iOS's compact tab bar, the label beside the glyph, a shorter bar. */
  @media (orientation: landscape) and (max-height: 500px) {
    .tabbar {
      bottom: max(8px, calc(env(safe-area-inset-bottom) - 8px));
    }
    a {
      grid-auto-flow: column;
      grid-auto-columns: max-content;
      justify-content: center;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      font-size: 12px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .tabbar:global([data-thumb='live'])::before {
      transition: none;
    }
    a:active .ic {
      transform: none;
    }
    .tabbar,
    :global(html:has(:is(input, textarea, [contenteditable='true']):focus)) .tabbar {
      transition: opacity var(--t-state) ease, visibility 0s;
    }
    :global(
        html:has(
            :is(
                input:not([type='checkbox'], [type='radio'], [type='range'], [type='button'], [type='submit'], [type='date'], [type='time'], [type='color'], [type='file']),
                textarea,
                [contenteditable='true']
              ):focus
          )
      )
      .tabbar {
      transform: none;
      opacity: 0;
    }
  }
</style>
