<script lang="ts" module>
  /** Reconnecting stays silent this long (the sidebar ring turns dashed), then a neutral banner. */
  export const QUIET_MS = 60_000;
  /** After this long without Kelvin the banner turns bad and offers « Réessayer ». */
  export const DOWN_MS = 180_000;
</script>

<!-- The connection strip atop the main column (direction-2 §6): the browser offline is neutral at once;
     Kelvin's stream lost is silent for 60 s, then neutral, then bad after 3 min with « Réessayer »;
     Cozytouch unreachable and a refused password stay bad. Every message says how old the data is.
     Audit 2026-12 §5: a second, muted line says the whole house is concerned (« Toutes les pièces : derniers relevés
     connus », and « commandes en pause » while Kelvin is out of reach, when the −/+ are paused), so stale readings
     never read like one room that does not answer (that room's own tile says « Hors ligne »); with nothing cached
     it says there is nothing to show yet. While the house is stale, <html data-stale="house"> lets what shows
     readings mark them. -->
<script lang="ts">
  import type { Status } from '#lib/api/types.js';
  import { m } from '#lib/i18n/index.js';
  import { dur, T } from '#lib/motion.js';
  import { ROUTES } from '#lib/paths.js';
  import { stamp } from '#lib/provenance.js';
  import Icon from './Icon.svelte';

  interface Props {
    connection: 'connecting' | 'open' | 'reconnecting';
    status: Status;
    now: number;
    /** The browser says it is offline (`navigator.onLine`, the window's offline/online events). */
    offline?: boolean;
    /** When Kelvin's stream was lost (epoch ms). */
    lostAt?: number | null;
    /** When Kelvin last sent anything (epoch ms): « données de 21:14 ». */
    dataAt?: number | null;
    /** « Réessayer » once Kelvin has been silent for 3 min. */
    onretry?: () => void;
  }
  let { connection, status, now, offline = false, lostAt = null, dataAt = null, onretry = () => location.reload() }: Props = $props();
  let rejected = $derived(connection === 'open' && !!status.auth_rejected);
  let time = $derived(dataAt != null ? stamp(dataAt, now) : null);
  // Any state but open counts once the stream was lost: a retry ('connecting') never resets the stages.
  let lost = $derived(connection !== 'open' && lostAt != null ? now - lostAt : 0);
  /** Whom it concerns: the whole house with its controls paused (Kelvin out of reach), the whole house's readings
   * (Cozytouch out of reach), or nothing cached on this device yet. */
  type Scope = 'paused' | 'stale' | 'empty';
  // Kelvin out of reach pauses every −/+ (`house.online`), with or without a cache.
  let away = $derived<Scope>(dataAt == null ? 'empty' : 'paused');
  let shown = $derived.by((): { tone: 'neutral' | 'bad'; text: string; icon: 'wifi-off' | 'alert'; retry?: boolean; scope?: Scope } | null => {
    if (offline) return { tone: 'neutral', text: m.banner.offline(time), icon: 'wifi-off', scope: away };
    if (lost >= DOWN_MS) return { tone: 'bad', text: m.banner.kelvinDown(Math.floor(lost / 60_000), time), icon: 'alert', retry: true, scope: away };
    // Nothing ever arrived (Kelvin unreachable at load): no quiet minute, the page would only show skeletons.
    if (lost >= QUIET_MS || (connection === 'reconnecting' && dataAt == null))
      return { tone: 'neutral', text: m.banner.reconnecting(time), icon: 'wifi-off', scope: away };
    if (rejected) return { tone: 'bad', text: m.banner.passwordChanged, icon: 'alert' };
    if (connection === 'open' && !status.connected) {
      const text = status.last_ok_at ? m.banner.unreachableAt(stamp(status.last_ok_at * 1000, now)) : m.banner.unreachable;
      return { tone: 'bad', text, icon: 'alert', scope: 'stale' };
    }
    return null;
  });
  const SCOPE: Record<Scope, () => string> = {
    paused: () => m.banner.scopePaused,
    stale: () => m.banner.scopeStale,
    empty: () => m.banner.scopeEmpty
  };
  // The house's readings are old: a hook for what draws them (cleared as soon as Kelvin and Cozytouch answer).
  $effect(() => {
    const stale = !!shown?.scope && shown.scope !== 'empty';
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (stale) root.dataset.stale = 'house';
    else delete root.dataset.stale;
    return () => delete root.dataset.stale;
  });
  // Leaving: the words stay while the strip closes over them (an empty strip closing reads as a glitch).
  type View = NonNullable<typeof shown>;
  let last = $state<View | null>(null);
  $effect(() => {
    const s = shown;
    if (s) {
      last = s;
      return;
    }
    const d = dur(T.exit);
    if (!d) {
      last = null;
      return;
    }
    const t = setTimeout(() => (last = null), d);
    return () => clearTimeout(t);
  });
  let view = $derived(shown ?? last);

  // The strip's height as --banner-h on <html>: what sticks under it (the Réglages bar) and the scroll padding that
  // keeps focus and anchors clear of it read it. 0 while closed.
  let wrap = $state<HTMLDivElement>();
  $effect(() => {
    const el = wrap;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    let last = -1;
    const ro = new ResizeObserver(() => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h === last) return;
      last = h;
      root.style.setProperty('--banner-h', `${h}px`);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--banner-h');
    };
  });
