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
