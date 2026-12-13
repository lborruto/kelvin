import type { HolidaysView } from '#lib/api/types.js';

/** School holidays for the whole app: the snapshot and the SSE `holidays` event keep `view` current.
 * `undefined` until the first snapshot, `null` when this Kelvin has no calendar service. */
export class HolidaysStore {
  view = $state<HolidaysView | null | undefined>(undefined);

  /** A school zone is set: the Programme page shows « Habituel | Vacances ». */
  get enabled(): boolean {
    return !!this.view?.enabled;
  }

  apply(v: HolidaysView | null | undefined): void {
    if (v !== undefined) this.view = v;
  }

  reset(): void {
    this.view = undefined;
  }
}

export const holidays = new HolidaysStore();
