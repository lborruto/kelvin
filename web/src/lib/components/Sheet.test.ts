import { createRawSnippet } from 'svelte';
import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Sheet from './Sheet.svelte';

// jsdom has no modal dialog and no layout: open/close by hand, a phone viewport, a 400 px tall sheet.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  window.matchMedia = ((q: string) => ({ matches: false, media: q })) as typeof window.matchMedia;
  Element.prototype.setPointerCapture ??= () => {};
  HTMLDialogElement.prototype.getBoundingClientRect = () => ({ height: 400, top: 444, bottom: 844, left: 0, right: 390, width: 390 }) as DOMRect;
});
afterEach(() => vi.restoreAllMocks());

const body = createRawSnippet(() => ({ render: () => '<p>Contenu</p>' }));
const header = createRawSnippet(() => ({
  render: () => '<div class="custom"><span class="label">Salon</span><button type="button">Fermer</button></div>'
}));

/** A drag of `dy` px from `el`. */
async function drag(el: Element, dy: number) {
  await fireEvent.pointerDown(el, { pointerId: 1, isPrimary: true, button: 0, clientY: 500 });
  await fireEvent.pointerMove(el, { pointerId: 1, isPrimary: true, clientY: 500 + dy });
  await fireEvent.pointerUp(el, { pointerId: 1, isPrimary: true, clientY: 500 + dy });
}

describe('Sheet drag to dismiss (phone)', () => {
  it('a custom header drags the sheet closed, like the default title row', async () => {
    const onclose = vi.fn();
    const { container } = render(Sheet, { open: true, title: 'Salon', onclose, header, children: body });
    const label = container.querySelector('.custom .label')!;
    expect(label).toBeInTheDocument();
    await drag(label, 200);
    expect(onclose).toHaveBeenCalledOnce();
  });

  it('a press on a control inside a custom header is the control’s, never a drag', async () => {
    const onclose = vi.fn();
    const { container } = render(Sheet, { open: true, title: 'Salon', onclose, header, children: body });
    await drag(container.querySelector('.custom button')!, 200);
    expect(onclose).not.toHaveBeenCalled();
  });

  it('a short, slow drag springs back', async () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (t += 400));
    const onclose = vi.fn();
    const { container } = render(Sheet, { open: true, title: 'Salon', onclose, children: body });
    await drag(container.querySelector('.head h2')!, 40);
    expect(onclose).not.toHaveBeenCalled();
  });
});

describe('Sheet leaves with its content', () => {
  it('keeps the content drawn while the sheet slides out, until the exit transition ends', async () => {
    const onclose = vi.fn();
    const { container, rerender } = render(Sheet, { open: true, title: 'Salon', onclose, children: body });
    const dialog = container.querySelector('dialog')!;
    await rerender({ open: false, title: 'Salon', onclose, children: body });
    expect(dialog.open).toBe(false);
    expect(container.querySelector('.content p')).toHaveTextContent('Contenu');
    await fireEvent(dialog, new Event('transitionend', { bubbles: true }));
    expect(container.querySelector('.content p')).toBeNull();
  });

  it('a transition ending inside the content is not the sheet’s', async () => {
    const onclose = vi.fn();
    const { container, rerender } = render(Sheet, { open: true, title: 'Salon', onclose, children: body });
    await rerender({ open: false, title: 'Salon', onclose, children: body });
    await fireEvent(container.querySelector('.content p')!, new Event('transitionend', { bubbles: true }));
    expect(container.querySelector('.content p')).toHaveTextContent('Contenu');
  });

  it('without any transition, the content goes after a fallback', async () => {
    vi.useFakeTimers();
    try {
      const onclose = vi.fn();
      const { container, rerender } = render(Sheet, { open: true, title: 'Salon', onclose, children: body });
      await rerender({ open: false, title: 'Salon', onclose, children: body });
      expect(container.querySelector('.content p')).not.toBeNull();
      await vi.advanceTimersByTimeAsync(500);
      expect(container.querySelector('.content p')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Sheet drag details (phone)', () => {
  const zoned = createRawSnippet(() => ({
    render: () => '<div><div class="hd"><p class="name">Salon</p><button type="button">×</button></div><p>Corps</p></div>'
  }));

  it('a caller’s drag zone inside the content drags the sheet closed; a press on its control does not', async () => {
    const onclose = vi.fn();
    const { container } = render(Sheet, { open: true, title: 'Salon', onclose, children: zoned, dragZone: '.hd', hideTitle: true, noClose: true });
    await drag(container.querySelector('.hd button')!, 200);
    expect(onclose).not.toHaveBeenCalled();
    await drag(container.querySelector('.hd .name')!, 200);
    expect(onclose).toHaveBeenCalledOnce();
  });

  it('the rest of the content never drags with a mouse', async () => {
    const onclose = vi.fn();
    const { container } = render(Sheet, { open: true, title: 'Salon', onclose, children: zoned, dragZone: '.hd' });
    await drag(container.querySelector('.content p:last-child')!, 200);
    expect(onclose).not.toHaveBeenCalled();
  });

  it('pulled up, the sheet gives a few px (a rubber band), never more', async () => {
    const { container } = render(Sheet, { open: true, title: 'Salon', onclose: vi.fn(), children: body });
    const h2 = container.querySelector('.head h2')!;
    const dialog = container.querySelector('dialog')!;
    await fireEvent.pointerDown(h2, { pointerId: 1, isPrimary: true, button: 0, clientY: 500 });
    await fireEvent.pointerMove(h2, { pointerId: 1, isPrimary: true, clientY: 484 });
    expect(dialog.style.getPropertyValue('--drag')).toBe('-8px');
    await fireEvent.pointerMove(h2, { pointerId: 1, isPrimary: true, clientY: 100 });
    expect(dialog.style.getPropertyValue('--drag')).toBe('-20px');
    await fireEvent.pointerUp(h2, { pointerId: 1, isPrimary: true, clientY: 100 });
    expect(dialog.style.getPropertyValue('--drag')).toBe('0px');
  });

  it('a flick leaves at its own speed: time = rest of the way ÷ speed, 120 to 260 ms', async () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (t += 10));
    // reducedMotion() is true without the Web Animations API: give jsdom one for this test.
    const animate = Element.prototype.animate;
    Element.prototype.animate = (() => ({})) as unknown as typeof Element.prototype.animate;
    try {
      const onclose = vi.fn();
      const { container } = render(Sheet, { open: true, title: 'Salon', onclose, children: body });
      const h2 = container.querySelector('.head h2')!;
      const dialog = container.querySelector('dialog')!;
      await fireEvent.pointerDown(h2, { pointerId: 1, isPrimary: true, button: 0, clientY: 500 });
      for (const y of [520, 540, 560, 580]) await fireEvent.pointerMove(h2, { pointerId: 1, isPrimary: true, clientY: y });
      await fireEvent.pointerUp(h2, { pointerId: 1, isPrimary: true, clientY: 580 });
      expect(onclose).toHaveBeenCalledOnce();
      // About 2 px/ms (smoothed: 1.95), 320 px left: 164 ms, on a curve that starts at that speed.
      expect(dialog.style.getPropertyValue('--sheet-out')).toBe('164ms');
      expect(dialog.style.getPropertyValue('--sheet-out-ease')).toBe('cubic-bezier(0.25, 0.250, 0.35, 1)');
    } finally {
      Element.prototype.animate = animate;
    }
  });
});
