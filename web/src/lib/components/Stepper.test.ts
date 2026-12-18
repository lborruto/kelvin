import { createRawSnippet, flushSync } from 'svelte';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Stepper from './Stepper.svelte';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const tap = async (el: HTMLElement) => {
  await fireEvent.pointerDown(el);
  await fireEvent.pointerUp(el);
};

describe('Stepper', () => {
  it('compact scale: both buttons carry the 44 px hit area (.hit) over a 36 px well', () => {
    render(Stepper, { value: 20, min: 7, max: 30, label: 'Confort', onchange: vi.fn() });
    for (const b of screen.getAllByRole('button')) expect(b).toHaveClass('hit');
  });

  it('rapid taps send one command with the final value', async () => {
    const onchange = vi.fn();
    render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange });
    const plus = screen.getByRole('button', { name: 'Augmenter Consigne' });
    await tap(plus);
    await tap(plus);
    await tap(plus);
    expect(screen.getByRole('status')).toHaveTextContent('21,5');
    expect(onchange).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1500);
    expect(onchange).toHaveBeenCalledTimes(1);
    expect(onchange).toHaveBeenCalledWith(21.5);
  });

  it('holding repeats (after 500 ms, every 150 ms) and sends once, 1,5 s after the release', async () => {
    const onchange = vi.fn();
    render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange });
    const minus = screen.getByRole('button', { name: 'Diminuer Consigne' });
    await fireEvent.pointerDown(minus);
    // The touch alone is not a step: a hold steps at 500 ms, then every 150 ms.
    await vi.advanceTimersByTimeAsync(499);
    expect(screen.getByRole('status')).toHaveTextContent('20,0');
    await vi.advanceTimersByTimeAsync(1);
    expect(screen.getByRole('status')).toHaveTextContent('19,5');
    await vi.advanceTimersByTimeAsync(150 * 3);
    expect(screen.getByRole('status')).toHaveTextContent('18,0');
    // Held well past the idle time: still nothing sent.
    await vi.advanceTimersByTimeAsync(2000);
    expect(onchange).not.toHaveBeenCalled();
    await fireEvent.pointerUp(minus);
    const shown = screen.getByRole('status').textContent;
    await vi.advanceTimersByTimeAsync(1499);
    expect(onchange).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onchange).toHaveBeenCalledTimes(1);
    expect(shown).toContain(String(onchange.mock.calls[0][0]).replace('.', ','));
  });

  it('a held press writes its figure plainly (no digit roll queued behind another), then settles on the exact final value', async () => {
    render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange: vi.fn() });
    const plus = screen.getByRole('button', { name: 'Augmenter Consigne' });
    const tickEl = () => screen.getByRole('status').querySelector('[data-kit="tick"]');
    expect(tickEl()).not.toBeNull();
    await fireEvent.pointerDown(plus);
    await vi.advanceTimersByTimeAsync(500 + 150 * 2);
    // Steps 150 ms apart, closer than a roll lasts (--t-move): plain text while it runs.
    expect(tickEl()).toBeNull();
    await fireEvent.pointerUp(plus);
    await vi.advanceTimersByTimeAsync(600);
    expect(tickEl()).not.toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('21,5');
  });

  it('reads its draft’s phase out: unsent during the wait, sent until the send answers', async () => {
    let phase: unknown = 'x';
    let answer: (v: unknown) => void = () => {};
    const onchange = vi.fn(() => new Promise((r) => (answer = r)));
    render(Stepper, {
      value: 20, min: 7, max: 28, label: 'Consigne', onchange,
      get phase() { return phase as never; },
      set phase(v) { phase = v; }
    });
    flushSync();
    expect(phase).toBeNull();
    await tap(screen.getByRole('button', { name: 'Augmenter Consigne' }));
    flushSync();
    expect(phase).toBe('unsent');
    await vi.advanceTimersByTimeAsync(1500);
    flushSync();
    expect(phase).toBe('sent');
    // The command is known: the house store's pending speaks from here.
    answer({ id: 'p1' });
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    expect(phase).toBeNull();
  });

  it('every tap restarts the 1,5 s wait: one send with the final value after the last one', async () => {
    const onchange = vi.fn();
    render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange });
    const plus = screen.getByRole('button', { name: 'Augmenter Consigne' });
    for (let i = 0; i < 5; i++) {
      await tap(plus);
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(onchange).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('22,5');
    await vi.advanceTimersByTimeAsync(499);
    expect(onchange).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onchange).toHaveBeenCalledTimes(1);
    expect(onchange).toHaveBeenCalledWith(22.5);
  });

  it('a value not sent yet is dashed (« pas encore envoyé »)', async () => {
    const { container } = render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange: vi.fn() });
    expect(container.querySelector('.stepper')).not.toHaveClass('pending');
    await tap(screen.getByRole('button', { name: 'Augmenter Consigne' }));
    expect(container.querySelector('.stepper')).toHaveClass('pending');
    expect(container.querySelector('.val svg.edge')).toHaveClass('pending');
  });

  it('closing (unmount) during the wait sends at once instead of dropping the value', async () => {
    const onchange = vi.fn();
    const r = render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange });
    const plus = screen.getByRole('button', { name: 'Augmenter Consigne' });
    await tap(plus);
    await tap(plus);
    r.unmount();
    expect(onchange).toHaveBeenCalledTimes(1);
    expect(onchange).toHaveBeenCalledWith(21);
    await vi.advanceTimersByTimeAsync(3000);
    expect(onchange).toHaveBeenCalledTimes(1);
  });

  it('leaving the page (pagehide) during the wait sends at once, then never again', async () => {
    const onchange = vi.fn();
    render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange });
    await tap(screen.getByRole('button', { name: 'Diminuer Consigne' }));
    window.dispatchEvent(new Event('pagehide'));
    expect(onchange).toHaveBeenCalledWith(19.5);
    await vi.advanceTimersByTimeAsync(3000);
    expect(onchange).toHaveBeenCalledTimes(1);
  });

  it('a locked screen or another app (visibilitychange → hidden) sends a waiting value at once, then never again', async () => {
    const onchange = vi.fn();
    render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange });
    await tap(screen.getByRole('button', { name: 'Diminuer Consigne' }));
    const state = vi.spyOn(document, 'visibilityState', 'get');
    // Coming back to the tab sends nothing by itself.
    state.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onchange).not.toHaveBeenCalled();
    state.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onchange).toHaveBeenCalledTimes(1);
    expect(onchange).toHaveBeenCalledWith(19.5);
    await vi.advanceTimersByTimeAsync(3000);
    expect(onchange).toHaveBeenCalledTimes(1);
    state.mockRestore();
  });

  it('arrow keys step too, one send after the last', async () => {
    const onchange = vi.fn();
    render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange });
    const plus = screen.getByRole('button', { name: 'Augmenter Consigne' });
    await fireEvent.keyDown(plus, { key: 'ArrowUp' });
    await fireEvent.keyDown(plus, { key: 'ArrowUp' });
    await fireEvent.keyDown(plus, { key: 'ArrowDown' });
    await vi.advanceTimersByTimeAsync(1500);
    expect(onchange).toHaveBeenCalledTimes(1);
    expect(onchange).toHaveBeenCalledWith(20.5);
  });

  it('draws its −/+ as icons, named by their aria-labels', () => {
    render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange: vi.fn() });
    for (const name of ['Diminuer Consigne', 'Augmenter Consigne']) {
      const b = screen.getByRole('button', { name });
      expect(b.querySelector('svg')).not.toBeNull();
      expect(b.textContent?.trim()).toBe('');
    }
  });

  it('clamps and disables at the bounds', async () => {
    render(Stepper, { value: 28, min: 7, max: 28, label: 'Consigne', onchange: vi.fn() });
    expect(screen.getByRole('button', { name: 'Augmenter Consigne' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('keeps keyboard focus on the button that reaches a bound', async () => {
    const onchange = vi.fn();
    render(Stepper, { value: 7.5, min: 7, max: 28, label: 'Absence', debounceMs: 0, onchange });
    const minus = screen.getByRole('button', { name: 'Diminuer Absence' });
    minus.focus();
    await fireEvent.keyDown(minus, { key: 'Enter' });
    await vi.advanceTimersByTimeAsync(0);
    expect(screen.getByRole('status')).toHaveTextContent('7,0');
    expect(minus).toHaveAttribute('aria-disabled', 'true');
    expect(minus).not.toBeDisabled();
    expect(document.activeElement).toBe(minus);
    // A press at the bound does nothing.
    await fireEvent.keyDown(minus, { key: 'Enter' });
    await vi.advanceTimersByTimeAsync(0);
    expect(onchange).toHaveBeenCalledTimes(1);
  });

  it('announces the committed value once, not every step', async () => {
    const { announcer } = await import('#lib/stores/announcer.svelte.js');
    announcer.clear();
    render(Stepper, { value: 20, min: 7, max: 28, label: 'Confort', onchange: vi.fn() });
    const plus = screen.getByRole('button', { name: 'Augmenter Confort' });
    await tap(plus);
    await tap(plus);
    expect(announcer.polite).toBe('');
    await vi.advanceTimersByTimeAsync(1500);
    expect(announcer.polite).toBe('Confort\u00a0: 21,0\u00a0°C');
    expect(screen.getByRole('status')).not.toHaveAttribute('aria-live');
  });

  it('keyboard Enter steps once', async () => {
    const onchange = vi.fn();
    render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange });
    await fireEvent.keyDown(screen.getByRole('button', { name: 'Augmenter Consigne' }), { key: 'Enter' });
    await vi.advanceTimersByTimeAsync(1500);
    expect(onchange).toHaveBeenCalledWith(20.5);
  });

  it('shows a dash for an unknown value and marks pending', () => {
    const { container } = render(Stepper, { value: null, min: 7, max: 28, label: 'Consigne', pending: true, onchange: vi.fn() });
    expect(screen.getByRole('status')).toHaveTextContent('—');
    expect(container.querySelector('.stepper')).toHaveClass('pending');
  });

  it('without a value, − and + are disabled and never send a bound', async () => {
    const onchange = vi.fn();
    render(Stepper, { value: null, min: 7, max: 28, label: 'Consigne', onchange });
    const minus = screen.getByRole('button', { name: 'Diminuer Consigne' });
    const plus = screen.getByRole('button', { name: 'Augmenter Consigne' });
    expect(minus).toHaveAttribute('aria-disabled', 'true');
    expect(plus).toHaveAttribute('aria-disabled', 'true');
    await fireEvent.keyDown(minus, { key: 'Enter' });
    await tap(plus);
    await vi.advanceTimersByTimeAsync(1500);
    expect(onchange).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('—');
  });

  it('a rejected send (null result) shows the server value again at once', async () => {
    const onchange = vi.fn().mockResolvedValue(null);
    render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange });
    await tap(screen.getByRole('button', { name: 'Augmenter Consigne' }));
    await vi.advanceTimersByTimeAsync(1500);
    expect(onchange).toHaveBeenCalledWith(20.5);
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    expect(screen.getByRole('status')).toHaveTextContent('20,0');
  });

  it('an accepted send keeps the optimistic value', async () => {
    const onchange = vi.fn().mockResolvedValue({ id: 'p1' });
    render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange });
    await tap(screen.getByRole('button', { name: 'Augmenter Consigne' }));
    await vi.advanceTimersByTimeAsync(1500);
    flushSync();
    expect(screen.getByRole('status')).toHaveTextContent('20,5');
  });

  it('adopts a changed server value after a commit', async () => {
    const onchange = vi.fn();
    const r = render(Stepper, { props: { value: 20, min: 7, max: 28, label: 'Consigne', onchange } });
    await tap(screen.getByRole('button', { name: 'Augmenter Consigne' }));
    await vi.advanceTimersByTimeAsync(1500);
    expect(onchange).toHaveBeenCalledWith(20.5);
    await r.rerender({ value: 20 });
    expect(screen.getByRole('status')).toHaveTextContent('20,5');
    await r.rerender({ value: 19 });
    flushSync();
    expect(screen.getByRole('status')).toHaveTextContent('19,0');
  });

  it('shows the server value when pending ends unchanged', async () => {
    const r = render(Stepper, { props: { value: 20, min: 7, max: 28, label: 'Consigne', onchange: vi.fn() } });
    await tap(screen.getByRole('button', { name: 'Augmenter Consigne' }));
    await vi.advanceTimersByTimeAsync(1500);
    await r.rerender({ pending: true });
    expect(screen.getByRole('status')).toHaveTextContent('20,5');
    await r.rerender({ pending: false });
    flushSync();
    expect(screen.getByRole('status')).toHaveTextContent('20,0');
  });

  it('falls back to the server value after 10 s', async () => {
    render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange: vi.fn() });
    await tap(screen.getByRole('button', { name: 'Augmenter Consigne' }));
    await vi.advanceTimersByTimeAsync(1500);
    await vi.advanceTimersByTimeAsync(10_000);
    flushSync();
    expect(screen.getByRole('status')).toHaveTextContent('20,0');
  });

  it('unmounting mid-hold stops all timers and sends the value held so far, once', async () => {
    const onchange = vi.fn();
    const r = render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange });
    await fireEvent.pointerDown(screen.getByRole('button', { name: 'Augmenter Consigne' }));
    await vi.advanceTimersByTimeAsync(500);
    r.unmount();
    expect(onchange).toHaveBeenCalledTimes(1);
    expect(onchange).toHaveBeenCalledWith(20.5);
    // Only the 10 s fallback of the optimistic display is left; nothing more is sent.
    await vi.advanceTimersByTimeAsync(12_000);
    expect(onchange).toHaveBeenCalledTimes(1);
  });

  it('a touch that becomes a scroll changes nothing and sends nothing (2026-11-08)', async () => {
    // A scroll over Maison's tiles after « Terminer » started on « + »: the browser cancels the pointer.
    const onchange = vi.fn();
    render(Stepper, { value: 17, min: 12, max: 28, label: 'Confort', onchange });
    const plus = screen.getByRole('button', { name: 'Augmenter Confort' });
    await fireEvent.pointerDown(plus);
    expect(screen.getByRole('status')).toHaveTextContent('17,0');
    await fireEvent.pointerCancel(plus);
    await vi.advanceTimersByTimeAsync(5000);
    expect(screen.getByRole('status')).toHaveTextContent('17,0');
    expect(onchange).not.toHaveBeenCalled();
  });

  it('a finger that slides off the button before lifting changes nothing', async () => {
    const onchange = vi.fn();
    render(Stepper, { value: 20, min: 12, max: 28, label: 'Confort', onchange });
    const minus = screen.getByRole('button', { name: 'Diminuer Confort' });
    await fireEvent.pointerDown(minus);
    await fireEvent.pointerLeave(minus);
    await fireEvent.pointerUp(minus);
    await vi.advanceTimersByTimeAsync(5000);
    expect(screen.getByRole('status')).toHaveTextContent('20,0');
    expect(onchange).not.toHaveBeenCalled();
  });

  it('a held press that the browser cancels keeps the steps it made and sends them once', async () => {
    const onchange = vi.fn();
    render(Stepper, { value: 20, min: 12, max: 28, label: 'Confort', onchange });
    const plus = screen.getByRole('button', { name: 'Augmenter Confort' });
    await fireEvent.pointerDown(plus);
    await vi.advanceTimersByTimeAsync(500 + 150);
    await fireEvent.pointerCancel(plus);
    await vi.advanceTimersByTimeAsync(1500);
    expect(onchange).toHaveBeenCalledTimes(1);
    expect(onchange).toHaveBeenCalledWith(21);
  });

  it('ignores non-primary buttons and stops repeating at a bound', async () => {
    render(Stepper, { value: 27.5, min: 7, max: 28, label: 'Consigne', onchange: vi.fn() });
    const plus = screen.getByRole('button', { name: 'Augmenter Consigne' });
    await fireEvent.pointerDown(plus, { button: 2 });
    expect(screen.getByRole('status')).toHaveTextContent('27,5');
    await fireEvent.pointerDown(plus);
    await vi.advanceTimersByTimeAsync(500 + 150 * 3);
    expect(screen.getByRole('status')).toHaveTextContent('28,0');
    await vi.advanceTimersByTimeAsync(150);
    // repeat interval cleared at the bound, and nothing waits to send while the press is held
    expect(vi.getTimerCount()).toBe(0);
    await fireEvent.pointerUp(plus);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('the dashed pending underline morphs to solid when the radiator confirms the sent value', async () => {
    const r = render(Stepper, { props: { value: 20, min: 7, max: 28, label: 'Consigne', onchange: vi.fn() } });
    const line = () => r.container.querySelector('.val svg.edge')!;
    await tap(screen.getByRole('button', { name: 'Augmenter Consigne' }));
    await vi.advanceTimersByTimeAsync(1500);
    await r.rerender({ pending: true });
    expect(r.container.querySelector('.stepper')).toHaveClass('pending');
    await r.rerender({ value: 20.5, pending: false });
    flushSync();
    expect(line()).toHaveClass('confirmed');
    await vi.advanceTimersByTimeAsync(250);
    expect(line()).not.toHaveClass('confirmed');
  });

  it('a failed command does not morph to solid', async () => {
    const r = render(Stepper, { props: { value: 20, min: 7, max: 28, label: 'Consigne', onchange: vi.fn() } });
    await tap(screen.getByRole('button', { name: 'Augmenter Consigne' }));
    await vi.advanceTimersByTimeAsync(1500);
    await r.rerender({ pending: true });
    await r.rerender({ pending: false });
    flushSync();
    expect(r.container.querySelector('.val svg.edge')).not.toHaveClass('confirmed');
  });

  it('sizes the underline to the value, not the whole control', () => {
    const { container } = render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', onchange: vi.fn() });
    const val = container.querySelector('output .val')!;
    expect(val).toHaveTextContent('20,0');
    expect(val.querySelector('svg.edge')).not.toBeNull();
  });
});

