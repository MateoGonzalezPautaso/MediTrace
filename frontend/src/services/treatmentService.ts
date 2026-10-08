import { api } from './api';
import type { Treatment, TreatmentPayload, TreatmentDetail } from '../types/treatment';

export async function createTreatment(
  token: string,
  payload: TreatmentPayload,
): Promise<Treatment> {
  const response = await api.post<Treatment>('/treatments', payload, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
}

export async function listTreatments(token: string): Promise<TreatmentDetail[]> {
  const response = await api.get<TreatmentDetail[]>('/treatments', {
    params: { status: 'all' },
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
}

export async function getTreatment(token: string, id: number): Promise<TreatmentDetail> {
  const response = await api.get<TreatmentDetail>(`/treatments/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
}