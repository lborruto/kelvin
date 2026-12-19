import { api, ApiError } from '#lib/api/client.js';
import type { Me, ServerInfo } from '#lib/api/types.js';
import { alerts } from './alerts.svelte';
import { grid } from './grid.svelte';
import { history } from './history.svelte';
import { house } from './house.svelte';
import { dashboardEnergy } from './dashboardEnergy.svelte';
import { resetRoomData } from './roomdata.svelte';
import { weather } from './weather.svelte';
import { holidays } from './holidays.svelte';

export class AuthStore {
  email = $state<string | null>(null);
  /** null: not known yet, or Kelvin could not be reached (the offline shell still opens). */
  loggedIn = $state<boolean | null>(null);
  reauth = $state(false);
  simulator = $state(false);
  /** The home's Overkiz server (Plan 12), once logged in. */
  server = $state<ServerInfo | null>(null);
  /** The last /auth/me failed (Kelvin unreachable): « not known yet » will not resolve by itself. */
  meFailed = $state(false);

  apply(me: Me): void {
    this.email = me.email;
    this.loggedIn = me.logged_in;
    this.reauth = !!me.reauth;
    this.simulator = !!me.simulator;
    this.server = me.server ?? null;
  }

  /** The session generation: login and clearSession move it, so a /auth/me read sent before either is obsolete
   * (CODE §4). Callers that act on a result later (a redirect) compare it too. */
  #gen = 0;
  /** The read in flight for the current generation: concurrent checks share it. */
  #inflight: { gen: number; p: Promise<boolean | null | undefined> } | null = null;

  get generation(): number {
    return this.#gen;
  }

  /** Asks /auth/me: true / false, null when Kelvin is unreachable, `undefined` when the answer is obsolete (a login
   * or a session clear happened meanwhile): it changed nothing and the caller must not act on it. */
  refresh(): Promise<boolean | null | undefined> {
    const gen = this.#gen;
    if (this.#inflight?.gen === gen) return this.#inflight.p;
    const p = api.me().then(
      (me) => {
        if (gen !== this.#gen) return undefined;
        this.apply(me);
        this.meFailed = false;
        return me.logged_in;
      },
      () => {
        if (gen !== this.#gen) return undefined;
        this.meFailed = true;
        return null;
      }
    );
    const entry = { gen, p };
    this.#inflight = entry;
    void p.finally(() => {
      if (this.#inflight === entry) this.#inflight = null;
    });
    return p;
  }

  async login(email: string, password: string, server?: string): Promise<void> {
    // Reads sent before the login (a « logged out » on its way) must not undo it.
    const gen = ++this.#gen;
    const me = await api.login(email, password, server);
    if (gen !== this.#gen) return; // the session was cleared meanwhile
    this.apply(me);
    this.#gen++; // and a read sent while the login ran predates it
  }

  /** Forget the session and every piece of house data held in the browser. */
  clearSession(): void {
    this.#gen++;
    this.email = null;
    this.loggedIn = false;
    this.server = null;
    house.reset();
    history.reset();
    resetRoomData();
    alerts.reset();
    grid.reset();
    weather.reset();
    holidays.reset();
    dashboardEnergy.reset();
  }

  /** A 401 means the session is already gone (success); any other failure rejects and changes nothing. */
  async logout(): Promise<void> {
    try {
      await api.logout();
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) throw e;
    }
    this.clearSession();
  }
}

export const auth = new AuthStore();
