import { api } from './api';
import type { Medication, MedicationPayload } from '../types/medication';

function authConfig(token: string) {
  return { headers: { Authorization: `Bearer ${token}` } };
}

export async function listMedications(token: string): Promise<Medication[]> {
  const response = await api.get<Medication[]>('/medications', authConfig(token));
  return response.data;
}

export async function createMedication(
  token: string,
  payload: MedicationPayload,
): Promise<Medication> {
  const response = await api.post<Medication>('/medications', payload, authConfig(token));
  return response.data;
}

export async function updateMedication(
  token: string,
  id: number,
  payload: Partial<MedicationPayload>,
): Promise<Medication> {
  const response = await api.patch<Medication>(`/medications/${id}`, payload, authConfig(token));
  return response.data;
}

export async function deleteMedication(token: string, id: number): Promise<void> {
  await api.delete(`/medications/${id}`, authConfig(token));
}