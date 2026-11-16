import { useCallback, useEffect, useState } from 'react';

import { getAccountActivity } from '../services/activityService';
import { extractErrorMessage } from '../services/errors';
import type { AccountActivityEvent } from '../types/activity';

/** How many of the latest activity events are searched: the endpoint has no filter by action. */
export const SCANNED_ACTIVITY_EVENTS = 200;

// Sign-ins and the changes that protect the account.
const SECURITY_ACTIONS: ReadonlySet<string> = new Set([
  'login', 'session_reuse_detected', 'password_changed', 'other_sessions_closed',
]);

interface RecentLoginsState {
  events: AccountActivityEvent[] | null;
  error: string | null;
}

/**
 * The sign-ins (completed or not), the closed reused sessions, the password changes
 * and the closings of other sessions among the latest account activity, newest first. Read only, from `GET /auth/me/activity`.
 */
export function useRecentLogins() {
  const [state, setState] = useState<RecentLoginsState>({ events: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getAccountActivity({ limit: SCANNED_ACTIVITY_EVENTS, offset: 0 })
      .then((page) => {
        if (!cancelled) setState({ events: page.filter((event) => SECURITY_ACTIONS.has(event.action)), error: null });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ events: null, error: extractErrorMessage(error) });
      });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const reload = useCallback(() => {
    setState({ events: null, error: null });
    setReloadKey((current) => current + 1);
  }, []);

  return {
    events: state.events,
    isLoading: state.events === null && state.error === null,
    loadError: state.error,
    reload,
  };
}
