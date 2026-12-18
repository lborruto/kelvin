import { describe, expect, it, vi } from 'vitest';
import { wakeSupport, WakeLockKeeper } from './wakeLock.svelte';

function fakeEnv(o: { secure?: boolean; api?: boolean; refuse?: boolean } = {}) {
  let visible = true;
  const listeners = new Set<() => void>();
  const locks: { released: boolean; fire: () => void; release: ReturnType<typeof vi.fn> }[] = [];
  const env = {
    secure: () => o.secure ?? true,
    request:
      (o.api ?? true)
        ? async () => {
            if (o.refuse) throw new Error('NotAllowedError');
            let onRelease = () => {};
            const lock = {
              released: false,
              release: vi.fn(async () => {
                lock.released = true;
              }),
              addEventListener: (_t: 'release', fn: () => void) => (onRelease = fn),
              fire: () => onRelease()
            };
            locks.push(lock);
            return lock;
          }
        : null,
    visible: () => visible,
    doc: {
      addEventListener: (_t: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_t: string, fn: () => void) => listeners.delete(fn)
    } as unknown as Document
  };
  return {
    env,
    locks,
    show: (v: boolean) => {
      visible = v;
      for (const l of listeners) l();
    }
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('keep the screen on', () => {
  it('says why it cannot: plain http, or no API', () => {
    expect(wakeSupport({ secure: () => false, request: async () => ({}) as never })).toBe('insecure');
    expect(wakeSupport({ secure: () => true, request: null })).toBe('unsupported');
    const k = new WakeLockKeeper(fakeEnv({ secure: false }).env);
    k.set(true);
    expect(k.state).toBe('insecure');
  });

  it('holds a lock while wanted, says when the browser let go, and asks again only once visible', async () => {
    const f = fakeEnv();
    const k = new WakeLockKeeper(f.env);
    const stop = k.attach();
    k.set(true);
    await tick();
    expect(k.state).toBe('active');
    f.show(false);
    f.locks[0].fire();
    expect(k.state).toBe('released');
    expect(f.locks).toHaveLength(1);
    f.show(true);
    await tick();
    expect(k.state).toBe('active');
    expect(f.locks).toHaveLength(2);
    stop();
    expect(k.state).toBe('off');
    expect(f.locks[1].release).toHaveBeenCalled();
  });

  it('says a refusal, and lets go when no longer wanted', async () => {
    const r = new WakeLockKeeper(fakeEnv({ refuse: true }).env);
    r.set(true);
    await tick();
    expect(r.state).toBe('denied');
    const f = fakeEnv();
    const k = new WakeLockKeeper(f.env);
    k.set(true);
    await tick();
    k.set(false);
    expect(k.state).toBe('off');
    expect(f.locks[0].release).toHaveBeenCalled();
  });
});
