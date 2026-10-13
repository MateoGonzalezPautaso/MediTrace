import { api } from './api';
import type { DayDoses, Dose, DoseSkip } from '../types/dose';

/** Tomas de un día ("AAAA-MM-DD") en orden cronológico (HU08). */
export async function getDayDoses(date: string): Promise<DayDoses> {
  const response = await api.get<DayDoses>('/doses', { params: { date } });
  return response.data;
}

/** Registra la toma como realizada (HU12). La hora del registro la pone el servidor. */
export async function registerDoseTaken(doseId: number): Promise<Dose> {
  const response = await api.post<Dose>(`/doses/${doseId}/taken`);
  return response.data;
}

/** Registra la toma como omitida (HU14), con un motivo opcional. */
export async function registerDoseSkipped(doseId: number, skip: DoseSkip): Promise<Dose> {
  const response = await api.post<Dose>(`/doses/${doseId}/skipped`, skip);
  return response.data;
}
