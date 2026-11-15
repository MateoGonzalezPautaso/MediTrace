import { useCallback, useEffect, useState } from 'react';

import { extractErrorMessage } from '../services/errors';
import { listSummaryShares, revokeSummaryShare } from '../services/summaryShareService';
import type { SummaryShareLinkAccesses } from '../types/summaryShare';

export interface UseSummaryShareAccessesResult {
  links: SummaryShareLinkAccesses[] | null;
  isLoading: boolean;
  loadError: string | null;
  reload: () => void;
  /** HU28: rejects with the API error, so the link can show it. */
  revoke: (linkId: string) => Promise<void>;
}

// The label the API gives a revoked link, so the list is right without reloading it.
const REVOKED_LABEL = 'Revocado';

/** The links of one generated version and their accesses (HU29), and revoking one (HU28). */
export function useSummaryShareAccesses(summaryId: string): UseSummaryShareAccessesResult {
  const [links, setLinks] = useState<SummaryShareLinkAccesses[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listSummaryShares(summaryId)
      .then((value) => {
        if (!cancelled) setLinks(value);
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(extractErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [summaryId, reloadKey]);

  // Keeps the current list on screen while refreshing, so the page does not jump.
  const reload = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((current) => current + 1);
  }, []);

  const revoke = useCallback(async (linkId: string) => {
    const { revoked_at } = await revokeSummaryShare(linkId);
    setLinks((current) => current?.map((link) => (
      link.id === linkId ? { ...link, status: 'revoked', status_label: REVOKED_LABEL, revoked_at } : link
    )) ?? null);
  }, []);

  return { links, isLoading, loadError, reload, revoke };
}
