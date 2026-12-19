<script lang="ts">
  import '../app.css';
  import geistLatin from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url';
  import { pwaInfo } from 'virtual:pwa-info';
  import { afterNavigate, goto, onNavigate } from '$app/navigation';
  import { navigating, page } from '$app/state';
  import { setLoginRequiredHandler } from '#lib/api/client.js';
  import { startAppUpdates } from '#lib/appUpdate.js';
  import { loginHref } from '#lib/auth.js';
  import AwaySheet from '#lib/components/AwaySheet.svelte';
  import Banner from '#lib/components/Banner.svelte';
  import { settingsNav } from '#lib/components/settings/SettingsHeader.svelte';
  import ChartDefs from '#lib/components/ChartDefs.svelte';
  import Sidebar from '#lib/components/Sidebar.svelte';
  import TabBar from '#lib/components/TabBar.svelte';
  import Toasts from '#lib/components/Toasts.svelte';
  import { initLocale, m } from '#lib/i18n/index.js';
  import { reducedMotion, T } from '#lib/motion.js';
  import { isActive, NAV, ROUTES, sheetOnly } from '#lib/paths.js';
  import RoomSheet from '#lib/components/room/RoomSheet.svelte';
  import { alerts } from '#lib/stores/alerts.svelte.js';
  import { announcer } from '#lib/stores/announcer.svelte.js';
  import { auth } from '#lib/stores/auth.svelte.js';
  import { house } from '#lib/stores/house.svelte.js';
  import { connectStream } from '#lib/stores/stream.js';
  import { devicePrefs } from '#lib/stores/devicePrefs.svelte.js';

  // Once per app start: the stored choice, else the browser's languages; reactive from here on.
  initLocale();

  let { children } = $props();
  let now = $state(Date.now());
  /** The browser's own word on the network: the banner turns neutral « Hors connexion » at once. */
  let offline = $state(typeof navigator !== 'undefined' && navigator.onLine === false);
  $effect(() => {
    const on = () => (offline = navigator.onLine === false);
    addEventListener('online', on);
    addEventListener('offline', on);
    return () => {
      removeEventListener('online', on);
      removeEventListener('offline', on);
    };
  });
  // The nav's alert dot reads the list on every page, not only where the alerts are shown.
  $effect(() => {
    if (!bare) alerts.ensure();
  });
  // The banner's stages (60 s quiet, 3 min bad) need a finer clock while the stream is down.
  $effect(() => {
    if (bare) return;
    const t = setInterval(() => (now = Date.now()), house.connection === 'open' && !offline ? 30_000 : 5_000);
    return () => clearInterval(t);
  });
  let manifestLink = $derived(pwaInfo ? pwaInfo.webManifest.linkTag : '');
  /** The login screen stands alone: no shell, no stream. */
  let bare = $derived(page.url.pathname === ROUTES.login);
  /** « Écran maison » on Maison: no sidebar, rail or tab bar (its own footer leads elsewhere), so the shell is the
   * same at every width and orientation and nothing swaps under the finger at 1024 or 1280 px (TABLET §1). */
  let wall = $derived(devicePrefs.wallMode && page.url.pathname === ROUTES.rooms);

  function toLogin(held = auth.loggedIn === true) {
    // A session this screen held has ended (not a first visit): the login says « session expirée ».
    const expired = held;
    auth.clearSession();
    if (page.url.pathname !== ROUTES.login) void goto(loginHref(page.url, false, expired), { replace: true });
  }

  // The static first-paint shell in app.html (a fixed overlay, so removing it moves nothing): it fades out over
  // the app's own skeletons, which sit where its ghosts were; at once under reduced motion.
  $effect(() => {
    const shell = document.getElementById('kv-shell');
    if (!shell) return;
    if (reducedMotion()) return shell.remove();
    shell.style.pointerEvents = 'none';
    shell.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T.exit, easing: 'ease', fill: 'forwards' }).finished.then(
      () => shell.remove(),
      () => shell.remove()
    );
  });

  // iOS Safari applies `:active` (every press state) only on a page that listens to touches: one passive no-op.
  $effect(() => {
    const none = () => {};
    document.addEventListener('touchstart', none, { passive: true });
    return () => document.removeEventListener('touchstart', none);
  });

  // The service worker: a new version is looked for at load, when the tab comes back and every hour, and never
  // reloads the page under the owner's finger (`#lib/appUpdate.js`).
  $effect(() => {
    if (!pwaInfo) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('virtual:pwa-register').then(({ registerSW }) => {
      if (!cancelled) stop = startAppUpdates(registerSW);
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  });

  $effect(() => {
    setLoginRequiredHandler(toLogin);
    return () => setLoginRequiredHandler(null);
  });

  $effect(() => {
    if (bare) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    // false → the login screen; null (Kelvin unreachable) → the offline shell and its banner; undefined → the
    // answer predates a login or logout (CODE §4), which already moved the screen: act on nothing.
    void auth.refresh().then((ok) => {
      if (cancelled || ok === undefined) return;
      if (ok === false) return toLogin();
      stop = connectStream(house, {
        onError: () => {
          // Read before the refresh: its answer already says « logged out », and the session this screen held must
          // still land on « session expirée » (a wall display then shows its neutral reconnect).
          const held = auth.loggedIn === true;
          const gen = auth.generation;
          void auth.refresh().then((still) => {
            // The stream was torn down, or the session changed meanwhile: this answer is about another session.
            if (cancelled || still === undefined || auth.generation !== gen) return;
            if (still === false) toLogin(held);
          });
        }
      });
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  });

  // Page changes cross-fade under a still sidebar, tab bar and banner (view-transition names below).
  // Opening or closing the room sheet (`?sheet=`) is not a page change: the sheet has its own motion.
  // The change says where it goes (`html[data-nav]`, app.css): between two nav sections a short cross-fade (`tab`),
  // one level deeper in a section a push from the right on a phone (`push`), back up its mirror (`pop`); anything
  // else keeps the fade and rise. The attribute lives only as long as the transition.
  let navSeq = 0;
  onNavigate((navigation) => {
    if (!document.startViewTransition || reducedMotion()) return;
    if (sheetOnly(navigation.from?.url, navigation.to?.url)) return;
    const kind = navKind(navigation.from?.url.pathname, navigation.to?.url.pathname);
    const root = document.documentElement;
    const mine = ++navSeq;
    return new Promise((resolve) => {
      if (kind) root.dataset.nav = kind;
      else delete root.dataset.nav;
      const vt = document.startViewTransition(async () => {
        resolve();
        await navigation.complete;
      });
      void vt.finished.finally(() => {
        if (mine === navSeq) delete root.dataset.nav;
      });
    });
  });

  function navKind(from: string | undefined, to: string | undefined): 'tab' | 'push' | 'pop' | null {
    if (!from || !to || from === to) return null;
    const section = (p: string) => NAV.find((n) => isActive(p, n.href))?.href ?? null;
    const [a, b] = [section(from), section(to)];
    if (!a || !b) return null;
    if (a !== b) return 'tab';
    const depth = (p: string) => p.split('/').filter(Boolean).length;
    const d = depth(to) - depth(from);
    return d > 0 ? 'push' : d < 0 ? 'pop' : null;
  }

  // SvelteKit leaves focus on <body> after a navigation: start keyboard users at the new page's title instead of
  // the top of the sidebar. Focus already inside the new page, or in a dialog, stays. The page that leaves may stay
  // in main for its outro, link and h1 included: until it is gone, its focused link is not « kept » and its h1
  // is not the new one, so the move waits for main to hold one h1 (at most a second). The room sheet opening or
  // closing over the page is not a page change (the sheet moves focus itself).
  afterNavigate(({ type, from, to }) => {
    // « ‹ Réglages » goes back in history only when the entry behind is the overview (SettingsHeader).
    if (to) settingsNav(from?.url ?? null, to.url, type);
    if (type === 'enter' || to?.url.hash) return;
    if (sheetOnly(from?.url, to?.url)) return;
    const main = document.getElementById('content');
    if (!main) return;
    const clicked = document.activeElement;
    // The old page is still there: two h1, or the focused element (the link that was followed) still in main.
    const leaving = () => main.querySelectorAll('h1').length > 1 || (!!clicked && clicked.isConnected && main.contains(clicked));
    const land = () => {
      const a = document.activeElement;
      if (a && a !== document.body && a.isConnected && (main.contains(a) || a.closest('dialog, [role="dialog"], [popover]'))) return;
      const h1 = main.querySelector<HTMLElement>('h1');
      if (!h1) return;
      h1.tabIndex = -1;
      h1.focus({ preventScroll: true });
    };
    if (!leaving()) return land();
    const watch = new MutationObserver(() => {
      if (leaving()) return;
      stop();
      land();
    });
    // Still there after a second: it was not leaving (a control of a layout both pages share); it keeps focus.
    const timer = setTimeout(() => stop(), 1000);
    const stop = () => {
      watch.disconnect();
      clearTimeout(timer);
    };
    watch.observe(main, { childList: true, subtree: true });
  });

  // A route chunk on a slow network: a thin bar after 150 ms, so a fast navigation shows nothing.
  let loadingRoute = $state(false);
  $effect(() => {
    if (!navigating.to) return;
    const t = setTimeout(() => (loadingRoute = true), 150);
    return () => {
      clearTimeout(t);
      loadingRoute = false;
    };
  });
</script>

<svelte:head>
  <link rel="preload" as="font" type="font/woff2" href={geistLatin} crossorigin="anonymous" />
  {@html manifestLink}
</svelte:head>

{#if bare}
  {@render children()}
{:else}
  <a class="skip" href="#content">{m.nav.skip}</a>
  {#if loadingRoute}<div class="progress" aria-hidden="true"></div>{/if}
  <div class="app" class:wall>
    {#if !wall}<div class="side"><Sidebar {now} /></div>{/if}
    <div class="main">
      <Banner connection={house.connection} status={house.status} {now} {offline} lostAt={house.lostAt} dataAt={house.dataAt} />
      <main id="content" tabindex="-1">{@render children()}</main>
    </div>
  </div>
  {#if !wall}<div class="tabs"><TabBar /></div>{/if}
  <!-- The Absence sheet (UX batch 8): one instance, opened from wherever the user is. -->
  <AwaySheet />
  <!-- The room sheet (`?sheet=<id>`): one instance, over whatever page is under it. -->
  <RoomSheet />
  <!-- The charts' shared SVG defs (hatches): every route but Login draws a chart or a swatch. -->
  <ChartDefs />
{/if}
<Toasts />
<div class="visually-hidden" role="status" aria-live="polite">{announcer.polite}</div>
<div class="visually-hidden" aria-live="assertive">{announcer.assertive}</div>

<style>
  .app {
    display: grid;
    grid-template-columns: 1fr;
    min-height: 100dvh;
  }
  .side {
    display: none;
    view-transition-name: sidebar;
  }
  /* The chrome is not part of a page change: no cross-fade of its own. Only the new (live) image is shown, so
     the selection mark is seen sliding to the new page's item while the page settles in. */
  :global(::view-transition-old(sidebar)),
  :global(::view-transition-old(tabbar)) {
    display: none;
  }
  :global(::view-transition-new(sidebar)),
  :global(::view-transition-new(tabbar)) {
    animation: none;
  }
  /* Phone: the 16 px gutter, clear of the tab bar. Desktop: 28 × 32 (spec §1). */
  /* viewport-fit=cover: a landscape iPhone puts its notch and rounded corners in the side insets. */
  main {
    padding: 12px max(var(--gutter), env(safe-area-inset-right)) calc(var(--tabbar-h) + 28px + env(safe-area-inset-bottom))
      max(var(--gutter), env(safe-area-inset-left));
    max-width: 1480px;
    min-width: 0;
  }
  main:focus {
    outline: none;
  }
  .skip {
    position: fixed;
    top: 8px;
    left: 8px;
    z-index: 50;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 14px;
    border-radius: var(--r-pill);
    background: var(--tx);
    color: var(--bg);
    font-weight: 600;
    text-decoration: none;
    transform: translateY(-200%);
  }
  .skip:focus-visible {
    transform: none;
  }
  .progress {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
    z-index: 40;
    overflow: hidden;
    view-transition-name: progress;
  }
  .progress::after {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--tx);
    transform-origin: left;
    animation: progress 1.6s var(--ease-out) infinite;
  }
  @keyframes progress {
    from {
      transform: translateX(-100%) scaleX(0.4);
    }
    to {
      transform: translateX(100%) scaleX(0.4);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .progress::after {
      animation: none;
      opacity: 0.6;
    }
  }
  @media (min-width: 1024px) {
    .app {
      grid-template-columns: var(--side-w) minmax(0, 1fr);
    }
    .side {
      display: block;
    }
    .tabs {
      display: none;
    }
    main {
      padding: var(--page-pad-y) var(--page-pad-x);
    }
    .progress {
      left: var(--side-w);
    }
  }
  /* 1024–1279 px: the sidebar is a rail (Sidebar.svelte), so the page is not squeezed. */
  @media (min-width: 1024px) and (max-width: 1279px) {
    .app {
      grid-template-columns: var(--rail-w) minmax(0, 1fr);
    }
    .progress {
      left: var(--rail-w);
    }
  }
  .skip {
    margin: env(safe-area-inset-top) 0 0 env(safe-area-inset-left);
  }
  /* The wall display: one column at every width, the same padding in both orientations, clear of the safe areas. */
  .app.wall {
    grid-template-columns: minmax(0, 1fr);
  }
  .progress:has(+ .app.wall) {
    left: 0;
  }
  .app.wall main {
    max-width: none;
    padding: max(20px, env(safe-area-inset-top)) max(24px, env(safe-area-inset-right)) max(24px, env(safe-area-inset-bottom))
      max(24px, env(safe-area-inset-left));
  }
</style>
