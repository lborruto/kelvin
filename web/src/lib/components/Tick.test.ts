import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import Tick from './Tick.svelte';

describe('Tick', () => {
  it('shows its text once, and the new text after a change', async () => {
    const { rerender } = render(Tick, { text: '19,0°', value: 19 });
    expect(screen.getAllByText('19,0°')).toHaveLength(1);
    await rerender({ text: '19,5°', value: 19.5 });
    expect(screen.getAllByText('19,5°')).toHaveLength(1);
    expect(screen.queryByText('19,0°')).toBeNull();
  });
});
