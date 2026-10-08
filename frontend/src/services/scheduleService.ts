import { api } from './api';
import type { SchedulePayload, TreatmentSchedule } from '../types/schedule';

function authConfig(token: string) {
  return { headers: { Authorization: `Bearer ${token}` } };
}

export async function getSchedule(token: string, treatmentId: number): Promise<TreatmentSchedule> {
  const response = await api.get<TreatmentSchedule>(
    `/treatments/${treatmentId}/schedule`,
    authConfig(token),
  );
  return response.data;
}

export async function updateSchedule(
  token: string,
  treatmentId: number,
  payload: SchedulePayload,
): Promise<TreatmentSchedule> {
  const response = await api.put<TreatmentSchedule>(
    `/treatments/${treatmentId}/schedule`,
    payload,
    authConfig(token),
  );
  return response.data;
}
