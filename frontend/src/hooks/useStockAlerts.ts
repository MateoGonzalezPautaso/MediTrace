import { useCallback, useContext, useEffect, useState } from 'react';

import { StockAlertsContext } from '../context/StockAlertsContext';
import type { StockAlertsState } from '../context/StockAlertsContext';
import { extractErrorMessage } from '../services/errors';
import { listStockAlerts } from '../services/stockAlertService';

export type UseStockAlertsResult = StockAlertsState;

/** Reads `GET /stock-alerts`; with `enabled` false it neither fetches nor reloads. */
export function useStockAlertsState(enabled = true): UseStockAlertsResult {
  const [alerts, setAlerts] = useState<StockAlertsState['alerts']>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(enabled);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    // A reload keeps the previous answer on screen until the new one arrives.
    listStockAlerts()
      .then((items) => {
        if (!cancelled) {
          setAlerts(items);
          setLoadError(null);
        }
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
  }, [enabled, reloadKey]);

  const reload = useCallback(() => setReloadKey((current) => current + 1), []);

  return { alerts, loadError, isLoading, reload };
}

/** The shared alerts of the private area, or this component's own request outside it. */
export function useStockAlerts(): UseStockAlertsResult {
  const shared = useContext(StockAlertsContext);
  const own = useStockAlertsState(shared === null);
  return shared ?? own;
}
