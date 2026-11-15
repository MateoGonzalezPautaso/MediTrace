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
