import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import DayAgenda from './DayAgenda.svelte';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
});

const segs = [{ start: 375, end: 480 }, { start: 1050, end: 1350 }];
const props = (over = {}) => ({
  day: 'monday' as const, segs, today: 'monday' as const, nowMinute: 400, comfort: '19,0 °C', eco: '16,0 °C',
  onopen: vi.fn(), onadd: vi.fn(), oncopy: vi.fn(), ...over
});

describe('DayAgenda', () => {
  it('reads the day top to bottom: Éco stretches, Confort periods with their end and length, now marked; a period opens', async () => {
    const p = props({ base: [segs[0]] });
    const { container } = render(DayAgenda, p);
    expect(screen.getByRole('heading', { level: 2, name: 'Lundi' })).toBeInTheDocument();
    expect([...container.querySelectorAll('.at')].map((e) => e.textContent)).toEqual(['00:00', '06:15', '08:00', '17:30', '22:30']);
    const periods = screen.getAllByRole('button', { name: /^Confort · 19,0 °C/ });
    expect(periods[0]).toHaveAccessibleName(/jusqu’à 08:00 · 1\sh\s45 maintenant/);
    // Not in the sent week: the dashed signature.
    expect(periods[1]).toHaveClass('unsent');
    expect(periods[0]).not.toHaveClass('unsent');
    await fireEvent.click(periods[1]);
    expect(p.onopen).toHaveBeenCalledWith(1, periods[1]);
    await fireEvent.click(screen.getByRole('button', { name: 'Ajouter une plage le Lundi' }));
    expect(p.onadd).toHaveBeenCalled();
    expect(screen.getByText(/^Confort 6\sh\s45$/)).toBeInTheDocument();
  });

  it('three periods: « Ajouter » is paused and says the limit; pending: nothing opens', async () => {
    const p = props({ segs: [...segs, { start: 720, end: 780 }].sort((a, b) => a.start - b.start), pending: true });
    render(DayAgenda, p);
    const add = screen.getByRole('button', { name: 'Ajouter une plage le Lundi' });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(add).toHaveAccessibleDescription('3 plages au maximum');
    await fireEvent.click(screen.getAllByRole('button', { name: /^Confort/ })[0]);
    expect(p.onopen).not.toHaveBeenCalled();
  });

  it('a locked day: its bar, its reason in place and what Kelvin does with it; nothing to open, add or copy', () => {
    const { container } = render(DayAgenda, props({ segs: [{ start: 1200, end: 1440 }], locked: 'midnight' }));
    expect(container.querySelector('[data-lock="monday"]')).toHaveTextContent(/^Fin à minuit/);
    expect(screen.getByText('Ce jour reste tel que le radiateur l’a.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Confort/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Ajouter/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copier vers…' })).toBeNull();
  });

  it('a horizontal swipe goes to the next or previous day; a scroll, a mouse or a swipe from a period does nothing', async () => {
    const onswipe = vi.fn();
    const { container } = render(DayAgenda, props({ onswipe }));
    const agenda = container.querySelector('.agenda')!;
    const eco = container.querySelector('.card.eco')!;
    const drag = async (el: Element, dx: number, dy: number, pointerType = 'touch') => {
      const o = { pointerType, pointerId: 1, isPrimary: true };
      await fireEvent.pointerDown(el, { ...o, clientX: 200, clientY: 300 });
      await fireEvent.pointerMove(el, { ...o, clientX: 200 + dx / 4, clientY: 300 + dy / 4 });
      await fireEvent.pointerUp(el, { ...o, clientX: 200 + dx, clientY: 300 + dy });
    };
    expect(agenda).toHaveClass('swipes');
    await drag(eco, -80, 4);
    expect(onswipe).toHaveBeenLastCalledWith(1);
    await drag(eco, 80, 0);
    expect(onswipe).toHaveBeenLastCalledWith(-1);
    expect(onswipe).toHaveBeenCalledTimes(2);
    await drag(eco, 10, 120); // a scroll
    await drag(eco, -80, 0, 'mouse');
    await drag(screen.getAllByRole('button', { name: /^Confort · 19,0 °C/ })[0], -80, 0); // from a period card
    await drag(eco, -30, 0); // too short
    expect(onswipe).toHaveBeenCalledTimes(2);
  });
});
