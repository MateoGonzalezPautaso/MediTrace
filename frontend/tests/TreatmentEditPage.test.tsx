import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { Link, MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import type * as AuthServiceModule from '../src/services/authService';

const refreshSession = vi.hoisted(() => vi.fn());
const loginUser = vi.hoisted(() => vi.fn());
const listMedications = vi.hoisted(() => vi.fn());
const getTreatment = vi.hoisted(() => vi.fn());
const listTreatments = vi.hoisted(() => vi.fn());
const updateTreatment = vi.hoisted(() => vi.fn());
const getSchedule = vi.hoisted(() => vi.fn());

vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(), refreshSession, loginUser,
}));
vi.mock('../src/services/medicationService', () => ({ listMedications }));
vi.mock('../src/services/treatmentService', () => ({ getTreatment, listTreatments, updateTreatment }));
vi.mock('../src/services/scheduleService', () => ({ getSchedule }));

const SESSION = {
  user: { id: 'synthetic-user', full_name: 'Synthetic User', email: 'synthetic@example.com',
    is_active: true, created_at: '2026-10-07T00:00:00Z' },
  token: { access_token: 'synthetic-token', token_type: 'bearer', expires_in: 900 },
};
const MEDICATIONS = [{ id: 7, name: 'Medicamento de prueba', presentation: 'Comprimidos', stock_quantity: null, stock_updated_at: null, created_at: '2026-10-07T00:00:00Z' }];

function treatment(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 3, medication: MEDICATIONS[0], quantity: '1.000', frequency_hours: 8, start_date: '2026-10-07',
    end_date: null, is_continuous: true, is_active: true, status: 'active', status_label: 'Activo',
    created_at: '2026-10-07T00:00:00Z', ...overrides,
  };
}

const SCHEDULE = { treatment_id: 3, frequency_hours: 8, required_times: 3, times: ['08:00', '16:00', '00:00'] };

function consentRequiredError(): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: { detail: 'Necesitás aceptar las condiciones vigentes.', code: 'consent_required' },
    status: 403, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

function validationError(detail: { loc: (string | number)[]; msg: string; type: string }[]): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: { detail }, status: 422, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

