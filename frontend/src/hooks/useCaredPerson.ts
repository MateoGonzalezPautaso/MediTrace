import { useCallback, useEffect, useState } from 'react';

import * as caregiverService from '../services/caregiverService';
import { extractErrorMessage, getErrorStatus } from '../services/errors';
import type { CaredPersonOverview } from '../types/caregiver';
import { useRefreshOnFocus } from './useRefreshOnFocus';

export interface UseCaredPersonResult {
  person: CaredPersonOverview | null;
  isLoading: boolean;
  /** No such link, not accepted, or not the account's: the API answers 404 to all of them. */
  notFound: boolean;
  loadError: string | null;
  reload: () => void;
}

/**
 * What a person the account cares for shares with it (HU22). The server checks the
 * permissions on every request, so reloading shows the categories as they are now.
 */
export function useCaredPerson(id: number | null): UseCaredPersonResult {
  const [person, setPerson] = useState<CaredPersonOverview | null>(null);
  const [isLoading, setIsLoading] = useState(id !== null);
  const [notFound, setNotFound] = useState(id === null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (id === null) return;
    let cancelled = false;
    caregiverService
      .getCaredPerson(id)
      .then((overview) => {
        if (!cancelled) setPerson(overview);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // What was shown before may not be shared any more.
        setPerson(null);
        if (getErrorStatus(error) === 404) setNotFound(true);
        else setLoadError(extractErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  const reload = useCallback(() => {
    setPerson(null);
    setIsLoading(true);
    setLoadError(null);
    setNotFound(false);
    setReloadKey((current) => current + 1);
  }, []);

  useRefreshOnFocus(reload);

  return { person, isLoading, notFound, loadError, reload };
}
