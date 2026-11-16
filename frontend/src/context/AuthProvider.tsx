import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { setSessionHandlers } from '../services/api';
import { AuthContext } from './AuthContext';
import type { AuthContextValue } from './AuthContext';
import { SessionController } from './sessionController';
import type { SessionSnapshot } from './sessionController';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<SessionSnapshot>({ status: 'restoring', user: null });
  const [controller] = useState(() => new SessionController(setSnapshot));

  // Registered before the children's effects run, so every request made from a
  // page goes through the same token renewal as the provider.
  useLayoutEffect(
    () =>
      setSessionHandlers({
        ensureAccessToken: () => controller.ensureAccessToken(),
        refreshAfterUnauthorized: (rejectedToken) =>
          controller.refreshAfterUnauthorized(rejectedToken),
      }),
    [controller],
  );

  // Al cargar la app se intenta recuperar la sesion desde la cookie, sin pedir
  // credenciales. Si no hay cookie, /auth/refresh responde 401 y queda deslogueado.
  useEffect(() => {
    controller.start();
    return () => controller.stop();
  }, [controller]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status: snapshot.status,
      user: snapshot.user,
      login: (payload) => controller.login(payload),
      logout: () => controller.logout(),
      deleteAccount: (payload) => controller.deleteAccount(payload),
      accountDeleted: snapshot.accountDeleted,
      updateUser: (user) => controller.updateUser(user),
      getValidAccessToken: () => controller.ensureAccessToken(),
    }),
    [controller, snapshot],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
