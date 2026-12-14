<script lang="ts">
  import { rise } from '#lib/motion.js';
  import type { Slot } from '#lib/api/types.js';
  import { m } from '#lib/i18n/index.js';
  import { ALL_MONTHS, SUMMER, WINTER } from '#lib/tariff.js';
  import MonthChips from './MonthChips.svelte';
  import Toggle from './Toggle.svelte';

  interface Variant {
    months: number[];
    slots: Slot[];
  }
  interface Props {
    variants: Variant[];
    seasonal: boolean;
  }
  let { variants = $bindable(), seasonal = $bindable() }: Props = $props();

  function setSeasonal(on: boolean) {
    seasonal = on;
    const base = variants[0]?.slots ?? [{ start: '22:00', end: '06:00' }];
    const copy = () => base.map((s) => ({ ...s }));
    variants = on ? [{ months: [...WINTER], slots: copy() }, { months: [...SUMMER], slots: copy() }] : [{ months: [...ALL_MONTHS], slots: copy() }];
  }
  function addSlot(v: Variant) {
    if (v.slots.length < 3) v.slots.push({ start: '12:00', end: '14:00' });
  }
  function removeSlot(v: Variant, i: number) {
    if (v.slots.length > 1) v.slots.splice(i, 1);
  }
</script>

<!-- The kit Toggle (a switch): the label left, the 46 × 28 track right, kept within the form's 420 px measure. -->
<div class="season"><Toggle checked={seasonal} label={m.tariff.seasonal} onchange={setSeasonal} /></div>
{#each variants as v, vi (vi)}
  <div class="variant" in:rise={{ y: 4 }}>
    {#if seasonal}
      <h4>{m.tariff.season(vi + 1)}</h4>
      <MonthChips bind:months={v.months} label={m.tariff.months} />
    {/if}
    {#each v.slots as slot, i (i)}
      <!-- One line per slot: « [22:00] → [06:00] [Retirer] »; the captions stay for screen readers. -->
      <div class="slot" in:rise={{ y: 4 }}>
        <label class="field"><span class="visually-hidden">{m.tariff.slotStart(i + 1)}</span><input type="time" step="600" bind:value={slot.start} /></label>
        <span class="arr" aria-hidden="true">→</span>
        <label class="field"><span class="visually-hidden">{m.tariff.slotEnd(i + 1)}</span><input type="time" step="600" bind:value={slot.end} /></label>
        <button type="button" class="btn btn-ghost" aria-label={m.tariff.removeSlotLabel(i + 1)} aria-disabled={v.slots.length === 1}
          onclick={() => removeSlot(v, i)}>{m.tariff.removeSlot}</button>
      </div>
    {/each}
    <button type="button" class="btn btn-ghost add" aria-disabled={v.slots.length >= 3} onclick={() => addSlot(v)}>{m.tariff.addSlot}</button>
  </div>
{/each}

<style>
  .season {
    max-width: 420px;
    font-size: 14px;
    color: var(--tx);
  }
  .variant {
    display: grid;
    gap: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
  }
  h4 {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
  }
  .slot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .arr {
    color: var(--fa);
  }
  .field {
    display: grid;
    font-size: 12px;
    color: var(--mu);
  }
  .add {
    justify-self: start;
  }
  /* A finger: the field itself opens the time wheel, so the clock glyph goes and « 22:00 » stays whole in
     --w-time from 320 px. A mouse keeps it. */
  @media (pointer: coarse) {
    input[type='time']::-webkit-calendar-picker-indicator {
      display: none;
    }
  }
</style>
