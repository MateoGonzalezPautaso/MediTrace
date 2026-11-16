import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthContext } from '../src/context/AuthContext';
import { ProfilePage } from '../src/features/profile/ProfilePage';
import type { AccountActivityEvent } from '../src/types/activity';
import type { User } from '../src/types/user';

const { getAccountActivity } = vi.hoisted(() => ({ getAccountActivity: vi.fn() }));
const account = vi.hoisted(() => ({
  updateAccount: vi.fn(), changePassword: vi.fn(), getSessionsSummary: vi.fn(), closeOtherSessions: vi.fn(),
}));
vi.mock('../src/services/activityService', () => ({ getAccountActivity }));
vi.mock('../src/services/accountService', () => account);

const ACCOUNT: User = {
  id: 'cuenta-sintetica', email: 'elena.rios@example.invalid', full_name: 'Elena Ríos', is_active: true,
  timezone: 'America/Argentina/Buenos_Aires', created_at: '2026-10-09T15:00:00Z',
};
const DEVICE_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

function httpError(status: number, detail: unknown) {
  return Object.assign(new Error('Synthetic HTTP error'), { isAxiosError: true, response: { status, data: { detail } } });
}

function activityEvent(id: number, action: string, outcome: 'success' | 'failure' = 'success', reason: string | null = null): AccountActivityEvent {
  const labels: Record<string, string> = {
    login: 'Inicio de sesión', dose_taken: 'Toma registrada', session_reuse_detected: 'Sesión cerrada por un uso sospechoso',
    password_changed: 'Cambio de contraseña',
  };
  return {
    id: `evento-${id}`, action, action_label: labels[action] ?? action, outcome, reason, resource_type: null, resource_id: null,
    created_at: `2026-11-${String(16 - id).padStart(2, '0')}T13:00:00Z`,
  };
}

function renderProfile(user: User = { ...ACCOUNT, timezone: DEVICE_ZONE }, updateUser = vi.fn()) {
  const view = render(
    <AuthContext.Provider value={{ status: 'authenticated', user, login: vi.fn(), logout: vi.fn(), deleteAccount: vi.fn(), getValidAccessToken: vi.fn(), updateUser }}>
      <MemoryRouter><ProfilePage /></MemoryRouter>
    </AuthContext.Provider>,
  );
  return { ...view, updateUser };
}

beforeEach(() => {
  getAccountActivity.mockReset().mockResolvedValue([]);
  account.updateAccount.mockReset().mockImplementation((payload: object) => Promise.resolve({ ...ACCOUNT, ...payload }));
  account.changePassword.mockReset().mockResolvedValue({ message: 'Cambiaste tu contraseña.', closed_sessions: 2 });
  account.getSessionsSummary.mockReset().mockResolvedValue({ other_sessions: 0 });
  account.closeOtherSessions.mockReset().mockResolvedValue({ message: 'Cerramos las otras sesiones.', closed_sessions: 2 });
});

