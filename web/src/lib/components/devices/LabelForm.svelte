<script lang="ts">
  import { fade } from 'svelte/transition';
  import { dur, rise, T } from '#lib/motion.js';
  import { onMount, untrack } from 'svelte';
  import { m } from '#lib/i18n/index.js';
  import { labelProblem, problemText } from '#lib/setup.js';

  interface Props {
    /** The field's caption, also its accessible name. */
    name: string;
    initial?: string;
    kind: 'room' | 'device';
    existing?: string[];
    submitText: string;
    busy?: boolean;
    /** May return the write's promise: the form waits for it before it can send again. */
    onsubmit: (value: string) => unknown;
    oncancel?: () => void;
  }
  let { name, initial = '', kind, existing = [], submitText, busy = false, onsubmit, oncancel }: Props = $props();
  const uid = $props.id();
  let value = $state(untrack(() => initial));
  let touched = $state(false);
  let submitting = $state(false);
  let input = $state<HTMLInputElement>();
  let problem = $derived(labelProblem(value, { kind, existing }));
  let showProblem = $derived(touched && problem !== null);

  onMount(() => input?.focus());

  function submit(e: SubmitEvent): void {
    e.preventDefault();
    touched = true;
    if (busy || submitting) return;
    if (problem !== null) {
      input?.focus();
      return;
    }
    const sent = onsubmit(value.normalize('NFC').trim());
    if (sent instanceof Promise) {
      submitting = true;
      void sent.finally(() => (submitting = false));
    }
  }
</script>

<!-- A name field (a new room, a rename): the caption above the field, the problem under the field in words saying
     what to do (checked as you type: a name already taken says so at once), then « Créer » / « Enregistrer »
     and « Annuler ». -->
<form class="label-form" onsubmit={submit} novalidate in:rise={{ y: 4 }}>
  <div class="col">
    <label class="field" for="{uid}-input">
      <span>{name}</span>
      <input
        id="{uid}-input"
        bind:this={input}
        bind:value
        autocomplete="off"
        autocapitalize="sentences"
        enterkeyhint="done"
        aria-invalid={showProblem}
        aria-describedby={showProblem ? `${uid}-problem` : undefined}
        oninput={() => (touched = true)}
      />
    </label>
    {#if showProblem && problem !== null}<p class="problem" id="{uid}-problem" role="alert" in:fade={{ duration: dur(T.state) }}>{problemText(problem)}</p>{/if}
  </div>
  <div class="buttons">
    <button type="submit" class="btn btn-sm btn-primary" aria-disabled={busy || submitting}>{submitText}</button>
    {#if oncancel}<button type="button" class="btn btn-sm btn-ghost" onclick={oncancel}>{m.common.cancel}</button>{/if}
  </div>
</form>

<style>
  .label-form {
    display: flex;
    flex-wrap: wrap;
    align-items: start;
    gap: 8px 10px;
    width: 100%;
    margin-top: 8px;
  }
  .col {
    display: grid;
    gap: 6px;
    flex: 1 1 200px;
    min-width: 0;
  }
  .field {
    display: grid;
    gap: 4px;
    font-size: 12px;
    color: var(--mu);
  }
  /* The global field (s2 well, --field edge, 12 px radius); only its width here. */
  input {
    width: 100%;
  }
  /* The buttons sit on the field's line: the caption's height above them. */
  .buttons {
    display: flex;
    gap: 8px;
    padding-top: 20px;
  }
  .problem {
    margin: 0;
    font-size: 13px;
    color: var(--bad);
  }
</style>
