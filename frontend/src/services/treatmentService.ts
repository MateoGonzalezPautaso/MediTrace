import { api } from './api';
import type { TreatmentDetail, TreatmentPayload, TreatmentUpdatePayload } from '../types/treatment';

/** The API answers the creation with the same shape as the detail (medication and status included). */
export async function createTreatment(payload: TreatmentPayload): Promise<TreatmentDetail> {
  const response = await api.post<TreatmentDetail>('/treatments', payload);
  return response.data;
}

export async function listTreatments(): Promise<TreatmentDetail[]> {
  const response = await api.get<TreatmentDetail[]>('/treatments', {
    params: { status: 'all' },
  });
  return response.data;
}

export async function getTreatment(id: number): Promise<TreatmentDetail> {
  const response = await api.get<TreatmentDetail>(`/treatments/${id}`);
  return response.data;
}

/** Modifies a treatment (HU09). Only the fields sent change; `times` edits the schedule too. */
export async function updateTreatment(
  id: number,
  payload: TreatmentUpdatePayload,
): Promise<TreatmentDetail> {
  const response = await api.patch<TreatmentDetail>(`/treatments/${id}`, payload);
  return response.data;
}
