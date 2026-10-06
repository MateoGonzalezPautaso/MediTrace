import axios from 'axios';

import { getAccessToken } from './accessTokenStore';

export const API_BASE_URL: string = import.meta.env.VITE_API_URL ?? '/api/v1';

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  // El refresh token viaja en una cookie httpOnly: sin esto el navegador no la
  // manda y /auth/refresh siempre responde 401.
  withCredentials: true,
});

// El access token vive en memoria y hay que adjuntarlo a mano: el backend lee la
// identidad del header Authorization, no de la cookie. Sin token el interceptor
// no toca nada, así los endpoints públicos siguen funcionando sin sesión.
api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token !== null) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export interface ApiValidationIssue {
  loc: (string | number)[];
  msg: string;
  type: string;
}

export interface ApiErrorBody {
  detail?: string | ApiValidationIssue[];
}

export function isValidationIssueList(
  detail: string | ApiValidationIssue[] | undefined,
): detail is ApiValidationIssue[] {
  return Array.isArray(detail);
}