import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as AuthServiceModule from '../src/services/authService';
import type * as StoreModule from '../src/services/accessTokenStore';
import { AuthProvider } from '../src/context/AuthProvider';
import { LoginPage } from '../src/features/auth/LoginPage';
import { MainLayout } from '../src/components/layout/MainLayout';
import { HomeRoute } from '../src/features/home/HomeRoute';

const VALID_EMAIL = 'ana.perez@example.com';
const VALID_PASSWORD = 'Synthetic#2026';

const SESSION = {
  user: {
    id: '3f1b0c2e-0000-4000-8000-000000000001',
    email: VALID_EMAIL,
    full_name: 'Ana Pérez',
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
  },
  token: { access_token: 'access-123', token_type: 'bearer', expires_in: 900 },
};

const loginUserMock = vi.hoisted(() => vi.fn());
const logoutUserMock = vi.hoisted(() => vi.fn());
const refreshSessionMock = vi.hoisted(() => vi.fn());
const storeAccessTokenMock = vi.hoisted(() => vi.fn());
const clearAccessTokenMock = vi.hoisted(() => vi.fn());
const fetchPrivacyNoticeMock = vi.hoisted(() => vi.fn());

vi.mock('../src/services/consentService', () => ({
  fetchPrivacyNotice: fetchPrivacyNoticeMock,
}));

// The private area reads the low-stock alerts (HU20); these tests only cover access.
vi.mock('../src/services/stockAlertService', () => ({ listStockAlerts: vi.fn(() => Promise.resolve([])) }));
vi.mock('../src/services/caregiverService', () => ({ listCaredPeople: vi.fn(() => Promise.resolve([])) }));

const PUBLIC_NOTICE = {
  policy_version: '1.0',
  effective_from: '2026-10-01',
  summary: 'Aviso sintético para las pruebas de acceso.',
  data_categories: [{ category: 'Datos de cuenta', purpose: 'Permitir el acceso.', required: true }],
};

vi.mock('../src/services/authService', async (importOriginal) => {
  const actual = await importOriginal<typeof AuthServiceModule>();
  return {
    ...actual,
    loginUser: loginUserMock,
    logoutUser: logoutUserMock,
    refreshSession: refreshSessionMock,
  };
});

vi.mock('../src/services/accessTokenStore', async (importOriginal) => {
  const actual = await importOriginal<typeof StoreModule>();
  return {
    ...actual,
    storeAccessToken: storeAccessTokenMock,
    clearAccessToken: clearAccessTokenMock,
    getMillisecondsUntilExpiry: () => 900_000,
  };
});

function buildAxiosError(status: number, data: unknown): Error {
  return new axios.AxiosError(
    'Request failed',
    'ERR_BAD_REQUEST',
    undefined,
    undefined,
    { data, status, statusText: '', headers: {}, config: { headers: {} } } as never,
  );
}

function renderLoginPage() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthProvider>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/agenda" element={<main id="contenido-principal"><h1>Agenda</h1></main>} />
            <Route path="/" element={<HomeRoute />} />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  const emailInput = await screen.findByLabelText(/^correo electrónico/i);
  await user.type(emailInput, VALID_EMAIL);
  await user.type(screen.getByLabelText(/^contraseña/i), VALID_PASSWORD);
}

beforeEach(() => {
  loginUserMock.mockReset();
  logoutUserMock.mockReset();
  refreshSessionMock.mockReset();
  storeAccessTokenMock.mockReset();
  clearAccessTokenMock.mockReset();
  fetchPrivacyNoticeMock.mockReset().mockResolvedValue(PUBLIC_NOTICE);
  // Sin cookie en el navegador: la restauracion inicial falla y queda deslogueado.
  refreshSessionMock.mockRejectedValue(buildAxiosError(401, { detail: 'Sin sesión.' }));
});

