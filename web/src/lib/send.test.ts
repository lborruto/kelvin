import { describe, expect, it } from 'vitest';
import { commandStage } from './send';

const p = (status: string, offline?: string[]) => ({ status, radiator_ids: ['a', 'b', 'c'], ...(offline ? { offline } : {}) });

describe('commandStage: one cue per stage of a room’s command', () => {
  it('a value waiting for the idle send comes first, even over an older command', () => {
    expect(commandStage(undefined, ['a'], 'unsent')?.stage).toBe('unsent');
    expect(commandStage(p('failed'), ['a'], 'unsent')?.stage).toBe('unsent');
  });
  it('sent: waiting until the answer, sending and pending alike (the cue never blinks)', () => {
    expect(commandStage(undefined, ['a'], 'sent')?.stage).toBe('waiting');
    expect(commandStage(p('sending'), ['a'])?.stage).toBe('waiting');
    expect(commandStage(p('pending'), ['a'])?.stage).toBe('waiting');
    // An older command confirmed while the new one is on its way: still waiting.
    expect(commandStage(p('confirmed'), ['a'], 'sent')?.stage).toBe('waiting');
  });
  it('confirmed, partial with the exact count of the room’s radiators, or none of them', () => {
    expect(commandStage(p('confirmed'), ['a', 'b'])).toEqual({ stage: 'confirmed', total: 2, missed: 0 });
    expect(commandStage(p('confirmed', ['b']), ['a', 'b'])).toEqual({ stage: 'partial', total: 2, missed: 1 });
    expect(commandStage(p('confirmed', ['c']), ['c'])).toEqual({ stage: 'offline', total: 1, missed: 1 });
    // Another room's offline radiator says nothing here.
    expect(commandStage(p('confirmed', ['c']), ['a', 'b'])?.stage).toBe('confirmed');
    // House-wide (no room): offline, counted.
    expect(commandStage(p('confirmed', ['c']))).toEqual({ stage: 'offline', total: 3, missed: 1 });
  });
  it('unconfirmed and failed pass through; nothing without a command or a draft', () => {
    expect(commandStage(p('unconfirmed'), ['a'])?.stage).toBe('unconfirmed');
    expect(commandStage(p('failed'), ['a'])?.stage).toBe('failed');
    expect(commandStage(p('superseded'), ['a'])).toBeNull();
    expect(commandStage(undefined, ['a'])).toBeNull();
  });
});
