import type { Medication } from './medication';

/** Lo que la persona registró de una toma. El sistema nunca la pasa sola a «omitida». */
export type DoseStatus = 'not_registered' | 'taken' | 'postponed' | 'skipped';

export interface Dose {
  id: number;
  treatment_id: number;
  /** Instante de la toma en UTC. */
  scheduled_at: string;
  /** Horario de la toma en la zona de la cuenta, "HH:MM". */
  local_time: string;
  status: DoseStatus;
  status_label: string;
  /** Cuándo la persona registró lo que pasó, en UTC. `null` mientras está «No registrada». */
  registered_at: string | null;
  medication: Medication & { deleted_at?: string | null };
  quantity: string;
  remind_at: string | null;

}

export interface DayDoses {
  date: string;
  /** Hoy en la zona de la cuenta: las tomas de un día posterior todavía no se registran. */
  today: string;
  timezone: string;
  /** Último día para el que se generan tomas por adelantado. */
  available_until: string;
  doses: Dose[];
}

// al final del archivo
/** Cuándo volver a recordar una toma: en N minutos o en un instante exacto, nunca los dos. */
export type DosePostponeRequest = { minutes: number } | { remind_at: string };

/** Límites que valida el backend (schemas/dose.py). */
export const MIN_POSTPONE_MINUTES = 1;
export const MAX_POSTPONE_MINUTES = 24 * 60;