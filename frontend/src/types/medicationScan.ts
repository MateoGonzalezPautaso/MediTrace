export type ScanMissingField = 'name' | 'presentation';

/** Editable suggestion for the form. Nothing is saved until the person confirms. */
export interface ScanProposal {
  name: string | null;
  presentation: string | null;
}

export interface ScanCandidate {
  catalog_medication_id: number;
  name: string;
  presentation: string;
  laboratory: string;
  matched_by_barcode: boolean;
}

export interface MedicationScan {
  proposal: ScanProposal;
  /** Strengths read from the box ("500 mg"). Informational only. */
  strengths: string[];
  candidates: ScanCandidate[];
  missing_fields: ScanMissingField[];
}