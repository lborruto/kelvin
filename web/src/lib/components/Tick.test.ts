import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Tick, { rollCells } from './Tick.svelte';

describe('Tick', () => {
  it('shows its text once, and the new text after a change', async () => {
    const { rerender } = render(Tick, { text: '19,0°', value: 19 });
    expect(screen.getAllByText('19,0°')).toHaveLength(1);
    await rerender({ text: '19,5°', value: 19.5 });
    expect(screen.getAllByText('19,5°')).toHaveLength(1);
    expect(screen.queryByText('19,0°')).toBeNull();
  });
});

describe('rollCells', () => {
  it('rolls only the digits that changed when the length holds', () => {
    expect(rollCells('19,5°', '20,0°')).toEqual([
      { a: '1', b: '2' },
      { a: '9', b: '0' },
      { a: ',', b: ',' },
      { a: '5', b: '0' },
      { a: '°', b: '°' }
    ]);
    expect(rollCells('20,0°', '20,5°').filter((c) => c.a !== c.b)).toEqual([{ a: '0', b: '5' }]);
  });
  it('rolls the whole text when its length or a non-digit changes', () => {
    expect(rollCells('9,5°', '10,0°')).toEqual([{ a: '9,5°', b: '10,0°' }]);
    expect(rollCells('1 h', '2 j')).toEqual([{ a: '1 h', b: '2 j' }]);
  });
});