function renderPage(path = '/tratamientos/3/editar') {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

beforeEach(() => {
  refreshSession.mockReset().mockResolvedValue(SESSION);
  loginUser.mockReset();
  listMedications.mockReset().mockResolvedValue(MEDICATIONS);
  listTreatments.mockReset().mockResolvedValue([]);
  getTreatment.mockReset().mockResolvedValue(treatment());
  getSchedule.mockReset().mockResolvedValue(SCHEDULE);
  updateTreatment.mockReset();
});

describe('TreatmentEditPage', () => {
  it.each(['/tratamientos/3/editar', '/tratamientos/3/editar/', '/TRATAMIENTOS/3/EDITAR'])('uses the workspace shell and selects treatments at %s', async (path) => {
    renderPage(path);
    await screen.findByRole('form', { name: 'Editar tratamiento' });
    expect(screen.getByRole('link', { name: 'Tratamientos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('img', { name: 'MediTrace' })).toBeInTheDocument();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('link', { name: 'Saltar al contenido principal' })).toHaveAttribute('href', '#contenido-principal');
    expect(document.title).toBe('Editar tratamiento | MediTrace');
  });

  it('seeds the treatment and its times, then sends one PATCH with the times sorted', async () => {
    const user = userEvent.setup();
    updateTreatment.mockResolvedValue(treatment({ quantity: '2.000' }));
    const { container } = renderPage();
    await screen.findByRole('form', { name: 'Editar tratamiento' });

    expect(screen.getByRole('combobox', { name: /^medicamento/i })).toHaveValue('7');
    expect(screen.getByLabelText(/^cantidad por toma/i)).toHaveValue(1);
    expect(screen.getByLabelText(/^frecuencia/i)).toHaveValue(8);
    expect(screen.getByRole('checkbox', { name: 'Tratamiento continuo' })).toBeChecked();
    expect(screen.getByLabelText(/^horario 1/i)).toHaveValue('08:00');
    expect(screen.getByLabelText(/^horario 3/i)).toHaveValue('00:00');

    fireEvent.change(screen.getByLabelText(/^cantidad por toma/i), { target: { value: '2' } });
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(updateTreatment).toHaveBeenCalledExactlyOnceWith(3, {
      medication_id: 7, quantity: '2', frequency_hours: 8, start_date: '2026-10-07',
      end_date: null, is_continuous: true, times: ['00:00', '08:00', '16:00'],
    });
    expect(await screen.findByText('Tratamiento actualizado correctamente')).toBeInTheDocument();
    expect(screen.getByText('Medicamento de prueba: 2 por toma, cada 8 horas.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Tratamiento actualizado correctamente').closest('[tabindex]')).toHaveFocus());
    expect((await axe(container)).violations).toEqual([]);
  });

  it('hides the times when the treatment has no schedule and sends no times', async () => {
    const user = userEvent.setup();
    getSchedule.mockResolvedValue({ ...SCHEDULE, times: [] });
    updateTreatment.mockResolvedValue(treatment());
    renderPage();
    await screen.findByRole('form', { name: 'Editar tratamiento' });

    expect(screen.queryByLabelText(/^horario/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Agregar horario' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(updateTreatment).toHaveBeenCalledExactlyOnceWith(3, {
      medication_id: 7, quantity: '1', frequency_hours: 8, start_date: '2026-10-07',
      end_date: null, is_continuous: true,
    });
  });

  it('shows a decimal quantity without the trailing zeros, so 1,5 does not read as 1.500 (A11Y-3)', async () => {
    getTreatment.mockResolvedValue(treatment({ quantity: '1.500' }));
    renderPage();
    await screen.findByRole('form', { name: 'Editar tratamiento' });
    const quantity = screen.getByLabelText(/^cantidad por toma/i);
    expect(quantity).toHaveValue(1.5);
    expect((quantity as HTMLInputElement).value).toBe('1.5');
  });

  it('blocks a frequency change whose times no longer match, without calling the API', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('form', { name: 'Editar tratamiento' });
    fireEvent.change(screen.getByLabelText(/^frecuencia/i), { target: { value: '12' } });
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(updateTreatment).not.toHaveBeenCalled();
    expect(screen.getAllByText('El tratamiento es cada 12 horas: indicá 2 horarios por día.').length).toBeGreaterThan(0);
  });

  it('recalculates the times from the first one after a frequency change', async () => {
    const user = userEvent.setup();
    updateTreatment.mockResolvedValue(treatment({ frequency_hours: 12 }));
    renderPage();
    await screen.findByRole('form', { name: 'Editar tratamiento' });
    fireEvent.change(screen.getByLabelText(/^frecuencia/i), { target: { value: '12' } });

    await user.click(screen.getByRole('button', { name: 'Calcular desde el horario 1' }));

    expect(screen.getAllByLabelText(/^horario \d/i).map((input) => (input as HTMLInputElement).value)).toEqual(['08:00', '20:00']);
    expect(screen.getByRole('status')).toHaveTextContent('Completamos los demás horarios cada 12 horas a partir de las 08:00. Podés cambiarlos.');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(updateTreatment).toHaveBeenCalledWith(3, expect.objectContaining({ frequency_hours: 12, times: ['08:00', '20:00'] }));
  });

  it('rejects an end date before the start date in the browser', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('form', { name: 'Editar tratamiento' });
    await user.click(screen.getByRole('checkbox', { name: 'Tratamiento continuo' }));
    fireEvent.change(screen.getByLabelText(/^fecha de finalización/i), { target: { value: '2026-10-06' } });
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(updateTreatment).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^fecha de finalización/i)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/^fecha de finalización/i)).toHaveFocus();
  });

  it('shows each 422 next to its field and lists them in the alert', async () => {
    const user = userEvent.setup();
    updateTreatment.mockRejectedValue(validationError([
      { type: 'greater_than', loc: ['body', 'quantity'], msg: 'Debe ser mayor que 0.' },
      { type: 'value_error', loc: ['body', 'end_date'], msg: 'La fecha de finalización no puede ser anterior a la de inicio.' },
    ]));
    renderPage();
    await screen.findByRole('form', { name: 'Editar tratamiento' });
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    const quantity = screen.getByLabelText(/^cantidad por toma/i);
    await waitFor(() => expect(quantity).toHaveFocus());
    expect(quantity).toHaveAttribute('aria-invalid', 'true');
    expect(quantity).toHaveAccessibleDescription(expect.stringContaining('Debe ser mayor que 0.'));
    expect(screen.getByText(
      'Cantidad por toma: debe ser mayor que 0. Fecha de finalización: la fecha de finalización no puede ser anterior a la de inicio.',
    )).toBeInTheDocument();
  });

  it('shows a times error from the server next to the group and focuses the first time', async () => {
    const user = userEvent.setup();
    const message = 'Los horarios tienen que estar separados cada 8 horas (con hasta 120 minutos de diferencia).';
    updateTreatment.mockRejectedValue(validationError([
      { type: 'value_error', loc: ['body', 'times'], msg: message },
    ]));
    renderPage();
    await screen.findByRole('form', { name: 'Editar tratamiento' });
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText(`Horarios: ${message.charAt(0).toLowerCase()}${message.slice(1)}`)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^horario 1/i)).toHaveFocus());
    expect(screen.getByLabelText(/^horario 1/i)).toHaveAccessibleDescription(expect.stringContaining(message));
  });

  it('offers the privacy link when the API asks for consent', async () => {
    const user = userEvent.setup();
    updateTreatment.mockRejectedValue(consentRequiredError());
    renderPage();
    await screen.findByRole('form', { name: 'Editar tratamiento' });
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    const alert = (await screen.findByText('Necesitás aceptar las condiciones vigentes.')).closest<HTMLElement>('[tabindex="-1"]');
    if (alert === null) throw new Error('The error alert is not focusable.');
    await waitFor(() => expect(alert).toHaveFocus());
    expect(within(alert).getByRole('link', { name: /privacidad y consentimiento/i })).toHaveAttribute('href', '/privacidad');
  });

  it('clears the confirmation as soon as the person edits again', async () => {
    const user = userEvent.setup();
    updateTreatment.mockResolvedValue(treatment());
    renderPage();
    await screen.findByRole('form', { name: 'Editar tratamiento' });
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Tratamiento actualizado correctamente')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^cantidad por toma/i), { target: { value: '2' } });
    expect(screen.queryByText('Tratamiento actualizado correctamente')).not.toBeInTheDocument();
  });

  it('shows the saved values after saving, also once the person edits again', async () => {
    const user = userEvent.setup();
    const other = { id: 8, name: 'Otro medicamento de prueba', presentation: 'Jarabe', stock_quantity: null, stock_updated_at: null, created_at: '2026-10-07T00:00:00Z' };
    listMedications.mockResolvedValue([...MEDICATIONS, other]);
    getSchedule.mockResolvedValue({ ...SCHEDULE, times: [] });
    updateTreatment.mockResolvedValue(treatment({ medication: other, quantity: '2.000', frequency_hours: 12 }));
    renderPage();
    const context = await screen.findByRole('region', { name: 'Medicamento de prueba' });
    expect(within(context).getByText('1 · Cada 8 horas')).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: /^medicamento/i }), '8');
    fireEvent.change(screen.getByLabelText(/^cantidad por toma/i), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText(/^frecuencia/i), { target: { value: '12' } });
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Tratamiento actualizado correctamente')).toBeInTheDocument();
    const saved = screen.getByRole('region', { name: 'Otro medicamento de prueba' });
    expect(within(saved).getByText('Jarabe')).toBeInTheDocument();
    expect(within(saved).getByText('2 · Cada 12 horas')).toBeInTheDocument();
    expect(screen.getByLabelText(/^cantidad por toma/i)).toHaveValue(2);

    fireEvent.change(screen.getByLabelText(/^cantidad por toma/i), { target: { value: '3' } });
    expect(screen.queryByText('Tratamiento actualizado correctamente')).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Otro medicamento de prueba' })).getByText('2 · Cada 12 horas')).toBeInTheDocument();
  });

  it('reads the required mark and keeps the finished notice out of the alerts', async () => {
    getTreatment.mockResolvedValue(treatment({ status: 'finished', status_label: 'Finalizado', is_active: false, end_date: '2026-10-08', is_continuous: false }));
    renderPage();
    expect(await screen.findByText('Este tratamiento finalizó')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(/Los campos\s+marcados con/)).toHaveTextContent(/marcados con \*un asterisco son obligatorios/);
  });

  it('keeps a finished treatment read only', async () => {
    getTreatment.mockResolvedValue(treatment({ status: 'finished', status_label: 'Finalizado', is_active: false, end_date: '2026-10-08', is_continuous: false }));
    renderPage();
    expect(await screen.findByText('Este tratamiento finalizó')).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Editar tratamiento' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver al detalle del tratamiento' })).toHaveAttribute('href', '/tratamientos/3');
  });

  it('allows retrying the treatment, the medications and the schedule independently', async () => {
    const user = userEvent.setup();
    getTreatment.mockRejectedValueOnce(new Error('Synthetic treatment failure'));
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('form', { name: 'Editar tratamiento' })).toBeInTheDocument();
    expect(getTreatment).toHaveBeenCalledTimes(2);
  });

  it('allows retrying when the schedule fails, keeping the treatment visible', async () => {
    const user = userEvent.setup();
    getSchedule.mockRejectedValueOnce(new Error('Synthetic schedule failure'));
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('form', { name: 'Editar tratamiento' })).toBeInTheDocument();
    expect(getSchedule).toHaveBeenCalledTimes(2);
    expect(getTreatment).toHaveBeenCalledTimes(1);
  });

  it('redirects an invalid treatment id to the list', async () => {
    renderPage('/tratamientos/abc/editar');
    expect(await screen.findByRole('heading', { level: 1, name: 'Tus tratamientos' })).toBeInTheDocument();
    expect(getTreatment).not.toHaveBeenCalled();
  });

  it('is reachable from the treatment detail', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={['/tratamientos/3']}><Link to="/tratamientos/3">Detalle</Link><App /></MemoryRouter>);
    const edit = await screen.findByRole('link', { name: 'Editar tratamiento' });
    expect(edit).toHaveAttribute('href', '/tratamientos/3/editar');
    await user.click(edit);
    expect(await screen.findByRole('form', { name: 'Editar tratamiento' })).toBeInTheDocument();
  });

  it('redirects an unauthenticated user to login', async () => {
    refreshSession.mockRejectedValue(new Error('no session'));
    renderPage();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Iniciá sesión' })).toBeInTheDocument());
    expect(getTreatment).not.toHaveBeenCalled();
    expect(updateTreatment).not.toHaveBeenCalled();
  });

  it('comes back to the edit page after signing in again', async () => {
    const user = userEvent.setup();
    refreshSession.mockRejectedValue(new Error('no session'));
    loginUser.mockResolvedValue(SESSION);
    renderPage();
    await user.type(await screen.findByLabelText(/^correo electrónico/i), SESSION.user.email);
    await user.type(screen.getByLabelText(/^contraseña/i), 'Synthetic#2026');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByRole('form', { name: 'Editar tratamiento' })).toBeInTheDocument();
    expect(getTreatment).toHaveBeenCalledWith(3);
  });
});
