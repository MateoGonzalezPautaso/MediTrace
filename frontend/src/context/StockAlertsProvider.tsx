import type { ReactNode } from 'react';

import { useRefreshOnFocus } from '../hooks/useRefreshOnFocus';
import { useStockAlertsState } from '../hooks/useStockAlerts';
import { StockAlertsContext } from './StockAlertsContext';

/**
 * One request for the whole private area. The scheduler can open an alert at any
 * moment (HU20), so the list is read again when the person comes back to the tab.
 */
export function StockAlertsProvider({ children }: { children: ReactNode }) {
  const value = useStockAlertsState();
  useRefreshOnFocus(value.reload);
  return <StockAlertsContext.Provider value={value}>{children}</StockAlertsContext.Provider>;
}
