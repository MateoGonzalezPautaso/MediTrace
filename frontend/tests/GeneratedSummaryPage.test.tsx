import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import type * as AuthServiceModule from '../src/services/authService';
import type { GeneratedSummary, SummaryTreatment } from '../src/types/summary';

const refreshSession = vi.hoisted(() => vi.fn());
const service = vi.hoisted(() => ({
  previewSummary: vi.fn(), generateSummary: vi.fn(), listSummaries: vi.fn(), getSummary: vi.fn(),
}));

vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(), refreshSession,
}));
vi.mock('../src/services/summaryService', () => service);
vi.mock('../src/services/summaryShareService', () => ({
  createSummaryShare: vi.fn(), emailSummaryShare: vi.fn(), openSharedSummary: vi.fn(),
  listSummaryShares: vi.fn().mockResolvedValue([]),
}));

const SUMMARY_ID = '33333333-3333-4333-8333-333333333333';

const SESSION = {
  user: { id: 'synthetic-user', full_name: 'Persona Sintética', email: 'persona@example.invalid',
    is_active: true, created_at: '2026-10-07T00:00:00Z' },
  token: { access_token: 'synthetic-token', token_type: 'bearer', expires_in: 900 },
};

function treatment(name: string): SummaryTreatment {
  return {
    medication_name: name, presentation: 'Comprimidos', quantity: '1.000', schedule_type: 'fixed',
    frequency_hours: 12, times: ['08:00', '20:00'], start_date: '2026-10-01', end_date: null, is_continuous: true,
  };
}

function generated(overrides: Partial<GeneratedSummary> = {}): GeneratedSummary {
  return {
    id: SUMMARY_ID,
    version: 4,
    format_version: 1,
    generated_at: '2026-11-10T17:32:00Z',
    today: '2026-11-10',
    timezone: 'America/Argentina/Buenos_Aires',
    selection: {
      categories: {
        personal_data: true, current_medications: false, active_treatments: true, recent_treatments: false, dose_history: true,
      },
      excluded_medication_ids: [],
    },
    personal_data: { full_name: 'Persona Sintética' },
    current_medications: null,
    active_treatments: [treatment('Enalapril Demo')],
    recent_treatments: null,
    dose_history: {
      start_date: '2026-10-11',
      end_date: '2026-11-09',
      generation_limited_by_consent: false,
      medications: [{ medication_name: 'Enalapril Demo', presentation: 'Comprimidos', taken: 20, skipped: 1, postponed: 0, not_registered: 3 }],
    },
    truncated_sections: [],
    ...overrides,
  };
}

function httpError(status: number, body: unknown): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: body, status, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

function renderAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

beforeEach(() => {
  refreshSession.mockReset().mockResolvedValue(SESSION);
  service.previewSummary.mockReset();
  service.generateSummary.mockReset();
  service.listSummaries.mockReset();
  service.getSummary.mockReset().mockResolvedValue(generated());
});

describe('Resumen generado', () => {
  it('shows the immutable version with its sections and metadata', async () => {
    const { container } = renderAt(`/resumenes/${SUMMARY_ID}`);

    await screen.findByText('Persona Sintética');
    expect(await screen.findByRole('heading', { level: 1, name: 'Resumen generado' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Resumen generado | MediTrace'));
    expect(screen.getByText('Versión 4')).toBeInTheDocument();
    const includes = screen.getByRole('list', { name: 'Incluye' });
    expect(within(includes).getAllByRole('listitem').map((item) => item.textContent))
      .toEqual(['Tu nombre', 'Tratamientos activos', 'Registro de tomas']);
    expect(screen.getByRole('button', { name: 'Crear enlace para compartir' })).toBeInTheDocument();
    expect(screen.getByText(/Esta es una copia del resumen tal como estaba en ese momento/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a resúmenes' })).toHaveAttribute('href', '/resumenes');
    expect(screen.getByRole('link', { name: 'Compartir resumen' })).toHaveAttribute('aria-current', 'page');

    const content = screen.getByRole('region', { name: 'Contenido de la versión 4' });
    expect(within(content).getByRole('heading', { name: 'Tu nombre' })).toBeInTheDocument();
    expect(within(content).getByText('Persona Sintética')).toBeInTheDocument();
    expect(within(content).getByRole('heading', { name: 'Tratamientos activos' })).toBeInTheDocument();
    expect(within(content).getByText('20 realizadas · 1 omitida · 0 pospuestas · 3 sin registrar')).toBeInTheDocument();
    expect(service.getSummary).toHaveBeenCalledWith(SUMMARY_ID);
    expect((await axe(container)).violations).toEqual([]);
  });

  it('explains when the version does not exist', async () => {
    service.getSummary.mockRejectedValueOnce(httpError(404, { detail: 'No encontrado.' }));
    renderAt(`/resumenes/${SUMMARY_ID}`);

    expect(await screen.findByText('No encontramos ese resumen.')).toBeInTheDocument();
    expect(screen.getByText(/Puede que no exista o que sea de otra cuenta/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a resúmenes' })).toBeInTheDocument();
  });

  it('does not ask for an invalid id', async () => {
    renderAt('/resumenes/no-es-un-uuid');

    expect(await screen.findByText('No encontramos ese resumen.')).toBeInTheDocument();
    expect(service.getSummary).not.toHaveBeenCalled();
  });

  it('explains a failure and tries again', async () => {
    const user = userEvent.setup();
    service.getSummary.mockRejectedValueOnce(httpError(500, { detail: 'Error interno del servidor.' }));
    renderAt(`/resumenes/${SUMMARY_ID}`);

    expect(await screen.findByText('No pudimos cargar el resumen')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await within(screen.getByRole('main')).findByText('Persona Sintética')).toBeInTheDocument();
    expect(service.getSummary).toHaveBeenCalledTimes(2);
  });
});
