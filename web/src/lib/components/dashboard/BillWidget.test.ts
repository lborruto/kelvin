// Maison's month so far: the bar covers the days Linky measured, the same period as the figure (FRONTEND audit §4).
import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import type { EnergyReport } from '#lib/api/types.js';
import { applyLocale } from '#lib/i18n/index.js';
import BillWidget from './BillWidget.svelte';

const report = (last: string | null) =>
  ({
    linky: true, tariff: true, last_day: last, buckets: [], projection: null,
    period: { from: '2026-12-01', to: '2027-01-01', kwh: 412.6, eur: 131.87, energy_eur: 120, subscription_eur: 11.87 }
  }) as unknown as EnergyReport;
const NOW = Date.parse('2026-12-18T10:00:00Z');

describe('BillWidget', () => {
  it('data through the 13th on the 18th: the title and the bar both stop at the 13th, never at today', () => {
    const { container } = render(BillWidget, { report: report('2026-12-13'), todayIso: '2026-12-18', now: NOW });
    const bar = container.querySelector('.bar')!;
    expect(bar).toHaveAttribute('aria-label', 'Linky\u00a0: 13 jours mesurés sur 31');
    expect((bar.querySelector('i') as HTMLElement).style.width).toBe('41.9355%'); // 13 / 31
    expect(container.querySelector('.foot')).toHaveTextContent('Linky : 13 / 31 jours');
  });
  it('no measured day this month yet: an empty bar, not the calendar', () => {
    const { container } = render(BillWidget, { report: report('2026-11-30'), todayIso: '2026-12-02', now: NOW });
    expect(container.querySelector('.bar')).toHaveAttribute('aria-label', 'Linky\u00a0: 0 jour mesuré sur 31');
  });
  it('in English', () => {
    applyLocale('en');
    const { container } = render(BillWidget, { report: report('2026-12-13'), todayIso: '2026-12-18', now: NOW });
    expect(container.querySelector('.bar')).toHaveAttribute('aria-label', 'Linky: 13 days measured out of 31');
    applyLocale('fr');
  });
});
