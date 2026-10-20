import { afterEach, describe, expect, it, vi } from 'vitest';

import { base64UrlToBytes, pushSupport, rememberedPushEndpoint, rememberPushEndpoint } from '../src/utils/pushNotifications';

afterEach(() => {
  vi.unstubAllGlobals();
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
});
