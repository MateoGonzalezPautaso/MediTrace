import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import {
  clearAccessToken,
  getAccessToken,
  getMillisecondsUntilExpiry,
  isAccessTokenUsable,
  storeAccessToken,
} from '../services/accessTokenStore';
import { loginUser, logoutUser, refreshSession } from '../services/authService';
import type { AuthResponse, LoginPayload, User } from '../types/user';
import { AuthContext } from './AuthContext';
import type { AuthContextValue, AuthStatus } from './AuthContext';

// Margen antes de la expiracion para renovar el token sin que el usuario vea un 401.
const REFRESH_SKEW_MS = 30_000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('restoring');
  const [user, setUser] = useState<User | null>(null);
  // Sube con cada token nuevo para que el efecto de renovacion se vuelva a planear.
  const [sessionVersion, setSessionVersion] = useState(0);
  const refreshInFlight = useRef<Promise<boolean> | null>(null);

  const applySession = useCallback((response: AuthResponse) => {
    storeAccessToken(response.token);
    setUser(response.user);
    setStatus('authenticated');
    setSessionVersion((current) => current + 1);
  }, []);

  const endSession = useCallback(() => {
    clearAccessToken();
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  const refresh = useCallback(async (): Promise<boolean> => {
    if (refreshInFlight.current !== null) {
      return refreshInFlight.current;
    }

    const task = (async () => {
      try {
        applySession(await refreshSession());
        return true;
      } catch {
        endSession();
        return false;
      } finally {
        refreshInFlight.current = null;
      }
    })();

    refreshInFlight.current = task;
    return task;
  }, [applySession, endSession]);

  const login = useCallback(
    async (payload: LoginPayload) => {
      applySession(await loginUser(payload));
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    try {
      await logoutUser();
    } catch {
      // Si la red falla igual hay que cerrar la sesion local: dejarla activa
      // seria peor que ignorar el error del servidor.
    }
    endSession();
  }, [endSession]);

  const getValidAccessToken = useCallback(async (): Promise<string | null> => {
    if (!isAccessTokenUsable()) {
      const renewed = await refresh();
      if (!renewed) {
        return null;
      }
    }
    return getAccessToken();
  }, [refresh]);

  // Al cargar la app se intenta recuperar la sesion desde la cookie, sin pedir
  // credenciales. Si no hay cookie, /auth/refresh responde 401 y queda deslogueado.
  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (status !== 'authenticated') {
      return;
    }

    const remaining = getMillisecondsUntilExpiry();
    if (remaining === null) {
      return;
    }

    const timer = window.setTimeout(
      () => void refresh(),
      Math.max(0, remaining - REFRESH_SKEW_MS),
    );

    return () => window.clearTimeout(timer);
  }, [status, sessionVersion, refresh]);

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, login, logout, getValidAccessToken }),
    [status, user, login, logout, getValidAccessToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