it('in English: the buttons and the announcement', async () => {
  const { applyLocale } = await import('#lib/i18n/index.js');
  applyLocale('en');
  render(Stepper, { value: 20, min: 7, max: 28, label: 'Setpoint', onchange: vi.fn() });
  expect(screen.getByRole('button', { name: 'Decrease Setpoint' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Increase Setpoint' })).toBeInTheDocument();
});

describe('Stepper lg in the room sheet', () => {
  const line = (text: string, cls: string) => createRawSnippet(() => ({ render: () => `<span class="${cls}">${text}</span>` }));
  it('`below` sits under the figure, outside the live output; `between` puts the slider between the discs', () => {
    const { container } = render(Stepper, {
      value: 20, min: 7, max: 28, label: 'Consigne Confort', size: 'lg', onchange: () => {},
      below: line('Confort · actuellement 19,6 °C', 'cap'), between: line('slider', 'sl')
    });
    expect(container.querySelector('output')).not.toHaveTextContent('actuellement');
    expect(container.querySelector('.stepper.around .below .cap')).toHaveTextContent('Confort · actuellement 19,6 °C');
    expect(container.querySelector('.stepper.around .mid .sl')).toBeInTheDocument();
  });
  it('without them, nothing changes', () => {
    const { container } = render(Stepper, { value: 20, min: 7, max: 28, label: 'Consigne', size: 'lg', onchange: () => {} });
    expect(container.querySelector('.below, .mid, .around')).toBeNull();
  });
});
