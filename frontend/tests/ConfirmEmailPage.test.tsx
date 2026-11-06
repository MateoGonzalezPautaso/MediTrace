import { render, screen } from '@testing-library/react';
import axios from 'axios';
import { axe } from 'jest-axe';
import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthContext } from '../src/context/AuthContext';
import type { AuthStatus } from '../src/context/AuthContext';
import { ConfirmEmailPage } from '../src/features/privacy/ConfirmEmailPage';

const service = vi.hoisted(() => ({ confirmReminderEmail: vi.fn() }));
vi.mock('../src/services/reminderService', () => service);

function renderAt(url: string, status: AuthStatus = 'unauthenticated') {
  return render(
    <StrictMode>
      <AuthContext.Provider value={{ status, user: null, login: vi.fn(), logout: vi.fn(), deleteAccount: vi.fn(), getValidAccessToken: vi.fn() }}>
        <MemoryRouter initialEntries={[url]}>
          <Routes><Route path="/confirmar-correo" element={<ConfirmEmailPage />} /></Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </StrictMode>,
  );
}

beforeEach(() => {
  service.confirmReminderEmail.mockReset();
});

describe('ConfirmEmailPage', () => {
  it('confirms the mailbox once, without a session', async () => {
    service.confirmReminderEmail.mockResolvedValue({ email: 'persona@example.invalid' });
    const { container } = renderAt('/confirmar-correo?token=codigo-sintetico');

    expect(await screen.findByText('Listo, confirmaste tu correo')).toBeInTheDocument();
    expect(screen.getByText(/también llegan a persona@example.invalid/)).toBeInTheDocument();
    // The code works once: StrictMode must not spend it twice.
    expect(service.confirmReminderEmail).toHaveBeenCalledTimes(1);
    expect(service.confirmReminderEmail).toHaveBeenCalledWith('codigo-sintetico');
    expect(screen.getByRole('link', { name: 'Ir a iniciar sesión' })).toHaveAttribute('href', '/login');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('explains an expired or used link and points to the settings with a session', async () => {
    service.confirmReminderEmail.mockRejectedValue(new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
      data: { detail: 'El enlace para confirmar el correo no es válido o ya venció.' }, status: 400, statusText: '', headers: {}, config: { headers: {} },
    } as never));
    renderAt('/confirmar-correo?token=vencido', 'authenticated');

    expect(await screen.findByText('No pudimos confirmar el correo')).toBeInTheDocument();
    expect(screen.getByText(/no es válido o ya venció/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a Configuración y privacidad' })).toHaveAttribute('href', '/privacidad');
  });

  it('does not call the server for a link without its code', async () => {
    renderAt('/confirmar-correo');

    expect(await screen.findByText(/El enlace está incompleto/)).toBeInTheDocument();
    expect(service.confirmReminderEmail).not.toHaveBeenCalled();
  });
});
