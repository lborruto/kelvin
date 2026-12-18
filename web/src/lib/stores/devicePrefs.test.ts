import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEVICE_PREFS_KEY, DevicePrefsStore, parseDevicePrefs } from './devicePrefs.svelte';

afterEach(() => {
  localStorage.removeItem(DEVICE_PREFS_KEY);
  vi.restoreAllMocks();
});

describe('per-device preferences', () => {
  it('default to off, off and no room order, and store nothing while untouched', () => {
    const p = new DevicePrefsStore();
    expect(p.wallMode).toBe(false);
    expect(p.keepAwake).toBe(false);
    expect(p.wallRoomOrder).toEqual([]);
    expect(localStorage.getItem(DEVICE_PREFS_KEY)).toBeNull();
  });

  it('are kept on this device and read back by a new store', () => {
    const p = new DevicePrefsStore();
    p.set({ wallMode: true, wallRoomOrder: ['p-salon', 'p-ch1', 'p-salon'] });
    expect(p.wallMode).toBe(true);
    expect(p.wallRoomOrder).toEqual(['p-salon', 'p-ch1']);
    const again = new DevicePrefsStore();
    expect(again.wallMode).toBe(true);
    expect(again.keepAwake).toBe(false);
    expect(again.wallRoomOrder).toEqual(['p-salon', 'p-ch1']);
    p.reset();
    expect(localStorage.getItem(DEVICE_PREFS_KEY)).toBeNull();
  });

  it('ignore a broken or mistyped stored value', () => {
    expect(parseDevicePrefs('{nope')).toEqual({ wallMode: false, keepAwake: false, wallRoomOrder: [], wallNight: false });
    expect(parseDevicePrefs('{"wallMode":"yes","keepAwake":true,"wallRoomOrder":[1,"a"]}')).toEqual({
      wallMode: false,
      keepAwake: true,
      wallRoomOrder: ['a'],
      wallNight: false
    });
    expect(parseDevicePrefs('{"wallNight":true}').wallNight).toBe(true);
  });

  it('keep working when the storage refuses writes', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const p = new DevicePrefsStore();
    p.set({ keepAwake: true });
    expect(p.keepAwake).toBe(true);
  });
});
