import { afterEach, describe, expect, it } from 'vitest';
import { applyLocale } from '#lib/i18n/index.js';
import { periodOf } from '#lib/energy.js';
import { narrowTitle } from './title.js';

afterEach(() => applyLocale('fr'));

describe('narrowTitle (the period on one line of a phone)', () => {
  it('a week is « Sem. n » and its first and last days as day/month, across a month end', () => {
    expect(narrowTitle('week', periodOf('week', '2026-12-02'))).toBe('Sem. 49 · 30/11–6/12');
    expect(narrowTitle('week', periodOf('week', '2026-12-13'))).toBe('Sem. 50 · 7/12–13/12');
  });
  it('a day is its short weekday and date with the year; a month and a year stay as they are', () => {
    expect(narrowTitle('day', periodOf('day', '2026-12-13'))).toBe('Dim. 13 déc. 2026');
    expect(narrowTitle('month', periodOf('month', '2026-10-05'))).toBe('Octobre 2026');
    expect(narrowTitle('year', periodOf('year', '2026-10-05'))).toBe('2026');
  });
  it('follows the language', () => {
    applyLocale('en');
    expect(narrowTitle('week', periodOf('week', '2026-12-02'))).toBe('Wk 49 · 30/11–6/12');
    expect(narrowTitle('day', periodOf('day', '2026-12-13'))).toBe('Sun 13 Dec 2026');
  });
});
