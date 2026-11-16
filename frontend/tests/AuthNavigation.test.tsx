import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, parsePath, useLocation, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import type * as AuthServiceModule from '../src/services/authService';
import type * as TreatmentServiceModule from '../src/services/treatmentService';
import type * as MedicationServiceModule from '../src/services/medicationService';
import type * as DoseServiceModule from '../src/services/doseService';
import { clearAccessToken, getAccessToken } from '../src/services/accessTokenStore';
import { historyPage } from './fixtures/doseHistory';
import type { DoseHistoryQuery } from '../src/types/dose';

const refreshSessionMock = vi.hoisted(() => vi.fn());
const loginUserMock = vi.hoisted(() => vi.fn());
const logoutUserMock = vi.hoisted(() => vi.fn());
const listTreatmentsMock = vi.hoisted(() => vi.fn());
const listMedicationsMock = vi.hoisted(() => vi.fn());
const getDoseHistoryMock = vi.hoisted(() => vi.fn());

vi.mock('../src/services/doseService', async (importOriginal) => ({
  ...await importOriginal<typeof DoseServiceModule>(), getDoseHistory: getDoseHistoryMock,
}));

vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(),
  refreshSession: refreshSessionMock, loginUser: loginUserMock, logoutUser: logoutUserMock,
}));
vi.mock('../src/services/treatmentService', async (importOriginal) => ({
  ...await importOriginal<typeof TreatmentServiceModule>(), listTreatments: listTreatmentsMock,
}));
vi.mock('../src/services/medicationService', async (importOriginal) => ({
  ...await importOriginal<typeof MedicationServiceModule>(), listMedications: listMedicationsMock,
}));

const SESSION = {
  user: { id: '00000000-0000-4000-8000-000000000001', full_name: 'Persona Sintética', email: 'persona@example.invalid', is_active: true, created_at: '2026-10-11T00:00:00Z' },
  token: { access_token: 'synthetic-routing-test-token', token_type: 'bearer', expires_in: 900 },
};

function NavigationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return <><span data-testid="location">{location.pathname}{location.search}{location.hash}</span><button onClick={() => void navigate(-1)}>History back</button></>;
}

function renderAt(path: string, state?: unknown) {
  return render(
    <MemoryRouter initialEntries={['/medicamentos', { ...parsePath(path), state }]} initialIndex={1}>
      <NavigationProbe />
      <App />
    </MemoryRouter>,
  );
}

async function signIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText(/^Correo electrónico/), SESSION.user.email);
  await user.type(screen.getByLabelText(/^Contraseña/), 'Synthetic#2026');
  await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
}

beforeEach(() => {
  clearAccessToken();
  refreshSessionMock.mockReset().mockRejectedValue(new Error('No cookie'));
  loginUserMock.mockReset().mockResolvedValue(SESSION);
  logoutUserMock.mockReset().mockResolvedValue({ message: 'Sesión cerrada.' });
  listTreatmentsMock.mockReset().mockResolvedValue([]);
  listMedicationsMock.mockReset().mockResolvedValue([]);
  getDoseHistoryMock.mockReset().mockImplementation((query: DoseHistoryQuery) => Promise.resolve(historyPage(query)));
});

