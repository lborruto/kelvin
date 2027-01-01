<!-- Connexion (Tableau §4 « Login », mockups 7): outside the shell, one 360 px column: the mark, « Connexion », the
     lead, « Serveur : Sauter Cozytouch · Changer » (the choice only before a home is claimed; afterwards the
     locked line), Email, Mot de passe with the eye button (aria-pressed; reset to hidden on every submit; only
     the input’s type changes, for password managers), Se connecter, then the error under it (the button never moves), the forgotten-password
     note, FR | EN. The security behaviour is unchanged: server list before any send, throttle answers shown as
     errors, the server sent only on a first login.
     Audit 2026-12 §5: a first setup (no home claimed yet) says so in a framed block above the fields — the account
     and the server chosen become the home's — with the server choice inside it; a returning user sees the
     password route at once and the rarer answers (wrong account, changing server = a fresh install) behind « Aide »;
     a refused account (`wrong_account`) says where to find the right one. A session that ended says so
     (`?expired=1`); on a shared display (`devicePrefs.wallMode`) an ended session or a refused password first shows a
     neutral « Écran déconnecté » with no server, account or simulator details, and the form only on « Se reconnecter ». -->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { api, ApiError } from '#lib/api/client.js';
  import type { ServerInfo } from '#lib/api/types.js';
  import { safeNext } from '#lib/auth.js';
  import Icon from '#lib/components/Icon.svelte';
  import Segmented from '#lib/components/Segmented.svelte';
  import Wordmark from '#lib/components/Wordmark.svelte';
  import { errorText, LOCALE_NAMES, LOCALE_SHORT, LOCALES, locale, m, setLocale } from '#lib/i18n/index.js';
  import { dur, easeOut, T } from '#lib/motion.js';
  import { tick } from 'svelte';
  import { fade, slide } from 'svelte/transition';
  import { auth } from '#lib/stores/auth.svelte.js';
  import { devicePrefs } from '#lib/stores/devicePrefs.svelte.js';

  let email = $state('');
  let password = $state('');
  let busy = $state(false);
  let error = $state<(() => string) | null>(null);
  let emailEl = $state<HTMLInputElement>();
  let passwordEl = $state<HTMLInputElement>();
  /** Which field the error is about, so it can be marked invalid and focused. */
  let invalid = $state<'email' | 'password' | 'both' | null>(null);
  let reauth = $derived(page.url.searchParams.get('reauth') === '1' || auth.reauth);
  let expired = $derived(page.url.searchParams.get('expired') === '1');
  /** A shared display whose session ended: neutral until someone asks to sign in again. */
  let neutral = $state(devicePrefs.wallMode);
  let sharedOut = $derived(neutral && (expired || reauth));
  /** The refusal was the wrong Cozytouch account: say where the right one is written. */
  let wrongAccount = $state(false);
  /** The password shown in clear: only the input's `type` changes (its name and autocomplete stay, for password managers). */
  let revealed = $state(false);
  /** A refusal (empty fields, a refused account) shakes the form once; never under reduced motion (app.css). */
  let formEl = $state<HTMLFormElement>();
  let shaking = $state(false);
  async function shake() {
    shaking = false;
    await tick();
    void formEl?.offsetWidth;
    shaking = true;
  }

  /** Plan 12: the servers Kelvin offers; `current` is the home's once claimed (then no choice). */
  let servers = $state<ServerInfo[]>([]);
  let current = $state<string | null>(null);
  let server = $state('sauter_cozytouch');
  let chosen = $derived(servers.find((s) => s.id === server));
  const group = (tier: ServerInfo['tier']) => servers.filter((s) => s.tier === tier);
  /** Batch 11: the choice of server sits behind « Changer » (a Sauter household never needs it). */
  let picking = $state(false);
  /** The account's own app, named in the lead and the forgotten-password line. */
  let experimental = $derived(chosen?.tier === 'experimental');

  /** A first login names the home's server, so nothing is sent before the list is known. */
  let listState = $state<'loading' | 'ready' | 'failed'>('loading');
  let ready = $derived(listState === 'ready');
  /** No home yet: this login claims it (the first-sign-in sentence and the server choice). */
  let claiming = $derived(ready && !current);

  function loadServers() {
    listState = 'loading';
    api
      .servers()
      .then((list) => {
        servers = list.servers;
        current = list.current;
        server = list.current ?? list.servers.find((s) => s.default)?.id ?? server;
        listState = 'ready';
      })
      .catch(() => {
        listState = 'failed';
      });
  }
  $effect(loadServers);

  $effect(() => {
    let gone = false;
    const gen = auth.generation;
    void auth.refresh().then((ok) => {
      // An answer that predates a login or logout here (CODE §4), or a page already left, redirects nowhere.
      if (gone || auth.generation !== gen) return;
      // A refused Cozytouch password keeps the session: the form stays, it is why the banner sent here.
      if (ok === true && !auth.reauth) void goto(safeNext(page.url.searchParams.get('next')), { replace: true });
    });
    return () => (gone = true);
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    error = null;
    invalid = null;
    wrongAccount = false;
    // Never leave a password in clear behind a submit (nor hand a text field to a password manager).
    revealed = false;
    if (!email.trim() || !password) {
      error = () => m.login.emptyFields;
      invalid = !email.trim() ? 'email' : 'password';
      void shake();
      await tick();
      (invalid === 'email' ? emailEl : passwordEl)?.focus();
      return;
    }
    if (!ready) return; // held: the list names the server a first login claims
    busy = true;
    try {
      // The server only on a first login with a list read: afterwards it is the home's.
      await auth.login(email.trim(), password, current ? undefined : server);
      password = '';
      await goto(safeNext(page.url.searchParams.get('next')), { replace: true });
    } catch (err) {
      error = () => errorText(err);
      wrongAccount = err instanceof ApiError && err.code === 'wrong_account';
      // A refused account is about both fields (the password is the one to retype); a network or
      // server failure is about neither.
      invalid = err instanceof ApiError && (err.status === 401 || err.status === 403) ? 'both' : null;
      busy = false;
      if (invalid) void shake();
      await tick();
      passwordEl?.focus();
      passwordEl?.select();
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>{m.page.title(m.login.title)}</title></svelte:head>

<main class="login">
  {#if sharedOut}
    <!-- A shared display: nothing about the home's account until someone chooses to sign in. -->
    <section class="box shared" aria-labelledby="shared-title">
      <div class="brand"><Wordmark size="lg" /></div>
      <div class="head">
        <h1 id="shared-title">{m.login.sharedTitle}</h1>
        <p class="muted lead">{m.login.sharedBody}</p>
      </div>
      <button type="button" class="btn btn-primary btn-lg submit" onclick={async () => {
        neutral = false;
        await tick();
        emailEl?.focus();
      }}>{m.login.sharedAction}</button>
    </section>
  {:else}
  <form class="box" class:shake={shaking} bind:this={formEl} onsubmit={submit} onanimationend={(e) => e.target === formEl && (shaking = false)}
    novalidate>
    <div class="brand"><Wordmark size="lg" /></div>
    <div class="head">
      <h1>{m.login.title}</h1>
      <p class="muted lead">{experimental && chosen ? m.login.leadServer(chosen.name) : m.login.lead}</p>
    </div>
    {#if reauth}<p class="note" role="status">{m.login.reauth}</p>
    {:else if expired}<p class="note" role="status">{m.login.expired}</p>{/if}

    <!-- The server line holds one 20 px line from the first paint (skeleton, then the line): nothing moves
         when the list arrives. Opening « Changer » is the only thing that grows it. -->
    <div class="server" class:claim={claiming}>
      {#if listState === 'loading'}
        <div class="line"><span class="skeleton sk" aria-hidden="true"></span></div>
      {:else if listState === 'failed'}
        <div class="error failed" role="alert">
          <p>{m.servers.loadFailed}</p>
          <button type="button" class="btn btn-sm" onclick={loadServers}>{m.common.retry}</button>
        </div>
      {:else if chosen}
        <p class="line">
          <span class="name">{m.login.serverLine(chosen.name)}</span>
          {#if claiming}
            <span class="dot" aria-hidden="true">·</span>
            <button type="button" class="change hit" aria-expanded={picking} aria-controls={picking ? 'server-pick' : undefined}
              onclick={() => (picking = !picking)}>{m.login.change}</button>
          {/if}
        </p>
        {#if claiming && picking}
          <div class="pick" id="server-pick" transition:slide={{ duration: dur(T.enter), easing: easeOut }}>
            <label class="field">
              <span class="visually-hidden">{m.servers.label}</span>
              <select name="server" bind:value={server} aria-describedby={experimental ? 'server-note' : undefined}>
                <optgroup label={m.servers.cozytouch}>
                  {#each group('cozytouch') as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
                </optgroup>
                <optgroup label={m.servers.experimental}>
                  {#each group('experimental') as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
                </optgroup>
              </select>
            </label>
            {#if experimental}
              <p class="note" id="server-note" role="note">{m.servers.experimentalNote}</p>
            {/if}
          </div>
        {/if}
      {/if}
    </div>

    <label class="field">
      <span>Email</span>
      <input type="email" name="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" autocorrect="off" enterkeyhint="next"
        bind:this={emailEl} bind:value={email}
        aria-invalid={invalid === 'email' || invalid === 'both' ? 'true' : undefined}
        aria-describedby={error && invalid !== 'password' ? 'login-error' : undefined} />
    </label>
    <div class="field">
      <label for="login-password">{m.login.password}</label>
      <div class="pw">
        <input id="login-password" type={revealed ? 'text' : 'password'} name="password" autocomplete="current-password"
          autocapitalize="none" spellcheck="false" autocorrect="off" enterkeyhint="go" bind:this={passwordEl} bind:value={password}
          aria-invalid={invalid === 'password' || invalid === 'both' ? 'true' : undefined}
          aria-describedby={error && invalid !== 'email' ? 'login-error' : undefined} />
        <!-- A toggle: its name stays « Afficher le mot de passe », aria-pressed says whether it is shown. -->
        <!-- Named by its own (hidden) text, not aria-label: a lookup of the field by « Mot de passe » finds the field alone. -->
        <button type="button" class="reveal" aria-pressed={revealed} aria-controls="login-password"
          onclick={() => (revealed = !revealed)}>
          <Icon name={revealed ? 'eye-off' : 'eye'} size={18} />
          <span class="visually-hidden">{m.login.show}</span>
        </button>
      </div>
    </div>
    <!-- aria-disabled while busy: the focused button keeps focus through the round trip. It spans the column, so its
         width never follows the label; while busy only the label dims (the button stays solid: it is working). -->
    <button type="submit" class="btn btn-primary btn-lg submit" class:busy aria-disabled={busy || !ready}><span class="lbl"
        >{busy ? m.login.busy : m.login.submit}</span></button>
    <!-- The error comes under the button, so « Se connecter » never moves between rest, busy and refused (it stays
         under the thumb); only the fine print below makes room. The fields say which is wrong (aria-invalid,
         aria-describedby) and the alert is announced. -->
    {#if error}<p class="error" id="login-error" role="alert" in:fade={{ duration: dur(T.state) }}><Icon name="alert" size={16} /><span>{error()}</span></p>{/if}
    {#if error && wrongAccount}<p class="hint" in:fade={{ duration: dur(T.state) }}>{m.login.wrongAccountHelp}</p>{/if}

    <!-- A first setup: what this sign-in binds, framed, under the button (it arrives with the server list, so it
         sits where only the fine print and the language switch are below it: nothing above moves). -->
    {#if claiming}
      <div class="claim-box">
        <p class="claim-title"><Icon name="info" size={16} /><span>{m.login.claimTitle}</span></p>
        <p class="claim-body">{chosen ? m.login.claimBody(chosen.name) : ''}</p>
      </div>
    {/if}
    <div class="fine">
      <!-- With the list: the first-sign-in sentence (no home yet), or how the server is changed (a claimed
           home). Only the fine print and the language switch are below it. -->
      <p>{experimental && chosen ? m.login.forgotServer(chosen.name) : m.login.forgot}</p>
      <!-- Simulator credentials only on the simulator (/auth/me says so), never on an installed home. -->
      {#if auth.simulator}<p>{m.login.simulator}</p>{/if}
      {#if ready && !claiming}
        <details class="help">
          <summary>{m.login.help}</summary>
          {#if !(error && wrongAccount)}<p>{m.login.wrongAccountHelp}</p>{/if}
          <p>{m.login.serverFixed}</p>
        </details>
      {/if}
    </div>
    <div class="lang">
      <Segmented options={LOCALES.map((l) => ({ value: l, label: LOCALE_SHORT[l], lang: l, ariaLabel: LOCALE_NAMES[l] }))}
        value={locale.current} label={m.settings.language} onchange={setLocale} />
    </div>
  </form>
  {/if}
</main>

<style>
  /* One 360 px column. Its top is set by the viewport alone (about a centred column on a desktop), never by
     its own height: the lines that arrive with the API cannot move the ones above them. */
  .login {
    min-height: 100dvh;
    display: grid;
    justify-items: center;
    align-content: start;
    /* Outside the shell: its own safe areas (a landscape notch, the home indicator under the language switch). */
    padding: clamp(28px, calc(50svh - 300px), 160px) max(16px, env(safe-area-inset-right))
      calc(32px + env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
    background: var(--bg);
  }
  .box {
    width: min(100%, 360px);
    display: grid;
    gap: 14px;
  }
  .brand {
    display: flex;
    margin-bottom: 14px;
  }
  .head {
    display: grid;
    gap: 6px;
  }
  h1 {
    font-size: 30px;
    font-weight: 700;
    line-height: 36px;
    letter-spacing: -0.025em;
    margin: 0;
  }
  .lead {
    font-size: 14px;
    line-height: 20px;
    margin: 0;
  }
  .head {
    gap: 4px;
  }
  .note {
    font-size: 13px;
    margin: 0;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--sheen) var(--s1);
    box-shadow: var(--card-edge);
  }
  .server {
    display: grid;
    min-height: 20px;
  }
  .line {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    height: 20px;
    margin: 0;
    font-size: 13.5px;
    line-height: 20px;
    white-space: nowrap;
  }
  /* The line takes the skeleton's place without a blink. */
  p.line {
    animation: kv-fade-in var(--t-state) ease;
  }
  .sk {
    display: block;
    width: 62%;
    height: 13px;
    border-radius: 4px;
  }
  /* A long experimental server name gives way (ellipsis); « Changer » never does. */
  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dot {
    flex: none;
    color: var(--mu);
  }
  .change {
    flex: none;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--tx);
    font: inherit;
    text-decoration: underline dotted var(--fa) 1px;
    text-underline-offset: 3px;
    cursor: pointer;
    touch-action: manipulation;
    transition: text-decoration-color var(--t-state) ease;
    --hit-y: -12px;
    --hit-x: -6px;
  }
  @media (hover: hover) {
    .change:hover {
      text-decoration-color: var(--mu);
    }
  }
  .change[aria-expanded='true'] {
    text-decoration-color: var(--tx);
  }
  .pick {
    display: grid;
    gap: 10px;
    padding-top: 10px;
  }
  .pick select {
    width: 100%;
  }
  .failed {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }
  .failed p {
    margin: 0;
  }
  /* First setup: what it binds, framed, so it cannot be missed; the server line above it reads in 600. */
  .claim-box {
    display: grid;
    gap: 4px;
    padding: 12px 14px;
    border: 1px solid var(--field);
    border-radius: var(--radius);
    background: var(--sheen) var(--s1);
    box-shadow: var(--card-edge);
    animation: kv-fade-in var(--t-state) ease;
  }
  .claim-title {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }
  .claim-title :global(svg) {
    flex: none;
    color: var(--mu);
  }
  .claim-body {
    margin: 0;
    font-size: 13px;
    line-height: 18px;
    color: var(--mu);
  }
  .claim .name {
    font-weight: 600;
  }
  .hint {
    margin: -6px 0 0;
    font-size: 13px;
    line-height: 18px;
    color: var(--mu);
  }
  .help summary {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    margin-block: -12px -8px;
    color: var(--tx);
    cursor: pointer;
    text-decoration: underline dotted var(--fa) 1px;
    text-underline-offset: 3px;
  }
  .help p {
    margin: 6px 0 0;
  }
  .shared .submit {
    margin-top: 8px;
  }
  .field {
    display: grid;
    gap: 6px;
    font-size: 13px;
    color: var(--mu);
  }
  .field input {
    min-height: var(--ctl-h-lg);
    padding: 0 14px;
  }
  .pw {
    position: relative;
    display: grid;
  }
  .pw input {
    padding-right: 48px;
  }
  /* The browser's own reveal (Edge) would sit beside ours. */
  .pw input::-ms-reveal {
    display: none;
  }
  /* The eye: a 34 px s3 disc inside the field's right end, a 44 px hit area. */
  .reveal {
    position: absolute;
    top: 5px;
    right: 5px;
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--s3);
    color: var(--mu);
    cursor: pointer;
    touch-action: manipulation;
    transition:
      color var(--t-state) ease,
      background-color var(--t-state) ease,
      transform var(--t-press) ease;
  }
  @media (hover: hover) {
    .reveal:hover {
      color: var(--tx);
    }
  }
  .reveal:active {
    transform: scale(0.94);
  }
  @media (prefers-reduced-motion: reduce) {
    .reveal:active {
      transform: none;
    }
  }
  .reveal::before {
    content: '';
    position: absolute;
    inset: -5px;
  }
  .reveal[aria-pressed='true'] {
    color: var(--tx);
  }
  input[aria-invalid='true'] {
    border-color: var(--bad);
  }
  .error {
    color: var(--bad);
    font-size: 13.5px;
    margin: 0;
  }
  p.error {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }
  p.error :global(svg) {
    flex: none;
    margin-top: 1px;
  }
  .fine {
    display: grid;
    gap: 6px;
    margin-top: -2px;
    font-size: 12px;
    line-height: 17px;
    color: var(--mu);
  }
  .fine p {
    margin: 0;
  }
  /* A refusal: the column shakes once, sideways (transform only; the layout never moves). */
  .box.shake {
    animation: shake var(--t-shake) var(--ease-out);
  }
  @keyframes shake {
    0%,
    100% {
      transform: translateX(0);
    }
    25% {
      transform: translateX(-6px);
    }
    50% {
      transform: translateX(6px);
    }
    75% {
      transform: translateX(-3px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .box.shake {
      animation: none;
    }
  }
  .lbl {
    transition: opacity var(--t-state) ease;
  }
  .submit.busy[aria-disabled='true'] {
    opacity: 1;
    cursor: progress;
  }
  .submit.busy .lbl {
    opacity: 0.55;
  }
  .lang {
    display: flex;
    justify-content: center;
    margin-top: 10px;
  }
</style>
