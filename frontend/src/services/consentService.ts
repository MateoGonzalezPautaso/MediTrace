import { api } from './api';
import type {
  ConsentGrantPayload,
  ConsentHistory,
  ConsentRevocation,
  ConsentRevocationPayload,
  ConsentState,
  PrivacyNotice,
} from '../types/consent';

export async function fetchPrivacyNotice(): Promise<PrivacyNotice> {
  const response = await api.get<PrivacyNotice>('/consent/notice');
  return response.data;
}

export async function fetchConsentState(): Promise<ConsentState> {
  const response = await api.get<ConsentState>('/consent/me');
  return response.data;
}

export async function fetchConsentHistory(): Promise<ConsentHistory> {
  const response = await api.get<ConsentHistory>('/consent/history');
  return response.data;
}

export async function grantConsent(payload: ConsentGrantPayload): Promise<ConsentState> {
  const response = await api.post<ConsentState>('/consent/grant', payload);
  return response.data;
}

export async function revokeConsent(
  payload: ConsentRevocationPayload = {},
): Promise<ConsentRevocation> {
  const response = await api.post<ConsentRevocation>('/consent/revoke', payload);
  return response.data;
}
