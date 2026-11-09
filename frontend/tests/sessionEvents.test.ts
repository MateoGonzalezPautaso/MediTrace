import { afterEach, describe, expect, it, vi } from 'vitest';

import { announceAccountDeletion, listenForAccountDeletion } from '../src/services/sessionEvents';

const original = window.BroadcastChannel;
afterEach(() => {
  Object.defineProperty(window, 'BroadcastChannel', { configurable: true, value: original });
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('ephemeral account deletion signals', () => {
  it('falls back when the browser denies BroadcastChannel and never persists identity', () => {
    Object.defineProperty(window, 'BroadcastChannel', {
      configurable: true,
      value: class { constructor() { throw new DOMException('Unavailable', 'SecurityError'); } },
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    expect(() => announceAccountDeletion('synthetic-account')).not.toThrow();
    expect(setItem).toHaveBeenCalledWith('meditrace.session-ended', expect.any(String));
    expect(setItem.mock.calls.flat().join('')).not.toContain('synthetic-account');
    expect(window.localStorage.getItem('meditrace.session-ended')).toBeNull();
  });

  it('receives storage signals and removes its listener on unmount', () => {
    const callback = vi.fn();
    const stop = listenForAccountDeletion(callback);
    const signal = () => window.dispatchEvent(new StorageEvent('storage', {
      key: 'meditrace.session-ended', newValue: '1',
    }));
    signal();
    expect(callback).toHaveBeenCalledExactlyOnceWith(null);
    stop(); signal();
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('does not turn browser storage denial into a deletion failure', () => {
    Object.defineProperty(window, 'BroadcastChannel', { configurable: true, value: undefined });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Unavailable'); });
    expect(() => announceAccountDeletion('synthetic-account')).not.toThrow();
  });
});
