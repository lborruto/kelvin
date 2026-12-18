// Telling radiators apart in Pièces et appareils (audit 2026-12 §5): two radiators called « Radiateur » in one room
// must not hide behind identical « ⋯ » buttons. Each radiator gets its facts (« HEKLA P · 1 500 W »), shown under
// its name and carried in its menu's name, its rename caption and its move dialog; radiators whose name AND
// facts are the same get a stable ordinal (« n° 2 »), counted in the order of their ids so it never changes
// between visits.
import type { Radiator, SetupRadiator } from '#lib/api/types.js';
import { locale, m } from '#lib/i18n/index.js';
import { radiatorFacts, radiatorName } from '#lib/setup.js';

export interface Qualifier {
  /** « HEKLA P · 1 500 W », or null when nothing is known. */
  facts: string | null;
  /** 1, 2… among radiators of the room sharing name and facts; null when unique. */
  ordinal: number | null;
}

export function factsText(r: SetupRadiator, live?: Radiator | null): string | null {
  const f = radiatorFacts(r, live);
  const parts = [f.model, f.power !== null ? m.devices.watts(new Intl.NumberFormat(locale.intl).format(f.power)) : null].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** Every radiator of one room, by id. */
export function qualify(radiators: SetupRadiator[], live: Record<string, Radiator | undefined> = {}): Record<string, Qualifier> {
  const out: Record<string, Qualifier> = {};
  const groups = new Map<string, SetupRadiator[]>();
  for (const r of radiators) {
    const facts = factsText(r, live[r.id]);
    out[r.id] = { facts, ordinal: null };
    const key = `${radiatorName(r).toLowerCase()}\u0000${facts ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    [...g].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).forEach((r, i) => (out[r.id].ordinal = i + 1));
  }
  return out;
}

/** The radiator as menus, dialogs and captions name it: « Radiateur (HEKLA P · 1 500 W · n° 2) ». */
export function qualifiedName(r: SetupRadiator, q: Qualifier | undefined): string {
  const name = radiatorName(r);
  const extra = [q?.facts ?? null, q?.ordinal ? m.devices.ordinal(q.ordinal) : null].filter(Boolean).join(' · ');
  return extra ? `${name} (${extra})` : name;
}
