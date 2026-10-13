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

export interface User {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  timezone: string;
  created_at: string;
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