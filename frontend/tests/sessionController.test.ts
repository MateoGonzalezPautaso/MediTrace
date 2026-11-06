import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MAX_RESTORE_RETRIES,
  REFRESH_RETRY_BASE_MS,
  REFRESH_SKEW_MS,
  SessionController,
  isTransientRefreshFailure,
} from '../src/context/sessionController';
import type { SessionSnapshot } from '../src/context/sessionController';
import { clearAccessToken, getAccessToken } from '../src/services/accessTokenStore';
import { REFRESH_LOCK_NAME, withRefreshLock } from '../src/services/refreshLock';

const refreshSessionMock = vi.hoisted(() => vi.fn());
const loginUserMock = vi.hoisted(() => vi.fn());
const logoutUserMock = vi.hoisted(() => vi.fn());
const deleteAccountMock = vi.hoisted(() => vi.fn());
vi.mock('../src/services/userDataService', () => ({ requestAccountDeletion: deleteAccountMock }));

vi.mock('../src/services/authService', () => ({
  refreshSession: refreshSessionMock,
  loginUser: loginUserMock,
  logoutUser: logoutUserMock,
}));

const unsubscribeThisBrowserMock = vi.hoisted(() => vi.fn());
const removePushSubscriptionMock = vi.hoisted(() => vi.fn());
const releaseBrowserForAccountMock = vi.hoisted(() => vi.fn());
const rememberPushOwnerMock = vi.hoisted(() => vi.fn());
vi.mock('../src/utils/pushNotifications', () => ({
  unsubscribeThisBrowser: unsubscribeThisBrowserMock,
  rememberPushEndpoint: vi.fn(),
  rememberPushOwner: rememberPushOwnerMock,
  releaseBrowserForAccount: releaseBrowserForAccountMock,
}));
vi.mock('../src/services/reminderService', () => ({ removePushSubscription: removePushSubscriptionMock }));

const EXPIRES_IN_SECONDS = 900;
const RENEWAL_DELAY_MS = EXPIRES_IN_SECONDS * 1000 - REFRESH_SKEW_MS;

function session(token: string) {
  return {
    user: {
      id: '00000000-0000-4000-8000-000000000042',
      email: 'persona@example.invalid',
      full_name: 'Persona Sintética',
      is_active: true,
      created_at: '2026-10-01T00:00:00Z',
    },
    token: { access_token: token, token_type: 'bearer', expires_in: EXPIRES_IN_SECONDS },
  };
}

function httpError(status: number, detail = 'Respuesta sintética.'): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_RESPONSE', undefined, undefined, {
    data: { detail }, status, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

