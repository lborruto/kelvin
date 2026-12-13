import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RoomModes from './RoomModes.svelte';

afterEach(() => vi.restoreAllMocks());

describe('RoomModes', () => {
  const props = (over: object = {}) => ({ value: 'manual' as const, modes: ['off', 'manual', 'program'] as never, label: 'Mode', onchange: vi.fn(), ...over });

  it('Arrêt | Programme | Manuel, only the modes the room takes', () => {
    render(RoomModes, props());
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Arrêt', 'Programme', 'Manuel']);
    render(RoomModes, props({ modes: ['manual', 'program'], label: 'Autre' }));
    expect(screen.getByRole('radiogroup', { name: 'Autre' }).querySelectorAll('[role="radio"]')).toHaveLength(2);
  });

  it('manual activation: arrows move focus and wrap, Enter/click sends; one tab stop on the current mode', async () => {
    const p = props();
    render(RoomModes, p);
    const [off, program, manual] = ['Arrêt', 'Programme', 'Manuel'].map((name) => screen.getByRole('radio', { name }));
    expect([off, program, manual].map((b) => b.tabIndex)).toEqual([-1, -1, 0]);
    manual.focus();
    await fireEvent.keyDown(manual, { key: 'ArrowRight' });
    expect(off).toHaveFocus();
    expect(p.onchange).not.toHaveBeenCalled();
    await fireEvent.click(off);
    expect(p.onchange).toHaveBeenCalledWith('off');
    await fireEvent.click(manual);
    expect(p.onchange).toHaveBeenCalledTimes(1);
  });

  it('a pending mode is named so and dashed; a running boost leaves none selected; dim pauses without disabling', async () => {
    const p = props({ pending: 'program', dim: true });
    const { container } = render(RoomModes, p);
    expect(screen.getByRole('radio', { name: 'Programme (en attente)' })).toHaveAttribute('aria-checked', 'true');
    expect(container.querySelector('svg.edge')).toHaveClass('pending');
    await fireEvent.click(screen.getByRole('radio', { name: 'Arrêt' }));
    expect(p.onchange).not.toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: 'Arrêt' })).not.toHaveAttribute('disabled');
    render(RoomModes, props({ none: true, label: 'B' }));
    expect(screen.getByRole('radiogroup', { name: 'B' }).querySelector('[aria-checked="true"]')).toBeNull();
  });
});
