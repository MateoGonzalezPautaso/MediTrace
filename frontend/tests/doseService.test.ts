import { AxiosError } from 'axios';
import type { AxiosAdapter } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from '../src/services/api';
import { getDoseHistory } from '../src/services/doseService';
import { historyPage } from './fixtures/doseHistory';

const PERIOD = { start_date: '2026-10-15', end_date: '2026-10-21' };
const originalAdapter = api.defaults.adapter;

afterEach(() => {
  api.defaults.adapter = originalAdapter;
});

describe('getDoseHistory', () => {
  it('uses the shared HTTP client and preserves calendar dates and history metadata', async () => {
    const payload = historyPage(PERIOD, {
      offset: 50,
      has_more: true,
      generation_limited_by_consent: true,
    });
    const adapter = vi.fn<AxiosAdapter>(async (config) => ({
      config,
      data: payload,
      status: 200,
      statusText: 'OK',
      headers: {},
    }));
    api.defaults.adapter = adapter;

    const history = await getDoseHistory({ ...PERIOD, limit: 50, offset: 50 });

    expect(adapter).toHaveBeenCalledOnce();
    const [request] = adapter.mock.calls[0];
    expect(request.method).toBe('get');
    expect(request.url).toBe('/doses/history');
    expect(request.params).toEqual({ ...PERIOD, limit: 50, offset: 50 });
    expect(request.withCredentials).toBe(true);
    expect(history).toEqual(payload);
  });

  it('keeps structured query errors available to the shared error helpers', async () => {
    const detail = [{
      type: 'value_error',
      loc: ['query', 'end_date'],
      msg: 'La fecha de finalización no puede ser anterior a la fecha de inicio.',
    }];
    api.defaults.adapter = async (config) => {
      throw new AxiosError('Synthetic validation failure', 'ERR_BAD_REQUEST', config, undefined, {
        config,
        data: { detail },
        status: 422,
        statusText: 'Unprocessable Content',
        headers: {},
      });
    };

    await expect(getDoseHistory(PERIOD)).rejects.toMatchObject({
      response: { status: 422, data: { detail } },
    });
  });
});