describe('LoginPage', () => {
  it('exposes both fields with an accessible label', async () => {
    renderLoginPage();

    expect(await screen.findByLabelText(/^correo electrónico/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^contraseña/i)).toBeInTheDocument();
  });

  it('marks both fields as required for assistive technology', async () => {
    renderLoginPage();

    const emailInput = await screen.findByLabelText(/^correo electrónico/i);
    for (const field of [emailInput, screen.getByLabelText(/^contraseña/i)]) {
      expect(field).toBeRequired();
      expect(field).toHaveAttribute('aria-required', 'true');
    }
  });

  it('says what the asterisk means to screen readers too', async () => {
    renderLoginPage();

    expect(await screen.findByText(/Los campos marcados con/)).toHaveTextContent('Los campos marcados con *un asterisco son obligatorios.');
  });

  it('asks the browser not to autofill a new password on login', async () => {
    renderLoginPage();

    expect(await screen.findByLabelText(/^contraseña/i)).toHaveAttribute(
      'autocomplete',
      'current-password',
    );
  });

  it('blocks the request and shows an accessible error when the form is empty', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));

    expect(loginUserMock).not.toHaveBeenCalled();
    expect(await screen.findByText(/revisá los campos marcados/i)).toBeInTheDocument();
  });

  it('moves the focus to the first invalid field', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/^correo electrónico/i)).toHaveFocus();
    });
  });

  it('does not submit an email with an invalid format', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    await user.type(await screen.findByLabelText(/^correo electrónico/i), 'no-es-mail');
    await user.type(screen.getByLabelText(/^contraseña/i), VALID_PASSWORD);
    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }));

    expect(loginUserMock).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/el correo electrónico no tiene un formato válido/i),
    ).toBeInTheDocument();
  });

  it('clears the field error as soon as the user types again', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    const emailInput = await screen.findByLabelText(/^correo electrónico/i);
    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }));
    expect(await screen.findByText(/ingresá tu correo electrónico/i)).toBeInTheDocument();

    await user.type(emailInput, 'a');

    await waitFor(() => {
      expect(screen.queryByText(/ingresá tu correo electrónico/i)).not.toBeInTheDocument();
    });
  });

  it('sends the trimmed payload and keeps the password untouched', async () => {
    const user = userEvent.setup();
    loginUserMock.mockResolvedValue(SESSION);
    renderLoginPage();

    await user.type(await screen.findByLabelText(/^correo electrónico/i), `  ${VALID_EMAIL}  `);
    await user.type(screen.getByLabelText(/^contraseña/i), VALID_PASSWORD);
    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }));

    await waitFor(() => {
      expect(loginUserMock).toHaveBeenCalledWith({
        email: VALID_EMAIL,
        password: VALID_PASSWORD,
      });
    });
  });

  it('keeps the access token in memory instead of writing it to storage', async () => {
    const user = userEvent.setup();
    loginUserMock.mockResolvedValue(SESSION);
    renderLoginPage();

    await fillValidForm(user);
    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));

    await waitFor(() => {
      expect(storeAccessTokenMock).toHaveBeenCalledWith(SESSION.token);
    });
    expect(window.localStorage.getItem('access_token')).toBeNull();
    expect(window.sessionStorage.getItem('access_token')).toBeNull();
  });

  it('opens agenda directly after a successful login', async () => {
    const user = userEvent.setup();
    loginUserMock.mockResolvedValue(SESSION);
    renderLoginPage();

    await fillValidForm(user);
    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));

    expect(await screen.findByRole('heading', { name: 'Agenda' })).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Agenda | MediTrace'));
    expect(screen.getByRole('link', { name: 'Agenda' })).toHaveAttribute('href', '/agenda');
    expect(screen.getByRole('link', { name: 'Tratamientos' })).toHaveAttribute('href', '/tratamientos');
    expect(screen.getByRole('link', { name: 'Privacidad y consentimiento' })).toHaveAttribute('href', '/privacidad');
  });

  it('moves the focus to the destination content once logged in', async () => {
    const user = userEvent.setup();
    loginUserMock.mockResolvedValue(SESSION);
    renderLoginPage();

    await fillValidForm(user);
    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));

    await waitFor(() => {
      expect(screen.getByRole('main')).toHaveFocus();
    });
  });

  /**
   * Criterio 3 de la US: el mensaje del backend es un unico texto para
   * "contraseña incorrecta" y "email inexistente", y el frontend solo lo muestra.
   */
  it('shows the backend message without adding which credential failed', async () => {
    const user = userEvent.setup();
    loginUserMock.mockRejectedValue(
      buildAxiosError(401, { detail: 'Credenciales inválidas.' }),
    );
    renderLoginPage();

    await fillValidForm(user);
    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));

    const alert = await screen.findByText(/credenciales inválidas/i);
    expect(alert).toBeInTheDocument();
    expect(alert.textContent?.toLowerCase()).not.toContain('contraseña incorrecta');
    expect(alert.textContent?.toLowerCase()).not.toContain('no existe');
  });

  /**
   * Tras un fallo la persona sigue sin sesion y los campos conservan lo tipeado
   * para que pueda reintentar sin volver a escribirlo, en especial en el celular.
   */
  it('does not log the user in when the credentials are rejected', async () => {
    const user = userEvent.setup();
    loginUserMock.mockRejectedValue(
      buildAxiosError(401, { detail: 'Credenciales inválidas.' }),
    );
    renderLoginPage();

    await fillValidForm(user);
    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));

    expect(await screen.findByText(/credenciales inválidas/i)).toBeInTheDocument();
    expect(storeAccessTokenMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Agenda' })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^correo electrónico/i)).toHaveValue(VALID_EMAIL);
    expect(screen.getByLabelText(/^contraseña/i)).toHaveValue(VALID_PASSWORD);
  });

  /**
   * El campo y el botón se deshabilitan mientras se envía; si el servidor
   * rechaza el envío, el foco pasa al aviso de error en vez de perderse.
   */
  it('moves the focus to the error alert when the server rejects the credentials', async () => {
    const user = userEvent.setup();
    loginUserMock.mockRejectedValue(
      buildAxiosError(401, { detail: 'Credenciales inválidas.' }),
    );
    renderLoginPage();

    await fillValidForm(user);
    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));

    const alert = (await screen.findByText(/credenciales inválidas/i)).closest('[tabindex="-1"]');
    expect(alert).not.toBeNull();
    await waitFor(() => expect(alert).toHaveFocus());
    expect(alert).toHaveTextContent('No pudimos iniciar sesión');
  });

  it('moves the focus to the error alert again on each rejected attempt', async () => {
    const user = userEvent.setup();
    loginUserMock
      .mockRejectedValueOnce(new axios.AxiosError('Network Error', 'ERR_NETWORK'))
      .mockRejectedValueOnce(buildAxiosError(429, { detail: 'Demasiados intentos.' }));
    renderLoginPage();

    await fillValidForm(user);
    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));
    const first = (await screen.findByText(/no pudimos conectar con el servidor/i)).closest('[tabindex="-1"]');
    await waitFor(() => expect(first).toHaveFocus());

    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }));
    const second = (await screen.findByText('Demasiados intentos.')).closest('[tabindex="-1"]');
    await waitFor(() => expect(second).toHaveFocus());
  });

  it('keeps focusing the first invalid field when the form does not pass validation', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));

    await waitFor(() => expect(screen.getByLabelText(/^correo electrónico/i)).toHaveFocus());
    expect(loginUserMock).not.toHaveBeenCalled();
  });

  it('reports a disabled account without logging the user in', async () => {
    const user = userEvent.setup();
    loginUserMock.mockRejectedValue(
      buildAxiosError(403, { detail: 'La cuenta está deshabilitada.' }),
    );
    renderLoginPage();

    await fillValidForm(user);
    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));

    expect(await screen.findByText(/la cuenta está deshabilitada/i)).toBeInTheDocument();
    expect(storeAccessTokenMock).not.toHaveBeenCalled();
  });

  it('reports a connectivity problem', async () => {
    const user = userEvent.setup();
    loginUserMock.mockRejectedValue(new axios.AxiosError('Network Error', 'ERR_NETWORK'));
    renderLoginPage();

    await fillValidForm(user);
    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));

    expect(await screen.findByText(/no pudimos conectar con el servidor/i)).toBeInTheDocument();
  });

  it('can be completed using only the keyboard', async () => {
    const user = userEvent.setup();
    loginUserMock.mockResolvedValue(SESSION);
    renderLoginPage();

    const emailInput = await screen.findByLabelText(/^correo electrónico/i);
    emailInput.focus();
    expect(emailInput).toHaveFocus();

    await user.keyboard(VALID_EMAIL);
    await user.tab();
    expect(screen.getByLabelText(/^contraseña/i)).toHaveFocus();
    await user.keyboard(VALID_PASSWORD);

    await user.tab();
    expect(screen.getByRole('button', { name: /mostrar contraseña/i })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: /iniciar sesión/i })).toHaveFocus();

    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(loginUserMock).toHaveBeenCalled();
    });
  });

  it('toggles the password visibility with an accessible button', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    const passwordInput = await screen.findByLabelText(/^contraseña/i);
    await user.type(passwordInput, VALID_PASSWORD);
    expect(passwordInput).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: /mostrar contraseña/i }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    await user.click(screen.getByRole('button', { name: /ocultar contraseña/i }));
    expect(passwordInput).toHaveAttribute('type', 'password');
  });

  it('offers a link to create an account', async () => {
    renderLoginPage();

    expect(await screen.findByRole('link', { name: /crear cuenta/i })).toHaveAttribute(
      'href',
      '/registro',
    );
  });

  it('logs out and drops the in memory token', async () => {
    const user = userEvent.setup();
    loginUserMock.mockResolvedValue(SESSION);
    logoutUserMock.mockResolvedValue({ message: 'Sesión cerrada correctamente.' });
    renderLoginPage();

    await fillValidForm(user);
    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));
    await screen.findByRole('heading', { name: 'Agenda' });

    await user.click(screen.getByRole('button', { name: /^Cuenta de / }));
    await user.click(screen.getByRole('button', { name: /cerrar sesión/i }));

    await waitFor(() => {
      expect(clearAccessTokenMock).toHaveBeenCalled();
    });
    expect(await screen.findByRole('heading', { level: 1, name: /Más claridad/ })).toBeInTheDocument();
  });

  it('closes the local session even when the logout request fails', async () => {
    const user = userEvent.setup();
    loginUserMock.mockResolvedValue(SESSION);
    logoutUserMock.mockRejectedValue(new axios.AxiosError('Network Error', 'ERR_NETWORK'));
    renderLoginPage();

    await fillValidForm(user);
    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));
    await screen.findByRole('heading', { name: 'Agenda' });

    await user.click(screen.getByRole('button', { name: /^Cuenta de / }));
    await user.click(screen.getByRole('button', { name: /cerrar sesión/i }));

    await waitFor(() => {
      expect(clearAccessTokenMock).toHaveBeenCalled();
    });
  });

  it('restores the session from the cookie without asking for credentials', async () => {
    refreshSessionMock.mockReset().mockResolvedValue(SESSION);

    renderLoginPage();

    expect(await screen.findByRole('heading', { name: 'Agenda' })).toBeInTheDocument();
    expect(loginUserMock).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(/^contraseña/i)).not.toBeInTheDocument();
  });

  it('shows a pending state while the cookie is being checked', async () => {
    renderLoginPage();

    expect(screen.getByText(/verificando tu sesión/i)).toBeInTheDocument();
    // The check ends with the form.
    expect(await screen.findByLabelText(/^correo electrónico/i)).toBeInTheDocument();
  });

  it('loads the public notice only on demand and preserves the form when it closes', async () => {
    const user = userEvent.setup();
    renderLoginPage();
    const email = await screen.findByLabelText(/^correo electrónico/i);
    await user.type(email, VALID_EMAIL);
    expect(fetchPrivacyNoticeMock).not.toHaveBeenCalled();

    const disclosure = screen.getByText('Leer el aviso de privacidad');
    await user.click(disclosure);
    expect(await screen.findByText(PUBLIC_NOTICE.summary)).toBeVisible();
    expect(fetchPrivacyNoticeMock).toHaveBeenCalledTimes(1);

    await user.click(disclosure);
    expect(screen.getByText(PUBLIC_NOTICE.summary)).not.toBeVisible();
    expect(email).toHaveValue(VALID_EMAIL);
    await user.click(disclosure);
    expect(screen.getByText(PUBLIC_NOTICE.summary)).toBeVisible();
    expect(fetchPrivacyNoticeMock).toHaveBeenCalledTimes(1);
  });

  it('can retry the public notice without blocking login', async () => {
    const user = userEvent.setup();
    fetchPrivacyNoticeMock.mockRejectedValueOnce(new Error('offline'));
    renderLoginPage();
    const submit = await screen.findByRole('button', { name: /^iniciar sesión$/i });

    await user.click(screen.getByText('Leer el aviso de privacidad'));
    expect(await screen.findByText('No pudimos cargar el aviso de privacidad')).toBeVisible();
    expect(submit).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText(PUBLIC_NOTICE.summary)).toBeVisible();
    expect(fetchPrivacyNoticeMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('No pudimos cargar el aviso de privacidad')).not.toBeInTheDocument();
  });

  it('disables submission while waiting for the login response', async () => {
    const user = userEvent.setup();
    let finishLogin: ((session: typeof SESSION) => void) | undefined;
    loginUserMock.mockReturnValue(new Promise<typeof SESSION>((resolve) => {
      finishLogin = resolve;
    }));
    renderLoginPage();
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /^iniciar sesión$/i }));

    expect(await screen.findByRole('button', { name: 'Iniciando sesión…' })).toBeDisabled();
    expect(screen.getByLabelText(/^correo electrónico/i)).toBeDisabled();
    expect(screen.getByLabelText(/^contraseña/i)).toBeDisabled();
    expect(loginUserMock).toHaveBeenCalledTimes(1);

    finishLogin?.(SESSION);
    expect(await screen.findByRole('heading', { name: 'Agenda' })).toBeInTheDocument();
  });

  it('shows the rate limit message from the API and keeps the email', async () => {
    const user = userEvent.setup();
    loginUserMock.mockRejectedValue(
      buildAxiosError(429, { detail: 'Demasiados intentos. Esperá unos minutos y volvé a intentar.' }),
    );
    renderLoginPage();
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByText('Demasiados intentos. Esperá unos minutos y volvé a intentar.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^correo electrónico/i)).toHaveValue(VALID_EMAIL);
  });

  it('does not end the restoration on a rate limited refresh', async () => {
    refreshSessionMock.mockReset()
      .mockRejectedValueOnce(buildAxiosError(429, { detail: 'Demasiados intentos. Esperá unos minutos y volvé a intentar.' }))
      .mockResolvedValueOnce(SESSION);
    renderLoginPage();

    expect(await screen.findByRole('heading', { name: 'Agenda' }, { timeout: 3000 })).toBeInTheDocument();
    expect(refreshSessionMock).toHaveBeenCalledTimes(2);
  });
});
