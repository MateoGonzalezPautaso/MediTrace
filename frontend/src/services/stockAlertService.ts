import { api } from './api';
import type { StockAlert } from '../types/stockAlert';

// Assumed route: confirm it against endpoints/stock_alerts.py in the API.
const STOCK_ALERTS_PATH = '/stock-alerts';

export async function listStockAlerts(): Promise<StockAlert[]> {
  const response = await api.get<StockAlert[]>(STOCK_ALERTS_PATH);
  return response.data;
}