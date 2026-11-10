import axios from 'axios';

import { api } from './api';
import type {
  AccountDeletionInfo,
  AccountDeletionPayload,
  AccountDeletionResult,
  DataExportFile,
  DataExportPayload,
} from '../types/userData';

// Armar el PDF lee todas las tablas de la cuenta y lo compone: puede tardar más que el resto.
const EXPORT_TIMEOUT_MS: number = 60_000;

export async function getAccountDeletionInfo(): Promise<AccountDeletionInfo> {
  return (await api.get<AccountDeletionInfo>('/user-data/deletion-info')).data;
}

export async function requestAccountDeletion(payload: AccountDeletionPayload): Promise<AccountDeletionResult> {
  return (await api.post<AccountDeletionResult>('/user-data/deletion', payload)).data;
}

/**
 * Con `responseType: 'blob'` axios también deja el cuerpo de los errores como Blob, y
 * los helpers de `errors.ts` esperan un objeto. Se lee el Blob una vez y se deja el JSON
 * parseado en su lugar, así un 422 o un 429 se muestran como en cualquier otro pedido.
 */
async function parseBlobErrorBody(cause: unknown): Promise<void> {
  if (axios.isAxiosError(cause) && cause.response?.data instanceof Blob) {
    try {
      cause.response.data = JSON.parse(await cause.response.data.text());
    } catch {
      cause.response.data = undefined;
    }
  }
}

function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * Pide el PDF con los datos de la cuenta. Va por axios (y no por un enlace) porque el
 * backend identifica a la persona por el header Authorization, que un `<a href>` no
 * puede mandar. El nombre lo arma el front: CORS no expone Content-Disposition.
 */
export async function requestDataExport(payload: DataExportPayload): Promise<DataExportFile> {
  try {
    const response = await api.post<Blob>('/user-data/export', payload, {
      responseType: 'blob',
      timeout: EXPORT_TIMEOUT_MS,
    });
    return { filename: `meditrace-datos-${today()}.pdf`, blob: response.data };
  } catch (cause) {
    await parseBlobErrorBody(cause);
    throw cause;
  }
}