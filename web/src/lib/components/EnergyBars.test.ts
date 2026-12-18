import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyLocale } from '#lib/i18n/index.js';
import type { Inspection } from '#lib/inspector.js';
import { announcer } from '#lib/stores/announcer.svelte.js';
import EnergyBars, { labelEvery } from './EnergyBars.svelte';

const media = vi.hoisted(() => ({ desktop: { matches: false } }));
vi.mock('#lib/media.svelte.js', () => media);

const ins = (title: string, value: string): Inspection => ({
  title,
  rows: [{ key: 'home', label: 'Maison', value }],
  notes: [],
  empty: null,
  spoken: `${title}, ${value}`
});
// At the default 600 px, after the 34 px kWh gutter: step 188.67, bars of 141.5 px from x = 57.58 (centres 128.3, 317, 505.6).
const three = {
  groups: [
    { label: '11/10', parts: [{ key: 'home', value: 10 }] },
    { label: '12/10', parts: [{ key: 'home', value: 12 }] },
    { label: '13/10', parts: [{ key: 'home', value: 14 }] }
  ],
  colors: { home: 'var(--series-1)' },
  unit: 'kWh',
  label: 'Consommation de la maison par jour',
  details: [ins('11 octobre', '10,00\u00a0kWh'), ins('12 octobre', '12,00\u00a0kWh'), ins('13 octobre', '14,00\u00a0kWh')]
};

beforeEach(() => {
  media.desktop.matches = false;
  announcer.clear();
});

