<!-- The week as a strip of seven days (Programme on a phone): each day a letter and its date this week over a tiny picture of its day
     (comfort periods as heat on the --in well, a locked day hatched, an unsent day's well dashed), today dotted.
     The selected day sits on one raised mark that slides to the day picked (`thumb`). Each day is a button named
     as a sentence (its periods, comfort total, today, edited, lock), `aria-pressed`, one tab stop: arrows, Home
     and End move and select. -->
<script lang="ts">
  import { DAYS, type Day, type DayLock } from '#lib/api/types.js';
  import { m } from '#lib/i18n/index.js';
  import { thumb } from '#lib/motion.js';
  import type { Week } from '#lib/program.js';
  import { parisParts } from '#lib/time.js';
  import { dayButtonName, type DayFacts } from './dayName.js';

  interface Props {
    week: Week;
    today: Day;
    selected: Day;
    changed?: Day[];
    locks?: Partial<Record<Day, DayLock>>;
    /** A send is on its way: the pictures are dashed (the pending signature). */
    pending?: boolean;
    /** The clock (epoch ms): each day shows its date in the current week (« L 14 »). Without it, letters only. */
    now?: number | null;
    onselect: (day: Day) => void;
  }
  let { week, today, selected, changed = [], locks = {}, pending = false, now = null, onselect }: Props = $props();
  /** The day of the month of each weekday in this Paris week (Monday first). */
  let dates = $derived.by((): number[] | null => {
    if (now == null) return null;
    const p = parisParts(now);
    const offset = DAYS.indexOf(p.weekday);
    return DAYS.map((_, i) => new Date(Date.UTC(p.year, p.month - 1, p.day + i - offset)).getUTCDate());
  });
  let heads = $state<HTMLButtonElement[]>([]);
  let facts = $derived<DayFacts>({ week, today, changed, locks });
  const shown = (d: Day) => `${m.daysLetter[d]}${changed.includes(d) ? ` ${m.program.edited}` : ''}`;
  const pct = (min: number) => `${(min / 1440) * 100}%`;

  function key(e: KeyboardEvent, i: number) {
    const n = DAYS.length;
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = Math.min(n - 1, i + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = Math.max(0, i - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    if (next < 0) return;
    e.preventDefault();
    heads[next]?.focus();
    onselect(DAYS[next]);
  }
</script>

<ol class="strip" class:pending data-week aria-label={m.program.week} use:thumb={'.day.sel'}>
  {#each DAYS as d, i (d)}
    {@const lock = locks[d] ?? null}
    <li class="day" class:sel={selected === d} class:is-today={d === today} data-day={d}>
      <button bind:this={heads[i]} type="button" aria-pressed={selected === d} aria-label={dayButtonName(d, shown(d), facts)}
        tabindex={d === selected ? 0 : -1} onclick={() => onselect(d)} onkeydown={(e) => key(e, i)}>
        <span class="l" aria-hidden="true">{m.daysLetter[d]}{#if dates}<span class="n num" data-n={dates[i]}></span>{/if}</span>
        <span class="mini" class:locked={!!lock} class:ed={changed.includes(d)} aria-hidden="true">
          {#if lock !== 'unrecognised'}
            {#each week[d] as s, j (j)}<span class="blk" style:left={pct(s.start)} style:width={pct(s.end - s.start)}></span>{/each}
          {/if}
        </span>
        <span class="dot" aria-hidden="true"></span>
      </button>
    </li>
  {/each}
</ol>

<style>
  .strip {
    position: relative;
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    /* Below 360 px the strip takes half the gutter: the selected mark never reaches the screen's edge. */
    margin: 0 calc(-0.5 * var(--gutter, 16px));
    padding: 0;
    list-style: none;
  }
  @media (min-width: 360px) {
    .strip {
      margin: 0;
      padding: 0;
    }
  }
  /* The selected day: one raised mark, placed at first paint, sliding afterwards. */
  .strip::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    width: var(--th-w, 0);
    height: var(--th-h, 0);
    border-radius: 14px;
    background: var(--face-raised);
    box-shadow: var(--shadow-raised);
    transform: translate(var(--th-x, 0), var(--th-y, 0));
    pointer-events: none;
  }
  .strip:global([data-thumb='live'])::before {
    transition: transform var(--t-move) var(--ease-out);
  }
  .strip:global([data-thumb='none'])::before,
  .strip:not(:global([data-thumb='set']), :global([data-thumb='live']))::before {
    display: none;
  }
  /* Until the mark is measured, the day carries it itself. */
  .strip:not(:global([data-thumb='set']), :global([data-thumb='live'])) .sel button {
    background: var(--s3);
  }
  .day {
    position: relative;
    min-width: 0;
  }
  button {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 7px;
    width: 100%;
    min-height: 60px;
    padding: 6px 0;
    border: 0;
    border-radius: 14px;
    background: none;
    color: var(--mu);
    font: inherit;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      color var(--t-state) ease,
      transform var(--t-press) ease;
  }
  button:active {
    transform: scale(0.94);
  }
  .l {
    display: flex;
    align-items: baseline;
    gap: 3px;
    font-size: 15px;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
  }
  .n {
    font-size: 13px;
    font-weight: 500;
  }
  /* The date is drawn, not text: the button's name is the whole day (« … (Mardi, …) »), and a visible « M 15 » that the
     name does not hold would fail WCAG 2.5.3 (label in name). */
  .n::after {
    content: attr(data-n);
  }
  .sel button {
    color: var(--tx);
  }
  .is-today .l {
    color: var(--tx);
    font-weight: 700;
  }
  /* The day in small: the well, its comfort periods in heat. */
  .mini {
    position: relative;
    width: min(30px, 72%);
    height: 8px;
    border-radius: 3px;
    background: var(--in);
    box-shadow: inset 0 0 0 1px var(--field);
    overflow: hidden;
  }
  .blk {
    position: absolute;
    top: 0;
    bottom: 0;
    min-width: 2px;
    background: var(--heat);
  }
  .mini.locked {
    background: repeating-linear-gradient(135deg, var(--field) 0 1.5px, transparent 1.5px 4px), var(--in);
  }
  .mini.locked .blk {
    background: transparent;
    box-shadow: inset 0 0 0 1.5px var(--heat);
  }
  /* Unsent edits: the dashed signature around the day's picture. */
  .mini.ed {
    outline: 1.5px dashed var(--tx);
    outline-offset: 1.5px;
  }
  .pending .mini .blk {
    background: var(--mu);
  }
  .dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
  }
  .is-today .dot {
    background: var(--tx);
  }
  /* Reduced motion: the mark moves without travelling. */
  @media (prefers-reduced-motion: reduce) {
    button:active {
      transform: none;
    }
    .strip:global([data-thumb='live'])::before {
      transition: none;
    }
  }
</style>
