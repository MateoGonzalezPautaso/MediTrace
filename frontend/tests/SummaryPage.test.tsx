import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import type * as AuthServiceModule from '../src/services/authService';
import type { GeneratedSummary, SummaryCategories, SummaryPreview, SummarySelection } from '../src/types/summary';

const refreshSession = vi.hoisted(() => vi.fn());
const service = vi.hoisted(() => ({ previewSummary: vi.fn(), generateSummary: vi.fn(), listSummaries: vi.fn(), getSummary: vi.fn() }));

const SUMMARY_ID = '11111111-1111-4111-8111-111111111111';

vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(), refreshSession,
}));
vi.mock('../src/services/summaryService', () => service);

const SESSION = {
  user: { id: 'synthetic-user', full_name: 'Persona Sintética', email: 'persona@example.invalid',
    is_active: true, created_at: '2026-10-07T00:00:00Z' },
  token: { access_token: 'synthetic-token', token_type: 'bearer', expires_in: 900 },
};

const NOTHING: SummaryCategories = {
  personal_data: false, current_medications: false, active_treatments: false, recent_treatments: false, dose_history: false,
};

const ENALAPRIL = { id: 1, name: 'Enalapril Demo', presentation: 'Comprimidos' };
const SERTRALINA = { id: 2, name: 'Sertralina Demo', presentation: 'Comprimidos' };

function treatment(name: string) {
  return {
    medication_name: name, presentation: 'Comprimidos', quantity: '1.000', schedule_type: 'fixed' as const,
    frequency_hours: 12, times: ['08:00', '20:00'], start_date: '2026-10-01', end_date: null, is_continuous: true,
  };
}

/** What the server would answer: the chosen sections, without the excluded medications. */
function previewFor(selection: SummarySelection): SummaryPreview {
  const { categories, excluded_medication_ids: excluded } = selection;
  const mentioned = categories.active_treatments || categories.dose_history ? [ENALAPRIL, SERTRALINA] : [];
  const kept = mentioned.filter(({ id }) => !excluded.includes(id));
  const preview: SummaryPreview = {
    today: '2026-11-05',
    timezone: 'America/Argentina/Buenos_Aires',
    selection,
    medications: mentioned.map((medication) => ({ ...medication, included: !excluded.includes(medication.id) })),
    personal_data: categories.personal_data ? { full_name: 'Persona Sintética' } : null,
    current_medications: categories.current_medications ? [] : null,
    active_treatments: categories.active_treatments ? kept.map(({ name }) => treatment(name)) : null,
    recent_treatments: categories.recent_treatments ? [] : null,
    dose_history: categories.dose_history
      ? {
        start_date: '2026-10-06', end_date: '2026-11-04',
        generation_limited_by_consent: false,
        medications: kept.map(({ name }) => ({ medication_name: name, presentation: 'Comprimidos', taken: 20, skipped: 1, postponed: 0, not_registered: 3 })),
      }
      : null,
    truncated_sections: [],
    is_empty: true,
  };
  preview.is_empty = preview.personal_data === null && kept.length === 0;
  return preview;
}

