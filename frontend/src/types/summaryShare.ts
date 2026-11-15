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
  /** When the owner revoked it (HU28); null if it was never revoked. */
  revoked_at: string | null;
  /** A revoked link stays revoked after its expiry passes. */
  status: 'active' | 'revoked' | 'expired';
  status_label: string;
  access_count: number;
  accesses: SummaryShareAccess[];
}

/** A link the owner revoked (HU28): it no longer opens, its accesses are kept. */
export interface SummaryShareRevoked {
  id: string;
  revoked_at: string;
}
