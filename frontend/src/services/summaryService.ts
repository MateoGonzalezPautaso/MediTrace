import { api } from './api';
import type { SummaryPreview, SummarySelection } from '../types/summary';

// The Authorization header is added by the interceptor in api.ts.

/** HU25: what a summary with this selection would include. It only reads: nothing is generated or shared. */
export async function previewSummary(selection: SummarySelection): Promise<SummaryPreview> {
  const response = await api.post<SummaryPreview>('/summaries/preview', selection);
  return response.data;
}
