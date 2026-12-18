<script lang="ts">
  import { retry, runHouse } from '#lib/actions.js';
  import { api } from '#lib/api/client.js';
  import { houseScope } from '#lib/dashboard.js';
  import { fmtWeekdayTime } from '#lib/format.js';
  import { m } from '#lib/i18n/index.js';
  import { awaySheet } from '#lib/stores/away.svelte.js';
  import { roomName } from '#lib/setup.js';
  import { house } from '#lib/stores/house.svelte.js';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import PendingTag from './PendingTag.svelte';

  interface Props {
    /** Full-width, one per line (the desktop sidebar). */
    stacked?: boolean;
    /** Also offer "Tout remettre en programme" (Maison). */
    program?: boolean;
    /** The « Partir… » button (glossary): it opens the Absence sheet where the user is. */
    away?: boolean;
    /** The away button's idle text (default « Partir… », `m.nav.away`, as in the sidebar). */
    awayText?: string;
    /** Icon buttons with their names as labels (the phone Rooms header): one row whatever the font or language. */
    icons?: boolean;
    /** Maison's header (FRONTEND §1.3): « Partir… » (left out while an absence runs: the « En ce moment » card is then
     * the entry, with « Terminer l’absence »), then « Actions maison », a labelled menu holding the rarer house
     * commands (« Tout éteindre » left out while everything is off, `allOff`). */
    maison?: boolean;
    /** Maison's phone header: « Partir… » in words (idle only) and a « ⋯ » menu holding the two house commands. */
    menu?: boolean;
    allOff?: boolean;
  }
  let { stacked = false, program = false, away = true, awayText, icons = false, maison = false, menu = false, allOff: everythingOff = false }: Props = $props();
  // While an absence runs, the button says so in cool (« Absence · dim. 18:00 ») and opens it.
  let awayOn = $derived(house.away);
  let awayLabel = $derived(
    awayOn ? (awayOn.ends_at == null ? m.away.shortOpen : m.away.short(fmtWeekdayTime(awayOn.ends_at * 1000))) : (awayText ?? m.nav.away)
  );
  const openAway = (e: MouseEvent) => awaySheet.show(e.currentTarget as HTMLElement);
  // Mounted twice on Maison (desktop header, phone menu row): ids must be unique.
  const uid = $props.id();

  let dialog = $state<HTMLDialogElement>();
  let pending = $derived(house.houseCommand);
  let busy = $derived(pending?.status === 'sending' || pending?.status === 'pending');
  // Nothing to switch off before the house is known, and no answer could arrive while disconnected.
  // aria-disabled, never disabled: the button that was just pressed keeps keyboard focus.
  let blocked = $derived(busy || !house.online);
  let cancel = $state<HTMLButtonElement>();
  /** Which house command the dialog confirms: both name the rooms they change (TABLET §3). */
  let asking = $state<'off' | 'program'>('off');
  let scope = $derived(houseScope(house.rooms.map((r) => ({ name: roomName(r), rads: house.roomRadiators(r.id) })), asking));
  let body = $derived(
    [
      asking === 'off'
        ? scope.rooms.length ? m.houseActions.confirmOffRooms(scope.rooms) : house.rooms.length ? m.houseActions.confirmOffNone : m.houseActions.confirmBody
        : scope.rooms.length ? m.houseActions.confirmProgramRooms(scope.rooms) : m.houseActions.confirmProgramNone,
      scope.offline.length ? m.houseActions.confirmOffline(scope.offline) : null
    ]
      .filter(Boolean)
      .join(' ')
  );
  function ask(kind: 'off' | 'program' = 'off') {
    if (blocked) return;
    asking = kind;
    dialog?.showModal();
    // The safe choice takes focus.
    cancel?.focus();
  }
  async function confirm() {
    dialog?.close();
    await runHouse(() => (asking === 'off' ? api.houseOff() : api.houseProgram()));
  }
</script>

