<!-- The room sheet (Tableau §4 « Room sheet »), a shell overlay mounted once in the root layout: `?sheet=<id>` opens
     it over whatever page is under it (Maison, Programme, Énergie, Réglages…), which stays mounted, scrolled and
     as it was. Opening it is a navigation (Maison's tiles, the sidebar's « Pièces » rows), so a reload or a shared
     link opens it again and Back closes it; closing it (×, Esc, the backdrop, a drag down on the phone) goes back
     to the page under it (a history step back when that is the entry it came from, else the same URL without the
     parameter) and gives focus back to what opened it. Only one can be open: the URL holds one room.
     Desktop: a centred 920 px modal on --modal; phone: a full-height bottom sheet from 56 px. `&boost=1` (the
     tableau's « Lancer… » tile) opens with the Chauffe temporaire form unfolded. On « Écran maison » (`wallMode`) a
     tablet-sized screen in either orientation (`wallPanel`) gets the bounded panel at every width (the modal, its
     details under the controls when narrow), so rotating the tablet never swaps the sheet, its draft or its scroll. -->
<script lang="ts">
  import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
  import { page } from '$app/state';
  import { m } from '#lib/i18n/index.js';
  import { desktop, wallPanel } from '#lib/media.svelte.js';
  import { devicePrefs } from '#lib/stores/devicePrefs.svelte.js';
  import { ROOM_SHEET_BOOST, roomSheetOf, sheetOnly, withoutRoomSheet } from '#lib/paths.js';
  import { roomName } from '#lib/setup.js';
  import { house } from '#lib/stores/house.svelte.js';
  import Sheet from '../Sheet.svelte';
  import RoomPanel from './RoomPanel.svelte';

  let roomId = $derived(roomSheetOf(page.url));
  /** The room on screen: the last one asked, so the sheet keeps its content while it slides out after the
   * parameter is gone (the Sheet draws it only while open or leaving). */
  let lastId: string | null = null;
  let shownId = $derived.by(() => (roomId ? (lastId = roomId) : lastId));
  let room = $derived(shownId ? house.room(shownId) : undefined);
  let panel = $derived(devicePrefs.wallMode && wallPanel.matches);
  let title = $derived(room ? roomName(room) : m.room.title);
  let lastBoost = false;
  let boostFirst = $derived.by(() => (roomId ? (lastBoost = page.url.searchParams.has(ROOM_SHEET_BOOST)) : lastBoost));
  /** The history entry under this one is the same page without the sheet: closing steps back to it. */
  let backable = false;
  /** What opened the sheet (the sidebar row, the tile): focus goes back to it on close. */
  let trigger = $state<HTMLElement | null>(null);

  beforeNavigate(({ from, to }) => {
    if (!to?.url || !roomSheetOf(to.url) || !sheetOnly(from?.url, to.url)) return;
    const active = document.activeElement as HTMLElement | null;
    const href = `${to.url.pathname}${to.url.search}`;
    // Safari does not focus a clicked link: the link to this very sheet stands in for it.
    trigger = active && active !== document.body && !active.closest('dialog') ? active : document.querySelector<HTMLElement>(`a[href="${CSS.escape(href)}"]`);
  });

  afterNavigate(({ from, to, type }) => {
    if (roomSheetOf(to?.url)) {
      backable = type !== 'enter' && !!from?.url && !roomSheetOf(from.url) && sheetOnly(from.url, to?.url);
      return;
    }
    backable = false;
    const back = trigger;
    trigger = null;
    // Closed over the same page: focus goes back to what opened the sheet (the router moved it to <body>). A room
    // whose availability changed while its sheet was open is drawn again elsewhere (Maison's offline row): its new
    // link to this sheet stands in for the tile that is gone.
    if (!sheetOnly(from?.url, to?.url)) return;
    const id = roomSheetOf(from?.url);
    const target = back?.isConnected ? back : id ? opener(id) : null;
    target?.focus({ preventScroll: true });
  });

  /** A link on the page that opens this room's sheet (a tile, a sidebar row), outside any dialog. */
  function opener(id: string): HTMLElement | null {
    // A room tile's link first (Maison), else a sidebar row.
    const links = [...document.querySelectorAll<HTMLAnchorElement>('a.cover[href]'), ...document.querySelectorAll<HTMLAnchorElement>('a[href]')];
    for (const a of links) {
      if (a.closest('dialog')) continue;
      try {
        if (roomSheetOf(new URL(a.href, location.href)) === id) return a;
      } catch {
        // Not a URL: not a link to a sheet.
      }
    }
    return null;
  }

  const close = () => {
    if (!roomId) return;
    if (backable) history.back();
    else void goto(withoutRoomSheet(page.url), { replace: true, reset: false });
  };
</script>

<!-- The panel's head (the name row) drags the phone sheet like a title row (DESIGN « Sheet »). -->
<Sheet open={!!roomId} {title} hideTitle noClose tone="modal" width={920} tall {trigger} onclose={close} class="room-sheet{panel ? ' wall-panel' : ''}"
  variant={panel ? 'modal' : 'auto'} dragZone=".hd">
  {#if shownId}
    {#key shownId}<RoomPanel roomId={shownId} layout={desktop.matches || panel ? 'modal' : 'sheet'} {boostFirst} onclose={close} />{/key}
  {/if}
</Sheet>

<style>
  /* A fixed height on desktop: the content arriving (chart, figures, the month) never resizes and re-centres the
     modal (CLS); it scrolls inside. */
  :global(dialog.room-sheet) {
    height: min(820px, calc(100dvh - 48px));
    max-height: min(820px, calc(100dvh - 48px));
  }
  :global(dialog.room-sheet .body) {
    height: 100%;
  }
  :global(dialog.room-sheet .body) {
    padding: 28px 32px 32px;
  }
  /* « Écran maison » on a tablet: the bounded panel at every width (after the phone rules, so it wins below 1024). */
  :global(dialog.room-sheet.wall-panel) {
    height: min(820px, calc(100dvh - 48px));
    max-height: min(820px, calc(100dvh - 48px));
  }
  :global(dialog.room-sheet.wall-panel .body) {
    padding: 28px 32px 32px;
  }
  /* The dialog itself holds focus when it opens (its content mounts after showModal): no ring around the sheet. */
  :global(dialog.room-sheet:focus) {
    outline: none;
  }
  @media (max-width: 1023px) {
    :global(dialog.room-sheet) {
      height: calc(100dvh - 56px);
      max-height: calc(100dvh - 56px);
    }
    :global(dialog.room-sheet .body) {
      padding: 0 18px calc(24px + env(safe-area-inset-bottom));
    }
    /* The head drags the sheet (`dragZone`): a vertical pan there is the sheet's, a horizontal one stays the page's. */
    :global(dialog.room-sheet .content .hd) {
      touch-action: pan-x;
    }
  }
</style>
