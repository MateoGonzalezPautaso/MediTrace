import { api } from './api';
import type { Medication, MedicationPayload } from '../types/medication';

// The Authorization header is added by the interceptor in api.ts, which also
// renews the access token when needed.

export async function listMedications(): Promise<Medication[]> {
  const response = await api.get<Medication[]>('/medications');
  return response.data;
}

export async function createMedication(payload: MedicationPayload): Promise<Medication> {
  const response = await api.post<Medication>('/medications', payload);
  return response.data;
}

export async function updateMedication(
  id: number,
  payload: Partial<MedicationPayload>,
): Promise<Medication> {
  const response = await api.patch<Medication>(`/medications/${id}`, payload);
  return response.data;
}

export async function deleteMedication(id: number): Promise<void> {
  await api.delete(`/medications/${id}`);
}
