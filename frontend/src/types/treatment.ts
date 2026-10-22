import type { Medication } from './medication';

export type TreatmentStatus = 'active' | 'finished';

export interface TreatmentDetail {
  id: number;
  medication: Medication;
  quantity: string;
  schedule_type?: 'fixed' | 'as_needed';
  frequency_hours: number | null;
  start_date: string;
  end_date: string | null;
  is_continuous: boolean;
  is_active: boolean;
  status: TreatmentStatus;
  status_label: string;
  created_at: string;
}

export interface TreatmentPayload {
  medication_id: number;
  quantity: string;
  schedule_type?: 'fixed' | 'as_needed';
  frequency_hours: number | null;
  start_date: string;
  end_date: string | null;
  is_continuous: boolean;
}

/**
 * `PATCH /treatments/{id}` changes only the fields it receives. `times` is sent
 * together with the rest when the treatment already has a schedule, so the new
 * frequency and the new times are validated as a whole in one step.
 */
export interface TreatmentUpdatePayload extends TreatmentPayload {
  times?: string[];
}
