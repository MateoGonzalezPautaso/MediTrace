import axios from 'axios';

import { api, isValidationIssueList } from './api';
import type { ApiErrorBody, ApiValidationIssue } from './api';
import type { AuthResponse, LoginPayload, LogoutResponse, RegisterPayload, User } from '../types/user';

export const NETWORK_ERROR_MESSAGE =
  'No pudimos conectar con el servidor. Revisá tu conexión e intentá de nuevo.';

export const GENERIC_ERROR_MESSAGE =
  'No pudimos completar la operación. Intentá de nuevo en unos instantes.';

export const FIELD_ERROR_MESSAGES: Record<string, string> = {
  email: 'Ingresá un correo electrónico válido.',
  full_name: 'Ingresá tu nombre completo.',
  password: 'Ingresá una contraseña.',
};

function getErrorBody(error: unknown): ApiErrorBody | undefined {
  if (!axios.isAxiosError(error)) {
    return undefined;
  }
  return error.response?.data as ApiErrorBody | undefined;
}

export function extractValidationIssues(error: unknown): ApiValidationIssue[] {
  const detail = getErrorBody(error)?.detail;
  return isValidationIssueList(detail) ? detail : [];
}

export function extractErrorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) {
    return GENERIC_ERROR_MESSAGE;
  }

  if (!error.response) {
    return NETWORK_ERROR_MESSAGE;
  }

  const detail = error.response.data?.detail as string | ApiValidationIssue[] | undefined;

  if (typeof detail === 'string') {
    return detail;
  }

  if (isValidationIssueList(detail) && detail.length > 0) {
    const messages = detail.map((issue) => {
      const fieldName = issue.loc[issue.loc.length - 1];
      return (
        FIELD_ERROR_MESSAGES[String(fieldName)] ?? 'Revisá los datos ingresados.'
      );
    });
    return [...new Set(messages)].join(' ');
  }

  return GENERIC_ERROR_MESSAGE;
}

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

export async function fetchProfile(): Promise<User> {
  const response = await api.get<User>('/auth/me');
  return response.data;
}