import { api } from './api';
import type { DayDoses, Dose, DosePostponeRequest } from '../types/dose';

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

/**
 * Pospone una toma y fija cuándo volver a recordarla (HU13). La toma queda «Pospuesta»
 * y no se registra como realizada. Se puede repetir para mover el recordatorio.
 */
export async function postponeDose(doseId: number, request: DosePostponeRequest): Promise<Dose> {
  const response = await api.post<Dose>(`/doses/${doseId}/postpone`, request);
  return response.data;
}