function networkError(): Error {
  return new axios.AxiosError('Network Error', 'ERR_NETWORK');
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

let snapshots: SessionSnapshot[];
let controller: SessionController;

async function startAuthenticated(token = 'token-1'): Promise<void> {
  refreshSessionMock.mockResolvedValueOnce(session(token));
  controller.start();
  await vi.advanceTimersByTimeAsync(0);
  expect(controller.status).toBe('authenticated');
}

beforeEach(() => {
  vi.useFakeTimers();
  clearAccessToken();
  refreshSessionMock.mockReset();
  releaseBrowserForAccountMock.mockReset();
  releaseBrowserForAccountMock.mockResolvedValue(undefined);
  loginUserMock.mockReset();
  logoutUserMock.mockReset().mockResolvedValue(undefined);
  unsubscribeThisBrowserMock.mockReset().mockResolvedValue(null);
  removePushSubscriptionMock.mockReset().mockResolvedValue(undefined);
  snapshots = [];
  controller = new SessionController((snapshot) => snapshots.push(snapshot));
});

afterEach(() => {
  controller.stop();
  vi.useRealTimers();
  clearAccessToken();
});

describe('isTransientRefreshFailure', () => {
  it.each([
    ['a network error', networkError(), true],
    ['a 500', httpError(500), true],
    ['a 503', httpError(503), true],
    ['a 429', httpError(429, 'Demasiados intentos. Esperá unos minutos y volvé a intentar.'), true],
    ['a 401', httpError(401), false],
    ['a 403', httpError(403), false],
    ['an unexpected non HTTP error', new Error('boom'), false],
  ])('classifies %s', (_, error, expected) => {
    expect(isTransientRefreshFailure(error)).toBe(expected);
  });
});

describe('SessionController', () => {
  it('restores the session and renews it before the token expires', async () => {
    await startAuthenticated('token-1');
    expect(getAccessToken()).toBe('token-1');
    expect(refreshSessionMock).toHaveBeenCalledTimes(1);

    refreshSessionMock.mockResolvedValueOnce(session('token-2'));
    await vi.advanceTimersByTimeAsync(RENEWAL_DELAY_MS - 1);
    expect(refreshSessionMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(refreshSessionMock).toHaveBeenCalledTimes(2);
    expect(getAccessToken()).toBe('token-2');
    expect(controller.status).toBe('authenticated');
  });

  it('shares a single refresh between concurrent callers', async () => {
    const pending = deferred<ReturnType<typeof session>>();
    refreshSessionMock.mockReturnValueOnce(pending.promise);

    controller.start();
    const first = controller.ensureAccessToken();
    const second = controller.refreshAfterUnauthorized(null);
    const third = controller.ensureAccessToken();
    pending.resolve(session('shared-token'));

    await expect(Promise.all([first, second, third])).resolves.toEqual([
      'shared-token', 'shared-token', 'shared-token',
    ]);
    expect(refreshSessionMock).toHaveBeenCalledTimes(1);
  });

  it('reuses a token another request already renewed instead of refreshing again', async () => {
    await startAuthenticated('token-new');

    await expect(controller.refreshAfterUnauthorized('token-old')).resolves.toBe('token-new');
    expect(refreshSessionMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the session on network, 5xx and 429 failures and retries with backoff', async () => {
    await startAuthenticated('token-1');
    refreshSessionMock
      .mockRejectedValueOnce(networkError())
      .mockRejectedValueOnce(httpError(503))
      .mockRejectedValueOnce(httpError(429, 'Demasiados intentos. Esperá unos minutos y volvé a intentar.'))
      .mockResolvedValueOnce(session('token-2'));

    await vi.advanceTimersByTimeAsync(RENEWAL_DELAY_MS);
    expect(refreshSessionMock).toHaveBeenCalledTimes(2);
    expect(controller.status).toBe('authenticated');
    expect(getAccessToken()).toBe('token-1');

    await vi.advanceTimersByTimeAsync(REFRESH_RETRY_BASE_MS - 1);
    expect(refreshSessionMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshSessionMock).toHaveBeenCalledTimes(3);
    expect(controller.status).toBe('authenticated');

    // The wait doubles after each failure.
    await vi.advanceTimersByTimeAsync(REFRESH_RETRY_BASE_MS * 2);
    expect(refreshSessionMock).toHaveBeenCalledTimes(4);
    expect(controller.status).toBe('authenticated');

    await vi.advanceTimersByTimeAsync(REFRESH_RETRY_BASE_MS * 4);
    expect(refreshSessionMock).toHaveBeenCalledTimes(5);
    expect(getAccessToken()).toBe('token-2');
    expect(snapshots.every((snapshot) => snapshot.status !== 'unauthenticated')).toBe(true);
  });

  it('fails a protected request with the real cause while the refresh is unavailable', async () => {
    await startAuthenticated('token-1');
    const rateLimited = httpError(429, 'Demasiados intentos. Esperá unos minutos y volvé a intentar.');
    refreshSessionMock.mockRejectedValueOnce(rateLimited);
    // The token is about to expire: the request needs a renewal first.
    vi.setSystemTime(Date.now() + RENEWAL_DELAY_MS + 1);

    await expect(controller.ensureAccessToken()).rejects.toBe(rateLimited);
    expect(controller.status).toBe('authenticated');
  });

  it.each([401, 403])('ends the session when the refresh answers %i', async (status) => {
    await startAuthenticated('token-1');
    refreshSessionMock.mockRejectedValueOnce(httpError(status));

    await vi.advanceTimersByTimeAsync(RENEWAL_DELAY_MS);
    expect(controller.status).toBe('unauthenticated');
    expect(getAccessToken()).toBeNull();

    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(refreshSessionMock).toHaveBeenCalledTimes(2);
  });

  it('turns off the notifications of this browser on logout, before the session ends', async () => {
    await startAuthenticated('token-1');
    unsubscribeThisBrowserMock.mockResolvedValue('https://push.example.com/synthetic');
    removePushSubscriptionMock.mockImplementation(() => {
      expect(getAccessToken()).toBe('token-1');
      return Promise.resolve();
    });

    await controller.logout();

    expect(removePushSubscriptionMock).toHaveBeenCalledWith('https://push.example.com/synthetic');
    expect(logoutUserMock).toHaveBeenCalledTimes(1);
    expect(controller.status).toBe('unauthenticated');
  });

  it('lets go of the notifications of another account when a session starts', async () => {
    releaseBrowserForAccountMock.mockResolvedValue(undefined);
    await startAuthenticated('token-1');

    expect(releaseBrowserForAccountMock).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000042');
  });

  it('forgets who owned the notifications on logout', async () => {
    await startAuthenticated('token-1');
    unsubscribeThisBrowserMock.mockResolvedValue(null);

    await controller.logout();

    expect(rememberPushOwnerMock).toHaveBeenCalledWith(null);
  });

  it('logs out even if the notifications cannot be turned off', async () => {
    await startAuthenticated('token-1');
    unsubscribeThisBrowserMock.mockResolvedValue('https://push.example.com/synthetic');
    removePushSubscriptionMock.mockRejectedValue(networkError());

    await controller.logout();

    expect(logoutUserMock).toHaveBeenCalledTimes(1);
    expect(controller.status).toBe('unauthenticated');
  });

  it('discards a refresh that resolves after logout', async () => {
    await startAuthenticated('token-1');
    const late = deferred<ReturnType<typeof session>>();
    refreshSessionMock.mockReturnValueOnce(late.promise);
    await vi.advanceTimersByTimeAsync(RENEWAL_DELAY_MS);
    expect(refreshSessionMock).toHaveBeenCalledTimes(2);

    await controller.logout();
    expect(controller.status).toBe('unauthenticated');

    late.resolve(session('token-after-logout'));
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.status).toBe('unauthenticated');
    expect(getAccessToken()).toBeNull();
    expect(snapshots.at(-1)?.status).toBe('unauthenticated');
  });

  it('keeps a login made while an older refresh was pending', async () => {
    const late = deferred<ReturnType<typeof session>>();
    refreshSessionMock.mockReturnValueOnce(late.promise);
    loginUserMock.mockResolvedValueOnce(session('login-token'));
    controller.start();

    await controller.login({ email: 'persona@example.invalid', password: 'Synthetic#2026' });
    late.reject(httpError(401));
    await vi.advanceTimersByTimeAsync(0);

    expect(controller.status).toBe('authenticated');
    expect(getAccessToken()).toBe('login-token');
  });

  it(`gives up restoring after ${MAX_RESTORE_RETRIES} retries and shows the public screens`, async () => {
    refreshSessionMock.mockRejectedValue(networkError());
    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.status).toBe('restoring');

    await vi.advanceTimersByTimeAsync(REFRESH_RETRY_BASE_MS);
    expect(refreshSessionMock).toHaveBeenCalledTimes(2);
    expect(controller.status).toBe('restoring');

    await vi.advanceTimersByTimeAsync(REFRESH_RETRY_BASE_MS * 2);
    expect(refreshSessionMock).toHaveBeenCalledTimes(MAX_RESTORE_RETRIES + 1);
    expect(controller.status).toBe('unauthenticated');

    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(refreshSessionMock).toHaveBeenCalledTimes(MAX_RESTORE_RETRIES + 1);
  });

  it('lets public requests go without a token while restoring fails', async () => {
    refreshSessionMock.mockRejectedValueOnce(networkError());
    controller.start();

    await expect(controller.ensureAccessToken()).resolves.toBeNull();
    expect(controller.status).toBe('restoring');
  });

  it('does not refresh without a session', async () => {
    refreshSessionMock.mockRejectedValueOnce(httpError(401));
    controller.start();
    await vi.advanceTimersByTimeAsync(0);

    await expect(controller.ensureAccessToken()).resolves.toBeNull();
    await expect(controller.refreshAfterUnauthorized('token-x')).resolves.toBeNull();
    expect(refreshSessionMock).toHaveBeenCalledTimes(1);
  });
});

describe('withRefreshLock', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'locks');
  });

  it('runs the refresh inside the lock shared by every tab', async () => {
    const order: string[] = [];
    const request = vi.fn(async (_name: string, callback: () => Promise<unknown>) => {
      order.push('lock acquired');
      const result = await callback();
      order.push('lock released');
      return result;
    });
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });

    const result = await withRefreshLock(async () => {
      order.push('refresh');
      return 'renewed';
    });

    expect(result).toBe('renewed');
    expect(request).toHaveBeenCalledWith(REFRESH_LOCK_NAME, expect.any(Function));
    expect(order).toEqual(['lock acquired', 'refresh', 'lock released']);
  });

  it('runs the refresh directly when the browser has no Web Locks', async () => {
    expect('locks' in navigator).toBe(false);
    await expect(withRefreshLock(async () => 'renewed')).resolves.toBe('renewed');
  });
});


