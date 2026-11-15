import axios from 'axios';

import type { SharedSummary, SummaryShareLink } from '../types/summaryShare';
import { api, API_BASE_URL, REQUEST_TIMEOUT_MS } from './api';

// A public capability read must not wait for login or use auth retry interceptors.
const publicApi = axios.create({ baseURL: API_BASE_URL, timeout: REQUEST_TIMEOUT_MS, withCredentials: false });

export async function createSummaryShare(id: string, hours: number): Promise<SummaryShareLink> {
  return (await api.post<SummaryShareLink>(`/summaries/${encodeURIComponent(id)}/share-links`, { expires_in_hours: hours })).data;
}

export async function emailSummaryShare(link: SummaryShareLink, recipient: string): Promise<void> {
  const token = new URL(link.url).hash.slice(1);
  await api.post(`/summary-share-links/${encodeURIComponent(link.id)}/email`, { token, recipient });
}

export async function openSharedSummary(token: string, viewerName: string): Promise<SharedSummary> {
  return (await publicApi.post<SharedSummary>('/shared-summaries/open', { token, viewer_name: viewerName })).data;
}
