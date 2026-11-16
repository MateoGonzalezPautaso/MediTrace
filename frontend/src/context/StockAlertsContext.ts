import { createContext } from 'react';

import type { StockAlert } from '../types/stockAlert';

export interface StockAlertsState {
  alerts: StockAlert[];
  loadError: string | null;
  /** True until the first answer (alerts or error) arrives. */
  isLoading: boolean;
  /** Asks the API again, e.g. after changing a stock or registering a dose. */
  reload: () => void;
}

/**
 * Open low-stock alerts (HU20) shared by every private route, so the navigation
 * badge, the agenda and the stock page always show the same answer. Outside the
 * provider (isolated screens in tests) `useStockAlerts` fetches on its own.
 */
export const StockAlertsContext = createContext<StockAlertsState | null>(null);
