import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import { clearAccessToken } from '../src/services/accessTokenStore';
import type * as AuthServiceModule from '../src/services/authService';
import type * as CaregiverServiceModule from '../src/services/caregiverService';
import type * as ConsentServiceModule from '../src/services/consentService';

const refreshSessionMock = vi.hoisted(() => vi.fn());
const loginUserMock = vi.hoisted(() => vi.fn());
const logoutUserMock = vi.hoisted(() => vi.fn());
const listCaredPeopleMock = vi.hoisted(() => vi.fn());
const fetchPrivacyNoticeMock = vi.hoisted(() => vi.fn());

vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(),
  refreshSession: refreshSessionMock, loginUser: loginUserMock, logoutUser: logoutUserMock,
}));
vi.mock('../src/services/caregiverService', async (importOriginal) => ({
  ...await importOriginal<typeof CaregiverServiceModule>(), listCaredPeople: listCaredPeopleMock,
}));
vi.mock('../src/services/consentService', async (importOriginal) => ({
  ...await importOriginal<typeof ConsentServiceModule>(), fetchPrivacyNotice: fetchPrivacyNoticeMock,
}));

const CAREGIVER_EMAIL = 'cuidador@example.invalid';
const INVITATION_LINK = `/invitacion-cuidador#correo=${CAREGIVER_EMAIL}`;

function session(email: string, fullName: string) {
  return {
    user: { id: '00000000-0000-4000-8000-000000000001', full_name: fullName, email, is_active: true, created_at: '2026-10-11T00:00:00Z' },
    token: { access_token: 'synthetic-invitation-test-token', token_type: 'bearer', expires_in: 900 },
  };
}
const PATIENT = session('paciente@example.invalid', 'Paciente Sintética');
const CAREGIVER = session(CAREGIVER_EMAIL, 'Cuidador Sintético');

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname}</span>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocationProbe />
      <App />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  clearAccessToken();
  refreshSessionMock.mockReset().mockRejectedValue(new Error('No cookie'));
  loginUserMock.mockReset().mockResolvedValue(CAREGIVER);
  logoutUserMock.mockReset().mockResolvedValue({ message: 'Sesión cerrada.' });
  listCaredPeopleMock.mockReset().mockResolvedValue([]);
  fetchPrivacyNoticeMock.mockReset().mockReturnValue(new Promise(() => {}));
});

describe('El enlace del correo de invitación (HU21)', () => {
  it('signs out another account and opens the login with the invited email', async () => {
    refreshSessionMock.mockResolvedValue(PATIENT);
    renderAt(INVITATION_LINK);

    expect(await screen.findByRole('heading', { name: 'Iniciá sesión' })).toBeInTheDocument();
    expect(logoutUserMock).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/^Correo electrónico/)).toHaveValue(CAREGIVER_EMAIL);
    expect(screen.getByText('Te invitaron a ser cuidador')).toBeInTheDocument();
    expect(screen.getByText(/La invitación es para cuidador@example.invalid/)).toBeInTheDocument();
  });

  it('comes back to «Personas que cuido» after signing in', async () => {
    const user = userEvent.setup();
    renderAt(INVITATION_LINK);

    await user.type(await screen.findByLabelText(/^Contraseña/), 'Synthetic#2026');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/personas-que-cuido'));
    expect(loginUserMock).toHaveBeenCalledWith(expect.objectContaining({ email: CAREGIVER_EMAIL }));
    expect(logoutUserMock).not.toHaveBeenCalled();
  });

  it('goes straight to «Personas que cuido» when the invited account is signed in', async () => {
    refreshSessionMock.mockResolvedValue(session('Cuidador@Example.invalid', 'Cuidador Sintético'));
    renderAt(INVITATION_LINK);

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/personas-que-cuido'));
    expect(logoutUserMock).not.toHaveBeenCalled();
  });

  it('keeps the invited email when going to create the account', async () => {
    const user = userEvent.setup();
    renderAt(INVITATION_LINK);

    await user.click(await screen.findByRole('link', { name: 'Crear cuenta' }));

    expect(await screen.findByLabelText(/^Correo electrónico/)).toHaveValue(CAREGIVER_EMAIL);
  });

  it('keeps the code of the link for accepting after signing in', async () => {
    const user = userEvent.setup();
    renderAt(`/invitacion-cuidador#invitacion=12&codigo=codigo-sintetico&correo=${CAREGIVER_EMAIL}`);

    await user.type(await screen.findByLabelText(/^Contraseña/), 'Synthetic#2026');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/personas-que-cuido'));
    expect(JSON.parse(window.sessionStorage.getItem('meditrace.invitation-codes') ?? '{}')).toEqual({
      12: 'codigo-sintetico',
    });
  });

  it('treats a link without a valid email like «Personas que cuido»', async () => {
    refreshSessionMock.mockResolvedValue(PATIENT);
    renderAt('/invitacion-cuidador#correo=no-es-un-correo');

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/personas-que-cuido'));
    expect(logoutUserMock).not.toHaveBeenCalled();
  });
});
