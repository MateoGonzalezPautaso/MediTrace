export interface AccountDeletionInfo {
  policy_version: string;
  consequences: string[];
}

export interface AccountDeletionPayload {
  confirmed: boolean;
  policy_version: string;
  password: string;
}

export interface AccountDeletionResult {
  message: string;
  completed_at: string;
}

export interface DataExportPayload {
  password: string;
}

/** Respuesta de `POST /user-data/export`: un objeto con una sección por tipo de dato. */
export interface DataExportDocument {
  generated_at: string;
  [section: string]: unknown;
}

export interface DataExportFile {
  filename: string;
  blob: Blob;
}