describe('hard account deletion', () => {
  const payload = { password: 'Synthetic#2026', confirmed: true, policy_version: '1.0' };

  it('ends the session only after success, stops renewal and cleans browser ownership', async () => {
    await startAuthenticated();
    deleteAccountMock.mockResolvedValue({ completed_at: '2026-11-06T12:00:00Z' });
    await controller.deleteAccount(payload);
    expect(deleteAccountMock).toHaveBeenLastCalledWith(payload);
    expect(controller.status).toBe('unauthenticated');
    expect(getAccessToken()).toBeNull();
    expect(snapshots.at(-1)?.accountDeleted).toBe(true);
    expect(rememberPushOwnerMock).toHaveBeenLastCalledWith(null);
    expect(logoutUserMock).not.toHaveBeenCalled();
    const count = refreshSessionMock.mock.calls.length;
    await vi.advanceTimersByTimeAsync(RENEWAL_DELAY_MS * 2);
    expect(refreshSessionMock).toHaveBeenCalledTimes(count);
  });

  it('discards a refresh that resolves after deletion', async () => {
    await startAuthenticated();
    const refreshing = deferred<ReturnType<typeof session>>();
    refreshSessionMock.mockReturnValueOnce(refreshing.promise);
    const old = controller.refresh();
    deleteAccountMock.mockResolvedValue({});
    await controller.deleteAccount(payload);
    refreshing.resolve(session('late-token'));
    expect(await old).toEqual({ kind: 'discarded' });
    expect(getAccessToken()).toBeNull();
  });

  it('keeps a rejected deletion recoverable without pretending the account was deleted', async () => {
    await startAuthenticated();
    deleteAccountMock.mockRejectedValueOnce(httpError(422));
    await expect(controller.deleteAccount(payload)).rejects.toBeDefined();
    expect(controller.status).toBe('authenticated');
    expect(snapshots.at(-1)?.accountDeleted).not.toBe(true);
    expect(getAccessToken()).toBe('token-1');
  });

  it('invalidates the local session and pending refresh on a deletion in another tab', async () => {
    await startAuthenticated();
    const refreshing = deferred<ReturnType<typeof session>>();
    refreshSessionMock.mockReturnValueOnce(refreshing.promise);
    const old = controller.refresh();
    window.dispatchEvent(new StorageEvent('storage', { key: 'meditrace.session-ended', newValue: '1' }));
    expect(controller.status).toBe('unauthenticated');
    refreshing.resolve(session('late-other-tab'));
    expect(await old).toEqual({ kind: 'discarded' });
    expect(getAccessToken()).toBeNull();
  });
});
