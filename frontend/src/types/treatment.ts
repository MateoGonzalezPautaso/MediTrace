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
