<script lang="ts">
  import { fade } from 'svelte/transition';
  import { dur, T } from '#lib/motion.js';
  import { untrack } from 'svelte';
  import { holdReload } from '#lib/busy.js';
  import { clearDraft, draftBase, loadDraft, saveDraft, type TariffDraftFields } from '#lib/tariffDraft.js';
  import { api } from '#lib/api/client.js';
  import type { SettingsView, Slot, TariffOption } from '#lib/api/types.js';
  import { fmtDateLong, fmtDay, fmtMonthLong, parisTodayIso, parseDecimal } from '#lib/format.js';
  import { errorText, locale, m } from '#lib/i18n/index.js';
  import { ALL_MONTHS, DEFAULT_TEMPO_HOURS, OPTIONS, RATE_KEYS, buildDocument, inForce, monthsProblem, priceProblem, withSchedule } from '#lib/tariff.js';
  import HcScheduleEditor from './HcScheduleEditor.svelte';
  import PriceFields from './PriceFields.svelte';
  import Segmented from './Segmented.svelte';

  const KVA = [3, 6, 9, 12, 15, 18, 24, 30, 36];
  const ALL_KEYS = [...new Set(Object.values(RATE_KEYS).flat())];
  interface Props {
    settings: SettingsView;
    onsaved: (s: SettingsView) => void;
    /** Off-peak hours Enedis now lists (the `hc_changed` alert's slots); null when none. */
    contractSlots?: Slot[] | null;
    /** `new`: a new dated price (« Nouveau prix… », from today); `fix`: corrects the row in force, its date
     * locked to that row's start (« Corriger le tarif en vigueur »). */
    mode?: 'new' | 'fix';
    /** « Annuler »: the editor closes without saving (absent when there is no tariff to go back to). */
    oncancel?: (() => void) | null;
    /** Focus the first field (the date) when the editor opens with a keyboard or a mouse. Opened by a finger
     * (`pointer: coarse`) the field is left alone (no ring, no native wheel): the page focuses the form's heading. */
    autofocus?: boolean;
  }
  let { settings, onsaved, contractSlots = null, mode = 'new', oncancel = null, autofocus = false }: Props = $props();
  let dateField = $state<HTMLInputElement>();
  $effect(() => {
    if (autofocus && !window.matchMedia?.('(pointer: coarse)')?.matches) dateField?.focus();
  });

  const dec = (v: number | null | undefined) => (v == null ? '' : locale.current === 'en' ? String(v) : String(v).replace('.', ','));
  // The fields start from the row and the off-peak hours in force today, else the Enedis contract.
  const init = untrack(() => {
    const t = settings.tariff;
    const today = parisTodayIso();
    const row = t ? inForce(t.prices, today) : null;
    const sched = t ? inForce(t.hc_schedules, today) : null;
    const prefill = settings.prefill?.hc_slots?.length ? settings.prefill.hc_slots : null;
    return {
      today,
      // A correction keeps the dates of what it corrects: the row's, and the off-peak hours' in force.
      from: mode === 'fix' && row ? row.valid_from : today,
      hcFrom: mode === 'fix' && sched ? sched.valid_from : today,
      option: (row?.option ?? 'hchp') as TariffOption,
      kva: t?.kva ?? settings.prefill?.kva ?? 6,
      sub: dec(row?.subscription_eur_month),
      rates: Object.fromEntries(ALL_KEYS.map((k) => [k, dec(row?.rates[k])])),
      variants: sched
        ? sched.variants.map((v) => ({ months: [...v.months], slots: v.slots.map((s) => ({ ...s })) }))
        : [{ months: [...ALL_MONTHS], slots: (prefill ?? [{ start: '22:00', end: '06:00' }]).map((s) => ({ ...s })) }],
      tempo: { ...DEFAULT_TEMPO_HOURS, ...(t?.tempo_hours ?? {}) }
    };
  });
  // What the fields hold untouched (the server's tariff), and the draft kept from an earlier visit, if any.
  const pristine: TariffDraftFields = JSON.parse(JSON.stringify({
    option: init.option, kva: init.kva, sub: init.sub, rates: init.rates, validFrom: init.from, hcFrom: init.hcFrom,
    variants: init.variants, seasonal: init.variants.length > 1, tempoStart: init.tempo.hc_start, tempoEnd: init.tempo.hc_end
  }));
  const base = untrack(() => draftBase(settings.tariff));
  const kept = untrack(() => loadDraft(settings.tariff, mode)?.fields ?? null);
  const start: TariffDraftFields = kept ? { ...pristine, ...kept, rates: { ...pristine.rates, ...kept.rates } } : pristine;
  let option = $state<TariffOption>(start.option);
  let kva = $state(start.kva);
  let sub = $state(start.sub);
  let rates = $state<Record<string, string>>(start.rates);
  const locked = untrack(() => mode === 'fix' && !!settings.tariff);
  // A correction's dates are the row's own, whatever a draft says.
  let validFrom = $state(locked ? init.from : start.validFrom);
  let hcFrom = $state(locked ? init.hcFrom : start.hcFrom);
  let variants = $state(start.variants);
  let seasonal = $state(start.seasonal);
  let tempoStart = $state(start.tempoStart);
  let tempoEnd = $state(start.tempoEnd);
  /** The fields came back from a draft (a note says so). */
  const restored = !!kept;
  let prefilled = $state<number | null>(null);
  let contractFrom = $state(init.today);
  let busy = $state(false);
  // The draft follows every change: kept (and the page held against an update reload) while it differs from the
  // tariff, dropped as soon as it matches again, on save and on « Annuler ».
  let done = false;
  let fields = $derived<TariffDraftFields>({ option, kva, sub, rates: { ...rates }, validFrom, hcFrom, variants: $state.snapshot(variants), seasonal, tempoStart, tempoEnd });
  let dirty = $derived(JSON.stringify(fields) !== JSON.stringify(pristine));
  $effect(() => {
    if (done) return;
    if (dirty) saveDraft({ mode, base, fields });
    else clearDraft();
  });
  $effect(() => {
    if (!dirty) return;
    const release = holdReload();
    return release;
  });
  function finish() {
    done = true;
    clearDraft();
  }
  let error = $state<(() => string) | null>(null);
  let saved = $state(false);
  let kvaOptions = $derived(KVA.includes(kva) ? KVA : [...KVA, kva].sort((a, b) => a - b));
  // The contract callout shows under HC/HP only, once a tariff exists to add a schedule to.
  let contract = $derived(option === 'hchp' && settings.tariff && contractSlots?.length ? contractSlots : null);

  const monthNames = (months: number[]) => () =>
    months.map(fmtMonthLong).join(', ');

  function readRates(): Record<string, number> | null {
    const out: Record<string, number> = {};
    for (const k of RATE_KEYS[option]) {
      const v = parseDecimal(rates[k] ?? '');
      if (v === null || priceProblem(rates[k] ?? '')) return null;
      out[k] = v;
    }
    return out;
  }

  async function send(doc: Parameters<typeof api.putTariffDoc>[0]) {
    busy = true;
    try {
      const res = await api.putTariffDoc(doc);
      saved = true;
      finish();
      onsaved(res);
    } catch (e) {
      error = () => errorText(e);
    } finally {
      busy = false;
    }
  }

  // A refusal is said under the fields, maybe below the screen: bring it into view (clear of the pinned bar).
  let errorEl = $state<HTMLElement>();
  $effect(() => {
    if (error && errorEl) errorEl.scrollIntoView?.({ block: 'nearest', behavior: dur(T.move) ? 'smooth' : 'auto' });
  });

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    error = null;
    saved = false;
    const s = parseDecimal(sub);
    const r = readRates();
    if (s === null || r === null) {
      error = () => m.tariff.amountsInvalid;
      return;
    }
    if (!validFrom || (option === 'hchp' && !hcFrom)) {
      error = () => m.tariff.dateMissing;
      return;
    }
    if (option === 'hchp') {
      if (variants.some((v) => !v.slots.length)) {
        error = () => m.tariff.slotsNone;
        return;
      }
      const problem = monthsProblem(variants);
      if (problem) {
        const names = monthNames(problem.months);
        error = () => (problem.kind === 'missing' ? m.tariff.monthsMissing(names()) : m.tariff.monthsOverlap(names()));
        return;
      }
    }
    await send(
      buildDocument(settings.tariff, {
        option,
        kva,
        validFrom,
        subscription: s,
        rates: r,
        schedule:
          option === 'hchp'
            ? { valid_from: hcFrom, variants: variants.map((v) => ({ months: [...v.months], slots: v.slots.map((x) => ({ start: x.start, end: x.end })) })) }
            : null,
        tempoHours: { hc_start: tempoStart, hc_end: tempoEnd }
      })
    );
  }

  async function prefillTempo() {
    if (busy) return;
    error = null;
    busy = true;
    try {
      const p = await api.tempoPrices();
      for (const [k, v] of Object.entries(p.rates)) rates[k] = dec(v);
      prefilled = p.fetched_at;
    } catch (e) {
      error = () => errorText(e);
    } finally {
      busy = false;
    }
  }

  async function addContractHours() {
    if (busy || !settings.tariff || !contract || !contractFrom) return;
    error = null;
    saved = false;
    const slots = contract.map((s) => ({ start: s.start, end: s.end }));
    await send(withSchedule(settings.tariff, { valid_from: contractFrom, variants: [{ months: [...ALL_MONTHS], slots }] }));
  }