function generatedFor(selection: SummarySelection): GeneratedSummary {
  const preview = previewFor(selection);
  return {
    today: preview.today,
    timezone: preview.timezone,
    personal_data: preview.personal_data,
    current_medications: preview.current_medications,
    active_treatments: preview.active_treatments,
    recent_treatments: preview.recent_treatments,
    dose_history: preview.dose_history,
    truncated_sections: preview.truncated_sections,
    id: SUMMARY_ID,
    version: 1,
    format_version: 1,
    generated_at: '2026-11-10T17:32:00Z',
    selection,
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

function lastSelection(): SummarySelection {
  const calls = service.previewSummary.mock.calls;
  return calls[calls.length - 1]?.[0] as SummarySelection;
}

async function preview(): Promise<HTMLElement> {
  return screen.findByRole('region', { name: 'Vista previa' });
}

beforeEach(() => {
  refreshSession.mockReset().mockResolvedValue(SESSION);
  service.previewSummary.mockReset().mockImplementation((selection: SummarySelection) => Promise.resolve(previewFor(selection)));
  service.generateSummary.mockReset();
  service.listSummaries.mockReset().mockResolvedValue([]);
  service.getSummary.mockReset();
});

describe('Preparar un resumen', () => {
  it('is in the navigation and starts with nothing chosen and nothing asked', async () => {
    renderAt('/resumenes');

    expect(await screen.findByRole('heading', { level: 1, name: 'Preparar un resumen' })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Compartir resumen' });
    expect(link).toHaveAttribute('href', '/resumenes');
    expect(link).toHaveAttribute('aria-current', 'page');
    await waitFor(() => expect(document.title).toBe('Preparar un resumen | MediTrace'));
    const categories = screen.getByRole('group', { name: 'Categorías' });
    expect(within(categories).getAllByRole('checkbox')).toHaveLength(5);
    for (const box of within(categories).getAllByRole('checkbox')) expect(box).not.toBeChecked();
    expect(within(await preview()).getByText('Todavía no elegiste nada')).toBeInTheDocument();
    expect(screen.getByText(/Generar no modifica tus tratamientos, medicamentos ni historial/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generar resumen' })).toBeDisabled();
    expect(await screen.findByText('Todavía no generaste ningún resumen')).toBeInTheDocument();
    expect(service.previewSummary).not.toHaveBeenCalled();
  });

  it('shows exactly the chosen categories before generating anything', async () => {
    const user = userEvent.setup();
    renderAt('/resumenes');

    await user.click(await screen.findByRole('checkbox', { name: /^Tu nombre/ }));
    await user.click(screen.getByRole('checkbox', { name: /^Tratamientos activos/ }));

    const region = await preview();
    expect(await within(region).findByRole('heading', { name: 'Tratamientos activos' })).toBeInTheDocument();
    expect(within(region).getByRole('heading', { name: 'Tu nombre' })).toBeInTheDocument();
    expect(within(region).getByText('Persona Sintética')).toBeInTheDocument();
    expect(within(region).getByText('Enalapril Demo')).toBeInTheDocument();
    expect(within(region).getAllByText(/1 por toma · Cada 12 horas · 08:00, 20:00/)).toHaveLength(2);
    expect(within(region).queryByRole('heading', { name: 'Registro de tomas' })).not.toBeInTheDocument();
    expect(lastSelection()).toEqual({
      categories: { ...NOTHING, personal_data: true, active_treatments: true }, excluded_medication_ids: [],
    });
    expect(await screen.findByText('Vista previa actualizada: incluye Tu nombre y Tratamientos activos.')).toHaveAttribute('role', 'status');
  });

  it('asks once for several quick changes', async () => {
    const user = userEvent.setup();
    renderAt('/resumenes');

    await user.click(await screen.findByRole('checkbox', { name: /^Tu nombre/ }));
    await user.click(screen.getByRole('checkbox', { name: /^Medicamentos actuales/ }));
    await user.click(screen.getByRole('checkbox', { name: /^Registro de tomas/ }));

    expect(await within(await preview()).findByRole('heading', { name: 'Registro de tomas' })).toBeInTheDocument();
    expect(service.previewSummary).toHaveBeenCalledTimes(1);
  });

  it('leaves a medication out with its treatments and doses', async () => {
    const user = userEvent.setup();
    renderAt('/resumenes');

    await user.click(await screen.findByRole('checkbox', { name: /^Tratamientos activos/ }));
    await user.click(screen.getByRole('checkbox', { name: /^Registro de tomas/ }));
    const medications = await screen.findByRole('group', { name: 'Medicamentos que incluye' });
    const sertralina = within(medications).getByRole('checkbox', { name: /Sertralina Demo/ });
    expect(sertralina).toBeChecked();
    let resolvePreview!: (preview: SummaryPreview) => void;
    const pendingPreview = new Promise<SummaryPreview>((resolve) => { resolvePreview = resolve; });
    service.previewSummary.mockReturnValueOnce(pendingPreview);

    await user.click(sertralina);

    const region = await preview();
    expect(sertralina).not.toBeChecked();
    expect(sertralina).toHaveFocus();
    expect(region).toHaveAttribute('aria-busy', 'true');
    // The previous preview keeps its place, so the page does not jump, but it is marked
    // as stale, hidden from assistive technology and cannot be generated.
    const stale = region.querySelector('[data-stale="true"]');
    expect(stale).not.toBeNull();
    expect(stale).toHaveAttribute('inert');
    expect(within(stale as HTMLElement).getAllByText('Sertralina Demo').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Generar resumen' })).toBeDisabled();
    await waitFor(() => expect(lastSelection().excluded_medication_ids).toEqual([2]));
    resolvePreview(previewFor(lastSelection()));
    expect(await within(region).findAllByText('Enalapril Demo')).toHaveLength(2);
    expect(within(region).queryByText('Sertralina Demo')).not.toBeInTheDocument();
    expect(region).toHaveAttribute('aria-busy', 'false');
    expect(region.querySelector('[data-stale="true"]')).toBeNull();
    expect(within(region).getByText('20 realizadas · 1 omitida · 0 pospuestas · 3 sin registrar')).toBeInTheDocument();

    await user.click(sertralina);
    await waitFor(() => expect(lastSelection().excluded_medication_ids).toEqual([]));
    expect(await within(region).findAllByText('Sertralina Demo')).toHaveLength(2);
  });

  it('says when the selection would leave the summary empty', async () => {
    const user = userEvent.setup();
    renderAt('/resumenes');

    await user.click(await screen.findByRole('checkbox', { name: /^Tratamientos activos/ }));
    const medications = await screen.findByRole('group', { name: 'Medicamentos que incluye' });
    for (const box of within(medications).getAllByRole('checkbox')) await user.click(box);

    expect(await screen.findByText('Con lo que elegiste, el resumen no tendría información')).toBeInTheDocument();
    expect(screen.getByText('Ningún tratamiento activo para incluir.')).toBeInTheDocument();
  });

  it('labels dose counts as potentially incomplete without current consent', async () => {
    const user = userEvent.setup();
    service.previewSummary.mockImplementationOnce((selection: SummarySelection) => {
      const preview = previewFor(selection);
      if (preview.dose_history !== null) preview.dose_history.generation_limited_by_consent = true;
      return Promise.resolve(preview);
    });
    renderAt('/resumenes');

    await user.click(await screen.findByRole('checkbox', { name: /^Registro de tomas/ }));

    const region = await preview();
    expect(await within(region).findByText('Se muestran las tomas guardadas')).toBeInTheDocument();
    expect(within(region).getByText(/Los recuentos pueden estar incompletos/)).toBeInTheDocument();
  });

  it('says when a section shows only its first 100', async () => {
    const user = userEvent.setup();
    service.previewSummary.mockImplementationOnce((selection: SummarySelection) => (
      Promise.resolve({ ...previewFor(selection), truncated_sections: ['active_treatments'] })
    ));
    renderAt('/resumenes');

    await user.click(await screen.findByRole('checkbox', { name: /^Tratamientos activos/ }));

    const region = await preview();
    const section = await within(region).findByRole('region', { name: 'Tratamientos activos' });
    expect(within(section).getByText('Hay más de 100: se muestran los primeros 100.')).toBeInTheDocument();
  });

  it('explains a failure and tries again', async () => {
    const user = userEvent.setup();
    service.previewSummary.mockRejectedValueOnce(httpError(500, { detail: 'Error interno del servidor.' }));
    renderAt('/resumenes');

    await user.click(await screen.findByRole('checkbox', { name: /^Tu nombre/ }));

    expect(await screen.findByText('No pudimos armar la vista previa')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await within(await preview()).findByText('Persona Sintética')).toBeInTheDocument();
    expect(service.previewSummary).toHaveBeenCalledTimes(2);
  });

  it('shows the versions already generated, newest first', async () => {
    service.listSummaries.mockResolvedValueOnce([
      {
        id: '22222222-2222-4222-8222-222222222222', version: 2, generated_at: '2026-11-10T18:00:00Z',
        categories: ['personal_data', 'active_treatments'],
      },
      { id: SUMMARY_ID, version: 1, generated_at: '2026-11-09T12:00:00Z', categories: ['dose_history'] },
    ]);
    renderAt('/resumenes');

    const versions = await screen.findByRole('region', { name: 'Versiones generadas' });
    const items = await within(versions).findAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText('Versión 2')).toBeInTheDocument();
    expect(within(items[0]!).getByText('Tu nombre y Tratamientos activos')).toBeInTheDocument();
    expect(within(items[0]!).getByRole('link', { name: /Ver resumen/ }))
      .toHaveAttribute('href', '/resumenes/22222222-2222-4222-8222-222222222222');
    expect(within(items[1]!).getByText('Versión 1')).toBeInTheDocument();
  });

  it('generates a version with the selection and lists it without asking again', async () => {
    const user = userEvent.setup();
    service.generateSummary.mockImplementationOnce((selection: SummarySelection) => Promise.resolve(generatedFor(selection)));
    renderAt('/resumenes');

    await user.click(await screen.findByRole('checkbox', { name: /^Tu nombre/ }));
    expect(await within(await preview()).findByText('Persona Sintética')).toBeInTheDocument();
    const generate = screen.getByRole('button', { name: 'Generar resumen' });
    expect(generate).toBeEnabled();
    await user.click(generate);

    expect(await screen.findByText('Versión 1 creada')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ver y compartir la versión 1/ })).toHaveAttribute('href', `/resumenes/${SUMMARY_ID}`);
    expect(service.generateSummary).toHaveBeenCalledWith({
      categories: { ...NOTHING, personal_data: true }, excluded_medication_ids: [],
    });
    const versions = await screen.findByRole('region', { name: 'Versiones generadas' });
    expect(within(versions).getByText('Versión 1')).toBeInTheDocument();
    expect(within(versions).getByText('Nueva')).toBeInTheDocument();
    expect(within(versions).getByRole('link', { name: /Ver resumen/ })).toHaveAttribute('href', `/resumenes/${SUMMARY_ID}`);
    expect(service.listSummaries).toHaveBeenCalledTimes(1);
  });

  it('does not let an empty selection generate', async () => {
    const user = userEvent.setup();
    renderAt('/resumenes');

    await user.click(await screen.findByRole('checkbox', { name: /^Tratamientos activos/ }));
    const medications = await screen.findByRole('group', { name: 'Medicamentos que incluye' });
    for (const box of within(medications).getAllByRole('checkbox')) await user.click(box);

    expect(await screen.findByText('Con lo que elegiste, el resumen no tendría información')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generar resumen' })).toBeDisabled();
    expect(screen.getByText(/Con esta selección el resumen no tendría información/)).toBeInTheDocument();
  });

  it('explains a generation failure and offers the consent link', async () => {
    const user = userEvent.setup();
    service.generateSummary.mockRejectedValueOnce(httpError(403, {
      detail: 'Necesitás aceptar las condiciones de privacidad vigentes.', code: 'consent_required',
    }));
    renderAt('/resumenes');

    await user.click(await screen.findByRole('checkbox', { name: /^Tu nombre/ }));
    await within(await preview()).findByText('Persona Sintética');
    await user.click(screen.getByRole('button', { name: 'Generar resumen' }));

    expect(await screen.findByText('No pudimos generar el resumen')).toBeInTheDocument();
    expect(screen.getByText('Necesitás aceptar las condiciones de privacidad vigentes.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Revisar y aceptar las condiciones en Privacidad y consentimiento' }))
      .toHaveAttribute('href', '/privacidad');
  });

  it('explains when versions cannot be loaded and retries', async () => {
    const user = userEvent.setup();
    service.listSummaries.mockRejectedValueOnce(httpError(500, { detail: 'Error interno del servidor.' }));
    renderAt('/resumenes');

    expect(await screen.findByText('No pudimos cargar las versiones')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Todavía no generaste ningún resumen')).toBeInTheDocument();
    expect(service.listSummaries).toHaveBeenCalledTimes(2);
  });

  it('has no accessibility violations with a full preview', async () => {
    const user = userEvent.setup();
    const { container } = renderAt('/resumenes');

    for (const name of [/^Tu nombre/, /^Medicamentos actuales/, /^Tratamientos activos/, /^Tratamientos finalizados/, /^Registro de tomas/]) {
      await user.click(await screen.findByRole('checkbox', { name }));
    }
    await within(await preview()).findByRole('heading', { name: 'Registro de tomas' });

    expect((await axe(container)).violations).toEqual([]);
  });
});
