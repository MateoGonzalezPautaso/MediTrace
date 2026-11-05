import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import type * as AuthServiceModule from '../src/services/authService';

const refreshSession = vi.hoisted(() => vi.fn());
const getSchedule = vi.hoisted(() => vi.fn());
const updateSchedule = vi.hoisted(() => vi.fn());

vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(), refreshSession,
}));
vi.mock('../src/services/scheduleService', () => ({ getSchedule, updateSchedule }));
const getTreatment = vi.hoisted(() => vi.fn());
vi.mock('../src/services/treatmentService', () => ({
  listTreatments: vi.fn().mockResolvedValue([]), getTreatment,
}));

const SESSION = {
  user: { id: 'synthetic-user', full_name: 'Synthetic User', email: 'synthetic@example.com',
    is_active: true, created_at: '2026-10-07T00:00:00Z' },
  token: { access_token: 'synthetic-token', token_type: 'bearer', expires_in: 900 },
};
const TREATMENT = {
  id: 3, medication: { id: 7, name: 'Medicamento de prueba', presentation: 'Comprimidos', stock_quantity: null, stock_updated_at: null, low_stock_threshold: null, created_at: '2026-10-07T00:00:00Z' },
  quantity: '1', frequency_hours: 12, start_date: '2026-10-07', end_date: null, is_continuous: true,
  is_active: true, status: 'active', status_label: 'Activo', created_at: '2026-10-07T00:00:00Z',
};
const SCHEDULE = { treatment_id: 3, frequency_hours: 12, required_times: 2, times: [] };

function consentRequiredError(): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: { detail: 'Necesitás aceptar las condiciones vigentes.', code: 'consent_required' },
    status: 403, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

function renderPage(path = '/tratamientos/3/horarios') {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

beforeEach(() => {
  refreshSession.mockReset().mockResolvedValue(SESSION);
  getSchedule.mockReset().mockResolvedValue(SCHEDULE);
  getTreatment.mockReset().mockResolvedValue(TREATMENT);
  updateSchedule.mockReset();
});

describe('SchedulePage', () => {
  it.each(['/tratamientos/3/horarios', '/tratamientos/3/horarios/', '/TRATAMIENTOS/3/HORARIOS'])('uses the workspace shell and identifies the treatment at %s', async (path) => {
    renderPage(path);
    expect(await screen.findByRole('heading', { name: TREATMENT.medication.name })).toBeInTheDocument();
    expect(screen.getByText(TREATMENT.medication.presentation)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tratamientos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'MediTrace, inicio' })).toBeInTheDocument();
    expect(document.title).toBe('Configurar horarios | MediTrace');
  });

  it('retries treatment identity independently without discarding edited times', async () => {
    getTreatment.mockRejectedValueOnce(new Error('Synthetic detail failure'));
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByLabelText(/^horario 1/i), { target: { value: '08:00' } });
    await user.click(await screen.findByRole('button', { name: 'Reintentar tratamiento' }));
    expect(await screen.findByRole('heading', { name: TREATMENT.medication.name })).toHaveFocus();
    expect(screen.getByLabelText(/^horario 1/i)).toHaveValue('08:00');
    expect(getSchedule).toHaveBeenCalledTimes(1);
    expect(getTreatment).toHaveBeenCalledTimes(2);
  });

  it('loads the treatment schedule and saves it with the session token', async () => {
    const user = userEvent.setup();
    updateSchedule.mockResolvedValue({ ...SCHEDULE, times: ['08:00', '20:00'] });
    const { container } = renderPage();
    fireEvent.change(await screen.findByLabelText(/^horario 1/i), { target: { value: '20:00' } });
    fireEvent.change(screen.getByLabelText(/^horario 2/i), { target: { value: '08:00' } });
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));
    expect(await screen.findByText('Horarios guardados correctamente')).toBeInTheDocument();
    expect(screen.getByText('Tomas a las 08:00, 20:00.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Horarios guardados correctamente').closest('[tabindex]')).toHaveFocus());
    fireEvent.change(screen.getByLabelText(/^horario 1/i), { target: { value: '09:00' } });
    expect(screen.queryByText('Horarios guardados correctamente')).not.toBeInTheDocument();
    expect(getSchedule).toHaveBeenCalledWith(3);
    expect(updateSchedule).toHaveBeenCalledExactlyOnceWith(3, { times: ['08:00', '20:00'] });
    expect(document.title).toBe('Configurar horarios | MediTrace');
    expect(screen.getByRole('link', { name: 'Volver al tratamiento' })).toHaveAttribute('href', '/tratamientos/3');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('moves the focus to the error alert when the API rejects the schedule', async () => {
    const user = userEvent.setup();
    updateSchedule.mockRejectedValue(consentRequiredError());
    renderPage();
    fireEvent.change(await screen.findByLabelText(/^horario 1/i), { target: { value: '08:00' } });
    fireEvent.change(screen.getByLabelText(/^horario 2/i), { target: { value: '20:00' } });
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));

    const message = await screen.findByText('Necesitás aceptar las condiciones vigentes.');
    await waitFor(() => expect(message.closest('[tabindex="-1"]')).toHaveFocus());
  });

  it('is reachable from the treatment detail', async () => {
    getTreatment.mockResolvedValue(TREATMENT);
    renderPage('/tratamientos/3');
    expect(await screen.findByRole('link', { name: 'Configurar horarios' })).toHaveAttribute('href', '/tratamientos/3/horarios');
  });

  it('allows retry when the schedule cannot be loaded', async () => {
    getSchedule.mockRejectedValueOnce(new Error('synthetic network failure'));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByLabelText(/^horario 1/i)).toBeInTheDocument();
    expect(getSchedule).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('redirects an invalid treatment id to the treatment list', async () => {
    renderPage('/tratamientos/abc/horarios');
    expect(await screen.findByRole('heading', { level: 1, name: 'Tus tratamientos' })).toBeInTheDocument();
    expect(getSchedule).not.toHaveBeenCalled();
  });

  it('redirects an unauthenticated user to login', async () => {
    refreshSession.mockRejectedValue(new Error('no session'));
    renderPage();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Iniciá sesión' })).toBeInTheDocument());
    expect(getSchedule).not.toHaveBeenCalled();
  });
});
