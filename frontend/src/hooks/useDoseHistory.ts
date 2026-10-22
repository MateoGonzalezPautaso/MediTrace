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
  periodRevision: number;
}

interface HistoryResult {
  revision: number;
  periodRevision: number;
  history: DoseHistory | null;
  error: string | null;
  validationIssues: ApiValidationIssue[];
}

/** A confirmed period owns one growing timeline; later pages extend its groups. */
export function useDoseHistory(initialPeriod: DoseHistoryPeriod | null) {
  const [selection, setSelection] = useState<HistorySelection>(() => ({
    period: initialPeriod === null ? null : { ...initialPeriod },
    offset: 0,
    revision: 0,
    periodRevision: 0,
  }));
  const [result, setResult] = useState<HistoryResult | null>(null);
  const { period, offset, revision, periodRevision } = selection;
  const startDate = period?.start_date;
  const endDate = period?.end_date;

  useEffect(() => {
    if (startDate === undefined || endDate === undefined) return;
    let cancelled = false;

    getDoseHistory({ start_date: startDate, end_date: endDate, limit: PAGE_SIZE, offset })
      .then((page) => {
        if (cancelled) return;
        setResult((current) => {
          if (cancelled) return current;
          const previous = current?.periodRevision === periodRevision ? current.history : null;
          // Adjacent pages can overlap if records change between requests. Keep
          // one card per id and update any repeated dose with the latest read.
          const doses = new Map((offset > 0 ? previous?.doses ?? [] : []).map((dose) => [dose.id, dose]));
          for (const dose of page.doses) doses.set(dose.id, dose);
          return {
            revision, periodRevision,
            history: { ...page, doses: [...doses.values()] },
            error: null, validationIssues: [],
          };
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setResult((current) => cancelled ? current : {
          revision, periodRevision,
          history: offset > 0 && current?.periodRevision === periodRevision ? current.history : null,
          error: extractErrorMessage(error),
          validationIssues: extractValidationIssues(error),
        });
      });

    return () => { cancelled = true; };
  }, [startDate, endDate, offset, revision, periodRevision]);

  const current = result?.periodRevision === periodRevision ? result : null;
  const settled = current?.revision === revision;
  const history = current?.history ?? null;
  const pending = period !== null && !settled;
  const error = settled ? current?.error ?? null : null;

  const selectPeriod = useCallback((confirmed: DoseHistoryPeriod) => {
    setSelection((previous) => ({
      period: { ...confirmed }, offset: 0,
      revision: previous.revision + 1,
      periodRevision: previous.periodRevision + 1,
    }));
  }, []);

  const reload = useCallback(() => {
    setSelection((previous) => previous.period === null ? previous : {
      ...previous, offset: 0,
      revision: previous.revision + 1,
      periodRevision: previous.periodRevision + 1,
    });
  }, []);

  const loadMore = useCallback(() => {
    if (!settled || error !== null || history?.has_more !== true) return;
    setSelection((previous) => previous.revision !== revision ? previous : {
      ...previous, offset: history.offset + history.limit, revision: previous.revision + 1,
    });
  }, [history, revision, settled, error]);

  const retryLoadMore = useCallback(() => {
    if (!settled || error === null || history === null) return;
    setSelection((previous) => previous.revision !== revision ? previous : {
      ...previous, revision: previous.revision + 1,
    });
  }, [history, revision, settled, error]);

  return {
    period, history,
    isLoading: pending && history === null,
    isLoadingMore: pending && history !== null,
    loadError: history === null ? error : null,
    loadMoreError: history !== null ? error : null,
    validationIssues: settled && history === null ? current?.validationIssues ?? [] : [],
    hasMore: history?.has_more ?? false,
    selectPeriod, loadMore, retryLoadMore, reload,
  };
}
