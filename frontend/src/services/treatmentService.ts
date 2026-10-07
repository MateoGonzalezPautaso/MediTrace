import { api } from './api';
import type { Treatment, TreatmentPayload } from '../types/treatment';

export async function createTreatment(
  token: string,
  payload: TreatmentPayload,
): Promise<Treatment> {
  const response = await api.post<Treatment>('/treatments', payload, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.data;
}
