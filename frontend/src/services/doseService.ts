import { api } from './api';
import type { DayDoses } from '../types/dose';

/** Tomas de un día ("AAAA-MM-DD") en orden cronológico (HU08). */
export async function getDayDoses(date: string): Promise<DayDoses> {
  const response = await api.get<DayDoses>('/doses', { params: { date } });
  return response.data;
}
