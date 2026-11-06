import axios from 'axios';

import { getAccessToken } from './accessTokenStore';

declare module 'axios' {
  interface InternalAxiosRequestConfig {
    /** Set after a 401 was answered with a refresh, so the request is retried only once. */
    authRetried?: boolean;
  }
}

export const REQUEST_TIMEOUT_MS = 20_000;

export const API_BASE_URL: string = import.meta.env.VITE_API_URL ?? '/api/v1';

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  // El refresh token viaja en una cookie httpOnly: sin esto el navegador no la
  // manda y /auth/refresh siempre responde 401.
  withCredentials: true,
  // Without a limit, a hung server leaves «Guardando…» on screen for minutes.
  timeout: REQUEST_TIMEOUT_MS,
});

/**
 * Bridge with the AuthProvider. The HTTP layer cannot import React state, so the
 * provider registers how to obtain a valid token and how to renew it after a 401.
 */
export interface SessionHandlers {
  /** A usable access token (renewing it first if needed), or null without a session. */
  ensureAccessToken: () => Promise<string | null>;
  /** Renews after the server rejected `rejectedToken`; null when the session ended. */
  refreshAfterUnauthorized: (rejectedToken: string | null) => Promise<string | null>;
}

let sessionHandlers: SessionHandlers | null = null;

export function setSessionHandlers(handlers: SessionHandlers): () => void {
  sessionHandlers = handlers;
  return () => {
    if (sessionHandlers === handlers) {
      sessionHandlers = null;
    }
  };
}

// These endpoints manage the session themselves: asking for a fresh token
// before calling them would make /auth/refresh wait for itself.
const SESSION_ENDPOINTS = new Set(['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout']);

function isSessionEndpoint(url: string | undefined): boolean {
  return url !== undefined && SESSION_ENDPOINTS.has(url);
}

function bearerToken(header: unknown): string | null {
  return typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : null;
}

// El access token vive en memoria y hay que adjuntarlo a mano: el backend lee la
// identidad del header Authorization, no de la cookie. Sin token el interceptor
// no toca nada, así los endpoints públicos siguen funcionando sin sesión.
api.interceptors.request.use(async (config) => {
  const token =
    sessionHandlers !== null && !isSessionEndpoint(config.url)
      ? await sessionHandlers.ensureAccessToken()
      : getAccessToken();
  if (token !== null) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// A 401 means the access token was not accepted (expired early, server restart,
// another tab rotated the session). One refresh and one retry recover it without
// losing what the person was doing; if the refresh is rejected the provider ends
// the session and ProtectedRoute sends them to login, keeping the destination.
api.interceptors.response.use(undefined, async (error: unknown) => {
  if (!axios.isAxiosError(error) || error.response?.status !== 401 || sessionHandlers === null) {
    throw error;
  }

  const config = error.config;
  if (config === undefined || config.authRetried === true || isSessionEndpoint(config.url) || config.url === '/user-data/deletion') {
    throw error;
  }

  const token = await sessionHandlers.refreshAfterUnauthorized(
    bearerToken(config.headers.Authorization),
  );
  if (token === null) {
    throw error;
  }

  config.authRetried = true;
  config.headers.Authorization = `Bearer ${token}`;
  return api.request(config);
});
