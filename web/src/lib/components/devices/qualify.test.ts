import { describe, expect, it } from 'vitest';
import { qualifiedName, qualify } from './qualify';
import { setupFixture } from './fixture';

const twin = (id: string, model = 'HEKLA P', power = 1500) => {
  const r = setupFixture().radiators[0];
  return {
    ...r,
    id,
    devices: r.devices.map((d) => ({ ...d, id: d.id.replace('r1', id), details: d.role === 'heater' ? { ...d.details, 'io:ModelState': model, 'io:PowerState': power } : d.details }))
  };
};

describe('qualify', () => {
  it('names a radiator by its model and power', () => {
    const r = twin('r1');
    const q = qualify([r]);
    expect(q.r1).toEqual({ facts: 'HEKLA P · 1\u202f500\u00a0W', ordinal: null });
    expect(qualifiedName(r, q.r1)).toBe('Radiateur (HEKLA P · 1\u202f500\u00a0W)');
  });

  it('two same-named radiators of different models are told apart by their facts alone', () => {
    const q = qualify([twin('r1', 'HEKLA V', 2000), twin('r2')]);
    expect(q.r1.ordinal).toBeNull();
    expect(q.r2.ordinal).toBeNull();
    expect(q.r1.facts).not.toBe(q.r2.facts);
  });

  it('identical twins get a stable ordinal, in the order of their ids', () => {
    const a = twin('rb');
    const b = twin('ra');
    const q = qualify([a, b]);
    expect(q.ra.ordinal).toBe(1);
    expect(q.rb.ordinal).toBe(2);
    expect(qualifiedName(a, q.rb)).toBe('Radiateur (HEKLA P · 1\u202f500\u00a0W · n°\u00a02)');
    expect(qualify([b, a])).toEqual(q);
  });
});
