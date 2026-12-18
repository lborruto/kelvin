// « Garder l’écran allumé » (TABLET.md §4): a screen wake lock while the wall display is shown, an owner's choice
// that is off by default. The Screen Wake Lock API needs a secure context (https or localhost) and a browser that
// has it; the browser may release a lock at any time (battery, the tab hidden). The state is said honestly:
//   off          not wanted (or the wall display is not on screen)
//   active       the browser holds the lock
//   released     the browser let go (hidden tab, battery saver): asked again only once the page is visible again
//   insecure     not available over plain http (a self-hosted install without TLS)
//   unsupported  this browser has no wake lock
//   denied       the browser refused the request
// Nothing else keeps the screen on: no video, no animation (DESIGN « Écran maison »).

export type WakeState = 'off' | 'active' | 'released' | 'insecure' | 'unsupported' | 'denied';

interface Sentinel {
  released?: boolean;
  release(): Promise<void>;
  addEventListener(type: 'release', fn: () => void): void;
}
interface WakeEnv {
  secure: () => boolean;
  request: (() => Promise<Sentinel>) | null;
  visible: () => boolean;
  doc: Pick<Document, 'addEventListener' | 'removeEventListener'> | null;
}

function browserEnv(): WakeEnv {
  const nav = typeof navigator === 'undefined' ? null : (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<Sentinel> } });
  return {
    secure: () => typeof isSecureContext !== 'undefined' && isSecureContext,
    request: nav?.wakeLock ? () => nav.wakeLock!.request('screen') : null,
    visible: () => typeof document !== 'undefined' && document.visibilityState === 'visible',
    doc: typeof document === 'undefined' ? null : document
  };
}

/** Whether this browser can keep the screen on here, and if not, why. */
export function wakeSupport(env: Pick<WakeEnv, 'secure' | 'request'> = browserEnv()): 'ok' | 'insecure' | 'unsupported' {
  if (!env.secure()) return 'insecure';
  return env.request ? 'ok' : 'unsupported';
}

export class WakeLockKeeper {
  state = $state<WakeState>('off');
  #env: WakeEnv;
  #want = false;
  #lock: Sentinel | null = null;
  #asking = false;

  constructor(env: WakeEnv = browserEnv()) {
    this.#env = env;
  }

  /** Want the screen kept on (the wall display is shown and the owner chose it) or not. */
  set(on: boolean): void {
    if (on === this.#want) return;
    this.#want = on;
    if (!on) {
      this.#release();
      this.state = 'off';
      return;
    }
    void this.#acquire();
  }

  /** Listen for the page coming back (a lock the browser released is asked again only when visible). Returns the
   * way to stop, which lets the lock go. */
  attach(): () => void {
    const doc = this.#env.doc;
    const onVis = () => {
      if (this.#want && !this.#lock && this.#env.visible()) void this.#acquire();
    };
    doc?.addEventListener('visibilitychange', onVis);
    return () => {
      doc?.removeEventListener('visibilitychange', onVis);
      this.set(false);
    };
  }

  async #acquire(): Promise<void> {
    const support = wakeSupport(this.#env);
    if (support !== 'ok') {
      this.state = support;
      return;
    }
    if (this.#lock || this.#asking) return;
    if (!this.#env.visible()) {
      this.state = 'released';
      return;
    }
    this.#asking = true;
    try {
      const lock = await this.#env.request!();
      this.#asking = false;
      if (!this.#want) {
        void lock.release().catch(() => {});
        return;
      }
      this.#lock = lock;
      this.state = 'active';
      lock.addEventListener('release', () => {
        if (this.#lock !== lock) return;
        this.#lock = null;
        if (this.#want) this.state = 'released';
      });
    } catch {
      this.#asking = false;
      this.state = this.#want ? 'denied' : 'off';
    }
  }

  #release(): void {
    const lock = this.#lock;
    this.#lock = null;
    if (lock) void lock.release().catch(() => {});
  }
}

export const wakeLock = new WakeLockKeeper();
