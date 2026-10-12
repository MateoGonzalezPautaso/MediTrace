import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import type * as AuthServiceModule from '../src/services/authService';

const refreshSession = vi.hoisted(() => vi.fn());
const listTreatments = vi.hoisted(() => vi.fn());
const getTreatment = vi.hoisted(() => vi.fn());

vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(), refreshSession,
}));
vi.mock('../src/services/treatmentService', () => ({ listTreatments, getTreatment }));

const SESSION = {
  user: { id: 'synthetic-user', full_name: 'Synthetic User', email: 'synthetic@example.com',
    is_active: true, created_at: '2026-10-07T00:00:00Z' },
  token: { access_token: 'synthetic-token', token_type: 'bearer', expires_in: 900 },
};

function treatment(id: number, name: string, active: boolean) {
  return {
    id, medication: { id: id + 10, name, presentation: 'Comprimidos', created_at: '2026-10-07T00:00:00Z' },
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
  getTreatment.mockReset().mockResolvedValue(treatment(1, 'Medicamento activo', true));
});

describe('TreatmentListPage', () => {
  it('separates active and finished treatments with text, not only color', async () => {
    const { container } = renderAt('/tratamientos');
    const active = await screen.findByRole('region', { name: 'Tratamientos activos (1)' });
    const finished = screen.getByRole('region', { name: 'Tratamientos finalizados (1)' });
    expect(within(active).getByText('Medicamento activo')).toBeInTheDocument();
    expect(within(active).getByText('Activo')).toBeInTheDocument();
    expect(within(active).getByText('0,5')).toBeInTheDocument();
    expect(within(active).getByText('Cada 8 horas')).toBeInTheDocument();
    expect(within(finished).getByText('Finalizado')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver detalle de Medicamento activo' }))
      .toHaveAttribute('href', '/tratamientos/1');
    expect(listTreatments).toHaveBeenCalledOnce();
    expect(document.title).toBe('Mis tratamientos | MediTrace');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('invites to create the first treatment when there are none', async () => {
    listTreatments.mockResolvedValue([]);
    renderAt('/tratamientos');
    expect(await screen.findByText('Todavía no tenés tratamientos')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Crear tratamiento' }).length).toBeGreaterThan(0);
  });

  it('allows retry when treatments cannot be loaded', async () => {
    listTreatments.mockRejectedValueOnce(new Error('synthetic network failure'));
    const user = userEvent.setup();
    renderAt('/tratamientos');
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Medicamento activo')).toBeInTheDocument();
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
  });
});
