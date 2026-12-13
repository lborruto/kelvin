import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { DAYS } from '#lib/api/types.js';
import type { Week } from '#lib/program.js';
import DayStrip from './DayStrip.svelte';

const week = { ...(Object.fromEntries(DAYS.map((d) => [d, []])) as unknown as Week), monday: [{ start: 360, end: 480 }], sunday: [{ start: 1200, end: 1440 }] };

describe('DayStrip', () => {
  it('names each day as a sentence, marks the selected one pressed and is one tab stop moved by the arrows', async () => {
    const onselect = vi.fn();
    const { container } = render(DayStrip, { week, today: 'monday', selected: 'tuesday', changed: ['monday'], locks: { sunday: 'midnight' }, onselect });
    const monday = screen.getByRole('button', { name: /^L modifié \(Lundi, aujourd’hui, 06:00–08:00, 2\sh confort\)$/ });
    expect(screen.getByRole('button', { name: /^D \(Dimanche, .*Fin à minuit/ })).toBeInTheDocument();
    const tuesday = screen.getByRole('button', { name: /^M \(Mardi,/ });
    expect(tuesday).toHaveAttribute('aria-pressed', 'true');
    expect(tuesday).toHaveAttribute('tabindex', '0');
    expect(monday).toHaveAttribute('tabindex', '-1');
    // The picture: heat blocks where the periods are, the locked day hatched, the edited day dashed.
    expect(container.querySelector('[data-day="monday"] .blk')).toHaveStyle({ left: '25%' });
    expect(container.querySelector('[data-day="sunday"] .mini.locked')).not.toBeNull();
    expect(container.querySelector('[data-day="monday"] .mini.ed')).not.toBeNull();
    await fireEvent.keyDown(tuesday, { key: 'ArrowRight' });
    expect(onselect).toHaveBeenLastCalledWith('wednesday');
    await fireEvent.keyDown(tuesday, { key: 'Home' });
    expect(onselect).toHaveBeenLastCalledWith('monday');
    await fireEvent.click(monday);
    expect(onselect).toHaveBeenLastCalledWith('monday');
  });
});
