import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  base64UrlToBytes,
  pushSupport,
  releaseBrowserForAccount,
  rememberedPushEndpoint,
  rememberedPushOwner,
  rememberPushEndpoint,
  rememberPushOwner,
} from '../src/utils/pushNotifications';

/** A browser with Web Push, permission granted and this subscription. */
function browserWithSubscription(unsubscribe: () => Promise<boolean>) {
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.stubGlobal('isSecureContext', true);
  const registration = { pushManager: { getSubscription: () => Promise.resolve({ endpoint: 'https://push.example.com/compartida', unsubscribe }) } };
  Object.defineProperty(navigator, 'serviceWorker', { value: { getRegistration: () => Promise.resolve(registration) }, configurable: true });
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
  rememberPushEndpoint(null);
  rememberPushOwner(null);
});

describe('pushNotifications', () => {
  it('remembers and forgets the endpoint of this browser', () => {
    rememberPushEndpoint('https://push.example.com/synthetic');
    expect(rememberedPushEndpoint()).toBe('https://push.example.com/synthetic');

    rememberPushEndpoint(null);
    expect(rememberedPushEndpoint()).toBeNull();
  });

  it('decodes a base64url VAPID key without padding', () => {
    expect(Array.from(base64UrlToBytes('AQID-_8'))).toEqual([1, 2, 3, 251, 255]);
  });

  it('reports a browser without Web Push as unsupported', () => {
    // jsdom has no service workers nor PushManager.
    expect(pushSupport()).toBe('unsupported');
  });

  it('reports the permission of a capable browser in a secure context', () => {
    vi.stubGlobal('PushManager', class {});
    vi.stubGlobal('Notification', { permission: 'denied' });
    vi.stubGlobal('isSecureContext', true);
    Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true });

    expect(pushSupport()).toBe('denied');

    vi.stubGlobal('isSecureContext', false);
    expect(pushSupport()).toBe('insecure');
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('stops showing the notifications of another account on a shared computer', async () => {
    const unsubscribe = vi.fn(() => Promise.resolve(true));
    browserWithSubscription(unsubscribe);
    rememberPushOwner('cuenta-a');
    rememberPushEndpoint('https://push.example.com/compartida');

    await releaseBrowserForAccount('cuenta-b');

    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(rememberedPushOwner()).toBeNull();
    expect(rememberedPushEndpoint()).toBeNull();
  });

  it('keeps the notifications of the account that turned them on', async () => {
    const unsubscribe = vi.fn(() => Promise.resolve(true));
    browserWithSubscription(unsubscribe);
    rememberPushOwner('cuenta-a');

    await releaseBrowserForAccount('cuenta-a');

    expect(unsubscribe).not.toHaveBeenCalled();
    expect(rememberedPushOwner()).toBe('cuenta-a');
  });

  it('lets go of a subscription whose account is unknown', async () => {
    const unsubscribe = vi.fn(() => Promise.resolve(true));
    browserWithSubscription(unsubscribe);

    await releaseBrowserForAccount('cuenta-b');

    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
