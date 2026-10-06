import axios from 'axios';
import { describe, expect, it, vi } from 'vitest';

import { api } from '../src/services/api';
import {
  clearAccessToken,
  getAccessToken,
  getMillisecondsUntilExpiry,
  isAccessTokenUsable,
  storeAccessToken,
} from '../src/services/accessTokenStore';
import {
  fetchProfile,
  loginUser,
  logoutUser,
  refreshSession,
} from '../src/services/authService';

const SESSION = {
  data: {
    user: {
      id: '3f1b0c2e-0000-4000-8000-000000000001',
      email: 'ana.perez@example.com',
      full_name: 'Ana Pérez',
      is_active: true,
      created_at: '2026-01-01T00:00:00Z',
    },
    token: { access_token: 'token', token_type: 'bearer', expires_in: 900 },
  },
};

const PROFILE = {
  data: {
    id: '3f1b0c2e-0000-4000-8000-000000000001',
    email: 'ana.perez@example.com',
    full_name: 'Ana Pérez',
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
  },
};

describe('axios instance', () => {
  /**
   * Sin withCredentials el navegador no manda la cookie httpOnly y /auth/refresh
   * siempre responde 401, aunque el backend este impecable.
   */
  it('sends the refresh cookie on every request', () => {
    expect(api.defaults.withCredentials).toBe(true);
  });
});

describe('interceptor de autorización', () => {
  async function authorizationHeaderSent(): Promise<unknown> {
    const originalAdapter = api.defaults.adapter;
    let sent: unknown;
    api.defaults.adapter = async (config) => {
      sent = config.headers.get('Authorization');
      throw new axios.AxiosError('sin respuesta en el test');
    };
    try {
      await api.get('/auth/me').catch(() => undefined);
    } finally {
      api.defaults.adapter = originalAdapter;
    }
    return sent;
  }

  it('adjunta el access token en memoria como Bearer', async () => {
    storeAccessToken({ access_token: 'abc', token_type: 'bearer', expires_in: 900 });
    try {
      expect(await authorizationHeaderSent()).toBe('Bearer abc');
    } finally {
      clearAccessToken();
    }
  });

  it('no agrega el header cuando no hay token', async () => {
    clearAccessToken();

    expect(await authorizationHeaderSent()).toBeUndefined();
  });
});

describe('loginUser', () => {
  it('posts the credentials to the login endpoint', async () => {
    const spy = vi.spyOn(api, 'post').mockResolvedValue(SESSION as never);

    await loginUser({ email: 'ana.perez@example.com', password: 'Synthetic#2026' });

    expect(spy).toHaveBeenCalledWith('/auth/login', {
      email: 'ana.perez@example.com',
      password: 'Synthetic#2026',
    });
    spy.mockRestore();
  });

  it('returns the user and the access token', async () => {
    const spy = vi.spyOn(api, 'post').mockResolvedValue(SESSION as never);

    const response = await loginUser({
      email: 'ana.perez@example.com',
      password: 'Synthetic#2026',
    });

    expect(response.user.email).toBe('ana.perez@example.com');
    expect(response.token.access_token).toBe('token');
    spy.mockRestore();
  });
});

describe('refreshSession', () => {
  it('posts to the refresh endpoint without a body', async () => {
    const spy = vi.spyOn(api, 'post').mockResolvedValue(SESSION as never);

    await refreshSession();

    expect(spy).toHaveBeenCalledWith('/auth/refresh');
    spy.mockRestore();
  });

  it('propagates the 401 when there is no session', async () => {
    const spy = vi.spyOn(api, 'post').mockRejectedValue(
      new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
        data: { detail: 'La sesión es inválida o expirada.' },
        status: 401,
        statusText: '',
        headers: {},
        config: { headers: {} },
      } as never),
    );

    await expect(refreshSession()).rejects.toThrow();
    spy.mockRestore();
  });
});

describe('logoutUser', () => {
  it('posts to the logout endpoint', async () => {
    const spy = vi.spyOn(api, 'post').mockResolvedValue({ data: { message: 'ok' } } as never);

    await logoutUser();

    expect(spy).toHaveBeenCalledWith('/auth/logout');
    spy.mockRestore();
  });
});

describe('fetchProfile', () => {
  it('reads the authenticated profile', async () => {
    const spy = vi.spyOn(api, 'get').mockResolvedValue(PROFILE as never);

    const profile = await fetchProfile();

    expect(spy).toHaveBeenCalledWith('/auth/me');
    expect(profile.email).toBe('ana.perez@example.com');
    spy.mockRestore();
  });
});

describe('accessTokenStore', () => {
  it('starts empty', () => {
    expect(getAccessToken()).toBeNull();
    expect(isAccessTokenUsable()).toBe(false);
  });

  it('keeps the token available after storing it', () => {
    storeAccessToken({ access_token: 'abc', token_type: 'bearer', expires_in: 900 });

    expect(getAccessToken()).toBe('abc');
    clearAccessToken();
  });

  it('treats a fresh token as usable', () => {
    storeAccessToken({ access_token: 'abc', token_type: 'bearer', expires_in: 900 });

    expect(isAccessTokenUsable()).toBe(true);
    clearAccessToken();
  });

  it('treats a token inside the skew window as not usable', () => {
    storeAccessToken({ access_token: 'abc', token_type: 'bearer', expires_in: 20 });

    // Faltan 20 s y el margen por defecto es de 30 s: hay que renovar ya.
    expect(isAccessTokenUsable()).toBe(false);
    clearAccessToken();
  });

  it('treats an expired token as not usable', () => {
    storeAccessToken({ access_token: 'abc', token_type: 'bearer', expires_in: -10 });

    expect(isAccessTokenUsable()).toBe(false);
    clearAccessToken();
  });

  it('drops the token on clear', () => {
    storeAccessToken({ access_token: 'abc', token_type: 'bearer', expires_in: 900 });
    clearAccessToken();

    expect(getAccessToken()).toBeNull();
    expect(getMillisecondsUntilExpiry()).toBeNull();
  });

  it('never writes the token to web storage', () => {
    storeAccessToken({ access_token: 'abc', token_type: 'bearer', expires_in: 900 });

    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).not.toContain('abc');
    clearAccessToken();
  });

  it('reports the remaining lifetime', () => {
    storeAccessToken({ access_token: 'abc', token_type: 'bearer', expires_in: 900 });

    const remaining = getMillisecondsUntilExpiry();

    expect(remaining).not.toBeNull();
    expect(remaining).toBeGreaterThan(890_000);
    expect(remaining).toBeLessThanOrEqual(900_000);
    clearAccessToken();
  });
});
