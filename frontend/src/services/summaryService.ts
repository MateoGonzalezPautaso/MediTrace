import { api } from './api';
import type {
  GeneratedSummary,
  GeneratedSummaryListItem,
  SummaryPreview,
  SummarySelection,
} from '../types/summary';

// The Authorization header is added by the interceptor in api.ts.

/** HU25: what a summary with this selection would include. It only reads: nothing is generated or shared. */
export async function previewSummary(selection: SummarySelection): Promise<SummaryPreview> {
  const response = await api.post<SummaryPreview>('/summaries/preview', selection);
  return response.data;
}

/** HU26: stores an immutable version with this selection. It needs current consent. */
export async function generateSummary(selection: SummarySelection): Promise<GeneratedSummary> {
  const response = await api.post<GeneratedSummary>('/summaries', selection);
  return response.data;
}

/** HU26: the account's generated versions, newest first. Reading does not need current consent. */
export async function listSummaries(): Promise<GeneratedSummaryListItem[]> {
  const response = await api.get<GeneratedSummaryListItem[]>('/summaries');
  return response.data;
}

/** HU26: one generated version of the account. */
export async function getSummary(id: string): Promise<GeneratedSummary> {
  const response = await api.get<GeneratedSummary>(`/summaries/${encodeURIComponent(id)}`);
  return response.data;
}
