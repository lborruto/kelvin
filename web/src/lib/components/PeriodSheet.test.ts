import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DAYS } from '#lib/api/types.js';
import type { Week } from '#lib/program.js';
import PeriodSheet from './PeriodSheet.svelte';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

const seg = { start: 360, end: 480 };
const week = { ...(Object.fromEntries(DAYS.map((d) => [d, []])) as unknown as Week), monday: [seg, { start: 480, end: 600 }], tuesday: [seg] };
const props = (over = {}) => ({
  open: true, day: 'monday' as const, index: 0, seg, days: ['monday', 'tuesday'] as ('monday' | 'tuesday')[], week, note: 'Rien',
  locks: { sunday: 'midnight' as const }, onset: vi.fn(), ontoggle: vi.fn(() => true), ondelete: vi.fn(), onclose: vi.fn(), ...over
});

describe('PeriodSheet', () => {
  it('moves start and end by the step, never into a neighbour; a typed time is snapped to the step', async () => {
    const p = props();
    render(PeriodSheet, p);
    await fireEvent.click(screen.getByRole('button', { name: 'Début plus tôt' }));
    expect(p.onset).toHaveBeenLastCalledWith({ start: 330, end: 480 });
    // Monday's next period starts at 08:00: the end cannot move later.
    const later = screen.getByRole('button', { name: 'Fin plus tard' });
    expect(later).toHaveAttribute('aria-disabled', 'true');
    await fireEvent.click(later);
    expect(p.onset).toHaveBeenCalledTimes(1);
    const start = screen.getByLabelText('Lundi, plage 1, début') as HTMLInputElement;
    start.value = '05:10';
    await fireEvent.change(start);
    expect(p.onset).toHaveBeenLastCalledWith({ start: 300, end: 480 });
    expect(start.value).toBe('06:00'); // the field shows the model until the page answers
  });

  it('the days it applies to: the opened day fixed, a refused day stays unticked, locked days not offered; delete names its reach', async () => {
    const p = props({ ontoggle: vi.fn(() => false) });
    render(PeriodSheet, p);
    expect(screen.getByRole('checkbox', { name: 'Lundi' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('checkbox', { name: 'Mardi' })).toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'Dimanche' })).toBeNull();
    expect(screen.getByText(/^Dimanche est verrouillé/)).toBeInTheDocument();
    const wed = screen.getByRole('checkbox', { name: 'Mercredi' });
    await fireEvent.click(wed);
    expect(p.ontoggle).toHaveBeenCalledWith('wednesday');
    expect(wed).not.toBeChecked();
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer cette plage sur 2 jours' }));
    expect(p.ondelete).toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(p.onclose).toHaveBeenCalled();
  });
});
