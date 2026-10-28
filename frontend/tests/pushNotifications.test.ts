import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  base64UrlToBytes,
  needsHomeScreenForPush,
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

describe('needsHomeScreenForPush (JD-5)', () => {
  const realAgent = navigator.userAgent;
  function setAgent(agent: string, touchPoints = 0) {
    Object.defineProperty(navigator, 'userAgent', { value: agent, configurable: true });
    Object.defineProperty(navigator, 'maxTouchPoints', { value: touchPoints, configurable: true });
  }
  afterEach(() => {
    setAgent(realAgent);
    Object.defineProperty(navigator, 'standalone', { value: undefined, configurable: true });
  });

  it('is true for Safari on an iPhone or an iPad that has not installed the app', () => {
    setAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1');
    expect(needsHomeScreenForPush()).toBe(true);
    setAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15', 5);
    expect(needsHomeScreenForPush()).toBe(true);
  });

  it('is false once opened from the home screen, and on other devices', () => {
    setAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148');
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    expect(needsHomeScreenForPush()).toBe(false);
    Object.defineProperty(navigator, 'standalone', { value: undefined, configurable: true });
    setAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15', 0);
    expect(needsHomeScreenForPush()).toBe(false);
    setAgent('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36', 5);
    expect(needsHomeScreenForPush()).toBe(false);
  });
});
