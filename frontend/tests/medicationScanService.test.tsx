import { AxiosError, AxiosHeaders } from 'axios';
import type { AxiosAdapter } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from '../src/services/api';
import { scanMedicationPhoto } from '../src/services/medicationService';
import type { MedicationScan } from '../src/types/medicationScan';

const originalAdapter = api.defaults.adapter;

const SCAN: MedicationScan = {
  proposal: { name: 'Producto Inventado Alfa', presentation: 'COMPRIMIDO · 100 MG' },
  strengths: ['100 mg'],
  candidates: [],
  missing_fields: [],
};

afterEach(() => {
  api.defaults.adapter = originalAdapter;
});

describe('scanMedicationPhoto', () => {
  it('sends the photo as multipart under the field name the endpoint expects', async () => {
    const adapter = vi.fn<AxiosAdapter>(async (config) => ({
      config, data: SCAN, status: 200, statusText: 'OK', headers: {},
    }));
    api.defaults.adapter = adapter;
    const photo = new File(['bytes'], 'envase.jpg', { type: 'image/jpeg' });

    const scan = await scanMedicationPhoto(photo);

    expect(scan).toEqual(SCAN);
    const [request] = adapter.mock.calls[0];
    expect(request.method).toBe('post');
    expect(request.url).toBe('/medications/scan-photo');
    expect(request.data).toBeInstanceOf(FormData);
    const sent = (request.data as FormData).get('photo');
    expect(sent).toBeInstanceOf(File);
    expect((sent as File).name).toBe('envase.jpg');
    expect((sent as File).type).toBe('image/jpeg');
    expect(request.headers.get('Content-Type')).not.toBe('application/json');
  });

  it('gives OCR more time than the default and lets the caller cancel the request', async () => {
    const adapter = vi.fn<AxiosAdapter>(async (config) => ({
      config, data: SCAN, status: 200, statusText: 'OK', headers: {},
    }));
    api.defaults.adapter = adapter;
    const controller = new AbortController();

    await scanMedicationPhoto(new File(['x'], 'envase.jpg', { type: 'image/jpeg' }), controller.signal);

    const [request] = adapter.mock.calls[0];
    expect(request.timeout).toBe(45_000);
    expect(request.signal).toBe(controller.signal);
  });

  it('lets the API error reach the caller so the screen can explain it', async () => {
    const failure = new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
      data: { detail: 'La foto es muy pesada. Probá con una de hasta 5 MB.' },
      status: 413, statusText: '', headers: {}, config: { headers: new AxiosHeaders() },
    });
    api.defaults.adapter = vi.fn<AxiosAdapter>(async () => { throw failure; });

    await expect(
      scanMedicationPhoto(new File(['x'], 'envase.jpg', { type: 'image/jpeg' })),
    ).rejects.toBe(failure);
  });
});