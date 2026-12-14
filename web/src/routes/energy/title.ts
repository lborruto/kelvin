import { addDays, isoWeek, periodTitle, type Span, type View } from '#lib/energy.js';
import { fmtDay, fmtIsoWeekdayShort } from '#lib/format.js';
import { m } from '#lib/i18n/index.js';

/** The period's title in a form that holds on one line of a 320 px phone: « Sem. 49 · 30/11–6/12 », « Dim. 13 déc. 2026 »
 *  (en-GB “Wk 49 · 30/11–6/12”, “Sun 13 Dec 2026”); a month and a year are short already. Words and dates follow the
 *  active language (`#lib/format`, `m.energy.weekNarrow`). */
export function narrowTitle(view: View, p: Span): string {
  if (view === 'week') return m.energy.weekNarrow(isoWeek(p.from).week, `${fmtDay(p.from)}–${fmtDay(addDays(p.to, -1))}`);
  if (view === 'day') {
    const d = fmtIsoWeekdayShort(p.from);
    return `${d.charAt(0).toUpperCase()}${d.slice(1)} ${p.from.slice(0, 4)}`;
  }
  return periodTitle(view, p);
}
