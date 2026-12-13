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

  async refresh(): Promise<boolean | null> {
    try {
      const me = await api.me();
      this.apply(me);
      this.meFailed = false;
      return me.logged_in;
    } catch {
      this.meFailed = true;
      return null;
    }
  }

  async login(email: string, password: string, server?: string): Promise<void> {
    this.apply(await api.login(email, password, server));
  }

  /** Forget the session and every piece of house data held in the browser. */
  clearSession(): void {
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
