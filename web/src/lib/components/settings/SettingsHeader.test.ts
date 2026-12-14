import { fireEvent, render } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Nav = { from: { url: URL } | null; to: { url: URL }; type: string };
vi.mock('$app/navigation', () => ({ onNavigate: () => {} }));

const { default: SettingsHeader, settingsNav } = await import('./SettingsHeader.svelte');
const at = (path: string) => ({ url: new URL(path, 'http://kelvin.test') });
// What the root layout's afterNavigate reports.
const navigate = (n: Nav) => {
  settingsNav(n.from?.url ?? null, n.to.url, n.type);
  flushSync();
};

let back: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  navigate({ from: null, to: at('/'), type: 'enter' });
  back = vi.spyOn(history, 'back').mockImplementation(() => {});
});
afterEach(() => back.mockRestore());

describe('SettingsHeader « ‹ Réglages »', () => {
  it('renders one back link to the overview, and the small title hidden from assistive tech', () => {
    const { getAllByRole, container } = render(SettingsHeader, { title: 'Tarif', back: true });
    expect(getAllByRole('link', { name: 'Réglages' })).toHaveLength(1);
    expect(getAllByRole('link', { name: 'Réglages' })[0]).toHaveAttribute('href', '/home');
    expect(getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(container.querySelector('.small')).toHaveAttribute('aria-hidden', 'true');
  });

  it('goes back in history when the page was entered from the overview', async () => {
    const { getByRole } = render(SettingsHeader, { title: 'Tarif', back: true });
    navigate({ from: at('/home'), to: at('/home/tariff'), type: 'link' });
    const link = getByRole('link', { name: 'Réglages' });
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(click);
    expect(back).toHaveBeenCalledOnce();
    expect(click.defaultPrevented).toBe(true);
  });

  it('stays a plain link on a cold open, from elsewhere, after a later entry, and for a modifier click', async () => {
    const cases: Nav[][] = [
      [{ from: null, to: at('/home/tariff'), type: 'enter' }],
      [{ from: at('/'), to: at('/home/tariff'), type: 'link' }],
      [
        { from: at('/home'), to: at('/home/tariff'), type: 'link' },
        { from: at('/home/tariff'), to: at('/home/tariff#history'), type: 'link' }
      ]
    ];
    for (const navs of cases) {
      navigate({ from: null, to: at('/'), type: 'enter' });
      const { getByRole, unmount } = render(SettingsHeader, { title: 'Tarif', back: true });
      for (const n of navs) navigate(n);
      const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
      getByRole('link', { name: 'Réglages' }).dispatchEvent(click);
      expect(click.defaultPrevented).toBe(false);
      unmount();
    }
    expect(back).not.toHaveBeenCalled();
    const { getByRole } = render(SettingsHeader, { title: 'Tarif', back: true });
    navigate({ from: at('/home'), to: at('/home/tariff'), type: 'link' });
    const meta = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, metaKey: true });
    getByRole('link', { name: 'Réglages' }).dispatchEvent(meta);
    expect(meta.defaultPrevented).toBe(false);
    expect(back).not.toHaveBeenCalled();
  });

  it('comes back to Back when the reader returns to the entry (a sheet opened and closed over it)', async () => {
    const { getByRole } = render(SettingsHeader, { title: 'Tarif', back: true });
    navigate({ from: at('/home'), to: at('/home/tariff'), type: 'link' });
    navigate({ from: at('/home/tariff'), to: at('/home/tariff?sheet=p-salon'), type: 'link' });
    navigate({ from: at('/home/tariff?sheet=p-salon'), to: at('/home/tariff'), type: 'popstate' });
    await fireEvent.click(getByRole('link', { name: 'Réglages' }));
    expect(back).toHaveBeenCalledOnce();
  });
});