describe('Mi perfil: datos y zona horaria', () => {
  it('shows the account data and what can be changed', async () => {
    renderProfile();

    expect(screen.getByRole('heading', { level: 1, name: 'Mi perfil' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Elena Ríos' })).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`\\(${DEVICE_ZONE}\\)|^${DEVICE_ZONE}$`))).toBeInTheDocument();
    expect(screen.getByText('9 de octubre de 2026')).toBeInTheDocument();
    expect(screen.queryByText('Este dispositivo está en otra zona horaria')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar el nombre' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Turquesa' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Cambiar la contraseña' })).toBeInTheDocument();
    expect(await screen.findByText('No tenés sesiones abiertas en otros dispositivos.')).toBeInTheDocument();
  });

  it('says when this device is in another time zone than the account', () => {
    const otherZone = DEVICE_ZONE === 'Asia/Tokyo' ? 'Europe/Madrid' : 'Asia/Tokyo';
    renderProfile({ ...ACCOUNT, timezone: otherZone });

    expect(screen.getByText(new RegExp(`\\(${otherZone}\\)`))).toBeInTheDocument();
    expect(screen.getByText('Este dispositivo está en otra zona horaria')).toBeInTheDocument();
  });
});

describe('Mi perfil: nombre', () => {
  it('saves the new name, shows it and returns the focus to «Editar»', async () => {
    const user = userEvent.setup();
    const { updateUser } = renderProfile();

    await user.click(screen.getByRole('button', { name: 'Editar el nombre' }));
    const field = screen.getByLabelText(/^Nombre completo/);
    expect(field).toHaveFocus();
    await user.clear(field);
    await user.type(field, '  Elena María Ríos ');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(account.updateAccount).toHaveBeenCalledWith({ full_name: 'Elena María Ríos' });
    expect(updateUser).toHaveBeenCalledWith(expect.objectContaining({ full_name: 'Elena María Ríos' }));
    expect(await screen.findByText('Guardamos tu nombre.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar el nombre' })).toHaveFocus();
  });

  it('cancels with Escape and checks the name before sending it', async () => {
    const user = userEvent.setup();
    renderProfile();

    await user.click(screen.getByRole('button', { name: 'Editar el nombre' }));
    await user.clear(screen.getByLabelText(/^Nombre completo/));
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(screen.getByText('Escribí tu nombre y apellido.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nombre completo/)).toHaveFocus();
    expect(account.updateAccount).not.toHaveBeenCalled();

    await user.keyboard('{Escape}');
    expect(screen.queryByLabelText(/^Nombre completo/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar el nombre' })).toHaveFocus();
  });

  it('shows next to the field a name the server refused', async () => {
    const user = userEvent.setup();
    account.updateAccount.mockRejectedValueOnce(httpError(422, [{ type: 'value_error', loc: ['body', 'full_name'], msg: 'El nombre completo no puede estar vacío.' }]));
    renderProfile();

    await user.click(screen.getByRole('button', { name: 'Editar el nombre' }));
    await user.type(screen.getByLabelText(/^Nombre completo/), ' Pérez');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('El nombre completo no puede estar vacío.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Nombre completo/)).toHaveFocus());
  });
});

describe('Mi perfil: color de las iniciales', () => {
  it('saves the chosen color and stores turquesa as the default', async () => {
    const user = userEvent.setup();
    const { updateUser } = renderProfile({ ...ACCOUNT, timezone: DEVICE_ZONE, avatar_color: 'amber' });
    const save = screen.getByRole('button', { name: 'Guardar color' });
    expect(save).toBeDisabled();

    await user.click(screen.getByRole('radio', { name: 'Violeta' }));
    await user.click(save);
    expect(account.updateAccount).toHaveBeenCalledWith({ avatar_color: 'violet' });
    expect(updateUser).toHaveBeenCalledWith(expect.objectContaining({ avatar_color: 'violet' }));
    expect(await screen.findByText('Guardamos el color violeta.')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Turquesa' }));
    await user.click(screen.getByRole('button', { name: 'Guardar color' }));
    expect(account.updateAccount).toHaveBeenLastCalledWith({ avatar_color: null });
  });
});

describe('Mi perfil: contraseña', () => {
  async function openForm(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: 'Cambiar la contraseña' }));
  }

  it('checks the fields and focuses the first one with a problem', async () => {
    const user = userEvent.setup();
    renderProfile();
    await openForm(user);
    expect(screen.getByLabelText(/^Contraseña actual/)).toHaveFocus();

    await user.type(screen.getByLabelText(/^Contraseña actual/), 'Synthetic#2026');
    await user.type(screen.getByLabelText(/^Contraseña nueva/), 'corta');
    await user.type(screen.getByLabelText(/^Repetí la contraseña nueva/), 'otra');
    await user.click(screen.getByRole('button', { name: 'Cambiar la contraseña' }));

    expect(screen.getByText('La contraseña nueva tiene que tener al menos 8 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('Las dos contraseñas nuevas no coinciden.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Contraseña nueva/)).toHaveFocus();
    expect(account.changePassword).not.toHaveBeenCalled();
  });

  it('shows a wrong current password next to its field', async () => {
    const user = userEvent.setup();
    account.changePassword.mockRejectedValueOnce(httpError(422, [{ type: 'value_error', loc: ['body', 'current_password'], msg: 'La contraseña actual no es correcta.' }]));
    renderProfile();
    await openForm(user);

    await user.type(screen.getByLabelText(/^Contraseña actual/), 'Equivocada#2026');
    await user.type(screen.getByLabelText(/^Contraseña nueva/), 'Sintetica#2027');
    await user.type(screen.getByLabelText(/^Repetí la contraseña nueva/), 'Sintetica#2027');
    await user.click(screen.getByRole('button', { name: 'Cambiar la contraseña' }));

    expect(await screen.findByText('La contraseña actual no es correcta.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Contraseña actual/)).toHaveFocus());
  });

  it('changes it, says how many sessions were closed and reads the sessions again', async () => {
    const user = userEvent.setup();
    renderProfile();
    await screen.findByText('No tenés sesiones abiertas en otros dispositivos.');
    await openForm(user);

    await user.type(screen.getByLabelText(/^Contraseña actual/), 'Synthetic#2026');
    await user.type(screen.getByLabelText(/^Contraseña nueva/), 'Sintetica#2027');
    await user.type(screen.getByLabelText(/^Repetí la contraseña nueva/), 'Sintetica#2027');
    await user.click(screen.getByRole('button', { name: 'Cambiar la contraseña' }));

    expect(account.changePassword).toHaveBeenCalledWith({ current_password: 'Synthetic#2026', new_password: 'Sintetica#2027' });
    expect(await screen.findByText('También cerramos 2 sesiones de otros dispositivos.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Cambiaste tu contraseña').closest('[tabindex="-1"]')).toHaveFocus());
    expect(screen.queryByLabelText(/^Contraseña actual/)).not.toBeInTheDocument();
    await waitFor(() => expect(account.getSessionsSummary).toHaveBeenCalledTimes(2));
    expect(getAccountActivity).toHaveBeenCalledTimes(2);
  });
});

describe('Mi perfil: sesiones abiertas', () => {
  it('closes the other sessions after a confirmation that Escape cancels', async () => {
    const user = userEvent.setup();
    account.getSessionsSummary.mockResolvedValue({ other_sessions: 2 });
    renderProfile();

    expect(await screen.findByText('Tenés 2 sesiones abiertas en otros dispositivos o navegadores.')).toBeInTheDocument();
    const open = screen.getByRole('button', { name: 'Cerrar las otras sesiones' });
    await user.click(open);
    expect(screen.getByRole('group', { name: '¿Cerrar esas 2 sesiones?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cerrar las sesiones' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: '¿Cerrar esas 2 sesiones?' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cerrar las otras sesiones' })).toHaveFocus();
    expect(account.closeOtherSessions).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Cerrar las otras sesiones' }));
    await user.click(screen.getByRole('button', { name: 'Cerrar las sesiones' }));

    expect(account.closeOtherSessions).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Cerramos 2 sesiones.')).toHaveFocus();
    expect(screen.getByText('No tenés sesiones abiertas en otros dispositivos.')).toBeInTheDocument();
  });
});

describe('Mi perfil: actividad de seguridad', () => {
  it('lists the latest security events and counts the ones not completed', async () => {
    getAccountActivity.mockResolvedValue([
      activityEvent(1, 'dose_taken'),
      activityEvent(2, 'login'),
      activityEvent(3, 'login', 'failure', 'invalid_credentials'),
      activityEvent(4, 'session_reuse_detected', 'failure', 'refresh_token_reused'),
      activityEvent(5, 'password_changed'),
    ]);
    renderProfile();

    const list = await screen.findByRole('list', { name: 'Actividad de seguridad reciente' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
    expect(within(list).queryByText('Toma registrada')).not.toBeInTheDocument();
    expect(within(list).getByText('Cambio de contraseña')).toBeInTheDocument();
    expect(screen.getByText('2 intentos sin completar entre tus registros recientes.')).toBeInTheDocument();
    expect(getAccountActivity).toHaveBeenCalledWith({ limit: 200, offset: 0 });
  });

  it('explains a failure and retries, focusing the heading when it loads', async () => {
    const user = userEvent.setup();
    getAccountActivity.mockRejectedValueOnce(new Error('Synthetic network failure')).mockResolvedValueOnce([activityEvent(2, 'login')]);
    renderProfile();

    expect(await screen.findByText('No pudimos cargar la actividad de seguridad')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Ningún intento sin completar entre tus registros recientes.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Seguridad de la cuenta' })).toHaveFocus());
  });

  it('has no axe violations with the forms open', async () => {
    const user = userEvent.setup();
    account.getSessionsSummary.mockResolvedValue({ other_sessions: 1 });
    const { container } = renderProfile();
    await screen.findByText('Tenés 1 sesión abierta en otro dispositivo o navegador.');
    await user.click(screen.getByRole('button', { name: 'Editar el nombre' }));
    await user.click(screen.getByRole('button', { name: 'Cambiar la contraseña' }));
    await user.click(screen.getByRole('button', { name: 'Cerrar las otras sesiones' }));

    expect((await axe(container)).violations).toEqual([]);
  });
});
