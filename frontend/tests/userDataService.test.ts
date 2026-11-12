import {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
} from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from '../src/services/api';
import { requestDataExport } from '../src/services/userDataService';

const originalAdapter = api.defaults.adapter;

afterEach(() => {
  api.defaults.adapter = originalAdapter;
  vi.useRealTimers();
});

describe('requestDataExport', () => {
  it('envía la contraseña y devuelve el PDF con el nombre esperado', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 10, 12, 0, 0));

    const blob = new Blob(['contenido del PDF'], {
      type: 'application/pdf',
    });

    const adapter = vi.fn<AxiosAdapter>(async (config) => ({
      config,
      data: blob,
      status: 200,
      statusText: 'OK',
      headers: {},
    }));

    api.defaults.adapter = adapter;

    const result = await requestDataExport({
      password: 'MiPassword123',
    });

    expect(adapter).toHaveBeenCalledOnce();

    const [request] = adapter.mock.calls[0];

    expect(request.method).toBe('post');
    expect(request.url).toBe('/user-data/export');
    expect(request.data).toBe(JSON.stringify({
      password: 'MiPassword123',
    }));
    expect(request.responseType).toBe('blob');
    expect(request.timeout).toBe(60_000);
    expect(request.withCredentials).toBe(true);

    expect(result).toEqual({
      filename: 'meditrace-datos-2026-11-10.pdf',
      blob,
    });
  });

it('convierte el cuerpo Blob de un error HTTP a JSON y vuelve a lanzar el error', async () => {
  const errorBody = {
    detail: 'La contraseña es incorrecta.',
  };

  const adapter = vi.fn<AxiosAdapter>(async (config) => {
    const response: AxiosResponse = {
      config,
      data: new Blob([JSON.stringify(errorBody)], {
        type: 'application/json',
      }),
      status: 422,
      statusText: 'Unprocessable Entity',
      headers: {},
    };

    throw new AxiosError(
      'Request failed',
      'ERR_BAD_REQUEST',
      config,
      undefined,
      response,
    );
  });

  api.defaults.adapter = adapter;

  let thrown: unknown;

  try {
    await requestDataExport({ password: 'incorrecta' });
  } catch (cause) {
    thrown = cause;
  }

  expect(thrown).toBeInstanceOf(AxiosError);
  expect((thrown as AxiosError).response?.data).toEqual(errorBody);
});

  it('establece el cuerpo del error como undefined si el Blob no contiene JSON válido', async () => {
    const adapter = vi.fn<AxiosAdapter>(async (config) => {
        const response: AxiosResponse = {
        config,
        data: new Blob(['esto no es JSON'], {
            type: 'application/json',
        }),
        status: 500,
        statusText: 'Internal Server Error',
        headers: {},
        };

        throw new AxiosError(
        'Request failed',
        'ERR_BAD_RESPONSE',
        config,
        undefined,
        response,
        );
    });

    api.defaults.adapter = adapter;

    let thrown: unknown;

    try {
        await requestDataExport({ password: 'MiPassword123' });
    } catch (cause) {
        thrown = cause;
    }

    expect(thrown).toBeInstanceOf(AxiosError);
    expect((thrown as AxiosError).response?.data).toBeUndefined();
    });

  it('vuelve a lanzar errores que no son de Axios sin modificarlos', async () => {
    const error = new Error('Error inesperado');

    const adapter = vi.fn<AxiosAdapter>(async () => {
      throw error;
    });

    api.defaults.adapter = adapter;

    await expect(
      requestDataExport({ password: 'MiPassword123' }),
    ).rejects.toBe(error);
  });
});