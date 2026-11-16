import { useCallback, useEffect, useState } from 'react';

import { getAccountActivity } from '../services/activityService';
import { extractErrorMessage } from '../services/errors';
import type { AccountActivityEvent } from '../types/activity';

export const ACTIVITY_PAGE_SIZE = 10;

interface ActivityRequest {
  offset: number;
  revision: number;
}

interface ActivityResult {
  revision: number;
  events: AccountActivityEvent[] | null;
  hasMore: boolean;
  nextOffset: number;
  error: string | null;
}

/**
 * The activity of the own account, read in pages that extend one list.
 *
 * The endpoint returns a plain list without a total, so each page asks for one
 * event more than it shows: if it arrives, there is another page.
 */
export function useAccountActivity() {
  const [request, setRequest] = useState<ActivityRequest>({ offset: 0, revision: 0 });
  const [result, setResult] = useState<ActivityResult>({
    revision: -1, events: null, hasMore: false, nextOffset: 0, error: null,
  });

  useEffect(() => {
    const { offset, revision } = request;
    let cancelled = false;

    getAccountActivity({ limit: ACTIVITY_PAGE_SIZE + 1, offset })
      .then((page) => {
        if (cancelled) return;
        setResult((current) => {
          // New events push the older ones forward between requests, so a page
          // can repeat events already shown: keep one entry per id.
          const events = new Map((offset > 0 ? current.events ?? [] : []).map((event) => [event.id, event]));
          for (const event of page.slice(0, ACTIVITY_PAGE_SIZE)) events.set(event.id, event);
          return {
            revision,
            events: [...events.values()],
            hasMore: page.length > ACTIVITY_PAGE_SIZE,
            nextOffset: offset + ACTIVITY_PAGE_SIZE,
            error: null,
          };
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setResult((current) => ({
          ...current,
          revision,
          events: offset > 0 ? current.events : null,
          error: extractErrorMessage(error),
        }));
      });

    return () => { cancelled = true; };
  }, [request]);

  const settled = result.revision === request.revision;
  const isFirstPage = request.offset === 0;
  const error = settled ? result.error : null;

  const reload = useCallback(() => {
    setRequest((previous) => ({ offset: 0, revision: previous.revision + 1 }));
  }, []);

  const loadMore = useCallback(() => {
    if (!settled || error !== null || !result.hasMore) return;
    setRequest((previous) => ({ offset: result.nextOffset, revision: previous.revision + 1 }));
  }, [settled, error, result.hasMore, result.nextOffset]);

  const retryLoadMore = useCallback(() => {
    if (!settled || error === null || isFirstPage) return;
    setRequest((previous) => ({ ...previous, revision: previous.revision + 1 }));
  }, [settled, error, isFirstPage]);

  return {
    events: isFirstPage && !settled ? null : result.events,
    isLoading: !settled && isFirstPage,
    isLoadingMore: !settled && !isFirstPage,
    loadError: isFirstPage ? error : null,
    loadMoreError: isFirstPage ? null : error,
    hasMore: settled && error === null && result.hasMore,
    reload, loadMore, retryLoadMore,
  };
}
