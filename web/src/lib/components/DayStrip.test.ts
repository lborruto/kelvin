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

  it('shows each day’s date in this week beside its letter (« L 30 » … « D 6 » across a month end); names unchanged', () => {
    const now = Date.UTC(2026, 11, 2, 11); // Wednesday 2 December 2026, Paris
    const { container } = render(DayStrip, { week, today: 'wednesday', selected: 'wednesday', now, onselect: vi.fn() });
    // The date is drawn from `data-n` (CSS content), so the button's visible text stays the letter its name starts with.
    expect([...container.querySelectorAll('.day .l')].map((l) => `${l.textContent}${l.querySelector<HTMLElement>('.n')?.dataset.n}`)).toEqual(['L30', 'M1', 'M2', 'J3', 'V4', 'S5', 'D6']);
    expect(screen.getByRole('button', { name: /^L \(Lundi,/ })).toBeInTheDocument();
  });
});
