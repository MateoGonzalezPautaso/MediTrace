import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { Link, MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import type * as AuthServiceModule from '../src/services/authService';

const refreshSession = vi.hoisted(() => vi.fn());
const listTreatments = vi.hoisted(() => vi.fn());
const getTreatment = vi.hoisted(() => vi.fn());
const getSchedule = vi.hoisted(() => vi.fn());

vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(), refreshSession,
}));
vi.mock('../src/services/treatmentService', () => ({ listTreatments, getTreatment }));
vi.mock('../src/services/scheduleService', () => ({ getSchedule }));

const SESSION = {
  user: { id: 'synthetic-user', full_name: 'Synthetic User', email: 'synthetic@example.com',
    is_active: true, created_at: '2026-10-07T00:00:00Z' },
  token: { access_token: 'synthetic-token', token_type: 'bearer', expires_in: 900 },
};

function treatment(id: number, name: string, active: boolean) {
  return {
    id, medication: { id: id + 10, name, presentation: 'Comprimidos', stock_quantity: null, stock_updated_at: null, created_at: '2026-10-07T00:00:00Z' },
    quantity: '0.500', frequency_hours: 8, start_date: '2026-10-07',
    end_date: active ? null : '2026-10-08', is_continuous: active, is_active: active,
    status: active ? 'active' : 'finished', status_label: active ? 'Activo' : 'Finalizado',
    created_at: '2026-10-07T00:00:00Z',
  };
}

function renderAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

beforeEach(() => {
  refreshSession.mockReset().mockResolvedValue(SESSION);
  listTreatments.mockReset().mockResolvedValue([
    treatment(1, 'Medicamento activo', true), treatment(2, 'Medicamento finalizado', false),
  ]);
  getSchedule.mockReset().mockImplementation((id: number) => Promise.resolve({ treatment_id: id, frequency_hours: 8, required_times: 3, times: ['07:00', '15:00', '23:00'] }));
  getTreatment.mockReset().mockResolvedValue(treatment(1, 'Medicamento activo', true));
});

