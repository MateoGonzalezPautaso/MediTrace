import { useCallback, useEffect, useState } from 'react';

import { extractErrorMessage } from '../services/errors';
import { listSummaries } from '../services/summaryService';
import type { GeneratedSummaryListItem } from '../types/summary';
import { useRefreshOnFocus } from './useRefreshOnFocus';

export interface UseGeneratedSummariesResult {
  summaries: GeneratedSummaryListItem[];
  isLoading: boolean;
  loadError: string | null;
  reload: () => void;
  /** Adds a version just created, without asking the server again. */
  prepend: (summary: GeneratedSummaryListItem) => void;
}

/** «Versiones generadas» (HU26): the account's immutable versions, newest first. */
export function useGeneratedSummaries(): UseGeneratedSummariesResult {
  const [summaries, setSummaries] = useState<GeneratedSummaryListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listSummaries()
      .then((items) => {
        if (cancelled) return;
        setSummaries(items);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // What was shown before is no longer guaranteed to be current.
        setSummaries([]);
        setLoadError(extractErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const reload = useCallback(() => {
    setSummaries([]);
    setLoadError(null);
    setIsLoading(true);
    setReloadKey((current) => current + 1);
  }, []);

  useRefreshOnFocus(reload);

  const prepend = useCallback((summary: GeneratedSummaryListItem) => {
    setSummaries((current) => [summary, ...current.filter((item) => item.id !== summary.id)]);
    setLoadError(null);
  }, []);

  return { summaries, isLoading, loadError, reload, prepend };
}