describe('EnergyBars', () => {
  it('stacks one rect per non-zero part and labels the chart', () => {
    const { container } = render(EnergyBars, {
      groups: [
        { label: '12/10', parts: [{ key: 'salon', value: 3.2 }, { key: 'ch1', value: 0 }] },
        { label: '13/10', parts: [{ key: 'salon', value: 2.1 }, { key: 'ch1', value: 1.4 }] }
      ],
      colors: { salon: 'var(--series-1)', ch1: 'var(--series-2)' },
      unit: 'kWh',
      label: 'Consommation par jour'
    });
    expect(container.querySelector('svg')).toHaveAttribute('aria-label', 'Consommation par jour');
    expect(container.querySelectorAll('rect.part')).toHaveLength(3);
    expect([...container.querySelectorAll('.axis .tick')].map((e) => e.textContent)).toEqual(['12/10', '13/10']);
    // L12: no SVG <title> tooltip anywhere; the inspector and the table carry the values.
    expect(container.querySelector('title')).toBeNull();
  });

  it('renders an empty state', () => {
    const { getByText } = render(EnergyBars, { groups: [], colors: {}, unit: 'kWh', label: 'x' });
    expect(getByText('Pas encore de données.')).toBeInTheDocument();
  });

  it('keeps at least 44 px per axis label at the rendered width', () => {
    expect(labelEvery(30, 1320)).toBe(1);
    expect(labelEvery(30, 600)).toBe(3);
    expect(labelEvery(30, 320)).toBe(5);
    expect(labelEvery(12, 320)).toBe(2);
    expect(labelEvery(30, 0)).toBe(3);
  });

  it('fills the bars through style, so theme tokens work', () => {
    const { container } = render(EnergyBars, {
      groups: [{ label: '1/10', parts: [{ key: 'salon', value: 1 }] }],
      colors: { salon: 'var(--series-1)' },
      unit: 'kWh',
      label: 'x'
    });
    expect(container.querySelector('rect.part')!.getAttribute('style')).toContain('var(--series-1)');
  });

  it('draws the overlay as one mark per bar and exposes every value in a table', () => {
    const { container } = render(EnergyBars, {
      groups: [
        { label: '9/26', parts: [{ key: 'hc', value: 120 }, { key: 'hp', value: 180 }] },
        { label: '10/26', parts: [{ key: 'hc', value: 50 }, { key: 'hp', value: 70 }] }
      ],
      colors: { hc: 'var(--series-1)', hp: 'var(--series-2)' },
      names: { hc: 'Heures creuses', hp: 'Heures pleines' },
      overlay: { label: 'Radiateurs', values: [140, null], color: 'var(--series-3)' },
      unit: 'kWh',
      label: 'Consommation de la maison par mois'
    });
    const marks = container.querySelectorAll('line.mark');
    expect(marks).toHaveLength(1);
    expect(marks[0].getAttribute('style')).toContain('var(--series-3)');
    const table = container.querySelector('.visually-hidden > table')!;
    expect(table.querySelector('caption')?.textContent).toBe('Consommation de la maison par mois');
    expect([...table.querySelectorAll('thead th')].map((t) => t.textContent)).toEqual([
      'Période', 'Heures creuses', 'Heures pleines', 'Radiateurs'
    ]);
    expect(table.querySelectorAll('tbody tr')[1].textContent).toContain('—');
    expect(table.querySelectorAll('tbody tr')[0].textContent).toContain('140\u00a0kWh');
  });

  it('never draws a missing value as zero: no bar, « — » in the table', () => {
    const { container } = render(EnergyBars, {
      groups: [
        { label: '7/26', parts: [{ key: 'hc', value: null }, { key: 'hp', value: null }] },
        { label: '8/26', parts: [{ key: 'hc', value: 2 }, { key: 'hp', value: 3 }] }
      ],
      colors: { hc: 'var(--series-1)', hp: 'var(--series-2)' },
      names: { hc: 'Heures creuses', hp: 'Heures pleines' },
      unit: 'kWh',
      label: 'x'
    });
    expect(container.querySelectorAll('rect.part:not(.hatch)')).toHaveLength(2);
    expect(container.querySelectorAll('rect.part.hatch')).toHaveLength(1); // HC's hatch over its fill
    for (const r of container.querySelectorAll('rect.part')) expect(Number(r.getAttribute('height'))).not.toBeNaN();
    const rows = container.querySelectorAll('.visually-hidden > table tbody tr');
    expect([...rows[0].querySelectorAll('td')].map((td) => td.textContent)).toEqual(['—', '—']);
    expect(rows[1].textContent).toContain('2,0 kWh');
    expect(container.querySelectorAll('line.gap')).toHaveLength(0); // leading, not interior
  });

  it('marks an interior gap with a baseline tick, and a zero with nothing', () => {
    const { container } = render(EnergyBars, {
      groups: [
        { label: '1/10', parts: [{ key: 'home', value: 2 }] },
        { label: '2/10', parts: [{ key: 'home', value: null }] },
        { label: '3/10', parts: [{ key: 'home', value: 0 }] },
        { label: '4/10', parts: [{ key: 'home', value: 3 }] },
        { label: '5/10', parts: [{ key: 'home', value: null }] }
      ],
      colors: { home: 'var(--series-1)' },
      unit: 'kWh',
      label: 'x'
    });
    expect(container.querySelectorAll('line.gap')).toHaveLength(1);
  });

  it('bars are a roving-tabindex group: arrows move and select, the focused name speaks once; Esc clears', async () => {
    const { container } = render(EnergyBars, three);
    const keys = screen.getAllByRole('button');
    expect(keys.map((k) => k.getAttribute('tabindex'))).toEqual(['-1', '-1', '0']);
    expect(keys[1]).toHaveAttribute('aria-label', '12 octobre, 12,00\u00a0kWh');
    keys[2].focus();
    await fireEvent.keyDown(keys[2], { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(keys[1]);
    expect(keys[1]).toHaveAttribute('aria-pressed', 'true');
    expect(keys[1]).toHaveAttribute('tabindex', '0');
    // One channel per move: the newly focused bar's name carries the values, so the live region stays quiet.
    expect(announcer.polite).toBe('');
    const sheet = container.querySelector('.inspector.sheet')!;
    expect(sheet.querySelector('.title')).toHaveTextContent('12 octobre');
    expect(sheet.querySelector('dd')).toHaveTextContent('12,00 kWh');
    expect(container.querySelector('rect.sel')).not.toBeNull();
    await fireEvent.keyDown(keys[1], { key: 'Escape' });
    expect(container.querySelector('.inspector')).toBeNull();
    expect(container.querySelector('rect.sel')).toBeNull();
    expect(keys[1]).toHaveAttribute('aria-pressed', 'false');
  });

  it('Enter drills down where there is a drill action, else pins the bar; the inspector offers the same action', async () => {
    const ondrill = vi.fn();
    const { container } = render(EnergyBars, { ...three, ondrill, drillLabel: (i: number) => (i === 1 ? 'Voir la courbe du 12/10' : null) });
    const keys = screen.getAllByRole('button');
    // No drill action on the third bar: Enter opens its card (and keeps it open on a second Enter).
    await fireEvent.keyDown(keys[2], { key: 'Enter' });
    expect(ondrill).not.toHaveBeenCalled();
    expect(keys[2]).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.inspector.sheet .title')).toHaveTextContent('13 octobre');
    await fireEvent.keyDown(keys[2], { key: 'Enter' });
    expect(keys[2]).toHaveAttribute('aria-pressed', 'true');
    await fireEvent.keyDown(keys[1], { key: 'Enter' });
    expect(ondrill).toHaveBeenLastCalledWith(1);
    await fireEvent.click(keys[1]);
    await fireEvent.click(screen.getByRole('button', { name: 'Voir la courbe du 12/10' }));
    expect(ondrill).toHaveBeenLastCalledWith(1);
    expect(ondrill).toHaveBeenCalledTimes(2);
  });

  it('new bars (another period) clear the pin and a held card; focus moves to the new tab stop, never to body', async () => {
    media.desktop.matches = true;
    const props = { ...three, ondrill: vi.fn(), drillLabel: () => 'Voir' };
    const { container, rerender } = render(EnergyBars, props);
    const keys = screen.getAllByRole('button');
    keys[2].focus();
    await fireEvent.keyDown(keys[2], { key: 'ArrowLeft' }); // pins 12/10
    const action = screen.getByRole('button', { name: 'Voir' });
    action.focus(); // Tab into the card: it is held on 12/10
    await tick();
    expect(container.querySelector('.inspector.card .title')).toHaveTextContent('12 octobre');
    await rerender({
      ...props,
      groups: [
        { label: '11/9', parts: [{ key: 'home', value: 8 }] },
        { label: '12/9', parts: [{ key: 'home', value: 9 }] }
      ],
      details: [ins('11 septembre', '8,00\u00a0kWh'), ins('12 septembre', '9,00\u00a0kWh')]
    });
    await tick();
    const next = screen.getAllByRole('button').filter((b) => b.classList.contains('key'));
    expect(next.map((k) => k.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
    expect(document.activeElement).toBe(next[1]);
    // The focused bar shows its card, unpinned; nothing of the old period is left.
    expect(container.querySelector('.inspector.card .title')).toHaveTextContent('12 septembre');
    expect(container.querySelector('.inspector.card')).not.toHaveClass('pinned');
  });

  it('a horizontal swipe steps the period, a tap selects the nearest bar and a second tap closes', async () => {
    const onswipe = vi.fn();
    const { container } = render(EnergyBars, { ...three, onswipe });
    const plot = container.querySelector('.plot')!;
    const tap = async (x0: number, x1 = x0, y1 = 50) => {
      await fireEvent.pointerDown(plot, { clientX: x0, clientY: 50, pointerType: 'touch' });
      await fireEvent.pointerUp(plot, { clientX: x1, clientY: y1, pointerType: 'touch' });
    };
    await tap(290);
    expect(screen.getAllByRole('button')[1]).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.inspector.sheet .title')).toHaveTextContent('12 octobre');
    await tap(300);
    expect(container.querySelector('.inspector')).toBeNull();
    await tap(400, 320, 60);
    expect(onswipe).toHaveBeenCalledWith(1);
    expect(container.querySelector('.inspector')).toBeNull();
  });

  it('desktop: hovering shows the card beside the bar, flipped at the right edge', async () => {
    media.desktop.matches = true;
    const { container } = render(EnergyBars, three);
    const plot = container.querySelector('.plot')!;
    await fireEvent.pointerMove(plot, { clientX: 100, pointerType: 'mouse' });
    expect(container.querySelector('.inspector.card .title')).toHaveTextContent('11 octobre');
    // 600 px with the 34 px kWh gutter: bands of 188.67 px, bars of 141.5 px from 57.58 px.
    const left = () => parseFloat(container.querySelector<HTMLElement>('.inspector.card')!.style.left);
    expect(left()).toBeCloseTo(207.08, 1);
    await fireEvent.pointerMove(plot, { clientX: 500, pointerType: 'mouse' });
    expect(left()).toBeCloseTo(166.92, 1);
    expect(container.querySelector('.inspector.sheet')).toBeNull();
    await fireEvent.pointerLeave(plot);
    expect(container.querySelector('.inspector')).toBeNull();
  });

  it('desktop: the pointer on a pinned card stays with it, so its action can be clicked', async () => {
    media.desktop.matches = true;
    const ondrill = vi.fn();
    const { container } = render(EnergyBars, { ...three, ondrill, drillLabel: () => 'Voir la courbe' });
    const plot = container.querySelector('.plot')!;
    await fireEvent.pointerMove(plot, { clientX: 100, pointerType: 'mouse' });
    await fireEvent.pointerDown(plot, { clientX: 100, pointerType: 'mouse' });
    await fireEvent.pointerUp(plot, { clientX: 100, pointerType: 'mouse' });
    const card = container.querySelector('.inspector.card')!;
    expect(card).toHaveClass('pinned');
    // The card sits over the third bar's column: moving or pressing on it neither re-aims nor unpins it.
    const action = screen.getByRole('button', { name: 'Voir la courbe' });
    await fireEvent.pointerMove(action, { clientX: 480, pointerType: 'mouse' });
    await fireEvent.pointerDown(action, { clientX: 480, pointerType: 'mouse' });
    await fireEvent.pointerUp(action, { clientX: 480, pointerType: 'mouse' });
    await fireEvent.click(action);
    expect(ondrill).toHaveBeenLastCalledWith(0);
    expect(container.querySelector('.inspector.card .title')).toHaveTextContent('11 octobre');
    expect(screen.getAllByRole('button')[0]).toHaveAttribute('aria-pressed', 'true');
  });

  it('a tap or click pins a bar and announces it (focus does not move, so the live region speaks)', async () => {
    const { container } = render(EnergyBars, three);
    const plot = container.querySelector('.plot')!;
    await fireEvent.pointerDown(plot, { clientX: 290, clientY: 50, pointerType: 'touch' });
    await fireEvent.pointerUp(plot, { clientX: 290, clientY: 50, pointerType: 'touch' });
    expect(announcer.polite).toBe('12 octobre, 12,00\u00a0kWh');
  });

  it('desktop keyboard: Tab from a focused bar into its card keeps focus there; Tab again moves on, never to body', async () => {
    media.desktop.matches = true;
    const ondrill = vi.fn();
    const { container } = render(EnergyBars, { ...three, ondrill, drillLabel: (i: number) => (i === 2 ? 'Voir la courbe du 13/10' : null) });
    const after = document.createElement('button');
    document.body.append(after);
    const keys = screen.getAllByRole('button');
    keys[2].focus();
    await tick();
    const action = screen.getByRole('button', { name: 'Voir la courbe du 13/10' });
    action.focus(); // Tab: the card's action is the next tab stop
    await tick();
    expect(document.activeElement).toBe(action);
    expect(container.querySelector('.inspector.card .title')).toHaveTextContent('13 octobre');
    // The mouse crosses a bar with no drill action while focus is in the card: the card stays put.
    await fireEvent.pointerMove(container.querySelector('.plot')!, { clientX: 100, pointerType: 'mouse' });
    expect(document.activeElement).toBe(action);
    expect(container.querySelector('.inspector.card .title')).toHaveTextContent('13 octobre');
    await fireEvent.pointerLeave(container.querySelector('.plot')!);
    after.focus(); // Tab again
    await tick();
    expect(document.activeElement).toBe(after);
    expect(container.querySelector('.inspector')).toBeNull();
    after.remove();
  });

  it('Esc inside the card (desktop) or the sheet (phone) closes it and gives focus back to its bar', async () => {
    for (const desk of [true, false]) {
      media.desktop.matches = desk;
      const { container, unmount } = render(EnergyBars, { ...three, ondrill: vi.fn(), drillLabel: () => 'Voir la courbe' });
      const keys = screen.getAllByRole('button').filter((b) => b.classList.contains('key'));
      await fireEvent.click(keys[1]); // pinned
      const action = screen.getByRole('button', { name: 'Voir la courbe' });
      action.focus();
      await tick();
      expect(container.querySelector(desk ? '.inspector.card' : '.inspector.sheet')).not.toBeNull();
      await fireEvent.keyDown(action, { key: 'Escape' });
      await tick();
      expect(container.querySelector('.inspector')).toBeNull();
      expect(document.activeElement).toBe(keys[1]);
      expect(keys[1]).toHaveAttribute('aria-pressed', 'false');
      expect(keys[1]).toHaveAttribute('tabindex', '0');
      // Quiet until the next move: the focused bar does not reopen its card.
      expect(container.querySelector('rect.sel')).toBeNull();
      await fireEvent.keyDown(keys[1], { key: 'ArrowRight' });
      expect(container.querySelector('.inspector .title')).toHaveTextContent('13 octobre');
      unmount();
    }
  });

  it('desktop, dense chart: once a bar is pinned, hover never moves the card, so the pointer can reach its action', async () => {
    media.desktop.matches = true;
    const ondrill = vi.fn();
    const n = 30;
    const groups = Array.from({ length: n }, (_, i) => ({ label: `d${i}`, parts: [{ key: 'home', value: 1 + (i % 5) }] }));
    const details = groups.map((g) => ins(g.label, '1,00\u00a0kWh'));
    const { container } = render(EnergyBars, {
      groups, colors: { home: 'var(--series-1)' }, unit: 'kWh', label: 'Mois', details, ondrill, drillLabel: (i: number) => `Voir ${groups[i].label}`
    });
    const plot = container.querySelector('.plot')!;
    // 600 px / 30 bars: step 20 px; d0's centre is about 12 px.
    await fireEvent.pointerMove(plot, { clientX: 12, pointerType: 'mouse' });
    await fireEvent.pointerDown(plot, { clientX: 12, pointerType: 'mouse' });
    await fireEvent.pointerUp(plot, { clientX: 12, pointerType: 'mouse' });
    const left = container.querySelector<HTMLElement>('.inspector.card')!.style.left;
    // The pointer travels right across d1…d3 towards the card.
    for (const x of [24, 40, 60, 80]) {
      await fireEvent.pointerMove(plot, { clientX: x, pointerType: 'mouse' });
      expect(container.querySelector('.inspector.card .title')).toHaveTextContent('d0');
      expect(container.querySelector<HTMLElement>('.inspector.card')!.style.left).toBe(left);
    }
    // Hover still highlights the bar under the pointer.
    expect(container.querySelector('rect.hov')).not.toBeNull();
    const action = screen.getByRole('button', { name: 'Voir d0' });
    await fireEvent.pointerMove(action, { clientX: 80, pointerType: 'mouse' });
    await fireEvent.pointerDown(action, { clientX: 80, pointerType: 'mouse' });
    await fireEvent.pointerUp(action, { clientX: 80, pointerType: 'mouse' });
    await fireEvent.click(action);
    expect(ondrill).toHaveBeenLastCalledWith(0);
  });

  it('the hidden table carries every inspector column', () => {
    const { container } = render(EnergyBars, three);
    const table = container.querySelector('.visually-hidden > table')!;
    expect([...table.querySelectorAll('thead th')].map((t) => t.textContent)).toEqual(['Période', 'Maison']);
    expect(table.querySelectorAll('tbody tr')[2].textContent).toContain('14,00\u00a0kWh');
  });
});

it('in English: the empty state and the bars’ group name', () => {
  applyLocale('en');
  const empty = render(EnergyBars, { groups: [], colors: {}, unit: 'kWh', label: 'x' });
  expect(screen.getByText('No data yet.')).toBeInTheDocument();
  empty.unmount();
  render(EnergyBars, three);
  expect(screen.getByRole('group', { name: `Chart bars: ${three.label}` })).toBeInTheDocument();
});

describe('EnergyBars: the outdoor line', () => {
  const NB = ' ';
  it('labels the kWh axis on the left; without a line, no °C axis and no right gutter', () => {
    const { container } = render(EnergyBars, three);
    const left = [...container.querySelectorAll('text.yl')].map((t) => t.textContent);
    expect(left[0]).toBe('0');
    expect(left.length).toBeGreaterThanOrEqual(3);
    expect(container.querySelector('text.unit')?.textContent).toBe('kWh');
    expect(container.querySelector('text.tl')).toBeNull();
    expect(container.querySelector<HTMLElement>('.axis')!.style.paddingRight).toBe('0px');
  });

  it('one point per bar centre on its own °C axis, the forecast dashed, a gap never bridged', () => {
    const five = {
      ...three,
      groups: ['1', '2', '3', '4', '5'].map((d) => ({ label: `${d}/10`, parts: [{ key: 'home', value: 10 }] })),
      details: null,
      overlay: { label: 'Radiateurs', values: [5, 5, 5, 5, 5], color: 'var(--series-3)' },
      line: [
        { v: 6, kind: 'obs' as const },
        { v: 4, kind: 'obs' as const },
        { v: null, kind: 'obs' as const },
        { v: 3, kind: 'obs' as const },
        { v: 1, kind: 'fc' as const }
      ]
    };
    const { container } = render(EnergyBars, five);
    const solid = container.querySelector('path.t-line:not(.fc)')!.getAttribute('d')!;
    const dashed = container.querySelector('path.t-line.fc')!.getAttribute('d')!;
    expect(solid.match(/M/g)).toHaveLength(1); // days 1–2 only: day 3 is a gap
    expect(dashed.match(/M/g)).toHaveLength(1); // day 4 → day 5 (forecast)
    // The points sit on the bar centres (the axis' grid cells, after the 34 px gutter).
    const xs = solid.slice(1).split('L').map((p) => Number(p.split(',')[0]));
    const rects = [...container.querySelectorAll('rect.part')];
    const centre = (r: Element) => Number(r.getAttribute('x')) + Number(r.getAttribute('width')) / 2;
    expect(xs[0]).toBeCloseTo(centre(rects[0]), 0);
    expect(xs[1]).toBeCloseTo(centre(rects[1]), 0);
    // Few bars: a dot on every point (the forecast one lighter).
    expect(container.querySelectorAll('circle.t-dot')).toHaveLength(4);
    expect(container.querySelectorAll('circle.t-dot.fc')).toHaveLength(1);
    expect([...container.querySelectorAll('text.tl')].map((t) => t.textContent)).toContain('0°');
    expect(container.querySelector<HTMLElement>('.axis')!.style.paddingRight).toBe('30px');
    expect(container.querySelector('svg')!.getAttribute('aria-label')).toBe(
      `Consommation de la maison par jour. Température extérieure de 1,0${NB}°C à 6,0${NB}°C, prévision comprise`
    );
    // The radiator marks are drawn after the line, so their knockout cuts it.
    const temp = container.querySelector('g.temp')!;
    expect(temp.compareDocumentPosition(container.querySelector('line.knock')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelector('rect.part')!.compareDocumentPosition(temp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('rings the inspected bar’s point', async () => {
    media.desktop.matches = true;
    const { container } = render(EnergyBars, { ...three, line: [{ v: 6, kind: 'obs' as const }, { v: 4, kind: 'obs' as const }, { v: 2, kind: 'obs' as const }] });
    expect(container.querySelector('circle.t-sel')).toBeNull();
    await fireEvent.pointerMove(container.querySelector('.plot')!, { clientX: 300, pointerType: 'mouse' });
    expect(container.querySelector('circle.t-sel')).not.toBeNull();
  });
});

describe('EnergyBars: an incomplete period (FRONTEND audit §4)', () => {
  const month = {
    ...three,
    groups: [...three.groups.slice(0, 2), { label: '13/10', parts: [{ key: 'home', value: null }] }, { label: '14/10', parts: [{ key: 'home', value: null }] }],
    details: null
  };
  it('marks the last measured day and names the blank after it as days to come, never as zero bars', () => {
    const { container } = render(EnergyBars, { ...month, measuredTo: { index: 1, day: '12/10', forecast: false } });
    expect(container.querySelector('.edge-rule')).not.toBeNull();
    expect([...container.querySelectorAll('.edge-t')].map((t) => t.textContent)).toEqual(['jusqu’au 12/10', 'à venir']);
    expect(container.querySelector('svg desc')).toHaveTextContent('Mesuré jusqu’au 12/10, les jours suivants sont à venir');
    // The chart keeps its own name; the days to come draw nothing (no part, no gap tick).
    expect(screen.getByRole('img', { name: 'Consommation de la maison par jour' })).toBeInTheDocument();
    expect(container.querySelectorAll('rect.part')).toHaveLength(2);
    expect(container.querySelectorAll('.gap')).toHaveLength(0);
  });
  it('a forecast over the days to come is named as weather', () => {
    const { container } = render(EnergyBars, { ...month, measuredTo: { index: 1, day: '12/10', forecast: true } });
    const ahead = container.querySelector('.edge-t.ahead')!;
    expect(ahead).toHaveTextContent('prévision météo');
    expect(ahead).toHaveClass('fc');
  });
  it('a complete period (the last group measured) draws no rule', () => {
    const { container } = render(EnergyBars, { ...three, measuredTo: { index: 2, day: '13/10', forecast: false } });
    expect(container.querySelector('.edge')).toBeNull();
  });
  it('in English', () => {
    applyLocale('en');
    const { container } = render(EnergyBars, { ...month, measuredTo: { index: 1, day: '12/10', forecast: true } });
    expect([...container.querySelectorAll('.edge-t')].map((t) => t.textContent)).toEqual(['to 12/10', 'weather forecast']);
    applyLocale('fr');
  });
});
