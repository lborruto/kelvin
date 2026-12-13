import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Segmented from './Segmented.svelte';

const options = [
  { value: 'day', label: 'Jour' },
  { value: 'month', label: 'Mois' },
  { value: 'year', label: 'Année' }
];

describe('Segmented', () => {
  it('compact scale: every segment carries the 44 px hit area (.hit)', () => {
    render(Segmented, { options, value: 'month', label: 'Période', onchange: vi.fn() });
    for (const r of screen.getAllByRole('radio')) expect(r).toHaveClass('hit');
  });

  it('is a radiogroup with one tab stop on the checked option', () => {
    render(Segmented, { options, value: 'month', label: 'Période', onchange: vi.fn() });
    expect(screen.getByRole('radiogroup', { name: 'Période' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Mois' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Mois' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('radio', { name: 'Jour' })).toHaveAttribute('tabindex', '-1');
  });

  it('arrows, Home and End move and select', async () => {
    const onchange = vi.fn();
    render(Segmented, { options, value: 'month', label: 'Période', onchange });
    const mois = screen.getByRole('radio', { name: 'Mois' });
    await fireEvent.keyDown(mois, { key: 'ArrowRight' });
    expect(onchange).toHaveBeenLastCalledWith('year');
    await fireEvent.keyDown(mois, { key: 'ArrowLeft' });
    expect(onchange).toHaveBeenLastCalledWith('day');
    await fireEvent.keyDown(mois, { key: 'End' });
    expect(onchange).toHaveBeenLastCalledWith('year');
    await fireEvent.keyDown(mois, { key: 'Home' });
    expect(onchange).toHaveBeenLastCalledWith('day');
    await fireEvent.click(screen.getByRole('radio', { name: 'Année' }));
    expect(onchange).toHaveBeenLastCalledWith('year');
  });

  it('a refused change (the value stays) keeps focus on the checked choice', async () => {
    const opts = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }];
    render(Segmented, { options: opts, value: 'a', label: 'Choix', onchange: () => {} });
    const a = screen.getByRole('radio', { name: 'A' });
    a.focus();
    await fireEvent.keyDown(a, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(a);
  });
});

it('an option can carry its own lang and accessible name', () => {
  render(Segmented, {
    options: [
      { value: 'fr', label: 'FR', lang: 'fr', ariaLabel: 'Français' },
      { value: 'en', label: 'EN', lang: 'en', ariaLabel: 'English' }
    ],
    value: 'fr',
    label: 'Langue',
    onchange: () => {}
  });
  const en = screen.getByRole('radio', { name: 'English' });
  expect(en).toHaveAttribute('lang', 'en');
  expect(en).toHaveTextContent('EN');
});

it('an option can carry a muted hint that is part of its name (Programme: « hors ligne »)', () => {
  render(Segmented, {
    options: [
      { value: 'a', label: 'Salon' },
      { value: 'b', label: 'Chambre 2', hint: 'hors ligne' }
    ],
    value: 'a',
    label: 'Pièce',
    onchange: () => {}
  });
  const b = screen.getByRole('radio', { name: 'Chambre 2 hors ligne' });
  expect(b.querySelector('em')).toHaveTextContent('hors ligne');
  expect(screen.getByRole('radio', { name: 'Salon' }).querySelector('em')).toBeNull();
});

it('`wrap` lets the chips take further lines (school zones); the track never wraps', () => {
  const chips = render(Segmented, { options, value: 'month', label: 'Zone', variant: 'chips', wrap: true, onchange: vi.fn() });
  expect(chips.getByRole('radiogroup', { name: 'Zone' })).toHaveClass('chips', 'wrap');
  const plain = render(Segmented, { options, value: 'month', label: 'Sans', variant: 'chips', onchange: vi.fn() });
  expect(plain.getByRole('radiogroup', { name: 'Sans' })).not.toHaveClass('wrap');
  const track = render(Segmented, { options, value: 'month', label: 'Piste', wrap: true, onchange: vi.fn() });
  expect(track.getByRole('radiogroup', { name: 'Piste' })).not.toHaveClass('wrap');
});
