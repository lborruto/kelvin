// The tariff editor's draft (Réglages › Tarif, audit 2026-12 §5): what was typed in « Nouveau prix… » or « Corriger
// le tarif en vigueur » survives leaving the page, a rotation that remounts it and a reload of the tab, until it is
// saved or cancelled. It lives in sessionStorage (this tab only, gone with it: prices are not secrets, but a draft
// is nobody else's business) and is bound to the tariff it started from: a tariff saved elsewhere since drops it.
import type { Slot, Tariff, TariffOption } from '#lib/api/types.js';

const KEY = 'kelvin-tariff-draft';

export interface TariffDraftFields {
  option: TariffOption;
  kva: number;
  sub: string;
  rates: Record<string, string>;
  validFrom: string;
  hcFrom: string;
  variants: { months: number[]; slots: Slot[] }[];
  seasonal: boolean;
  tempoStart: string;
  tempoEnd: string;
}

export interface TariffDraft {
  mode: 'new' | 'fix';
  /** The tariff it edits, as the server held it when the editor opened (`base`). */
  base: string;
  fields: TariffDraftFields;
}

/** A stable signature of the tariff a draft starts from. */
export const draftBase = (t: Tariff | null | undefined): string => JSON.stringify(t ?? null);

function store(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** The kept draft for this tariff (and this mode, when given); null when none or when the tariff changed since. */
export function loadDraft(tariff: Tariff | null | undefined, mode?: 'new' | 'fix'): TariffDraft | null {
  let d: TariffDraft | null = null;
  try {
    const raw = store()?.getItem(KEY);
    d = raw ? (JSON.parse(raw) as TariffDraft) : null;
  } catch {
    return null;
  }
  if (!d || typeof d !== 'object' || !d.fields || (d.mode !== 'new' && d.mode !== 'fix')) return null;
  if (d.base !== draftBase(tariff)) {
    clearDraft();
    return null;
  }
  return mode && d.mode !== mode ? null : d;
}

export function saveDraft(d: TariffDraft): void {
  try {
    store()?.setItem(KEY, JSON.stringify(d));
  } catch {
    /* a full or blocked storage: the draft lasts as long as the page */
  }
}

export function clearDraft(): void {
  try {
    store()?.removeItem(KEY);
  } catch {
    /* nothing kept */
  }
}
