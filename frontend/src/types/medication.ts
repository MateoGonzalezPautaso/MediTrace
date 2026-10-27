import type { CatalogSnapshot } from './catalog';

export interface Medication {
  id: number;
  name: string;
  presentation: string;
  created_at: string;
  catalog_medication_id?: number | null;
  catalog_snapshot?: CatalogSnapshot | null;
}

export interface MedicationPayload {
  name: string;
  presentation: string;
}
