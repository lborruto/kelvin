import { describe, expect, it } from 'vitest';
import { DAYS, type Day } from '#lib/api/types.js';
import type { Seg, Week } from '#lib/program.js';
import { addPeriod, dayRuns, daysWith, dropPeriod, firstFree, restorePeriod, setPeriod, stretches, validPeriod } from './periodEdit.js';

const week = (over: Partial<Record<Day, Seg[]>> = {}): Week => ({ ...(Object.fromEntries(DAYS.map((d) => [d, []])) as unknown as Week), ...over });
const morning = { start: 360, end: 480 };
const evening = { start: 1080, end: 1320 };

describe('periodEdit', () => {
  it('puts a day back to the times it held, off the step included, refusing an overlap', () => {
    const odd = { start: 510, end: 1365 };
    const w = week({ monday: [{ start: 540, end: 1380 }] });
    expect(restorePeriod(w, 'monday', { start: 540, end: 1380 }, odd)!.monday).toEqual([odd]);
    expect(restorePeriod(w, 'monday', morning, odd)).toBeNull(); // Monday does not hold it
    expect(restorePeriod(w, 'monday', w.monday[0], w.monday[0])).toBe(w);
    const two = week({ tuesday: [morning, { start: 510, end: 600 }] });
    expect(restorePeriod(two, 'tuesday', morning, { start: 360, end: 540 })).toBeNull();
  });

  it('groups days into runs of consecutive days, in week order', () => {
    expect(dayRuns(['friday', 'monday', 'tuesday', 'wednesday', 'thursday'])).toEqual([['monday', 'tuesday', 'wednesday', 'thursday', 'friday']]);
    expect(dayRuns(['monday', 'wednesday', 'thursday', 'sunday'])).toEqual([['monday'], ['wednesday', 'thursday'], ['sunday']]);
    expect(dayRuns([])).toEqual([]);
  });

  it('finds the days holding the same period, locked days left out', () => {
    const w = week({ monday: [morning, evening], tuesday: [morning], wednesday: [{ start: 360, end: 510 }], sunday: [morning] });
    expect(daysWith(w, morning, { sunday: 'midnight' })).toEqual(['monday', 'tuesday']);
  });

  it('moves a period on every day holding it, refusing an overlap, an off-step time or one past the last end', () => {
    const w = week({ monday: [morning, evening], tuesday: [morning, { start: 510, end: 600 }] });
    const later = { start: 360, end: 510 };
    const next = setPeriod(w, ['monday', 'tuesday'], morning, later)!;
    expect(next.monday[0]).toEqual(later);
    expect(next.tuesday[0]).toEqual(later);
    expect(w.monday[0]).toEqual(morning); // the week given is never changed
    expect(setPeriod(w, ['monday', 'tuesday'], morning, { start: 360, end: 540 })).toBeNull(); // Tuesday's 08:30 period
    expect(setPeriod(w, ['monday'], morning, { start: 360, end: 495 })).toBeNull(); // off the 30 min step
    expect(setPeriod(w, ['monday'], evening, { start: 1080, end: 1440 })).toBeNull(); // the last end is 23:30
    expect(setPeriod(w, ['wednesday'], morning, later)).toBeNull(); // Wednesday does not hold it
    // An edge the radiator holds off the step stays as it is while the other one moves.
    const odd = week({ monday: [{ start: 510, end: 1365 }] });
    expect(setPeriod(odd, ['monday'], { start: 510, end: 1365 }, { start: 540, end: 1365 })!.monday).toEqual([{ start: 540, end: 1365 }]);
    expect(setPeriod(odd, ['monday'], { start: 510, end: 1365 }, { start: 510, end: 1380 })).not.toBeNull();
        expect(validPeriod({ start: 1380, end: 1410 })).toBe(true);
    expect(validPeriod({ start: 600, end: 600 })).toBe(false);
  });

  it('adds a period to a day with room, keeps the order, refuses a full day or an overlap; drops it', () => {
    const w = week({ monday: [evening], tuesday: [{ start: 300, end: 420 }], friday: [{ start: 0, end: 60 }, { start: 120, end: 180 }, { start: 240, end: 300 }] });
    expect(addPeriod(w, 'monday', morning)!.monday).toEqual([morning, evening]);
    expect(addPeriod(w, 'tuesday', morning)).toBeNull();
    expect(addPeriod(w, 'friday', morning)).toBeNull();
    expect(addPeriod(w, 'monday', evening)).toBe(w);
    expect(dropPeriod(w, ['monday', 'tuesday'], evening).monday).toEqual([]);
  });

  it('offers a first free period of two hours, or none on a full day', () => {
    expect(firstFree([])).toEqual({ start: 420, end: 540 });
    expect(firstFree([{ start: 400, end: 600 }])).toEqual({ start: 1080, end: 1200 });
    expect(firstFree([morning, evening, { start: 0, end: 60 }])).toBeNull();
  });

  it('reads a day as Éco stretches between its Confort periods', () => {
    expect(stretches([morning, evening]).map((s) => [s.level, s.start, s.end])).toEqual([
      ['eco', 0, 360], ['comfort', 360, 480], ['eco', 480, 1080], ['comfort', 1080, 1320], ['eco', 1320, 1440]
    ]);
    expect(stretches([{ start: 0, end: 60 }])[0]).toEqual({ level: 'comfort', start: 0, end: 60, i: 0 });
    expect(stretches([])).toEqual([{ level: 'eco', start: 0, end: 1440 }]);
  });
});
