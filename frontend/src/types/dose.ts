import type { Medication } from './medication';

/** Lo que la persona registró de una toma. El sistema nunca la pasa sola a «omitida». */
export type DoseStatus = 'not_registered' | 'taken' | 'postponed' | 'skipped';

/** Motivo opcional de una omisión (HU14), elegido por la persona. */
export type SkipReason = 'forgot' | 'not_available' | 'unwanted_effect' | 'professional_advice' | 'other';

/** Lo que se manda al registrar una omisión. `note` solo va con el motivo `other`. */
export interface DoseSkip {
  reason: SkipReason | null;
  note: string | null;
}

export interface Dose {
  id: number;
  treatment_id: number;
  /** Instante de la toma en UTC. */
  scheduled_at: string | null;
  /** Self-reported intake time for an unscheduled dose (HU17). */
  occurred_at?: string | null;
  /** Horario de la toma en la zona de la cuenta, "HH:MM". */
  local_time: string;
  status: DoseStatus;
  status_label: string;
  /** Cuándo la persona registró lo que pasó, en UTC. `null` mientras está «No registrada». */
  registered_at: string | null;
  skip_reason: SkipReason | null;
  skip_reason_label: string | null;
  /** Texto libre del motivo «Otro». */
  skip_note: string | null;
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

/** Inclusive calendar dates, interpreted in the account's time zone by the API. */
export interface DoseHistoryPeriod {
  readonly start_date: string;
  readonly end_date: string;
}

export interface DoseHistoryQuery extends DoseHistoryPeriod {
  limit?: number;
  offset?: number;
}

/** Saved states across the whole confirmed period, independent of pagination. */
export interface DoseHistorySummary {
  total: number;
  counts: Record<DoseStatus, number>;
}

/** A page with global counts, matching HistoryDosesRead in the backend. */
export interface DoseHistory extends DoseHistoryPeriod {
  today: string;
  last_selectable_date: string;
  summary: DoseHistorySummary;
  timezone: string;
  /** Generation horizon; existing records beyond it remain readable. */
  available_until: string;
  /** Reading is still allowed when consent prevents generating missing doses. */
  generation_limited_by_consent: boolean;
  doses: Dose[];
  limit: number;
  offset: number;
  has_more: boolean;
}

// al final del archivo
/** Cuándo volver a recordar una toma: en N minutos o en un instante exacto, nunca los dos. */
export type DosePostponeRequest = { minutes: number } | { remind_at: string };

/** Límites que valida el backend (schemas/dose.py). */
export const MIN_POSTPONE_MINUTES = 1;
export const MAX_POSTPONE_MINUTES = 24 * 60;
