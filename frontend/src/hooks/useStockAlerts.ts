import { useCallback, useEffect, useState } from 'react';

import { extractErrorMessage } from '../services/errors';
import { listStockAlerts } from '../services/stockAlertService';
import type { StockAlert } from '../types/stockAlert';

export interface UseStockAlertsResult {
  alerts: StockAlert[];
  loadError: string | null;
  /** Asks the API again, e.g. after changing a stock or a threshold. */
  reload: () => void;
}

export function useStockAlerts(): UseStockAlertsResult {
  const [alerts, setAlerts] = useState<StockAlert[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listStockAlerts()
      .then((items) => {
        if (!cancelled) {
          setAlerts(items);
          setLoadError(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(extractErrorMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const reload = useCallback(() => setReloadKey((current) => current + 1), []);

  return { alerts, loadError, reload };
}