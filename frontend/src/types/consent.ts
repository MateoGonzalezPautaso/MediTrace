export interface DataCategory {
  category: string;
  purpose: string;
  required: boolean;
}

export interface PrivacyNotice {
  policy_version: string;
  effective_from: string;
  summary: string;
  data_categories: DataCategory[];
  /** What a revocation implies, shown before the person confirms it (HU03). */
  revocation_consequences: string[];
  /** What the person can still do after revoking. */
  revocation_options: ConsentOption[];
}

export interface ConsentState {
  granted: boolean;
  policy_version: string | null;
  granted_at: string | null;
  revoked_at: string | null;
  revoked_reason: string | null;
  is_current_version: boolean;
  user_id: string;
}

export interface ConsentRecord {
  id: string;
  event: string;
  policy_version: string;
  reason: string | null;
  revoked_record_id: string | null;
  created_at: string;
}

export interface ConsentHistory {
  user_id: string;
  current_version: string;
  records: ConsentRecord[];
}

export interface ConsentOption {
  code: string;
  label: string;
  description: string;
  available: boolean;
}

export interface ConsentRevocation {
  message: string;
  revoked_at: string;
  policy_version: string;
  consequences: string[];
  available_options: ConsentOption[];
}

export interface ConsentGrantPayload {
  granted: boolean;
  policy_version: string;
}

export interface ConsentRevocationPayload {
  reason?: string;
}
