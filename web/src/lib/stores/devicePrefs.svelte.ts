// Per-device preferences (Réglages › « Cet appareil »): choices that belong to this screen, not to the home, so
// they live in this browser's localStorage (`kelvin-device`, one JSON object) and never reach the server. Like
// `kelvin-detail` and the language, a private window or a blocked storage simply does not keep them.
//   wallMode       « Écran maison »: Maison as a room-first wall display on this device (TABLET.md §2).
//   keepAwake      « Garder l’écran allumé »: ask for a screen wake lock while Maison is visible.
//   wallRoomOrder  the room ids in the order this device shows them in wall mode (stable positions).
//   wallNight      the wall display's quiet night (22:00–07:00 Paris): dimmed, and the wake lock let go.
// SSR-safe: nothing touches `localStorage` at import on the server; a read that fails falls back to the defaults.
export const DEVICE_PREFS_KEY = 'kelvin-device';

export interface DevicePrefs {
  wallMode: boolean;
  keepAwake: boolean;
  wallRoomOrder: string[];
  wallNight: boolean;
}

export const DEVICE_PREFS_DEFAULTS: Readonly<DevicePrefs> = Object.freeze({ wallMode: false, keepAwake: false, wallRoomOrder: [], wallNight: false });

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The stored object, keeping only well-typed fields (an older or hand-edited value never breaks the app). */
export function parseDevicePrefs(raw: string | null): DevicePrefs {
  const out: DevicePrefs = { ...DEVICE_PREFS_DEFAULTS, wallRoomOrder: [] };
  if (!raw) return out;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!v || typeof v !== 'object') return out;
  const o = v as Record<string, unknown>;
  if (typeof o.wallMode === 'boolean') out.wallMode = o.wallMode;
  if (typeof o.keepAwake === 'boolean') out.keepAwake = o.keepAwake;
  if (typeof o.wallNight === 'boolean') out.wallNight = o.wallNight;
  if (Array.isArray(o.wallRoomOrder)) out.wallRoomOrder = [...new Set(o.wallRoomOrder.filter((x): x is string => typeof x === 'string'))];
  return out;
}

function read(): DevicePrefs {
  try {
    return parseDevicePrefs(storage()?.getItem(DEVICE_PREFS_KEY) ?? null);
  } catch {
    return parseDevicePrefs(null);
  }
}

export class DevicePrefsStore {
  #v = $state<DevicePrefs>(read());

  get wallMode(): boolean {
    return this.#v.wallMode;
  }
  get keepAwake(): boolean {
    return this.#v.keepAwake;
  }
  get wallRoomOrder(): string[] {
    return this.#v.wallRoomOrder;
  }
  get wallNight(): boolean {
    return this.#v.wallNight;
  }

  /** Change one or more preferences; stored at once (defaults are not written: an untouched device stores nothing). */
  set(patch: Partial<DevicePrefs>): void {
    const next = parseDevicePrefs(JSON.stringify({ ...this.#v, ...patch }));
    this.#v = next;
    const s = storage();
    if (!s) return;
    try {
      const isDefault = !next.wallMode && !next.keepAwake && !next.wallNight && next.wallRoomOrder.length === 0;
      if (isDefault) s.removeItem(DEVICE_PREFS_KEY);
      else s.setItem(DEVICE_PREFS_KEY, JSON.stringify(next));
    } catch {
      /* private mode or a full storage: the choice holds for this visit only */
    }
  }

  /** Read the storage again (another tab changed it, or a test). */
  reload(): void {
    this.#v = read();
  }

  /** Back to the defaults (nothing stored). */
  reset(): void {
    this.set({ ...DEVICE_PREFS_DEFAULTS, wallRoomOrder: [] });
  }
}

export const devicePrefs = new DevicePrefsStore();
