import { api } from './api';
import type { AuthResponse, LoginPayload, LogoutResponse, RegisterPayload } from '../types/user';

export async function registerUser(payload: RegisterPayload): Promise<AuthResponse> {
  const response = await api.post<AuthResponse>('/auth/register', payload);
  return response.data;
}

export async function loginUser(payload: LoginPayload): Promise<AuthResponse> {
  const response = await api.post<AuthResponse>('/auth/login', payload);
  return response.data;
}

export async function refreshSession(): Promise<AuthResponse> {
  const response = await api.post<AuthResponse>('/auth/refresh');
  return response.data;
}

export async function logoutUser(): Promise<void> {
  await api.post<LogoutResponse>('/auth/logout');
}
