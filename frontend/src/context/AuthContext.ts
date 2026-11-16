import { createContext, useContext } from 'react';

import type { AccountDeletionPayload } from '../types/userData';
import type { LoginPayload, User } from '../types/user';

export type AuthStatus = 'restoring' | 'authenticated' | 'unauthenticated';

export interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  login: (payload: LoginPayload) => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: (payload: AccountDeletionPayload) => Promise<void>;
  accountDeleted?: boolean;
  /** Replaces the account shown after a change in «Mi perfil». Optional so test doubles can omit it. */
  updateUser?: (user: User) => void;
  /**
   * Same mechanism the HTTP interceptor uses: a usable token, renewed if needed.
   * Null without a session; rejects when the renewal fails for a transient cause.
   */
  getValidAccessToken: () => Promise<string | null>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);

  if (value === null) {
    throw new Error('useAuth debe usarse dentro de un AuthProvider.');
  }

  return value;
}
