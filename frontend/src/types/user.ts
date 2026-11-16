import type { ConsentGrantPayload } from './consent';

export interface RegisterPayload {
  email: string;
  full_name: string;
  password: string;
  consent: ConsentGrantPayload;
  /** Zona IANA del navegador. Con ella el backend calcula los horarios de las tomas. */
  timezone?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

/** Colors the person can choose for the initials of their avatar (`users.avatar_color`). */
export type AvatarColor = 'teal' | 'blue' | 'green' | 'amber' | 'rose' | 'violet';

export interface User {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  timezone: string;
  created_at: string;
  /** Null (or missing in older answers): the default color. */
  avatar_color?: AvatarColor | null;
}

/** `PATCH /auth/me`: only the fields sent change; `avatar_color: null` restores the default. */
export interface AccountUpdatePayload {
  full_name?: string;
  avatar_color?: AvatarColor | null;
}

export interface PasswordChangePayload {
  current_password: string;
  new_password: string;
}

export interface PasswordChangeResponse {
  message: string;
  /** Sessions of other devices that were closed. */
  closed_sessions: number;
}

export interface SessionsSummary {
  other_sessions: number;
}

export interface OtherSessionsClosedResponse {
  message: string;
  closed_sessions: number;
}

export interface AccessToken {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export interface AuthResponse {
  user: User;
  token: AccessToken;
}

export interface LogoutResponse {
  message: string;
}