<!-- `menu` (Maison's phone title row): the wrapper steps aside (`display: contents`) so the screen places the buttons
     beside the title and the command's tag on a line of its own under it (`.tagrow`), never squeezing the title. -->
<div class="wrap" class:stacked class:menu>
  <div class="actions" class:stacked>
    {#if menu || maison}
      <!-- « Partir… » in words (a lone suitcase glyph read as nothing to a newcomer), only while no absence runs: then
           Maison's « En ce moment » card says it and holds « Terminer l’absence » (one entry, FRONTEND §1.3). The rarer
           house commands sit in one labelled menu (« Actions maison »; « ⋯ » on the phone), each confirmed with the
           rooms it changes. -->
      {#if away && !awayOn}<button type="button" class="btn" class:awayb={menu} onclick={openAway}><Icon name="away" size={16} /><span>{awayLabel}</span></button>{/if}
      <Menu label={m.maison.houseMenu} text={maison ? m.maison.houseMenu : null} icon={maison ? 'house' : undefined} items={[
        ...(everythingOff && maison ? [] : [{ label: m.houseActions.allOff, icon: 'power' as const, onselect: () => ask('off'),
          disabled: blocked ? (house.online ? m.away.busy : m.away.waiting) : null }]),
        { label: m.houseActions.allProgram, icon: 'resume', onselect: () => ask('program'),
          disabled: blocked ? (house.online ? m.away.busy : m.away.waiting) : null }
      ]} />
    {:else if icons}
      <button type="button" class="btn btn-icon edged" aria-label={m.houseActions.allOff} title={m.houseActions.allOff} aria-disabled={blocked}
        onclick={() => ask('off')}><Icon name="power" size={18} /></button>
      {#if away}<button type="button" class="btn btn-icon edged" class:on={!!awayOn} aria-label={awayLabel} title={awayLabel}
          onclick={openAway}><Icon name="away" size={18} />{#if awayOn}<span class="adot" aria-hidden="true"></span>{/if}</button>{/if}
    {:else}
    {#if away}<button type="button" class="btn btn-sm" class:on={!!awayOn} onclick={openAway}><Icon name="away" size={16} />{awayLabel}</button>{/if}
    {#if program}
      <button type="button" class="btn btn-sm" aria-disabled={blocked} onclick={() => ask('program')}><Icon
          name="program" size={16} />{m.houseActions.allProgram}</button>
    {/if}
    <button type="button" class="btn btn-sm" aria-disabled={blocked} onclick={() => ask('off')}><Icon name="power" size={16} />{m.houseActions.allOff}</button>
    {/if}
  </div>
  {#if menu}<div class="tagrow"><PendingTag {pending} onretry={retry} ondismiss={(id) => house.dismiss(id)} /></div>
  {:else}<PendingTag {pending} onretry={retry} ondismiss={(id) => house.dismiss(id)} />{/if}
</div>

<dialog bind:this={dialog} aria-labelledby="{uid}-all-off-title" aria-describedby="{uid}-all-off-body">
  <h2 id="{uid}-all-off-title">{asking === 'off' ? m.houseActions.confirmTitle : m.houseActions.confirmProgramTitle}</h2>
  <p id="{uid}-all-off-body">{body}</p>
  <div class="row">
    <button type="button" class="btn" bind:this={cancel} onclick={() => dialog?.close()}>{m.common.cancel}</button>
    {#if asking === 'off'}<button type="button" class="btn btn-danger" onclick={confirm}>{m.houseActions.allOff}</button>
    {:else}<button type="button" class="btn btn-primary" onclick={confirm}>{m.houseActions.confirmProgram}</button>{/if}
  </div>
</dialog>

<style>
  .wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .wrap.menu {
    display: contents;
  }
  .wrap.stacked {
    flex-direction: column;
    align-items: stretch;
  }
  .actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .stacked {
    flex-direction: column;
  }
  /* The icon form: round s2 buttons, like the mockups' phone header. */
  .edged,
  .actions :global(.trigger.edged) {
    background: var(--s2);
    color: var(--tx);
  }
  .stacked > * {
    width: 100%;
    justify-content: flex-start;
  }
  /* An absence running: the away button reads its end in cool (the only cool outside room surfaces). */
  .on {
    color: var(--cool);
  }
  .btn-icon.on {
    position: relative;
  }
  .awayb {
    background: var(--s2);
    color: var(--tx);
    transition:
      background-color var(--t-state) ease,
      color var(--t-state) ease;
  }
  .adot {
    position: absolute;
    top: 6px;
    right: 6px;
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: var(--cool);
  }
  /* Enter: fade and settle from 8 px below; exit faster, the backdrop fading with it. */
  dialog {
    background: var(--pop);
    color: var(--tx);
    border: 0;
    border-radius: var(--r-pop);
    box-shadow: var(--shadow-pop);
    padding: 22px;
    width: min(340px, calc(100vw - 32px));
    opacity: 0;
    transform: translateY(8px) scale(0.98);
    transition:
      opacity var(--t-exit) var(--ease-in),
      transform var(--t-exit) var(--ease-in),
      overlay var(--t-exit) allow-discrete,
      display var(--t-exit) allow-discrete;
  }
  dialog[open] {
    opacity: 1;
    transform: none;
    transition-duration: 200ms;
    transition-timing-function: var(--ease-out);
  }
  @starting-style {
    dialog[open] {
      opacity: 0;
      transform: translateY(8px) scale(0.98);
    }
  }
  dialog::backdrop {
    background: transparent;
    transition:
      background-color var(--t-exit) ease,
      overlay var(--t-exit) allow-discrete,
      display var(--t-exit) allow-discrete;
  }
  dialog[open]::backdrop {
    background: var(--scrim);
  }
  @starting-style {
    dialog[open]::backdrop {
      background: transparent;
    }
  }
  h2 {
    margin: 0 0 6px;
    font-size: 17px;
    font-weight: 600;
  }
  dialog p {
    margin: 0 0 18px;
    font-size: 13px;
    color: var(--mu);
  }
  .row {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  @media (prefers-reduced-motion: reduce) {
    dialog,
    dialog[open] {
      transform: none;
    }
  }
</style>
