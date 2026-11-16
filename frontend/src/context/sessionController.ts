import axios from 'axios';

import { requestAccountDeletion } from '../services/userDataService';
import { announceAccountDeletion, listenForAccountDeletion } from '../services/sessionEvents';
import type { AccountDeletionPayload } from '../types/userData';

import {
  clearAccessToken,
  getAccessToken,
  getMillisecondsUntilExpiry,
  isAccessTokenUsable,
  storeAccessToken,
} from '../services/accessTokenStore';
import { loginUser, logoutUser, refreshSession } from '../services/authService';
import { removePushSubscription } from '../services/reminderService';
import { withRefreshLock } from '../services/refreshLock';
import type { AuthResponse, LoginPayload, User } from '../types/user';
import { releaseBrowserForAccount, rememberPushEndpoint, rememberPushOwner, unsubscribeThisBrowser } from '../utils/pushNotifications';
import type { AuthStatus } from './AuthContext';

// Margen antes de la expiracion para renovar el token sin que el usuario vea un 401.
export const REFRESH_SKEW_MS = 30_000;
/** First wait after a transient refresh failure; it doubles on each new failure. */
export const REFRESH_RETRY_BASE_MS = 1_000;
export const REFRESH_RETRY_MAX_MS = 60_000;
/**
 * While the session is still being restored, a few retries are enough: after
 * them the app shows the public screens instead of waiting forever.
 */
export const MAX_RESTORE_RETRIES = 2;

/**
 * Turn off the reminder notifications of this browser (HU11) while the session
 * still works: after logout, a shared computer must not keep showing someone's
 * medications. Unsubscribing in the browser is what matters; if the server call
 * fails, the push service rejects the next reminder and the backend forgets it.
 */
async function forgetThisBrowser(): Promise<void> {
  try {
    const endpoint = await unsubscribeThisBrowser();
    if (endpoint !== null) await removePushSubscription(endpoint);
    rememberPushEndpoint(null);
    rememberPushOwner(null);
  } catch {
    // Logging out never fails because of the notifications.
  }
}

export interface SessionSnapshot {
  status: AuthStatus;
  user: User | null;
  accountDeleted?: boolean;
}

export type RefreshResult =
  | { kind: 'renewed'; token: string }
  | { kind: 'ended' }
  | { kind: 'unavailable'; error: unknown }
  | { kind: 'discarded' };

/**
 * Network errors, 5xx and 429 say nothing about the session: the refresh cookie
 * may still be valid, so the session is kept and the refresh is retried. Only a
 * definitive answer from the server (401/403, or any other unexpected rejection)
 * ends it, to avoid retrying forever.
 */
export function isTransientRefreshFailure(error: unknown): boolean {
  if (!axios.isAxiosError(error)) {
    return false;
  }
  if (error.response === undefined) {
    return true;
  }
  const { status } = error.response;
  return status === 429 || status >= 500;
}

type Timer = ReturnType<typeof setTimeout>;

/**
 * Owns the in-memory session outside React so the HTTP interceptors and the
 * provider share a single renewal mechanism.
 */
export class SessionController {
  private snapshot: SessionSnapshot = { status: 'restoring', user: null };
  private readonly onChange: (snapshot: SessionSnapshot) => void;
  // Each login or logout starts a new epoch: refresh answers that belong to an
  // older one (for example, one that resolves after logout) are discarded.
  private epoch = 0;
  private inFlight: Promise<RefreshResult> | null = null;
  private renewalTimer: Timer | null = null;
  private retryTimer: Timer | null = null;
  private retryAttempt = 0;
  private active = false;
  private deleting = false;
  private stopDeletionListener: (() => void) | null = null;

  constructor(onChange: (snapshot: SessionSnapshot) => void) {
    this.onChange = onChange;
  }

  get status(): AuthStatus {
    return this.snapshot.status;
  }

  /** Starts (or resumes, under StrictMode) the restoration and the scheduled renewals. */
  start(): void {
    this.active = true;
    this.stopDeletionListener ??= listenForAccountDeletion((userId) => {
      if (userId !== null && userId !== this.snapshot.user?.id) return;
      this.beginEpoch();
      this.endSession(true);
      void this.cleanDeletedBrowser();
    });
    if (this.snapshot.status === 'restoring') {
      void this.refresh();
    } else if (this.snapshot.status === 'authenticated') {
      this.scheduleRenewal();
    }
  }

  /** Stops timers. It does not cancel an in-flight refresh, so a remount reuses it. */
  stop(): void {
    this.active = false;
    this.stopDeletionListener?.();
    this.stopDeletionListener = null;
    this.clearTimers();
  }

  refresh(): Promise<RefreshResult> {
    if (this.deleting) return Promise.resolve({ kind: 'discarded' });
    if (this.inFlight !== null) {
      return this.inFlight;
    }

    this.clearRetry();
    const epoch = this.epoch;
    const task: Promise<RefreshResult> = this.runRefresh(epoch).finally(() => {
      if (this.inFlight === task) {
        this.inFlight = null;
      }
    });
    this.inFlight = task;
    return task;
  }

  async ensureAccessToken(): Promise<string | null> {
    if (this.deleting) return getAccessToken();
    if (isAccessTokenUsable()) {
      return getAccessToken();
    }
    if (this.snapshot.status === 'unauthenticated') {
      return null;
    }
    return this.tokenFrom(await this.refresh());
  }

