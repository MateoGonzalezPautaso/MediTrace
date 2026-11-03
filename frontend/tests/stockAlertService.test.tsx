import type { AxiosAdapter } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from '../src/services/api';
import { listStockAlerts } from '../src/services/stockAlertService';

const originalAdapter = api.defaults.adapter;

afterEach(() => {
  api.defaults.adapter = originalAdapter;
});

describe('listStockAlerts', () => {
  it('reads the open alerts with the shared HTTP client', async () => {
    const payload = [{
      id: 1, medication_id: 2, medication_name: 'Sintetizol', presentation: 'Comprimidos 500 mg',
      remaining_doses: 3, threshold_doses: 5, created_at: '2026-11-03T12:00:00Z',
    }];
    const adapter = vi.fn<AxiosAdapter>(async (config) => ({
      config, data: payload, status: 200, statusText: 'OK', headers: {},
    }));
    api.defaults.adapter = adapter;

    const alerts = await listStockAlerts();

    expect(adapter).toHaveBeenCalledOnce();
    const [request] = adapter.mock.calls[0];
    expect(request.method).toBe('get');
    expect(request.url).toBe('/stock-alerts');
    expect(request.withCredentials).toBe(true);
    expect(alerts).toEqual(payload);
  });
});