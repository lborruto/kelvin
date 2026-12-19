import type { Run } from '#lib/api/types.js';
import { fmtDateTime, fmtTime } from '#lib/format.js';
import { m } from '#lib/i18n/index.js';

/** The exact times of a run, as the radiator reported it (QW4: no inference). */
export function runText(run: Run, long: boolean, kind: 'window' | 'presence'): string {
  const f = long ? fmtDateTime : fmtTime;
  const a = f(run.start * 1000);
  const b = f(run.end * 1000);
  return kind === 'window' ? m.strip.windowRun(a, b) : m.strip.presenceRun(a, b);
}
