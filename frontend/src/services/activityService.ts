import { api } from './api';
import type { AccountActivityEvent, AccountActivityQuery } from '../types/activity';

/** Logins and actions on the own account, newest first. Works without a current consent. */
export async function getAccountActivity(query: AccountActivityQuery): Promise<AccountActivityEvent[]> {
  const response = await api.get<AccountActivityEvent[]>('/auth/me/activity', { params: query });
  return response.data;
}
