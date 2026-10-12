import { api } from './api';
import type { SchedulePayload, TreatmentSchedule } from '../types/schedule';

export async function getSchedule(treatmentId: number): Promise<TreatmentSchedule> {
  const response = await api.get<TreatmentSchedule>(`/treatments/${treatmentId}/schedule`);
  return response.data;
}

export async function updateSchedule(
  treatmentId: number,
  payload: SchedulePayload,
): Promise<TreatmentSchedule> {
  const response = await api.put<TreatmentSchedule>(
    `/treatments/${treatmentId}/schedule`,
    payload,
  );
  return response.data;
}
