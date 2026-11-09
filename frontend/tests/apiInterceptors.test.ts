import axios from 'axios';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { api, setSessionHandlers } from '../src/services/api';
import type { SessionHandlers } from '../src/services/api';

const originalAdapter = api.defaults.adapter;
let sentHeaders: (string | null)[];
let unregister: () => void;
let handlers: {
  ensureAccessToken: Mock<() => Promise<string | null>>;
  refreshAfterUnauthorized: Mock<(rejectedToken: string | null) => Promise<string | null>>;
};

function respondWith(statuses: number[]): AxiosAdapter {
  return async (config: InternalAxiosRequestConfig) => {
    const header = config.headers.get('Authorization');
    sentHeaders.push(typeof header === 'string' ? header : null);
    const status = statuses.shift() ?? 200;
    const response = { data: { ok: status < 400 }, status, statusText: '', headers: {}, config };
    if (status >= 400) {
      throw new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, response);
    }
    return response;
  };
}

beforeEach(() => {
  sentHeaders = [];
  handlers = {
    ensureAccessToken: vi.fn<() => Promise<string | null>>().mockResolvedValue('valid-token'),
    refreshAfterUnauthorized: vi
      .fn<(rejectedToken: string | null) => Promise<string | null>>()
      .mockResolvedValue('renewed-token'),
  };
  const registered: SessionHandlers = {
    ensureAccessToken: () => handlers.ensureAccessToken(),
    refreshAfterUnauthorized: (rejected) => handlers.refreshAfterUnauthorized(rejected),
  };
  unregister = setSessionHandlers(registered);
});

afterEach(() => {
  unregister();
  api.defaults.adapter = originalAdapter;
});

describe('request interceptor', () => {
  it('asks the session for a valid token before every request', async () => {
    api.defaults.adapter = respondWith([200]);

    await api.get('/consent/me');

    expect(handlers.ensureAccessToken).toHaveBeenCalledOnce();
    expect(sentHeaders).toEqual(['Bearer valid-token']);
  });

  it('sends public requests without a header when there is no session', async () => {
    handlers.ensureAccessToken.mockResolvedValue(null);
    api.defaults.adapter = respondWith([200]);

    await api.get('/consent/notice');

    expect(sentHeaders).toEqual([null]);
  });

  it.each(['/auth/refresh', '/auth/login', '/auth/register', '/auth/logout'])(
    'does not wait for a token renewal on %s',
    async (url) => {
      api.defaults.adapter = respondWith([200]);

      await api.post(url);

      expect(handlers.ensureAccessToken).not.toHaveBeenCalled();
    },
  );

  it('fails the request with the renewal error instead of sending it without a token', async () => {
    const offline = new axios.AxiosError('Network Error', 'ERR_NETWORK');
    handlers.ensureAccessToken.mockRejectedValue(offline);
    api.defaults.adapter = respondWith([200]);

    await expect(api.get('/medications')).rejects.toBe(offline);
    expect(sentHeaders).toEqual([]);
  });
});

describe('response interceptor', () => {
  it('renews once after a 401 and retries the request with the new token', async () => {
    handlers.ensureAccessToken
      .mockResolvedValueOnce('expired-token')
      .mockResolvedValueOnce('renewed-token');
    api.defaults.adapter = respondWith([401, 200]);

    const response = await api.post('/medications', { name: 'Medicamento sintético' });

    expect(response.status).toBe(200);
    expect(handlers.refreshAfterUnauthorized).toHaveBeenCalledExactlyOnceWith('expired-token');
    expect(sentHeaders).toEqual(['Bearer expired-token', 'Bearer renewed-token']);
  });

  it('rejects with the original 401 when the session ended', async () => {
    handlers.refreshAfterUnauthorized.mockResolvedValue(null);
    api.defaults.adapter = respondWith([401]);

    await expect(api.get('/treatments')).rejects.toMatchObject({ response: { status: 401 } });
    expect(sentHeaders).toHaveLength(1);
  });

  it('retries only once', async () => {
    api.defaults.adapter = respondWith([401, 401]);

    await expect(api.get('/treatments')).rejects.toMatchObject({ response: { status: 401 } });
    expect(handlers.refreshAfterUnauthorized).toHaveBeenCalledOnce();
    expect(sentHeaders).toHaveLength(2);
  });

  it('never retries the session endpoints', async () => {
    api.defaults.adapter = respondWith([401]);

    await expect(api.post('/auth/login', {})).rejects.toMatchObject({ response: { status: 401 } });
    expect(handlers.refreshAfterUnauthorized).not.toHaveBeenCalled();
  });

  it('leaves other errors untouched', async () => {
    api.defaults.adapter = respondWith([403]);

    await expect(api.post('/treatments', {})).rejects.toMatchObject({ response: { status: 403 } });
    expect(handlers.refreshAfterUnauthorized).not.toHaveBeenCalled();
  });
});


it('does not refresh or replay an account deletion after a 401', async () => {
  api.defaults.adapter = respondWith([401, 200]);
  await expect(api.post('/user-data/deletion', {})).rejects.toMatchObject({ response: { status: 401 } });
  expect(handlers.refreshAfterUnauthorized).not.toHaveBeenCalled();
  expect(sentHeaders).toEqual(['Bearer valid-token']);
});
