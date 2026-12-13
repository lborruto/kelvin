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
