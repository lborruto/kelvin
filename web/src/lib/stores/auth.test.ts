import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '#lib/api/client.js';
import { AuthStore } from './auth.svelte';

vi.mock('#lib/api/client.js', () => ({
  api: { me: vi.fn(), login: vi.fn(), logout: vi.fn() },
  ApiError: class extends Error {
    status: number;
    code: string | null;
    constructor(status: number, message: string, code: string | null = null) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
}));

beforeEach(() => vi.clearAllMocks());

describe('AuthStore', () => {
  it('refresh reports the server answer, or null when Kelvin is unreachable', async () => {
    const s = new AuthStore();
    vi.mocked(api.me).mockResolvedValueOnce({ email: 'demo@kelvin.local', logged_in: true, simulator: true });
    expect(await s.refresh()).toBe(true);
    expect(s.email).toBe('demo@kelvin.local');
    expect(s.simulator).toBe(true);
    vi.mocked(api.me).mockResolvedValueOnce({ email: null, logged_in: false, reauth: true });
    expect(await s.refresh()).toBe(false);
    expect(s.reauth).toBe(true);
    vi.mocked(api.me).mockRejectedValueOnce(new ApiError(0, 'Kelvin est injoignable.'));
    expect(await s.refresh()).toBe(null);
  });

  it('meFailed says /auth/me failed (not merely not answered yet), until it answers', async () => {
    const s = new AuthStore();
    expect(s.meFailed).toBe(false);
    vi.mocked(api.me).mockRejectedValueOnce(new ApiError(0, 'Kelvin est injoignable.'));
    await s.refresh();
    expect(s.meFailed).toBe(true);
    vi.mocked(api.me).mockResolvedValueOnce({ email: 'demo@kelvin.local', logged_in: true });
    await s.refresh();
    expect(s.meFailed).toBe(false);
  });

  it('login stores the email; logout forgets it', async () => {
    const s = new AuthStore();
    vi.mocked(api.login).mockResolvedValueOnce({ email: 'demo@kelvin.local', logged_in: true });
    await s.login('demo@kelvin.local', 'kelvin');
    expect(s.loggedIn).toBe(true);
    vi.mocked(api.logout).mockResolvedValueOnce({ email: null, logged_in: false });
    await s.logout();
    expect(s.loggedIn).toBe(false);
    expect(s.email).toBe(null);
  });

  it('logout keeps the session on a failure, but a 401 means it is already gone', async () => {
    const s = new AuthStore();
    s.email = 'a@b.c';
    s.loggedIn = true;
    vi.mocked(api.logout).mockRejectedValueOnce(new ApiError(0, 'Kelvin est injoignable.'));
    await expect(s.logout()).rejects.toBeInstanceOf(ApiError);
    expect(s.email).toBe('a@b.c');
    expect(s.loggedIn).toBe(true);
    vi.mocked(api.logout).mockRejectedValueOnce(new ApiError(401, 'Connexion requise.', 'login_required'));
    await s.logout();
    expect(s.email).toBeNull();
    expect(s.loggedIn).toBe(false);
  });

  it('keeps the home server from /auth/me', () => {
    const s = new AuthStore();
    const server = { id: 'thermor_cozytouch', name: 'Thermor Cozytouch', tier: 'cozytouch' as const, default: false };
    s.apply({ email: 'a@b.fr', logged_in: true, server });
    expect(s.server).toEqual(server);
    s.apply({ email: null, logged_in: false });
    expect(s.server).toBeNull();
  });
});

describe('AuthStore: an obsolete /auth/me answer changes nothing (CODE §4)', () => {
  type Me = { email: string | null; logged_in: boolean };
  function deferred() {
    let resolve!: (v: Me) => void;
    let reject!: (e: unknown) => void;
    const p = new Promise<Me>((ok, ko) => ((resolve = ok), (reject = ko)));
    return { p, resolve, reject };
  }
  const IN = { email: 'demo@kelvin.local', logged_in: true };
  const OUT = { email: null, logged_in: false };

  it('a positive read sent before logout does not log the screen back in', async () => {
    const s = new AuthStore();
    s.apply(IN);
    const old = deferred();
    vi.mocked(api.me).mockReturnValueOnce(old.p as never);
    const pending = s.refresh();
    s.clearSession();
    old.resolve(IN);
    expect(await pending).toBeUndefined(); // the caller must not act on it
    expect(s.loggedIn).toBe(false);
    expect(s.email).toBeNull();
  });

  it('a negative read sent before login does not log the new session out', async () => {
    const s = new AuthStore();
    s.apply(OUT);
    const old = deferred();
    vi.mocked(api.me).mockReturnValueOnce(old.p as never);
    const pending = s.refresh();
    vi.mocked(api.login).mockResolvedValueOnce(IN as never);
    await s.login('demo@kelvin.local', 'kelvin');
    old.resolve(OUT);
    expect(await pending).toBeUndefined();
    expect(s.loggedIn).toBe(true);
    // A failure of the old read does not mark /auth/me failed either.
    const failing = deferred();
    vi.mocked(api.me).mockReturnValueOnce(failing.p as never);
    const p2 = s.refresh();
    s.clearSession();
    failing.reject(new ApiError(0, 'x'));
    expect(await p2).toBeUndefined();
    expect(s.meFailed).toBe(false);
  });

  it('reads overlapping logout and login, answered out of order: only the current session’s answer counts', async () => {
    const s = new AuthStore();
    s.apply(IN);
    const a = deferred(); // sent while logged in
    const b = deferred(); // sent after logout
    vi.mocked(api.me).mockReturnValueOnce(a.p as never).mockReturnValueOnce(b.p as never);
    const pa = s.refresh();
    s.clearSession();
    const pb = s.refresh();
    vi.mocked(api.login).mockResolvedValueOnce(IN as never);
    await s.login('demo@kelvin.local', 'kelvin');
    b.resolve(OUT); // late « logged out » from between the two
    a.resolve(IN);
    expect(await pa).toBeUndefined();
    expect(await pb).toBeUndefined();
    expect(s.loggedIn).toBe(true);
    // The current session's own read still reports a genuine expiry.
    vi.mocked(api.me).mockResolvedValueOnce(OUT as never);
    expect(await s.refresh()).toBe(false);
    expect(s.loggedIn).toBe(false);
  });

  it('concurrent checks of one session share one request; a cleared session asks again', async () => {
    const s = new AuthStore();
    const d = deferred();
    vi.mocked(api.me).mockReturnValueOnce(d.p as never);
    const p1 = s.refresh();
    const p2 = s.refresh();
    expect(api.me).toHaveBeenCalledTimes(1);
    d.resolve(IN);
    expect(await p1).toBe(true);
    expect(await p2).toBe(true);
    vi.mocked(api.me).mockResolvedValueOnce(OUT as never);
    await s.refresh(); // settled: a new check is a new request
    expect(api.me).toHaveBeenCalledTimes(2);
    const e = deferred();
    vi.mocked(api.me).mockReturnValueOnce(e.p as never).mockResolvedValueOnce(OUT as never);
    void s.refresh();
    s.clearSession();
    expect(await s.refresh()).toBe(false); // not the previous session's read
    expect(api.me).toHaveBeenCalledTimes(4);
  });

  it('a login answered after the session was cleared does not apply', async () => {
    const s = new AuthStore();
    let answer!: (v: Me) => void;
    vi.mocked(api.login).mockReturnValueOnce(new Promise<Me>((r) => (answer = r)) as never);
    const p = s.login('demo@kelvin.local', 'kelvin');
    s.clearSession();
    answer(IN);
    await p;
    expect(s.loggedIn).toBe(false);
  });
});