describe('TreatmentListPage', () => {
  it('filters active and finished treatments and opens their real details', async () => {
    const user = userEvent.setup();
    const { container } = renderAt('/tratamientos');
    const active = await screen.findByRole('region', { name: 'Tratamientos activos (1)' });
    expect(within(active).getByRole('heading', { level: 3, name: 'Medicamento activo' })).toBeInTheDocument();
    expect(within(active).getByText('Cantidad por toma: 0,5 · Cada 8 horas')).toBeInTheDocument();
    expect(await screen.findByText('Horarios: 07:00 · 15:00 · 23:00')).toBeInTheDocument();
    // The card badge and the detail read the active treatment; the finished one is never queried.
    expect(getSchedule).toHaveBeenCalledWith(1);
    expect(getSchedule).not.toHaveBeenCalledWith(2);
    expect(screen.getByRole('button', { name: 'Ver detalle de Medicamento activo' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Configurar horarios' })).toHaveAttribute('href', '/tratamientos/1/horarios');
    expect(screen.getByRole('link', { name: 'Abrir detalle completo' })).toHaveAttribute('href', '/tratamientos/1');
    expect(screen.queryByText(/en progreso/i)).not.toBeInTheDocument();
    expect(document.title).toBe('Mis tratamientos | MediTrace');
    expect((await axe(container)).violations).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Finalizados · 1' }));
    const finished = screen.getByRole('region', { name: 'Tratamientos finalizados (1)' });
    expect(within(finished).getByRole('heading', { level: 3, name: 'Medicamento finalizado' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Configurar horarios' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finalizados · 1', pressed: true })).toHaveFocus();
    expect(screen.queryByText('Medicamento activo')).not.toBeInTheDocument();
    expect(listTreatments).toHaveBeenCalledOnce();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('selects a treatment with the keyboard, focuses its detail and ignores a late schedule response', async () => {
    const user = userEvent.setup();
    listTreatments.mockResolvedValue([treatment(1, 'Primero', true), treatment(3, 'Segundo', true)]);
    let finishFirst: ((value: { times: string[] }) => void) | undefined;
    getSchedule.mockImplementation((id: number) => id === 1 ? new Promise((resolve) => { finishFirst = resolve; }) : Promise.resolve({ times: ['09:00'] }));
    renderAt('/tratamientos');
    const button = await screen.findByRole('button', { name: 'Ver detalle de Segundo' });
    button.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { level: 2, name: 'Segundo' })).toHaveFocus();
    expect(await screen.findByText('Horarios: 09:00')).toBeInTheDocument();
    await act(async () => { finishFirst?.({ times: ['01:00'] }); });
    expect(screen.queryByText('Horarios: 01:00')).not.toBeInTheDocument();
    expect(getSchedule).toHaveBeenCalledWith(3);
    expect(screen.getAllByRole('region', { name: 'Segundo' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Ver detalle de Primero' })).toHaveAttribute('aria-expanded', 'false');
    await user.click(screen.getByRole('button', { name: 'Ver detalle de Segundo' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Segundo' })).toHaveFocus();
  });

  it('keeps the treatment visible after a schedule error and retries only the schedule', async () => {
    getSchedule.mockRejectedValueOnce(new Error('Synthetic schedule failure'));
    const user = userEvent.setup();
    renderAt('/tratamientos');
    await user.click(await screen.findByRole('button', { name: 'Reintentar horarios' }));
    expect(await screen.findByText('Horarios: 07:00 · 15:00 · 23:00')).toBeInTheDocument();
    // One read for the card badge, the failed detail read and its retry.
    expect(getSchedule).toHaveBeenCalledTimes(3);
    expect(listTreatments).toHaveBeenCalledOnce();
  });

  it('distinguishes a treatment without schedules from a failed consultation', async () => {
    getSchedule.mockResolvedValue({ times: [] });
    const { container } = renderAt('/tratamientos');
    expect(await screen.findByRole('heading', { level: 3, name: 'Sin horarios configurados' })).toBeInTheDocument();
    expect(screen.getByText('Configurá los horarios de las tomas de este tratamiento.')).toBeInTheDocument();
    const detail = screen.getByRole('region', { name: 'Medicamento activo' });
    expect(within(detail).getAllByRole('link', { name: 'Configurar horarios' })).toHaveLength(1);
    expect(within(detail).getByRole('link', { name: 'Configurar horarios' })).toHaveAttribute('href', '/tratamientos/1/horarios');
    expect(screen.queryByText('No pudimos cargar los horarios')).not.toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('flags active fixed treatments without times on their card, and only those', async () => {
    const asNeeded = { ...treatment(3, 'Medicamento según necesidad', true), schedule_type: 'as_needed', frequency_hours: null };
    listTreatments.mockResolvedValue([
      treatment(1, 'Medicamento sin horarios', true), treatment(4, 'Medicamento con horarios', true),
      treatment(5, 'Medicamento con error', true), asNeeded, treatment(2, 'Medicamento finalizado', false),
    ]);
    getSchedule.mockImplementation((id: number) => id === 5 ? Promise.reject(new Error('Synthetic schedule failure'))
      : Promise.resolve({ treatment_id: id, frequency_hours: 8, required_times: 3, times: id === 1 ? [] : ['08:00'] }));
    const { container } = renderAt('/tratamientos');
    const results = await screen.findByRole('region', { name: 'Tratamientos activos (4)' });
    const pending = await within(results).findByText('Sin horarios');
    const card = pending.closest('article');
    if (card === null) throw new Error('The badge is outside a treatment card.');
    expect(within(card).getByRole('heading', { name: 'Medicamento sin horarios' })).toBeInTheDocument();
    // Keyboard and screen reader users hear it with the card button, not only see the color.
    expect(within(card).getByRole('button', { name: 'Ver detalle de Medicamento sin horarios' })).toHaveAccessibleDescription('Sin horarios');
    expect(within(results).getAllByText('Sin horarios')).toHaveLength(1);
    expect(getSchedule).not.toHaveBeenCalledWith(3);
    expect(getSchedule).not.toHaveBeenCalledWith(2);
    expect((await axe(container)).violations).toEqual([]);
  });

  it('keeps a finished treatment without schedules read only', async () => {
    getSchedule.mockResolvedValue({ times: [] });
    const user = userEvent.setup();
    renderAt('/tratamientos');
    await user.click(await screen.findByRole('button', { name: 'Finalizados · 1' }));
    expect(await screen.findByRole('heading', { level: 3, name: 'Sin horarios configurados' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Configurar horarios' })).not.toBeInTheDocument();
    expect(screen.queryByText('Configurá los horarios de las tomas de este tratamiento.')).not.toBeInTheDocument();
    expect(screen.getByText('Este tratamiento finalizó. Podés consultar sus datos y horarios.')).toBeInTheDocument();
  });

  it('selects a card with Space and retains its native button semantics', async () => {
    const user = userEvent.setup();
    listTreatments.mockResolvedValue([treatment(1, 'Primero', true), treatment(3, 'Segundo', true)]);
    renderAt('/tratamientos');
    const cardControl = await screen.findByRole('button', { name: 'Ver detalle de Segundo' });
    expect(cardControl.tagName).toBe('BUTTON');
    cardControl.focus();
    await user.keyboard(' ');
    expect(screen.getByRole('heading', { level: 2, name: 'Segundo' })).toHaveFocus();
    expect(cardControl).toHaveAttribute('aria-expanded', 'true');
    expect(cardControl).toHaveAttribute('aria-controls', 'treatment-detail');
    expect(getSchedule).toHaveBeenCalledWith(3);
  });

  it('keeps an empty filter actionable without treating it as a load error', async () => {
    listTreatments.mockResolvedValue([treatment(2, 'Finalizado sintético', false)]);
    const user = userEvent.setup();
    renderAt('/tratamientos');
    expect(await screen.findByText('No tenés tratamientos activos.')).toBeInTheDocument();
    expect(getSchedule).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Finalizados · 1' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Finalizado sintético' })).toBeInTheDocument();
  });

  it('invites to create the first treatment when there are none', async () => {
    listTreatments.mockResolvedValue([]);
    renderAt('/tratamientos');
    expect(await screen.findByText('Todavía no tenés tratamientos')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Nuevo tratamiento' }).length).toBeGreaterThan(0);
  });

  it('allows retry when treatments cannot be loaded', async () => {
    listTreatments.mockRejectedValueOnce(new Error('synthetic network failure'));
    const user = userEvent.setup();
    renderAt('/tratamientos');
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('heading', { level: 3, name: 'Medicamento activo' })).toBeInTheDocument();
    expect(listTreatments).toHaveBeenCalledTimes(2);
  });

  it('redirects an unauthenticated user to login', async () => {
    refreshSession.mockRejectedValue(new Error('no session'));
    renderAt('/tratamientos');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Iniciá sesión' })).toBeInTheDocument());
    expect(listTreatments).not.toHaveBeenCalled();
  });
});

describe('TreatmentDetailPage', () => {
  it.each(['/tratamientos/1', '/tratamientos/1/', '/TRATAMIENTOS/1'])('uses the workspace shell and retains the schedule action at %s', async (path) => {
    renderAt(path);
    await screen.findByRole('heading', { level: 1, name: 'Medicamento activo' });
    expect(screen.getByRole('link', { name: 'Tratamientos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('img', { name: 'MediTrace' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cuenta de Synthetic User' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('link', { name: 'Saltar al contenido principal' })).toHaveAttribute('href', '#contenido-principal');
    expect(await screen.findByRole('link', { name: 'Configurar horarios' })).toHaveAttribute('href', '/tratamientos/1/horarios');
    expect(document.title).toBe('Detalle del tratamiento | MediTrace');
  });

  it('retains focus through a keyboard retry and announces the loaded treatment', async () => {
    let finishRetry!: (value: ReturnType<typeof treatment>) => void;
    getTreatment.mockRejectedValueOnce(new Error('synthetic failure'))
      .mockImplementationOnce(() => new Promise((resolve) => { finishRetry = resolve; }));
    const user = userEvent.setup();
    renderAt('/tratamientos/1');
    const retry = await screen.findByRole('button', { name: 'Reintentar' });
    retry.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { level: 1, name: 'Detalle del tratamiento' })).toHaveFocus();
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Cargando el tratamiento…');
    await act(async () => finishRetry(treatment(1, 'Medicamento activo', true)));
    expect(await screen.findByRole('heading', { level: 1, name: 'Medicamento activo' })).toHaveFocus();
    expect(status).toBeInTheDocument();
    expect(status).toHaveTextContent('Tratamiento cargado: Medicamento activo.');
    expect(getTreatment).toHaveBeenCalledTimes(2);
  });

  it('clears the previous treatment when navigating to another id and ignores its late response', async () => {
    let resolveFirst!: (value: ReturnType<typeof treatment>) => void;
    let resolveSecond!: (value: ReturnType<typeof treatment>) => void;
    getTreatment.mockImplementation((id: number) => new Promise((resolve) => {
      if (id === 1) resolveFirst = resolve;
      else resolveSecond = resolve;
    }));
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={['/tratamientos/1']}><Link to="/tratamientos/2">Otro tratamiento</Link><App /></MemoryRouter>);
    await screen.findByText('Cargando el tratamiento…');
    await user.click(screen.getByRole('link', { name: 'Otro tratamiento' }));
    await waitFor(() => expect(getTreatment).toHaveBeenCalledWith(2));
    await act(async () => resolveFirst(treatment(1, 'Respuesta anterior', true)));
    expect(screen.queryByText('Respuesta anterior')).not.toBeInTheDocument();
    expect(screen.getByText('Cargando el tratamiento…')).toBeInTheDocument();
    await act(async () => resolveSecond(treatment(2, 'Medicamento finalizado', false)));
    expect(await screen.findByRole('heading', { name: 'Medicamento finalizado' })).toBeInTheDocument();
    expect(screen.getByText('Finalizado')).toBeInTheDocument();
    expect(screen.getByText('8 de octubre de 2026')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Configurar horarios' })).toHaveAttribute('href', '/tratamientos/2/horarios');
  });

  it('shows the treatment with its medication, quantity, frequency and period', async () => {
    const { container } = renderAt('/tratamientos/1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Medicamento activo' })).toBeInTheDocument();
    expect(screen.getByText('Sin fecha de finalización (tratamiento continuo)')).toBeInTheDocument();
    expect(screen.getByText('7 de octubre de 2026')).toBeInTheDocument();
    expect(getTreatment).toHaveBeenCalledWith(1);
    expect(document.title).toBe('Detalle del tratamiento | MediTrace');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('shows the status once, with its label', async () => {
    renderAt('/tratamientos/1');
    await screen.findByRole('heading', { level: 1, name: 'Medicamento activo' });
    expect(screen.getAllByText('Activo')).toHaveLength(1);
    expect(screen.getByText('Estado')).toBeInTheDocument();
  });

  it('keeps a page heading while loading', async () => {
    getTreatment.mockReturnValue(new Promise(() => undefined));
    renderAt('/tratamientos/1');
    expect(await screen.findByText('Cargando el tratamiento…')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Detalle del tratamiento' })).toBeInTheDocument();
  });

  it('does not request an invalid id', async () => {
    renderAt('/tratamientos/abc');
    expect(await screen.findByText('Tratamiento no encontrado.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Detalle del tratamiento' })).toBeInTheDocument();
    expect(getTreatment).not.toHaveBeenCalled();
  });

  it('shows the server error for a treatment of another account', async () => {
    getTreatment.mockRejectedValue(Object.assign(new Error(), {
      isAxiosError: true, response: { status: 404, data: { detail: 'Tratamiento no encontrado.' } },
    }));
    renderAt('/tratamientos/99');
    expect(await screen.findByText('Tratamiento no encontrado.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Detalle del tratamiento' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a mis tratamientos' })).toHaveAttribute('href', '/tratamientos');
    // FE-7: a retry cannot find it either.
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
  });

  it.each(['0x10', '1e3', '016', '1.0', '99999999999999999999'])('does not read %s as another id (FE-7)', async (raw) => {
    renderAt(`/tratamientos/${raw}`);
    expect(await screen.findByText('Tratamiento no encontrado.')).toBeInTheDocument();
    expect(getTreatment).not.toHaveBeenCalled();
  });
});
