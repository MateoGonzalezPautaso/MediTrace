import { useCallback, useEffect, useState } from 'react';

import { getAccountActivity } from '../services/activityService';
import { extractErrorMessage } from '../services/errors';
import type { AccountActivityEvent } from '../types/activity';

/** How many of the latest activity events are searched: the endpoint has no filter by action. */
export const SCANNED_ACTIVITY_EVENTS = 200;

const SIGN_IN_ACTIONS: ReadonlySet<string> = new Set(['login', 'session_reuse_detected']);

interface RecentLoginsState {
  events: AccountActivityEvent[] | null;
  error: string | null;
}

/**
 * The sign-ins (completed or not) and the closed reused sessions among the latest
 * account activity, newest first. Read only, from `GET /auth/me/activity`.
 */
export function useRecentLogins() {
  const [state, setState] = useState<RecentLoginsState>({ events: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getAccountActivity({ limit: SCANNED_ACTIVITY_EVENTS, offset: 0 })
      .then((page) => {
        if (!cancelled) setState({ events: page.filter((event) => SIGN_IN_ACTIONS.has(event.action)), error: null });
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
