import { api } from './api';
import type { CaredPerson, Caregiver, CaregiverInvitation } from '../types/caregiver';

// The Authorization header is added by the interceptor in api.ts.

export async function listCaregivers(): Promise<Caregiver[]> {
  const response = await api.get<Caregiver[]>('/caregivers');
  return response.data;
}

export async function inviteCaregiver(email: string): Promise<CaregiverInvitation> {
  const response = await api.post<CaregiverInvitation>('/caregivers/invitations', { email });
  return response.data;
}

export async function cancelInvitation(id: number): Promise<void> {
  await api.delete(`/caregivers/invitations/${id}`);
}

export async function listCaredPeople(): Promise<CaredPerson[]> {
  const response = await api.get<CaredPerson[]>('/caregivers/cared-people');
  return response.data;
}

export async function acceptInvitation(id: number): Promise<CaredPerson> {
  const response = await api.post<CaredPerson>(`/caregivers/invitations/${id}/accept`);
  return response.data;
}

export async function declineInvitation(id: number): Promise<void> {
  await api.post(`/caregivers/invitations/${id}/decline`);
}
