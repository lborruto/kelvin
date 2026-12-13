<!-- The phone tab bar (Tableau spec §2): Maison · Programme · Énergie · Réglages on --side, 24 px glyphs over
     11 px labels, the current tab in ink (and heavier: not colour alone). The alert dot sits on Maison's glyph,
     only for a must-fix alert; the count is in the name. Rooms are reached from the Maison tiles.
     One raised pill sits behind the current glyph and slides to the next tab (`thumb` in #lib/motion: no travel
     on first paint); the bar itself floats over the page (a soft shadow upwards). It carries the view-transition
     name itself (its wrapper has no box), so it stays put, and live, through a page change. -->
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

<nav class="tabbar" aria-label={m.nav.label} use:thumb={'[aria-current="page"] .ic'}>
  {#each NAV as t (t.href)}
    {@const flag = t.key === ALERT_KEY && dot.count > 0}
    <a href={t.href} aria-current={isActive(page.url.pathname, t.href) ? 'page' : undefined}
      aria-label={flag ? m.nav.alerts(m.nav[t.key], dot.count) : undefined}><span class="ic"><Icon name={NAV_ICON[t.key]} size={24} />{#if flag && dot.bad}<span
            class="dot" aria-hidden="true"></span>{/if}</span><span class="lb">{m.nav[t.key]}</span></a>
  {/each}
</nav>

<style>
  .tabbar {
    position: fixed;
    inset: auto 0 0 0;
    z-index: 20;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    /* Landscape and standalone (home-screen) iPhones: clear of the home indicator and the rounded corners. */
    padding: 6px max(4px, env(safe-area-inset-right)) env(safe-area-inset-bottom) max(4px, env(safe-area-inset-left));
    background: var(--side);
    border-top: 1px solid var(--line);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.03),
      0 -10px 28px rgba(0, 0, 0, 0.45);
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    view-transition-name: tabbar;
  }
  /* The selection pill: 56 × 30 behind the current glyph, raised (top highlight, offset soft shadow). */
  .tabbar::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    width: 56px;
    height: 30px;
    border-radius: 15px;
    background: linear-gradient(#34343a, var(--s2));
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.08),
      0 1px 1px rgba(0, 0, 0, 0.4),
      0 4px 10px -3px rgba(0, 0, 0, 0.6);
    transform: translate(calc(var(--th-x, 0px) + var(--th-w, 0px) / 2 - 28px), calc(var(--th-y, 0px) + var(--th-h, 0px) / 2 - 15px));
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
    gap: 5px;
    min-width: 0;
    min-height: 56px;
    color: var(--fa);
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
    outline-offset: -4px;
    border-radius: 14px;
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
    box-shadow: 0 0 0 2px var(--side);
  }
  @media (prefers-reduced-motion: reduce) {
    .tabbar:global([data-thumb='live'])::before {
      transition: none;
    }
    a:active .ic {
      transform: none;
    }
  }
</style>
