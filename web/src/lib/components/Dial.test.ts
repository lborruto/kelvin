import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Dial, { arcFraction, followArc, snapStep } from './Dial.svelte';

describe('Dial geometry', () => {
  it('reads a point as a fraction of the 270° arc, null in the gap at the bottom', () => {
    // Centre (0, 0); y grows downwards.
    expect(arcFraction(-1, 1, 0, 0)).toBeCloseTo(0); // bottom-left: the start
    expect(arcFraction(0, -1, 0, 0)).toBeCloseTo(0.5); // top: the middle
    expect(arcFraction(1, 1, 0, 0)).toBeCloseTo(1); // bottom-right: the end
    expect(arcFraction(0, 1, 0, 0)).toBeNull(); // straight down: the gap
  });
  it('a drag through the gap stays at the end it left; snaps to 0,5 inside the bounds', () => {
    expect(followArc(null, 0.95)).toBe(1);
    expect(followArc(0.02, 0.97)).toBe(1);
    expect(followArc(0.4, 0.38)).toBe(0.4);
    expect(snapStep(20.26, 0.5, 12, 28)).toBe(20.5);
    expect(snapStep(30, 0.5, 12, 28)).toBe(28);
  });
});

describe('Dial', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const props = (over: object = {}) => ({ value: 20, label: 'Consigne Confort', min: 12, max: 28, measured: 19.5, onchange: vi.fn(), ...over });

  it('is a slider with its value in words, inside a group with −/+ ; the keyboard steps 0,5, Page 1, Home/End the bounds', async () => {
    const p = props({ valueText: (v: number | null) => `${v} °C` });
    render(Dial, p);
    const s = screen.getByRole('slider', { name: 'Consigne Confort' });
    expect(screen.getByRole('group', { name: 'Consigne Confort' })).toContainElement(s);
    expect(s).toHaveAttribute('aria-valuetext', '20 °C');
    await fireEvent.keyDown(s, { key: 'ArrowRight' });
    expect(s).toHaveAttribute('aria-valuenow', '20.5');
    await fireEvent.keyDown(s, { key: 'PageDown' });
    expect(s).toHaveAttribute('aria-valuenow', '19.5');
    await fireEvent.keyDown(s, { key: 'End' });
    expect(s).toHaveAttribute('aria-valuenow', '28');
    await fireEvent.keyDown(s, { key: 'Home' });
    expect(s).toHaveAttribute('aria-valuenow', '12');
    expect(p.onchange).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1500);
    expect(p.onchange).toHaveBeenCalledTimes(1);
    expect(p.onchange).toHaveBeenCalledWith(12);
  });

  it('−/+ step on the release, never on the touch; a cancelled press changes nothing; one send 1,5 s after the last', async () => {
    const p = props();
    const { container } = render(Dial, p);
    const plus = screen.getByRole('button', { name: 'Augmenter Consigne Confort' });
    await fireEvent.pointerDown(plus);
    expect(container.querySelector('output')).toHaveTextContent('20,0');
    await fireEvent.pointerCancel(plus);
    expect(container.querySelector('output')).toHaveTextContent('20,0');
    await fireEvent.pointerDown(plus);
    await fireEvent.pointerUp(plus);
    expect(container.querySelector('output')).toHaveTextContent('20,5');
    expect(container.querySelector('.dial')).toHaveClass('pending');
    await vi.advanceTimersByTimeAsync(1499);
    expect(p.onchange).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(p.onchange).toHaveBeenCalledWith(20.5);
  });

  it('dim: aria-disabled, no knob or fill for a readout, no −/+ when asked', () => {
    const { container } = render(Dial, props({ value: null, dim: true, steppers: false, readout: '19,5°' }));
    expect(screen.getByRole('slider')).toHaveAttribute('aria-disabled', 'true');
    expect(container.querySelector('.knob')).toBeNull();
    expect(container.querySelector('.value')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('group')).toBeNull();
    expect(container.querySelector('output')).toHaveTextContent('19,5°');
  });
});