</script>

<form class="tariff" onsubmit={save} oninput={() => (saved = false)} onchange={() => (saved = false)} novalidate>
  {#if restored}<p class="muted note" role="status">{m.tariff.draftRestored}</p>{/if}
  {#if !settings.tariff && settings.prefill}
    <p class="muted note">{m.tariff.prefill(String(settings.prefill.kva ?? '—'), settings.prefill.hc_slots.map((x) => `${x.start}–${x.end}`).join(', '))}</p>
  {/if}
  <!-- The date first (direction-2 §3): from when this price applies; a correction keeps the row's own date. -->
  <label class="field">
    <span>{m.tariff.validFrom}</span>
    <input class="w-date" type="date" bind:this={dateField} bind:value={validFrom} readonly={locked} aria-readonly={locked}
      aria-describedby={locked ? 'tariff-fix-note' : undefined} />
  </label>
  {#if locked}<p class="muted note" id="tariff-fix-note">{m.tariff.fixNote(fmtDateLong(validFrom))}</p>{/if}
  <div class="options">
    <Segmented options={OPTIONS.map((o) => ({ value: o, label: m.tariff.options[o] }))} value={option} label={m.tariff.option}
      onchange={(v) => { option = v; saved = false; }} />
  </div>
  <div class="grid">
    <label class="field">
      <span>{m.tariff.kva}</span>
      <select class="w-kva" bind:value={kva}>{#each kvaOptions as k (k)}<option value={k}>{m.tariff.kvaValue(k)}</option>{/each}</select>
    </label>
    <label class="field"><span>{m.tariff.subscription}</span><input class="w-price" inputmode="decimal" enterkeyhint="next" autocomplete="off" bind:value={sub} /></label>
  </div>

  <PriceFields {option} bind:values={rates} />

  {#if option === 'tempo'}
    <div class="row">
      <button type="button" class="btn btn-ghost" aria-disabled={busy} onclick={prefillTempo}>{m.tariff.tempoPrefill}</button>
    </div>
    {#if prefilled}<p class="muted note" role="status">{m.tariff.tempoPrefillNote(fmtDateLong(parisTodayIso(prefilled * 1000)))}</p>{/if}
    <fieldset>
      <legend>{m.tariff.tempoHours}</legend>
      <div class="grid">
        <label class="field"><span>{m.tariff.tempoStart}</span><input type="time" step="600" bind:value={tempoStart} /></label>
        <label class="field"><span>{m.tariff.tempoEnd}</span><input type="time" step="600" bind:value={tempoEnd} /></label>
      </div>
      <p class="muted note">{m.tariff.tempoDay}</p>
    </fieldset>
  {/if}

  {#if option === 'hchp'}
    <fieldset>
      <legend>{m.tariff.hc}</legend>
      {#if contract}
        <div class="contract" role="status">
          <p>{m.tariff.contractNew(contract.map((s) => `${s.start}–${s.end}`).join(', '))}</p>
          <div class="contract-row">
            <label class="field"><span>{m.tariff.contractFrom}</span><input type="date" bind:value={contractFrom} /></label>
            <button type="button" class="btn btn-sm" aria-disabled={busy} onclick={addContractHours}>{m.tariff.contractAdd(fmtDay(contractFrom))}</button>
          </div>
        </div>
      {/if}
      <label class="field"><span>{m.tariff.hcValidFrom}</span><input type="date" bind:value={hcFrom} readonly={locked} aria-readonly={locked}
          aria-describedby={locked ? 'tariff-fix-hc-note' : undefined} /></label>
      {#if locked}<p class="muted note" id="tariff-fix-hc-note">{m.tariff.fixNote(fmtDateLong(hcFrom))}</p>{/if}
      <HcScheduleEditor bind:variants bind:seasonal />
    </fieldset>
  {/if}

  {#if error}<p class="error" role="alert" bind:this={errorEl} in:fade={{ duration: dur(T.state) }}>{error()}</p>{/if}
  {#if saved}<p class="ok" role="status" in:fade={{ duration: dur(T.state) }}>{m.tariff.saved}</p>{/if}
  <div class="buttons">
    <button type="submit" class="btn btn-primary" aria-disabled={busy}>{busy ? m.tariff.saving : m.tariff.save}</button>
    {#if oncancel}<button type="button" class="btn btn-ghost" onclick={() => { finish(); oncancel?.(); }}>{m.common.cancel}</button>{/if}
  </div>
</form>

<style>
  .tariff {
    display: grid;
    gap: 14px;
  }
  .note {
    font-size: 13px;
    margin: 0;
  }
  /* Intrinsic widths in wrapping groups (DESIGN Form fields): kVA, dates, prices and times are as wide
     as their value, never a stretched column. */
  .grid {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ctl-gap) 16px;
  }
  .field {
    display: grid;
    justify-items: start;
    gap: 6px;
    font-size: 13px;
    color: var(--mu);
  }
  fieldset {
    border: 0;
    border-top: 1px solid var(--line);
    padding: 14px 0 0;
    margin: 0;
    display: grid;
    gap: 10px;
  }
  legend {
    font-size: 13px;
    font-weight: 600;
    color: var(--tx);
    padding: 0;
    margin-bottom: 8px;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  /* A phone: the form is longer than the screen, so « Enregistrer » stays in reach, pinned above the tab bar while
     the form is on screen (it never leaves the form: sticky inside it). */
  @media (max-width: 1023px) {
    .buttons {
      position: sticky;
      bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom) + 8px);
      z-index: 1;
      /* Inside the form's 1 px --field edge (the section's inset shadow), so its side lines run on past the bar
         to the bottom corners; the corners are concentric with the form's. */
      margin: 0 -15px -13px;
      padding: 10px 15px 13px;
      background: var(--s1);
      border-top: 1px solid var(--line);
      border-radius: 0 0 calc(var(--r-widget) - 1px) calc(var(--r-widget) - 1px);
    }
    /* Focus, a scroll to an error and « Ajouter une plage » land clear of the pinned bar as well as the tab bar
       (64 px bar + its 8 px lift + 12 px air), as Programme's send bar does. */
    :global(html:has(form.tariff .buttons)) {
      scroll-padding-bottom: calc(var(--tabbar-h) + 84px + env(safe-area-inset-bottom));
    }
  }
  /* A finger typing: the soft keyboard leaves little room, so the bar stops pinning while a field has focus and
     sits at the form's end (its place in the flow: nothing else moves); it pins again when the field is left. */
  @media (max-width: 1023px) and (pointer: coarse) {
    .tariff:has(input:focus, select:focus) .buttons {
      position: static;
    }
  }
  input[readonly] {
    color: var(--mu);
  }
  /* A finger: the field itself opens the time wheel, so the clock glyph goes and « 22:00 » stays whole in
     --w-time from 320 px. A mouse keeps it. */
  @media (pointer: coarse) {
    input[type='time']::-webkit-calendar-picker-indicator {
      display: none;
    }
  }
  .error {
    color: var(--bad);
    font-size: 13px;
    margin: 0;
  }
  .ok {
    color: var(--ok);
    font-size: 13px;
    margin: 0;
  }
  .row,
  .contract-row {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 10px;
  }

  /* Long button labels wrap instead of widening the page (320 px). */
  .row :global(.btn),
  .contract-row :global(.btn) {
    white-space: normal;
    max-width: 100%;
    min-width: 0;
    text-align: left;
  }
  .contract {
    display: grid;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--sheen) var(--s1);
    box-shadow: var(--card-edge);
    font-size: 13px;
  }
  .contract p {
    margin: 0;
  }
  /* Three choices share the width from 320 px (« Peak/Off-peak » is the widest label). */
  .options {
    max-width: 420px;
  }
  .options :global(.seg) {
    display: flex;
    width: 100%;
  }
  .options :global(.seg button) {
    flex: 1 1 auto;
    min-width: 0;
    padding: 0 8px;
  }
</style>
