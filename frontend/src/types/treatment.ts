import type { Medication } from './medication';

export type TreatmentStatus = 'active' | 'finished';

export interface TreatmentDetail {
  id: number;
  medication: Medication;
  quantity: string;
  frequency_hours: number;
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
  frequency_hours: number;
  start_date: string;
  end_date: string | null;
  is_continuous: boolean;
}

export interface Treatment extends TreatmentPayload {
  id: number;
  user_id: string;
  created_at: string;
}
