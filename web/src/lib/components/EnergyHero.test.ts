// Énergie's Résumé: the outdoor line (Plan 14). Only the fields the Résumé reads.
import { render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { EnergyReport, EnergySummary, Outdoor } from '#lib/api/types.js';
import { applyLocale } from '#lib/i18n/index.js';
import { weather } from '#lib/stores/weather.svelte.js';
import { VIEW } from '#lib/weather.fixture.js';
import EnergyHero from './EnergyHero.svelte';

vi.mock('#lib/today.svelte.js', () => ({ today: { iso: '2026-11-20' } }));

const summary = (o: Partial<EnergySummary> = {}): EnergySummary => ({
  kwh: 310.4, hc_kwh: 120.2, hp_kwh: 190.2, radiators_kwh: null, energy_eur: 70.1, subscription_eur: 15, eur: 85.1,
  days: 30, missing_days: 0, estimated_split: false, split_method: 'curve', prices: [], retro_priced: false, present_days: 30, curve: null,
  radiators: null, rest_kwh: null, tempo: null, by_rate: null, missing_colour_days: 0, retro_scheduled: false, ...o
});
const report = (outdoor?: Outdoor | null, previous: unknown = null) =>
  ({
    group: 'day', linky: true, tariff: true, last_day: '2026-10-31', from: '2026-10-01', to: '2026-11-01',
    period: { from: '2026-10-01', to: '2026-11-01', quality: { estimated_days: 0 }, ...summary(outdoor === undefined ? {} : { outdoor }) },
    comparison: { basis: 'unit', previous, last_year: null, avg4: null },
    quality: { radiators_since: null },
    heating: { value: null, days: 0, of_days: 0, since: null, inconsistent: false },
    option: 'base',
    hc_lens: null,
    buckets: [],
    projection: null
  }) as unknown as EnergyReport;
const OUT = { mean_c: 7.94, min_c: -1.2, max_c: 16.3, dju: 312.04, days: 31, of: 31 };

describe('EnergyHero: the outdoor line (Plan 14)', () => {
  it('one muted line « Dehors : moy. 7,9 °C · 312,0 DJU » for the selected period', () => {
    const { container } = render(EnergyHero, { report: report(OUT), view: 'month', last: '2026-10-31' });
    const line = container.querySelector('.outdoor')!;
    expect(line.textContent!.replace(/\s/g, ' ')).toBe('Dehors : moy. 7,9 °C · 312,0 DJU');
    expect(line).toHaveClass('muted');
  });
  it('a partial period: the mean without the degree days; no weather for it: says so', () => {
    const partial = render(EnergyHero, { report: report({ ...OUT, dju: null, days: 12, of: 31 }), view: 'month', last: '2026-10-31' });
    expect(partial.container.querySelector('.outdoor')!.textContent!.replace(/\s/g, ' ')).toBe('Dehors : moy. 7,9 °C');
    partial.unmount();
    const none = render(EnergyHero, { report: report({ ...OUT, mean_c: null, dju: null, days: 0 }), view: 'month', last: '2026-10-31' });
    expect(none.container.querySelector('.outdoor')!.textContent!.replace(/\s/g, ' ')).toBe('Dehors : — (pas de météo pour cette période)');
  });
  it('without a weather place (null, or an older backend): nothing', () => {
    expect(render(EnergyHero, { report: report(null), view: 'month', last: '2026-10-31' }).container.querySelector('.outdoor')).toBeNull();
    expect(render(EnergyHero, { report: report(), view: 'month', last: '2026-10-31' }).container.querySelector('.outdoor')).toBeNull();
  });
  it('in English', () => {
    applyLocale('en');
    const { container } = render(EnergyHero, { report: report(OUT), view: 'month', last: '2026-10-31' });
    expect(container.querySelector('.outdoor')!.textContent!.replace(/\s/g, ' ')).toBe('Outside: avg. 7.9 °C · 312.0 HDD');
    applyLocale('fr');
  });
});

describe('EnergyHero: « à météo égale » (Plan 15)', () => {
  const prev = (change: number | null) => ({
    from: '2026-09-01', to: '2026-10-01', pairs: 30, of: 30, comparable: true, cur_kwh: 310, prev_kwh: 300, cur_energy_eur: null,
    prev_energy_eur: null, change: 0.03, change_energy_eur: null,
    weather: { change, why: null, dju_cur: 312, dju_ref: 200, expected_cur_kwh: null, expected_ref_kwh: null, model: null }
  });
  const line = (c: HTMLElement) => c.querySelector('.outdoor')!.textContent!.replace(/\s/g, ' ');
  const cmp = (c: HTMLElement) => [...c.querySelectorAll('.cmp div')].map((d) => d.textContent!.replace(/\s/g, ' '));
  it('in Mois: two short lines, observed then at comparable weather, over one baseline; the degree days stay with the details', () => {
    const { container } = render(EnergyHero, { report: report(OUT, prev(-0.08)), view: 'month', last: '2026-10-31' });
    expect(cmp(container)).toEqual(['Consommation observée+3 %', 'À météo comparable−8 %']);
    expect(container.querySelector('.base')!.textContent!.replace(/\s/g, ' ')).toBe('par rapport à septembre 2026, sur 30 jours comparables');
    expect(line(container)).toBe('Dehors : moy. 7,9 °C · 312,0 DJU');
  });
  it('no weather change: the observed line alone; another view: no weather line', () => {
    expect(cmp(render(EnergyHero, { report: report(OUT, prev(null)), view: 'month', last: '2026-10-31' }).container)).toEqual(['Consommation observée+3 %']);
    expect(cmp(render(EnergyHero, { report: report(OUT, prev(-0.08)), view: 'week', last: '2026-10-31' }).container)).toEqual(['Consommation observée+3 %']);
  });
});

describe('EnergyHero: the days the figure covers', () => {
  const range = (from: string, to: string, last: string, view: 'day' | 'month') => {
    const r = report();
    Object.assign(r.period, { from, to });
    return render(EnergyHero, { report: r, view, last }).container.querySelector('.range')!.textContent!.replace(/\s/g, ' ');
  };
  it('a running month names its measured days, a single one too (the 2nd of a month)', () => {
    expect(range('2026-11-01', '2026-12-01', '2026-11-12', 'month')).toBe('du 1/11 au 12/11 · 310,4 kWh');
    expect(range('2026-11-01', '2026-12-01', '2026-11-01', 'month')).toBe('le 1er novembre 2026 · 310,4 kWh');
  });
  it('a day on its own is already named by the navigator', () => {
    expect(range('2026-11-12', '2026-11-13', '2026-11-12', 'day')).toBe('310,4 kWh');
  });
});

describe('EnergyHero: the outdoor line holds its height (no CLS)', () => {
  it('with a weather place but no figures for the period yet, an empty line keeps the room', () => {
    weather.apply(VIEW);
    const { container } = render(EnergyHero, { report: report(), view: 'month', last: '2026-10-31' });
    const line = container.querySelector('.outdoor')!;
    expect(line).toHaveAttribute('aria-hidden', 'true');
    expect(line.textContent!.trim()).toBe('');
    weather.reset();
  });
});
