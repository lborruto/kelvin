/**
 * Maison's alert summary line (FRONTEND §1.2): an alert in a few words, so at 320 px the line reads
 * « Chambre 2 hors ligne · +1 » rather than a cut-off sentence. The full words, the time and the link stay in the
 * details (`alertText`). A kind without short words falls back to its full words (the line ellipsises them).
 */
import type { Alert } from '#lib/api/types.js';
import { alertText, fmtDayMonth, roomLabel } from '#lib/alerts-text.js';
import { addDays } from '#lib/energy.js';
import { m } from '#lib/i18n/index.js';

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' ? v : null);

export function alertShort(a: Alert, todayIso: string): string | null {
  const p = a.params;
  switch (a.kind) {
    case 'radiator_unreachable':
      return m.maison.alertShort.unreachable(roomLabel(str(p.room_id), str(p.radiator_id)));
    case 'ecowatt': {
      const d = str(p.date);
      const when = d === todayIso ? m.maison.alertShort.today : d === addDays(todayIso, 1) ? m.maison.alertShort.tomorrow : m.maison.alertShort.on(fmtDayMonth(d));
      return m.maison.alertShort.ecowatt(num(p.level) ?? 2, when);
    }
    case 'tempo_red_tomorrow':
      return m.maison.alertShort.tempoRed;
    case 'price_change':
      return m.maison.alertShort.priceChange(fmtDayMonth(str(p.date)));
    case 'consent_expiring':
      return (num(p.days) ?? 0) < 0 ? m.maison.alertShort.consentExpired : m.maison.alertShort.consentExpiring;
    case 'command_failed':
      return m.maison.alertShort.commandFailed;
    case 'linky_stalled':
      return m.maison.alertShort.linkyStalled;
    case 'hc_changed':
      return m.maison.alertShort.hcChanged;
    case 'away_open_long':
      return m.maison.alertShort.awayOpenLong(num(p.days) ?? 7);
    default:
      return alertText(a)?.text ?? null;
  }
}
