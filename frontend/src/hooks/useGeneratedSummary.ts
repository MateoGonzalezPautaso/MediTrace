import { useCallback, useEffect, useState } from 'react';

import { extractErrorMessage, getErrorStatus } from '../services/errors';
import { getSummary } from '../services/summaryService';
import type { GeneratedSummary } from '../types/summary';

export interface UseGeneratedSummaryResult {
  summary: GeneratedSummary | null;
  isLoading: boolean;
  /** No such version, or it belongs to another account: the API answers 404 to both. */
  notFound: boolean;
  loadError: string | null;
  reload: () => void;
}

/** One immutable generated version (HU26), read from `GET /summaries/{id}`. */
export function useGeneratedSummary(id: string | null): UseGeneratedSummaryResult {
  const [summary, setSummary] = useState<GeneratedSummary | null>(null);
  const [isLoading, setIsLoading] = useState(id !== null);
  const [notFound, setNotFound] = useState(id === null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (id === null) return;
    let cancelled = false;
    getSummary(id)
      .then((value) => {
        if (!cancelled) setSummary(value);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setSummary(null);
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
    if (id === null) return;
    setSummary(null);
    setIsLoading(true);
    setNotFound(false);
    setLoadError(null);
    setReloadKey((current) => current + 1);
  }, [id]);

  return { summary, isLoading, notFound, loadError, reload };
}
