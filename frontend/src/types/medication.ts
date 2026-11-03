import type { CatalogSnapshot } from './catalog';

export interface Medication {
  id: number;
  name: string;
  presentation: string;
  /** Decimal as a string ("20.500"); null means the person has not informed it. */
  stock_quantity: string | null;
  /** UTC instant of the last manual stock change; null when stock is uninformed. */
  stock_updated_at: string | null;
  created_at: string;
  catalog_medication_id?: number | null;
  catalog_snapshot?: CatalogSnapshot | null;
}

export interface MedicationPayload {
  name: string;
  presentation: string;
  /**
   * Units available (HU18). Omit it to leave the stock unchanged; null clears it
   * back to "not informed" on an edition.
   */
  stock_quantity?: string | null;
}
