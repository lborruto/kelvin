<script lang="ts">
  import { fmtMonthShort as name } from '#lib/format.js';
  import { ALL_MONTHS } from '#lib/tariff.js';

  interface Props {
    months: number[];
    label: string;
  }
  let { months = $bindable(), label }: Props = $props();
  function toggle(mo: number, on: boolean) {
    months = on ? [...months, mo].sort((a, b) => a - b) : months.filter((x) => x !== mo);
  }
</script>

<fieldset class="months">
  <legend>{label}</legend>
  {#each ALL_MONTHS as mo (mo)}
    <label class="chip hit" class:on={months.includes(mo)}>
      <input type="checkbox" checked={months.includes(mo)} onchange={(e) => toggle(mo, e.currentTarget.checked)} />{name(mo)}
    </label>
  {/each}
</fieldset>

<style>
  .months {
    border: 0;
    padding: 0;
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  legend {
    font-size: 12px;
    color: var(--mu);
    margin-bottom: 6px;
    padding: 0;
  }
  /* DESIGN « copy chips »: 36 px (44 px hit area), hairline, 13 px 600 muted; checked: s2, muted edge, ink. */
  .chip {
    display: inline-flex;
    align-items: center;
    min-height: var(--ctl-h);
    min-width: 52px;
    justify-content: center;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--mu);
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color var(--t-state) ease,
      color var(--t-state) ease,
      border-color var(--t-state) ease,
      transform var(--t-state) var(--ease-out);
  }
  /* A press answers at once (--t-press in, --t-state out); still under reduced motion. */
  .chip:active {
    transform: scale(0.97);
    transition-duration: var(--t-press);
  }
  @media (prefers-reduced-motion: reduce) {
    .chip:active {
      transform: none;
    }
  }
  .chip.on {
    background: var(--s2);
    border-color: var(--mu);
    color: var(--tx);
  }
  .chip:has(:focus-visible) {
    outline: 2px solid var(--tx);
    outline-offset: 2px;
  }
  input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }
</style>