  async refreshAfterUnauthorized(rejectedToken: string | null): Promise<string | null> {
    const current = getAccessToken();
    // Another request already renewed the token while this one was travelling.
    if (current !== null && current !== rejectedToken && isAccessTokenUsable()) {
      return current;
    }
    if (this.snapshot.status === 'unauthenticated') {
      return null;
    }
    return this.tokenFrom(await this.refresh());
  }

  async login(payload: LoginPayload): Promise<void> {
    const response = await loginUser(payload);
    this.beginEpoch();
    this.applySession(response);
  }

  async logout(): Promise<void> {
    this.beginEpoch();
    await forgetThisBrowser();
    try {
      await logoutUser();
    } catch {
      // Si la red falla igual hay que cerrar la sesion local: dejarla activa
      // seria peor que ignorar el error del servidor.
    }
    this.endSession();
  }

  /**
   * The account changed from «Mi perfil» (name, avatar color): show the API's
   * answer right away. Other tabs get it at their next renewal.
   */
  updateUser(user: User): void {
    if (this.snapshot.status !== 'authenticated' || this.snapshot.user?.id !== user.id) return;
    this.setSnapshot({ ...this.snapshot, user });
  }

  async deleteAccount(payload: AccountDeletionPayload): Promise<void> {
    if (this.deleting) throw new Error('Ya hay una eliminación en curso.');
    await this.ensureAccessToken();
    if (this.deleting) throw new Error('Ya hay una eliminación en curso.');
    const userId = this.snapshot.user?.id;
    if (userId === undefined) throw new Error('Necesitás iniciar sesión.');
    this.beginEpoch();
    this.deleting = true;
    try {
      await withRefreshLock(() => requestAccountDeletion(payload));
      this.beginEpoch();
      this.endSession(true);
      announceAccountDeletion(userId);
      void this.cleanDeletedBrowser();
    } finally {
      this.deleting = false;
      if (this.snapshot.status === 'authenticated') this.scheduleRenewal();
    }
  }

  private async cleanDeletedBrowser(): Promise<void> {
    rememberPushEndpoint(null);
    rememberPushOwner(null);
    try {
      await unsubscribeThisBrowser();
      const worker = await navigator.serviceWorker?.getRegistration('/sw.js');
      const notifications = await worker?.getNotifications();
      notifications?.forEach((notification) => notification.close());
    } catch { /* Local cleanup cannot undo a confirmed server deletion. */ }
  }

  private async runRefresh(epoch: number): Promise<RefreshResult> {
    try {
      const response = await withRefreshLock(() => refreshSession());
      if (epoch !== this.epoch) {
        return { kind: 'discarded' };
      }
      this.retryAttempt = 0;
      this.applySession(response);
      return { kind: 'renewed', token: response.token.access_token };
    } catch (error) {
      if (epoch !== this.epoch) {
        return { kind: 'discarded' };
      }
      if (!isTransientRefreshFailure(error)) {
        this.endSession();
        return { kind: 'ended' };
      }
      this.handleTransientFailure();
      return { kind: 'unavailable', error };
    }
  }

  private tokenFrom(result: RefreshResult): string | null {
    switch (result.kind) {
      case 'renewed':
        return result.token;
      case 'unavailable':
        // With an active session the request cannot succeed without a token, so
        // it fails with the real cause (network, 5xx or 429). While restoring,
        // public requests can still go out without one.
        if (this.snapshot.status === 'authenticated') {
          throw result.error;
        }
        return null;
      case 'ended':
        return null;
      case 'discarded':
        return isAccessTokenUsable() ? getAccessToken() : null;
    }
  }

  private handleTransientFailure(): void {
    if (this.snapshot.status === 'restoring' && this.retryAttempt >= MAX_RESTORE_RETRIES) {
      this.retryAttempt = 0;
      this.setSnapshot({ status: 'unauthenticated', user: null });
      return;
    }
    if (this.snapshot.status === 'unauthenticated' || !this.active) {
      return;
    }
    const delay = Math.min(REFRESH_RETRY_BASE_MS * 2 ** this.retryAttempt, REFRESH_RETRY_MAX_MS);
    this.retryAttempt += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.refresh();
    }, delay);
  }

  private applySession(response: AuthResponse): void {
    storeAccessToken(response.token);
    this.setSnapshot({ status: 'authenticated', user: response.user });
    this.scheduleRenewal();
    // Si este navegador recibía los avisos de otra cuenta, deja de recibirlos.
    void releaseBrowserForAccount(response.user.id);
  }

  private endSession(accountDeleted = false): void {
    clearAccessToken();
    this.clearTimers();
    this.retryAttempt = 0;
    this.setSnapshot(accountDeleted
      ? { status: 'unauthenticated', user: null, accountDeleted: true }
      : { status: 'unauthenticated', user: null });
  }

  private beginEpoch(): void {
    this.epoch += 1;
    this.inFlight = null;
    this.retryAttempt = 0;
    this.clearTimers();
  }

  private scheduleRenewal(): void {
    if (this.renewalTimer !== null) {
      clearTimeout(this.renewalTimer);
      this.renewalTimer = null;
    }
    const remaining = getMillisecondsUntilExpiry();
    if (!this.active || remaining === null) {
      return;
    }
    this.renewalTimer = setTimeout(() => {
      this.renewalTimer = null;
      void this.refresh();
    }, Math.max(0, remaining - REFRESH_SKEW_MS));
  }

  private clearRetry(): void {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearRetry();
    if (this.renewalTimer !== null) {
      clearTimeout(this.renewalTimer);
      this.renewalTimer = null;
    }
  }

  private setSnapshot(snapshot: SessionSnapshot): void {
    this.snapshot = snapshot;
    this.onChange(snapshot);
  }
}
