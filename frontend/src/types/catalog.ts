export interface CatalogImport {
  id: number;
  source_url: string;
  extracted_on: string | null;
  imported_at: string;
  row_count: number;
}

export interface CatalogMedication {
  id: number;
  source_code: string;
  name: string;
  laboratory: string;
  pharmaceutical_form: string;
  presentation: string;
  composition: string;
  composition_is_truncated: boolean;
  barcode: string | null;
  import_batch: CatalogImport;
}

export interface CatalogPage {
  items: CatalogMedication[];
  total: number;
  next_offset: number | null;
  source: CatalogImport | null;
}

export interface CatalogSnapshot {
  source_code: string;
  laboratory: string;
  pharmaceutical_form: string;
  presentation: string;
  composition: string;
  composition_is_truncated: boolean;
  barcode: string | null;
  source_url: string;
  extracted_on: string | null;
  import_batch_id: number;
}
