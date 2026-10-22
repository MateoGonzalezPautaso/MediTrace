import { api } from './api';

export interface AsNeededDosePayload {
  treatment_id: number;
  quantity: string;
  occurred_at: string;
  client_request_id: string;
}

export async function registerAsNeededDose(payload: AsNeededDosePayload): Promise<Dose> {
  const response = await api.post<Dose>('/doses/as-needed', payload);
  return response.data;
}
import type { DayDoses, Dose, DoseHistory, DoseHistoryQuery, DosePostponeRequest, DoseSkip } from '../types/dose';

/** Tomas de un día ("AAAA-MM-DD") en orden cronológico (HU08). */
export async function getDayDoses(date: string): Promise<DayDoses> {
  const response = await api.get<DayDoses>('/doses', { params: { date } });
  return response.data;
}

/** A page of doses scheduled within the selected account-calendar period (HU15). */
export async function getDoseHistory(query: DoseHistoryQuery): Promise<DoseHistory> {
  const response = await api.get<DoseHistory>('/doses/history', { params: query });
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

/**
 * Pospone una toma y fija cuándo volver a recordarla (HU13). La toma queda «Pospuesta»
 * y no se registra como realizada. Se puede repetir para mover el recordatorio.
 */
export async function postponeDose(doseId: number, request: DosePostponeRequest): Promise<Dose> {
  const response = await api.post<Dose>(`/doses/${doseId}/postpone`, request);
  return response.data;
}