describe('Authentication navigation', () => {
  it.each(['/historial', '/HISTORIAL/'])('protects history, restores its destination and selects its menu at %s', async (path) => {
    const user = userEvent.setup();
    renderAt(path);
    await screen.findByRole('heading', { name: 'Iniciá sesión' });
    expect(getDoseHistoryMock).not.toHaveBeenCalled();
    await signIn(user);
    expect(await screen.findByRole('heading', { name: 'Historial y seguimiento' })).toBeInTheDocument();
    await screen.findByText('Realizada');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('main')).toHaveFocus();
    expect(document.title).toBe('Historial y seguimiento | MediTrace');
    expect(screen.getByRole('link', { name: 'Historial' })).toHaveAttribute('aria-current', 'page');
    await user.click(screen.getByRole('link', { name: 'Agenda' }));
    expect(await screen.findByRole('heading', { name: 'Tu agenda de hoy' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Consultar historial de tomas' })).toHaveAttribute('href', '/historial');
    await user.click(screen.getByRole('link', { name: 'Consultar historial de tomas' }));
    await screen.findByRole('heading', { name: 'Historial y seguimiento' });
    await user.click(screen.getByRole('button', { name: /^Cuenta de / }));
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    await screen.findByRole('heading', { name: /Más claridad/ });
    expect(getAccessToken()).toBeNull();
  });

  it('does not request history while the session is restoring', async () => {
    let finish: ((session: typeof SESSION) => void) | undefined;
    refreshSessionMock.mockReturnValue(new Promise<typeof SESSION>((resolve) => { finish = resolve; }));
    renderAt('/historial');
    expect(screen.getByText('Verificando tu sesión…')).toBeInTheDocument();
    expect(getDoseHistoryMock).not.toHaveBeenCalled();
    await act(async () => { finish?.(SESSION); });
    await screen.findByText('Realizada');
    expect(screen.getByRole('heading', { name: 'Historial y seguimiento' })).toBeInTheDocument();
  });

  it('protects the agenda, returns there after login and closes the session from its sidebar', async () => {
    const user = userEvent.setup();
    renderAt('/agenda');
    await screen.findByRole('heading', { name: 'Iniciá sesión' });
    expect(screen.queryByRole('heading', { level: 1, name: 'Tu agenda de hoy' })).not.toBeInTheDocument();
    await signIn(user);
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu agenda de hoy' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/agenda$/);
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
    expect(document.title).toBe('Agenda | MediTrace');
    expect(listTreatmentsMock).not.toHaveBeenCalled();
    expect(listMedicationsMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /^Cuenta de / }));
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(await screen.findByRole('heading', { name: /Más claridad/ })).toBeInTheDocument();
    expect(getAccessToken()).toBeNull();
  });

  it.each(['/agenda', '/agenda/', '/AGENDA'])('keeps the agenda hidden while restoring a session at %s', async (path) => {
    let finishRestore: ((session: typeof SESSION) => void) | undefined;
    refreshSessionMock.mockReturnValue(new Promise<typeof SESSION>((resolve) => { finishRestore = resolve; }));
    renderAt(path);
    expect(screen.getByText('Verificando tu sesión…')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Tu agenda de hoy' })).not.toBeInTheDocument();
    await act(async () => { finishRestore?.(SESSION); });
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu agenda de hoy' })).toBeInTheDocument();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'MediTrace, inicio' })).toBeInTheDocument();
    expect(document.title).toBe('Agenda | MediTrace');
  });

  it.each(['/login', '/login/', '/LOGIN'])('shows login at %s with its own layout and title only', async (path) => {
    renderAt(path);
    await screen.findByRole('heading', { name: 'Iniciá sesión' });
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.queryByText('Gestión y seguimiento de tratamientos farmacológicos')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Saltar al contenido principal' })).toHaveAttribute('href', '#contenido-principal');
    expect(document.title).toBe('Iniciar sesión | MediTrace');
  });

  it('restores a session on / without mounting the landing first', async () => {
    let finishRestore: ((session: typeof SESSION) => void) | undefined;
    refreshSessionMock.mockReturnValue(new Promise<typeof SESSION>((resolve) => { finishRestore = resolve; }));
    renderAt('/');
    expect(screen.getByRole('status')).toHaveTextContent('Verificando tu sesión…');
    expect(screen.queryByRole('heading', { name: /Más claridad/ })).not.toBeInTheDocument();
    expect(listTreatmentsMock).not.toHaveBeenCalled();
    await act(async () => { finishRestore?.(SESSION); });
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu agenda de hoy' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/agenda$/);
    expect(screen.queryByRole('link', { name: 'Crear cuenta' })).not.toBeInTheDocument();
    expect(getAccessToken()).toBe(SESSION.token.access_token);
    expect(listTreatmentsMock).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
    expect(document.title).toBe('Agenda | MediTrace');
  });

  it('shows the landing only after anonymous restoration finishes', async () => {
    let finishRestore: (() => void) | undefined;
    refreshSessionMock.mockReturnValue(new Promise((_, reject) => { finishRestore = () => reject(new Error('No cookie')); }));
    renderAt('/');
    expect(screen.queryByRole('heading', { name: /Más claridad/ })).not.toBeInTheDocument();
    await act(async () => { finishRestore?.(); });
    expect(await screen.findByRole('heading', { name: /Más claridad/ })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/);
  });

  it('returns to the requested private URL after login, preserving query and fragment', async () => {
    const user = userEvent.setup();
    renderAt('/medicamentos?vista=lista#contenido-principal');
    await screen.findByRole('heading', { name: 'Iniciá sesión' });
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/login$/);
    expect(listMedicationsMock).not.toHaveBeenCalled();
    await signIn(user);
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/medicamentos\?vista=lista#contenido-principal$/));
    expect(await screen.findByRole('heading', { name: 'Medicamentos' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
    expect(listMedicationsMock).toHaveBeenCalledOnce();
    expect(getAccessToken()).toBe(SESSION.token.access_token);
  });

  it('preserves the private destination across a rejected login and retry', async () => {
    const user = userEvent.setup();
    loginUserMock.mockRejectedValueOnce(Object.assign(new Error('Synthetic rejected login'), {
      isAxiosError: true, response: { data: { detail: 'Credenciales inválidas.' } },
    })).mockResolvedValueOnce(SESSION);
    renderAt('/medicamentos');
    await signIn(user);
    await screen.findByText('Credenciales inválidas.');
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/login$/);
    expect(screen.getByLabelText(/^Correo electrónico/)).toHaveValue(SESSION.user.email);
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Medicamentos' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/medicamentos$/);
  });

  it('uses agenda for a direct login and keeps authentication out of back history', async () => {
    const user = userEvent.setup();
    renderAt('/login');
    await signIn(user);
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu agenda de hoy' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/agenda$/);
    await user.click(screen.getByRole('button', { name: 'History back' }));
    await screen.findByRole('heading', { name: 'Medicamentos' });
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/medicamentos$/);
    expect(screen.queryByRole('heading', { name: 'Iniciá sesión' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Más claridad/ })).not.toBeInTheDocument();
  });

  it.each(['/login', '/registro', '/unknown-route'])('opens agenda for an existing session at %s', async (path) => {
    refreshSessionMock.mockResolvedValue(SESSION);
    renderAt(path);
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu agenda de hoy' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/agenda$/);
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(loginUserMock).not.toHaveBeenCalled();
  });

  it('ignores an external return destination after restoring login', async () => {
    refreshSessionMock.mockResolvedValue(SESSION);
    renderAt('/login', { returnTo: '//example.invalid/tratamientos' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu agenda de hoy' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/agenda$/);
  });

  it.each([false, true])('returns to the public landing and clears the token on logout (network failure: %s)', async (fails) => {
    const user = userEvent.setup();
    refreshSessionMock.mockResolvedValue(SESSION);
    if (fails) logoutUserMock.mockRejectedValue(new Error('Synthetic network failure'));
    renderAt('/medicamentos');
    await screen.findByRole('heading', { name: 'Medicamentos' });
    await user.click(screen.getByRole('button', { name: /^Cuenta de / }));
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(await screen.findByRole('heading', { name: /Más claridad/ })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/);
    expect(logoutUserMock).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Iniciá sesión' })).not.toBeInTheDocument();
  });

  it('blocks duplicate logout while the real request is pending', async () => {
    const user = userEvent.setup();
    let finishLogout: (() => void) | undefined;
    logoutUserMock.mockReturnValue(new Promise((resolve) => { finishLogout = () => resolve({ message: 'Sesión cerrada.' }); }));
    refreshSessionMock.mockResolvedValue(SESSION);
    renderAt('/tratamientos');
    await screen.findByRole('heading', { name: 'Tus tratamientos' });
    await user.click(screen.getByRole('button', { name: /^Cuenta de / }));
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(screen.getByRole('button', { name: 'Cerrando sesión…' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Cerrando sesión…' }));
    expect(logoutUserMock).toHaveBeenCalledTimes(1);
    await act(async () => { finishLogout?.(); });
    expect(await screen.findByRole('heading', { name: /Más claridad/ })).toBeInTheDocument();
  });
});
