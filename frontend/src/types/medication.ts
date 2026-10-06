export interface Medication {
  id: number;
  name: string;
  presentation: string;
  created_at: string;
}

export interface MedicationPayload {
  name: string;
  presentation: string;
}