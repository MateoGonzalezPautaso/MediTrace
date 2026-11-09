import { api } from './api';
import type {
  CaredPerson,
  CaredPersonOverview,
  Caregiver,
  CaregiverInvitation,
  CaregiverPermissions,
} from '../types/caregiver';

// The Authorization header is added by the interceptor in api.ts.

export async function listCaregivers(): Promise<Caregiver[]> {
  const response = await api.get<Caregiver[]>('/caregivers');
  return response.data;
}

export async function inviteCaregiver(
  email: string,
  permissions: CaregiverPermissions,
): Promise<CaregiverInvitation> {
  const response = await api.post<CaregiverInvitation>('/caregivers/invitations', { email, permissions });
  return response.data;
}

/** HU22: what a caregiver (or a pending invitation) can see. Applies from their next look. */
export async function updatePermissions(id: number, permissions: CaregiverPermissions): Promise<Caregiver> {
  const response = await api.put<Caregiver>(`/caregivers/${id}/permissions`, permissions);
  return response.data;
}

export async function cancelInvitation(id: number): Promise<void> {
  await api.delete(`/caregivers/invitations/${id}`);
}

/** HU23: revoke this relationship without closing the caregiver's account. */
export async function revokeCaregiver(id: number): Promise<Caregiver> {
  const response = await api.post<Caregiver>(`/caregivers/${id}/revoke`);
  return response.data;
}

export async function listCaredPeople(): Promise<CaredPerson[]> {
  const response = await api.get<CaredPerson[]>('/caregivers/cared-people');
  return response.data;
}

/** HU22: what a person the account cares for shares with it, read again on every call. */
export async function getCaredPerson(id: number): Promise<CaredPersonOverview> {
  const response = await api.get<CaredPersonOverview>(`/caregivers/cared-people/${id}`);
  return response.data;
}

/** Accepting needs the code of the invitation link (see features/caregivers/invitationCodes). */
export async function acceptInvitation(id: number, code: string): Promise<CaredPerson> {
  const response = await api.post<CaredPerson>(`/caregivers/invitations/${id}/accept`, { code });
  return response.data;
}

export async function declineInvitation(id: number): Promise<void> {
  await api.post(`/caregivers/invitations/${id}/decline`);
}
