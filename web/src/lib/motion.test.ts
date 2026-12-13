import { afterEach, describe, expect, it, vi } from 'vitest';
import { dur, easeOut, flash, reducedMotion, rise } from './motion';

function media(reduce: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q.includes('reduce'), media: q }));
  Element.prototype.animate ??= (() => ({})) as never;
}

afterEach(() => vi.unstubAllGlobals());

describe('motion', () => {
  it('keeps durations when motion is allowed', () => {
    media(false);
    expect(reducedMotion()).toBe(false);
    expect(dur(220)).toBe(220);
    expect(rise(document.body).duration).toBe(220);
  });

  it('turns Svelte transitions instant under reduced motion', () => {
    media(true);
    expect(reducedMotion()).toBe(true);
    expect(dur(220)).toBe(0);
    expect(rise(document.body).duration).toBe(0);
    expect(flash(document.body).duration).toBe(0);
  });

  it('eases out like cubic-bezier(0.16, 1, 0.3, 1)', () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    // Most of the travel happens early: a confident arrival.
    expect(easeOut(0.25)).toBeGreaterThan(0.6);
    expect(easeOut(0.5)).toBeGreaterThan(easeOut(0.25));
  });
});

describe('motion helpers', () => {
  it('staggers siblings up to a cap, and not at all under reduced motion', async () => {
    const { stagger } = await import('./motion');
    media(false);
    expect([stagger(0), stagger(2), stagger(50)]).toEqual([0, 56, 168]);
    media(true);
    expect(stagger(3)).toBe(0);
  });

  it('rolls a figure, instantly under reduced motion', async () => {
    const { roll } = await import('./motion');
    media(false);
    expect(roll(document.body, { dir: -1 }).duration).toBe(200);
    media(true);
    expect(roll(document.body).duration).toBe(0);
  });

  it('writes the box of the selected child for a sliding mark', async () => {
    const { thumb } = await import('./motion');
    const node = document.createElement('div');
    node.innerHTML = '<button aria-checked="false"></button><button aria-checked="true"></button>';
    const box = (left: number, width: number) => () => ({ left, top: 2, width, height: 32, right: left + width, bottom: 34 }) as DOMRect;
    node.getBoundingClientRect = box(10, 200);
    (node.children[1] as HTMLElement).getBoundingClientRect = box(60, 40);
    const a = thumb(node, '[aria-checked="true"]');
    expect(node.dataset.thumb).toBe('set');
    expect(node.style.getPropertyValue('--th-x')).toBe('50px');
    expect(node.style.getPropertyValue('--th-w')).toBe('40px');
    a.update('[aria-checked="nope"]');
    expect(node.dataset.thumb).toBe('none');
    a.destroy();
  });
});