</script>

<!-- The live region is always mounted (it announces); the strip opens by its grid row, never by a jump. -->
<div class="wrap" class:banner-on={!!shown} bind:this={wrap}>
  <div class="clip">
    <div class="banner {view?.tone ?? ''}" role="status" inert={shown ? undefined : true}>
      {#if view}
        <span class="ic"><Icon name={view.icon} size={16} /></span><span class="tx"><span>{view.text}</span>{#if view.scope}<span
              class="scope">{SCOPE[view.scope]()}</span>{/if}</span>
        {#if rejected && view.tone === 'bad' && !view.retry}<a href="{ROUTES.login}?reauth=1">{m.banner.signInAgain}</a>{/if}
        {#if view.retry}<button type="button" class="btn btn-sm retry" onclick={onretry}>{m.common.retry}</button>{/if}
      {/if}
    </div>
  </div>
</div>

<style>
  /* Sticky: on a long phone page the state of the connection stays in view. */
  .wrap {
    position: sticky;
    top: 0;
    z-index: 15;
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows var(--t-exit) var(--ease-out);
    view-transition-name: banner;
  }
  .wrap.banner-on {
    grid-template-rows: 1fr;
    transition-duration: var(--t-enter);
  }
  .clip {
    min-height: 0;
    overflow: hidden;
  }
  /* Tableau « Banner »: a 44 px strip; neutral is s2 with a muted glyph (nothing to fix, only to know); bad
     is a dark red ground with light-red text and a bad hairline. */
  .banner {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 8px max(var(--gutter), env(safe-area-inset-right)) 8px max(var(--gutter), env(safe-area-inset-left));
    background: var(--s2);
    border-bottom: 1px solid var(--line);
    font-size: 13.5px;
    /* Neutral turning bad (3 min without Kelvin) changes tone, it does not blink. */
    transition:
      background-color var(--t-morph) ease,
      color var(--t-morph) ease,
      border-color var(--t-morph) ease;
  }
  .banner.neutral {
    background: var(--s2);
  }
  .neutral .ic {
    color: var(--mu);
  }
  .banner.bad {
    background: #2a1716;
    border-color: var(--bad-edge);
    color: #ffd5d2;
  }
  .ic {
    display: grid;
    flex: none;
  }
  /* The message, then whom it concerns on a quieter line (wraps under it from 320 px). */
  .tx {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 10px;
    min-width: 0;
  }
  .scope {
    font-size: 12.5px;
    opacity: 0.72;
  }
  a {
    margin-left: auto;
    min-height: 44px;
    margin-block: -8px;
    display: inline-flex;
    align-items: center;
    color: inherit;
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .retry {
    margin: -4px 0 -4px auto;
    background: rgba(255, 255, 255, 0.1);
    color: var(--tx);
  }
  @media (min-width: 1024px) {
    .banner {
      padding: 0 var(--page-pad-x);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .wrap,
    .banner {
      transition: none;
    }
  }
</style>
