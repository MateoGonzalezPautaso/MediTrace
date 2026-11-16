import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import type * as AuthServiceModule from '../src/services/authService';

const refreshSession = vi.hoisted(() => vi.fn());
const listMedications = vi.hoisted(() => vi.fn());
const createTreatment = vi.hoisted(() => vi.fn());

vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(), refreshSession,
}));
vi.mock('../src/services/medicationService', () => ({ listMedications }));
vi.mock('../src/services/treatmentService', () => ({ createTreatment }));

const SESSION = {
  user: { id: 'synthetic-user', full_name: 'Synthetic User', email: 'synthetic@example.com',
    is_active: true, created_at: '2026-10-07T00:00:00Z' },
  token: { access_token: 'synthetic-token', token_type: 'bearer', expires_in: 900 },
};
const MEDICATIONS = [{ id: 7, name: 'Medicamento de prueba', presentation: 'Comprimidos', stock_quantity: null, stock_updated_at: null, created_at: '2026-10-07T00:00:00Z' }];

function consentRequiredError(): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: { detail: 'Necesitás aceptar las condiciones vigentes.', code: 'consent_required' },
    status: 403, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

function renderPage(path = '/tratamientos/nuevo') {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

beforeEach(() => {
  refreshSession.mockReset().mockResolvedValue(SESSION);
  listMedications.mockReset().mockResolvedValue(MEDICATIONS);
  createTreatment.mockReset();
});

describe('TreatmentPage', () => {
  it.each(['/tratamientos/nuevo', '/tratamientos/nuevo/', '/TRATAMIENTOS/NUEVO'])('uses the workspace shell at %s with the treatments section selected', async (path) => {
    const { container } = renderPage(path);
    await screen.findByLabelText(/^medicamento/i);
    expect(screen.getByRole('link', { name: 'Tratamientos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('img', { name: 'MediTrace' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cuenta de Synthetic User' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1');
    expect(container.querySelectorAll('main')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Saltar al contenido principal' })).toHaveAttribute('href', '#contenido-principal');
    expect(document.title).toBe('Crear tratamiento | MediTrace');
  });

  it('loads owned medications and shows the treatment returned by the API', async () => {
    const user = userEvent.setup();
    const payload = { medication_id: 7, quantity: '0.5', frequency_hours: 8,
      start_date: '2026-10-07', end_date: '2026-10-21', is_continuous: false };
    // POST /treatments answers with the detail shape (TreatmentDetailRead).
    createTreatment.mockResolvedValue({
      id: 1, medication: MEDICATIONS[0], quantity: '0.500', frequency_hours: 8,
      start_date: '2026-10-07', end_date: '2026-10-21', is_continuous: false,
      is_active: true, status: 'active', status_label: 'Activo', created_at: '2026-10-07T00:00:00Z',
    });
    const { container } = renderPage();
    await user.selectOptions(await screen.findByLabelText(/^medicamento/i), '7');
    await user.type(screen.getByLabelText(/^cantidad por toma/i), '0.5');
    await user.type(screen.getByLabelText(/^frecuencia/i), '8');
    fireEvent.change(screen.getByLabelText(/^fecha de inicio/i), { target: { value: '2026-10-07' } });
    fireEvent.change(screen.getByLabelText(/^fecha de finalización/i), { target: { value: '2026-10-21' } });
    await user.click(screen.getByRole('button', { name: 'Crear tratamiento' }));
    // A11Y-9: the form gives way to the result, which takes the focus and leads to the next step.
    const heading = await screen.findByRole('heading', { name: 'Tratamiento creado' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.queryByRole('form', { name: 'Crear tratamiento' })).not.toBeInTheDocument();
    expect(listMedications).toHaveBeenCalledOnce();
    expect(createTreatment).toHaveBeenCalledExactlyOnceWith(payload);
    const result = screen.getByRole('region', { name: 'Tratamiento creado' });
    expect(within(result).getByText('Medicamento de prueba — Comprimidos')).toBeInTheDocument();
    expect(within(result).getByText('0,5')).toBeInTheDocument();
    expect(within(result).getByText('Cada 8 horas')).toBeInTheDocument();
    expect(within(result).getByText(/7 de octubre de 2026/)).toBeInTheDocument();
    expect(within(result).getByText('Falta un paso: configurar los horarios')).toBeInTheDocument();
    expect(within(result).getByRole('list', { name: 'Pasos para empezar el tratamiento' })).toHaveTextContent(/Crear el tratamiento \(listo\).*Configurar los horarios \(pendiente\)/);
    expect(within(result).getByRole('link', { name: 'Configurar horarios' }))
      .toHaveAttribute('href', '/tratamientos/1/horarios');
    expect(document.title).toBe('Crear tratamiento | MediTrace');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('starts another treatment from the result with a fresh form and list', async () => {
    const user = userEvent.setup();
    createTreatment.mockResolvedValue({
      id: 2, medication: MEDICATIONS[0], quantity: '1.000', frequency_hours: null, schedule_type: 'as_needed',
      start_date: '2026-10-07', end_date: null, is_continuous: true,
      is_active: true, status: 'active', status_label: 'Activo', created_at: '2026-10-07T00:00:00Z',
    });
    renderPage();
    await user.selectOptions(await screen.findByLabelText(/^medicamento/i), '7');
    await user.click(screen.getByRole('radio', { name: 'Según necesidad' }));
    await user.type(screen.getByLabelText(/^cantidad por toma/i), '1');
    fireEvent.change(screen.getByLabelText(/^fecha de inicio/i), { target: { value: '2026-10-07' } });
    await user.click(screen.getByLabelText('Tratamiento continuo'));
    await user.click(screen.getByRole('button', { name: 'Crear tratamiento' }));
    const result = await screen.findByRole('region', { name: 'Tratamiento creado' });
    // As-needed treatments have no times: the next step is the agenda.
    expect(within(result).getByRole('link', { name: 'Ir a la agenda' })).toHaveAttribute('href', '/agenda');
    expect(within(result).queryByRole('link', { name: 'Configurar horarios' })).not.toBeInTheDocument();
    expect(within(result).getByText('Continuo, sin fecha de finalización')).toBeInTheDocument();
    await user.click(within(result).getByRole('button', { name: 'Crear otro tratamiento' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Crear tratamiento' })).toHaveFocus();
    expect(await screen.findByLabelText(/^medicamento/i)).toHaveValue('');
    expect(screen.queryByRole('region', { name: 'Tratamiento creado' })).not.toBeInTheDocument();
    expect(listMedications).toHaveBeenCalledTimes(2);
  });

  it('moves the focus to the error alert when the API rejects the treatment', async () => {
    const user = userEvent.setup();
    createTreatment.mockRejectedValue(consentRequiredError());
    renderPage();
    await user.selectOptions(await screen.findByLabelText(/^medicamento/i), '7');
    await user.type(screen.getByLabelText(/^cantidad por toma/i), '1');
    await user.type(screen.getByLabelText(/^frecuencia/i), '8');
    fireEvent.change(screen.getByLabelText(/^fecha de inicio/i), { target: { value: '2026-10-07' } });
    await user.click(screen.getByLabelText('Tratamiento continuo'));
    await user.click(screen.getByRole('button', { name: 'Crear tratamiento' }));

    const message = await screen.findByText('Necesitás aceptar las condiciones vigentes.');
    const alert = message.closest<HTMLElement>('[tabindex="-1"]');
    if (alert === null) throw new Error('The error alert is not focusable.');
    await waitFor(() => expect(alert).toHaveFocus());
    expect(within(alert).getByRole('link', { name: /privacidad y consentimiento/i })).toBeInTheDocument();
  });

  it('keeps the catalog one click away in a dialog and offers a way back', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByLabelText(/^medicamento/i);
    expect(screen.queryByLabelText('Buscar en el catálogo')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Buscar otro medicamento en el catálogo' }));
    expect(screen.getByRole('dialog', { name: 'Elegir un medicamento del catálogo' })).toBeInTheDocument();
    expect(screen.getByLabelText('Buscar en el catálogo')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Cerrar la búsqueda' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a mis tratamientos' })).toHaveAttribute('href', '/tratamientos');
    expect(screen.getByRole('link', { name: 'Cancelar' })).toHaveAttribute('href', '/tratamientos');
  });

  it('allows searching the catalog and links to manual entry when the personal list is empty', async () => {
    listMedications.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByRole('link', { name: 'Ir a mis medicamentos' })).toHaveAttribute('href', '/medicamentos');
    expect(screen.getByRole('form', { name: 'Crear tratamiento' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Buscar el medicamento en el catálogo' })).toBeEnabled();
    expect(createTreatment).not.toHaveBeenCalled();
  });

  it('allows retry when medications cannot be loaded', async () => {
    listMedications.mockRejectedValueOnce(new Error('synthetic network failure'));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByLabelText(/^medicamento/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Crear tratamiento' })).toHaveFocus();
    expect(listMedications).toHaveBeenCalledTimes(2);
  });

  it('redirects an unauthenticated user to login', async () => {
    refreshSession.mockRejectedValue(new Error('no session'));
    renderPage();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Iniciá sesión' })).toBeInTheDocument());
    expect(listMedications).not.toHaveBeenCalled();
    expect(createTreatment).not.toHaveBeenCalled();
  });
});
