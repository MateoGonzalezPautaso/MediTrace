import { api } from './api';
import type { Medication, MedicationPayload } from '../types/medication';
import type { MedicationScan } from '../types/medicationScan';

// OCR can take a while: the default 20 s limit of api.ts is too short for it.
const SCAN_TIMEOUT_MS = 45_000;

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

export async function scanMedicationPhoto(photo: File, signal?: AbortSignal): Promise<MedicationScan> {
  const body = new FormData();
  body.append('photo', photo); // same name as the parameter of the endpoint
  const response = await api.post<MedicationScan>('/medications/scan-photo', body, {
    // api.ts defaults to JSON: this one has to go as multipart.
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: SCAN_TIMEOUT_MS,
    signal,
  });
  return response.data;
}