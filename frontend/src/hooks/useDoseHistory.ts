import { useCallback, useEffect, useState } from 'react';

import { getDoseHistory } from '../services/doseService';
import { extractErrorMessage, extractValidationIssues } from '../services/errors';
import type { ApiValidationIssue } from '../services/errors';
import type { DoseHistory, DoseHistoryPeriod } from '../types/dose';

const PAGE_SIZE = 10;

interface HistorySelection {
  period: DoseHistoryPeriod | null;
  offset: number;
  revision: number;
}

interface HistoryResult {
  revision: number;
  history: DoseHistory | null;
  error: string | null;
  validationIssues: ApiValidationIssue[];
}

/**
 * Owns the confirmed period and page; the form keeps its draft separately.
 * A null initial period defers the first request. Later confirmations go through
 * selectPeriod, so even returning to an earlier period starts at its first page.
 */
export function useDoseHistory(initialPeriod: DoseHistoryPeriod | null) {
  const [selection, setSelection] = useState<HistorySelection>(() => ({
    period: initialPeriod === null ? null : { ...initialPeriod },
    offset: 0,
    revision: 0,
  }));
  const [result, setResult] = useState<HistoryResult | null>(null);
  const { period, offset, revision } = selection;
  const startDate = period?.start_date;
  const endDate = period?.end_date;

  useEffect(() => {
    if (startDate === undefined || endDate === undefined) return;
    let cancelled = false;

    getDoseHistory({ start_date: startDate, end_date: endDate, limit: PAGE_SIZE, offset })
      .then((history) => {
        if (!cancelled) setResult({ revision, history, error: null, validationIssues: [] });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setResult({
            revision,
            history: null,
            error: extractErrorMessage(error),
            validationIssues: extractValidationIssues(error),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [startDate, endDate, offset, revision]);

  // A response belongs to one specific confirmation/page/retry, even if its
  // dates match a newer request. Hide old data immediately, before effects run.
  const settled = result?.revision === revision ? result : null;
  const history = settled?.history ?? null;

  const selectPeriod = useCallback((confirmed: DoseHistoryPeriod) => {
    setSelection((current) => ({
      period: { ...confirmed },
      offset: 0,
      revision: current.revision + 1,
    }));
  }, []);

  const reload = useCallback(() => {
    setSelection((current) => current.period === null ? current : {
      ...current,
      revision: current.revision + 1,
    });
  }, []);

  const nextPage = useCallback(() => {
    if (history?.has_more !== true) return;
    setSelection((current) => current.revision !== revision ? current : {
      ...current,
      offset: current.offset + PAGE_SIZE,
      revision: current.revision + 1,
    });
  }, [history, revision]);

  const previousPage = useCallback(() => {
    if (offset === 0) return;
    setSelection((current) => current.revision !== revision ? current : {
      ...current,
      offset: Math.max(0, current.offset - PAGE_SIZE),
      revision: current.revision + 1,
    });
  }, [offset, revision]);

  return {
    period,
    offset,
    limit: PAGE_SIZE,
    page: offset / PAGE_SIZE + 1,
    history,
    isLoading: period !== null && settled === null,
    loadError: settled?.error ?? null,
    validationIssues: settled?.validationIssues ?? [],
    hasPreviousPage: offset > 0,
    hasNextPage: history?.has_more ?? false,
    selectPeriod,
    nextPage,
    previousPage,
    reload,
  };
}
