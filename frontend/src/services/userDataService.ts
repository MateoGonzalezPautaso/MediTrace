import { api } from './api';
import type { AccountDeletionInfo, AccountDeletionPayload, AccountDeletionResult } from '../types/userData';

export async function getAccountDeletionInfo(): Promise<AccountDeletionInfo> {
  return (await api.get<AccountDeletionInfo>('/user-data/deletion-info')).data;
}

export async function requestAccountDeletion(payload: AccountDeletionPayload): Promise<AccountDeletionResult> {
  return (await api.post<AccountDeletionResult>('/user-data/deletion', payload)).data;
}
