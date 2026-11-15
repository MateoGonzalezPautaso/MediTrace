import type { SummaryContent } from './summary';

export interface SummaryShareLink {
  id: string;
  created_at: string;
  expires_at: string;
  url: string;
  email_available: boolean;
}

export interface SharedSummary extends SummaryContent {
  version: number;
  generated_at: string;
  expires_at: string;
  accessed_at: string;
}

/** One successful read of a shared link (HU29). */
export interface SummaryShareAccess {
  accessed_at: string;
  /** What the reader typed when opening the link; null for reads before HU29. */
  viewer_name: string | null;
}

/** A link of one version with its accesses, newest first (HU29). Never includes the URL. */
export interface SummaryShareLinkAccesses {
  id: string;
  created_at: string;
  expires_at: string;
  status: 'active' | 'expired';
  status_label: string;
  access_count: number;
  accesses: SummaryShareAccess[];
}
