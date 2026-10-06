import type { ConsentGrantPayload } from './consent';

export interface RegisterPayload {
  email: string;
  full_name: string;
  password: string;
  consent: ConsentGrantPayload;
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