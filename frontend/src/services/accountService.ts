import { api } from './api';
import type {
  AccountUpdatePayload,
  OtherSessionsClosedResponse,
  PasswordChangePayload,
  PasswordChangeResponse,
  SessionsSummary,
  User,
} from '../types/user';

/** Name and avatar color of the own account. */
export async function updateAccount(payload: AccountUpdatePayload): Promise<User> {
  const response = await api.patch<User>('/auth/me', payload);
  return response.data;
}

/** Changes the password and closes the sessions of other devices; this one stays open. */
export async function changePassword(payload: PasswordChangePayload): Promise<PasswordChangeResponse> {
  const response = await api.post<PasswordChangeResponse>('/auth/password', payload);
  return response.data;
}

export async function getSessionsSummary(): Promise<SessionsSummary> {
  const response = await api.get<SessionsSummary>('/auth/sessions');
  return response.data;
}

export async function closeOtherSessions(): Promise<OtherSessionsClosedResponse> {
  const response = await api.post<OtherSessionsClosedResponse>('/auth/sessions/close-others');
  return response.data;
}
