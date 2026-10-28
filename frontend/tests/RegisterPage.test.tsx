import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as AuthServiceModule from '../src/services/authService';
import type * as ConsentServiceModule from '../src/services/consentService';
import { RegisterPage } from '../src/features/auth/RegisterPage';
import { RegistrationCountdown } from '../src/features/auth/RegistrationCountdown';

const VALID_EMAIL = 'ana.perez@example.com';
const VALID_FIRST_NAME = 'Ana';
const VALID_LAST_NAME = 'Pérez';
const VALID_FULL_NAME = `${VALID_FIRST_NAME} ${VALID_LAST_NAME}`;
const VALID_PASSWORD = 'Synthetic#2026';

const PRIVACY_NOTICE = {
  policy_version: '1.0',
  effective_from: '2026-10-01',
  summary: 'MediTrace trata datos personales y datos de salud para tu tratamiento.',
  data_categories: [
    {
      category: 'Datos de salud',
      purpose: 'Los medicamentos y horarios que registrás.',
      required: true,
    },
    {
      category: 'Cuidadores autorizados',
      purpose: 'Las cuentas que vos vinculás.',
      required: false,
    },
  ],
};

const CREATED_SESSION = {
  user: {
    id: '3f1b0c2e-0000-4000-8000-000000000001',
    email: VALID_EMAIL,
    full_name: VALID_FULL_NAME,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
  },
  token: { access_token: 'token', token_type: 'bearer', expires_in: 86400 },
};

const registerUserMock = vi.hoisted(() => vi.fn());
const fetchPrivacyNoticeMock = vi.hoisted(() => vi.fn());

vi.mock('../src/services/authService', async (importOriginal) => {
  const actual = await importOriginal<typeof AuthServiceModule>();
  return { ...actual, registerUser: registerUserMock };
});

vi.mock('../src/services/consentService', async (importOriginal) => {
  const actual = await importOriginal<typeof ConsentServiceModule>();
  return { ...actual, fetchPrivacyNotice: fetchPrivacyNoticeMock };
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

async function renderRegisterPage() {
  const result = render(
    <MemoryRouter initialEntries={['/registro']}>
      <Routes>
        <Route path="/registro" element={<RegisterPage />} />
        <Route path="/login" element={<h1>Iniciá sesión</h1>} />
      </Routes>
    </MemoryRouter>,
  );
  // Sin aviso cargado no hay versión que aceptar y el botón queda deshabilitado:
  // los tests arrancan cuando el formulario está listo para enviar.
  await waitFor(() => {
    expect(screen.getByRole('button', { name: /crear cuenta/i })).toBeEnabled();
  });
  return result;
}

async function preparePendingRegistration() {
  let resolveRegistration!: (value: typeof CREATED_SESSION) => void;
  registerUserMock.mockReturnValue(new Promise<typeof CREATED_SESSION>((resolve) => {
    resolveRegistration = resolve;
  }));
  const user = userEvent.setup();
  const result = await renderRegisterPage();
  await fillValidForm(user);
  await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
  vi.useFakeTimers();
  return { ...result, resolveRegistration };
}

async function fillTextFields(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/^correo electrónico/i), VALID_EMAIL);
  await user.type(screen.getByLabelText(/^nombre/i), VALID_FIRST_NAME);
  await user.type(screen.getByLabelText(/^apellido/i), VALID_LAST_NAME);
  await user.type(screen.getByLabelText(/^contraseña/i), VALID_PASSWORD);
  await user.type(screen.getByLabelText(/^repetir contraseña/i), VALID_PASSWORD);
}

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await fillTextFields(user);
  await user.click(screen.getByRole('checkbox', { name: /acepto las condiciones/i }));
}

const consentCheckbox = () => screen.getByRole('checkbox', { name: /acepto las condiciones/i });

function LoginHistoryProbe() {
  const navigate = useNavigate();
  return <button onClick={() => void navigate(-1)}>Volver</button>;
}

beforeEach(() => {
  registerUserMock.mockReset();
  fetchPrivacyNoticeMock.mockReset().mockResolvedValue(PRIVACY_NOTICE);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('RegisterPage', () => {
  it('replaces registration in history and cleans up timers under StrictMode', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/anterior', '/registro']}>
          <Routes>
            <Route path="/anterior" element={<h1>Página anterior</h1>} />
            <Route path="/registro" element={<RegistrationCountdown />} />
            <Route path="/login" element={<LoginHistoryProbe />} />
          </Routes>
        </MemoryRouter>
      </StrictMode>,
    );
    await act(async () => { vi.advanceTimersByTime(20_000); });
    expect(screen.getByRole('button', { name: 'Volver' })).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTimeAsync });
    await user.click(screen.getByRole('button', { name: 'Volver' }));
    expect(screen.getByRole('heading', { name: 'Página anterior' })).toBeInTheDocument();
  });

  it('starts the countdown only after the API confirms registration and redirects at twenty seconds', async () => {
    const { resolveRegistration } = await preparePendingRegistration();
    await act(async () => { vi.advanceTimersByTime(6000); });
    expect(screen.getByRole('button', { name: 'Creando cuenta…' })).toBeDisabled();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Iniciá sesión' })).not.toBeInTheDocument();

    await act(async () => { resolveRegistration(CREATED_SESSION); });
    expect(screen.getByRole('timer')).toHaveTextContent('en 20 segundos');
    expect(screen.getByRole('timer')).toHaveAttribute('aria-live', 'off');
    expect(screen.getByText(/tu cuenta fue creada correctamente/i).closest('[tabindex="-1"]')).toHaveFocus();

    for (const seconds of [19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]) {
      await act(async () => { vi.advanceTimersByTime(1000); });
      expect(screen.getByRole('timer')).toHaveTextContent(`en ${seconds} ${seconds === 1 ? 'segundo.' : 'segundos.'}`);
    }
    await act(async () => { vi.advanceTimersByTime(999); });
    expect(screen.getByRole('timer')).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(screen.getByRole('heading', { name: 'Iniciá sesión' })).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('allows immediate keyboard navigation to login and cancels the countdown', async () => {
    const { resolveRegistration } = await preparePendingRegistration();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await act(async () => { resolveRegistration(CREATED_SESSION); });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTimeAsync });
    await user.tab();
    expect(screen.getByRole('button', { name: 'Quedarme en esta página' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { name: 'Iniciá sesión' })).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('lets the person stop the redirect and stay to read', async () => {
    const { resolveRegistration, container } = await preparePendingRegistration();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await act(async () => { resolveRegistration(CREATED_SESSION); });
    await act(async () => { vi.advanceTimersByTime(2000); });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTimeAsync });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    await user.click(screen.getByRole('button', { name: 'Quedarme en esta página' }));

    expect(vi.getTimerCount()).toBe(0);
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quedarme en esta página' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Te quedás en esta página. Entrá cuando quieras con «Iniciar sesión».');
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveFocus();
    await act(async () => { vi.advanceTimersByTime(10000); });
    expect(screen.getByRole('heading', { name: 'Tu cuenta está lista' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Iniciá sesión' })).not.toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('cancels the redirect when the registration screen unmounts', async () => {
    const { resolveRegistration, unmount } = await preparePendingRegistration();
    await act(async () => { resolveRegistration(CREATED_SESSION); });
    await act(async () => { vi.advanceTimersByTime(2000); });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not start a countdown or redirect after a registration rejection', async () => {
    const user = userEvent.setup();
    registerUserMock.mockRejectedValue(buildAxiosError(409, {
      detail: 'Ya existe una cuenta registrada con ese correo electrónico.',
    }));
    await renderRegisterPage();
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    await screen.findByText(/ya existe una cuenta registrada/i);
    vi.useFakeTimers();
    await act(async () => { vi.advanceTimersByTime(6000); });
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /crear cuenta/i })).toBeEnabled();
    expect(screen.queryByRole('heading', { name: 'Iniciá sesión' })).not.toBeInTheDocument();
  });

  it('keeps the summary and version visible while details never grant consent', async () => {
    const user = userEvent.setup();
    await renderRegisterPage();
    expect(screen.getByText(PRIVACY_NOTICE.summary)).toBeVisible();
    expect(screen.getByText(/Condiciones vigentes: versión/)).toBeVisible();
    expect(screen.getByTestId('categorias-datos')).not.toBeVisible();
    const disclosure = screen.getByText('Ver qué datos tratamos y para qué');
    await user.click(disclosure);
    expect(screen.getByTestId('categorias-datos')).toBeVisible();
    expect(screen.getByText('Datos de salud')).toBeVisible();
    expect(screen.getByText('Cuidadores autorizados')).toBeVisible();
    expect(consentCheckbox()).not.toBeChecked();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('exposes every field with an accessible label, including the consent box', async () => {
    await renderRegisterPage();

    expect(screen.getByLabelText(/^correo electrónico/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^nombre/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^apellido/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^repetir contraseña/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^contraseña/i)).toBeInTheDocument();
    expect(consentCheckbox()).toBeInTheDocument();
  });

  it('marks every field as required for assistive technology', async () => {
    await renderRegisterPage();

    const fields = [
      screen.getByLabelText(/^correo electrónico/i),
      screen.getByLabelText(/^nombre/i),
      screen.getByLabelText(/^apellido/i),
      screen.getByLabelText(/^repetir contraseña/i),
      screen.getByLabelText(/^contraseña/i),
      consentCheckbox(),
    ];

    for (const field of fields) {
      expect(field).toBeRequired();
      expect(field).toHaveAttribute('aria-required', 'true');
    }
  });

  it('starts with the consent box unchecked', async () => {
    await renderRegisterPage();

    expect(consentCheckbox()).not.toBeChecked();
  });

  it('shows what data is processed before creating the account', async () => {
    await renderRegisterPage();

    expect(
      screen.getByRole('heading', { name: /qué datos tratamos y para qué/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Datos de salud')).toBeInTheDocument();
    expect(screen.getByText('Los medicamentos y horarios que registrás.')).toBeInTheDocument();
    expect(screen.getByText('Obligatorio')).toBeInTheDocument();
    expect(screen.getByText('Opcional')).toBeInTheDocument();
    expect(screen.getByText(/publicadas el 1 de octubre de 2026/i)).toBeInTheDocument();
  });

  it('blocks the request and shows an accessible error when the form is empty', async () => {
    const user = userEvent.setup();
    await renderRegisterPage();

    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(registerUserMock).not.toHaveBeenCalled();
    expect(await screen.findByText(/revisá los campos marcados/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^correo electrónico/i)).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(consentCheckbox()).toHaveAttribute('aria-invalid', 'true');
  });

  it('moves the focus to the first invalid field', async () => {
    const user = userEvent.setup();
    await renderRegisterPage();

    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/^nombre/i)).toHaveFocus();
    });
  });

  it('does not submit an email with an invalid format', async () => {
    const user = userEvent.setup();
    await renderRegisterPage();

    await user.type(screen.getByLabelText(/^correo electrónico/i), 'no-es-mail');
    await user.type(screen.getByLabelText(/^nombre/i), VALID_FIRST_NAME);
    await user.type(screen.getByLabelText(/^apellido/i), VALID_LAST_NAME);
    await user.type(screen.getByLabelText(/^contraseña/i), VALID_PASSWORD);
    await user.type(screen.getByLabelText(/^repetir contraseña/i), VALID_PASSWORD);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(registerUserMock).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/el correo electrónico no tiene un formato válido/i),
    ).toBeInTheDocument();
  });

  it('does not submit a password shorter than the minimum', async () => {
    const user = userEvent.setup();
    await renderRegisterPage();

    await user.type(screen.getByLabelText(/^correo electrónico/i), VALID_EMAIL);
    await user.type(screen.getByLabelText(/^nombre/i), VALID_FIRST_NAME);
    await user.type(screen.getByLabelText(/^apellido/i), VALID_LAST_NAME);
    await user.type(screen.getByLabelText(/^contraseña/i), '1234567');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(registerUserMock).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/la contraseña debe tener al menos 8 caracteres/i),
    ).toBeInTheDocument();
  });

  it('does not submit when the consent box is unchecked even with everything valid', async () => {
    const user = userEvent.setup();
    await renderRegisterPage();

    await fillTextFields(user);
    expect(consentCheckbox()).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(registerUserMock).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/aceptá las condiciones de privacidad para crear la cuenta/i),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(consentCheckbox()).toHaveFocus();
    });
  });

  it('clears the consent error as soon as the box is ticked', async () => {
    const user = userEvent.setup();
    await renderRegisterPage();

    await fillTextFields(user);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    expect(
      await screen.findByText(/aceptá las condiciones de privacidad para crear la cuenta/i),
    ).toBeInTheDocument();

    await user.click(consentCheckbox());
    await waitFor(() => {
      expect(
        screen.queryByText(/aceptá las condiciones de privacidad para crear la cuenta/i),
      ).not.toBeInTheDocument();
    });
    expect(consentCheckbox()).toBeChecked();
  });

  it('clears the field error as soon as the user types again', async () => {
    const user = userEvent.setup();
    await renderRegisterPage();

    const emailInput = screen.getByLabelText(/^correo electrónico/i);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    expect(await screen.findByText(/ingresá tu correo electrónico/i)).toBeInTheDocument();

    await user.type(emailInput, 'a');

    await waitFor(() => {
      expect(screen.queryByText(/ingresá tu correo electrónico/i)).not.toBeInTheDocument();
    });
  });

  it('sends the trimmed payload with the accepted version when the data is valid', async () => {
    const user = userEvent.setup();
    registerUserMock.mockResolvedValue(CREATED_SESSION);
    await renderRegisterPage();

    await user.type(screen.getByLabelText(/^correo electrónico/i), `  ${VALID_EMAIL}  `);
    await user.type(screen.getByLabelText(/^nombre/i), `  ${VALID_FIRST_NAME}  `);
    await user.type(screen.getByLabelText(/^apellido/i), `  ${VALID_LAST_NAME}  `);
    await user.type(screen.getByLabelText(/^contraseña/i), VALID_PASSWORD);
    await user.type(screen.getByLabelText(/^repetir contraseña/i), VALID_PASSWORD);
    await user.click(consentCheckbox());
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    await waitFor(() => {
      expect(registerUserMock).toHaveBeenCalledWith({
        email: VALID_EMAIL,
        full_name: VALID_FULL_NAME,
        password: VALID_PASSWORD,
        consent: { granted: true, policy_version: '1.0' },
        // The browser's zone, so the backend works out the doses in the person's time.
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
    });
  });

  it('confirms the registration and shows the created account and the accepted version', async () => {
    const user = userEvent.setup();
    registerUserMock.mockResolvedValue(CREATED_SESSION);
    await renderRegisterPage();

    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(
      await screen.findByText(/tu cuenta fue creada correctamente/i),
    ).toBeInTheDocument();
    expect(await screen.findByText(VALID_EMAIL)).toBeInTheDocument();
    expect(
      screen.getByText(/registramos tu aceptación de las condiciones de privacidad versión/i),
    ).toBeInTheDocument();
    expect(screen.getByText('1.0')).toBeInTheDocument();
  });

  it('surfaces the conflict message when the email is already registered', async () => {
    const user = userEvent.setup();
    registerUserMock.mockRejectedValue(
      buildAxiosError(409, {
        detail: 'Ya existe una cuenta registrada con ese correo electrónico.',
      }),
    );
    await renderRegisterPage();

    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    const message = await screen.findByText(/ya existe una cuenta registrada con ese correo electrónico/i);
    expect(message).toBeInTheDocument();
    // The fields were disabled while sending: the focus goes to the alert.
    await waitFor(() => expect(message.closest('[tabindex="-1"]')).toHaveFocus());
  });

  it('keeps the form blocked and explains the issue when the notice cannot be loaded', async () => {
    fetchPrivacyNoticeMock.mockReset().mockRejectedValue(new Error('sin red'));
    render(
      <MemoryRouter initialEntries={['/registro']}>
        <Routes>
          <Route path="/registro" element={<RegisterPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/hoy no se puede crear una cuenta/i),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /crear cuenta/i })).toBeDisabled();
    });

    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('can be completed using only the keyboard', async () => {
    const user = userEvent.setup();
    registerUserMock.mockResolvedValue(CREATED_SESSION);
    await renderRegisterPage();

    const firstNameInput = screen.getByLabelText(/^nombre/i);
    firstNameInput.focus();
    expect(firstNameInput).toHaveFocus();
    await user.keyboard(VALID_FIRST_NAME);
    await user.tab();
    expect(screen.getByLabelText(/^apellido/i)).toHaveFocus();
    await user.keyboard(VALID_LAST_NAME);
    await user.tab();
    expect(screen.getByLabelText(/^correo electrónico/i)).toHaveFocus();
    await user.keyboard(VALID_EMAIL);
    await user.tab();
    expect(screen.getByLabelText(/^contraseña/i)).toHaveFocus();
    await user.keyboard(VALID_PASSWORD);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Mostrar contraseña' })).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText(/^repetir contraseña/i)).toHaveFocus();
    await user.keyboard(VALID_PASSWORD);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Mostrar confirmación de contraseña' })).toHaveFocus();
    await user.tab();
    expect(screen.getByText('Ver qué datos tratamos y para qué')).toHaveFocus();
    await user.tab();
    expect(consentCheckbox()).toHaveFocus();
    await user.keyboard(' ');
    await user.tab();
    expect(screen.getByRole('button', { name: /crear cuenta/i })).toHaveFocus();
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(registerUserMock).toHaveBeenCalled();
    });
  });

  it('toggles the password visibility with an accessible button', async () => {
    const user = userEvent.setup();
    await renderRegisterPage();

    const passwordInput = screen.getByLabelText(/^contraseña/i);
    await user.type(passwordInput, VALID_PASSWORD);
    expect(passwordInput).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: /mostrar contraseña/i }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    await user.click(screen.getByRole('button', { name: /ocultar contraseña/i }));
    expect(passwordInput).toHaveAttribute('type', 'password');
  });

  it('blocks mismatched passwords, focuses confirmation and allows correction', async () => {
    const user = userEvent.setup();
    registerUserMock.mockResolvedValue(CREATED_SESSION);
    await renderRegisterPage();
    await fillValidForm(user);
    const confirmation = screen.getByLabelText(/^repetir contraseña/i);
    await user.clear(confirmation);
    await user.type(confirmation, 'Different#2026');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(registerUserMock).not.toHaveBeenCalled();
    expect(await screen.findByText('Las contraseñas no coinciden.')).toBeInTheDocument();
    expect(confirmation).toHaveFocus();
    await user.clear(confirmation);
    await user.type(confirmation, VALID_PASSWORD);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    expect(await screen.findByText(/tu cuenta fue creada correctamente/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', '/login');
  });

  it('associates a server full-name error with the first name field', async () => {
    const user = userEvent.setup();
    registerUserMock.mockRejectedValue(buildAxiosError(422, {
      detail: [{ loc: ['body', 'full_name'], msg: 'Invalid full name', type: 'value_error' }],
    }));
    await renderRegisterPage();
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    await waitFor(() => expect(screen.getByLabelText(/^nombre/i)).toHaveFocus());
    expect(screen.getByLabelText(/^nombre/i)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/tu cuenta fue creada correctamente/i)).not.toBeInTheDocument();
  });

  it('retries the privacy notice without losing data or accepting consent', async () => {
    const user = userEvent.setup();
    fetchPrivacyNoticeMock.mockRejectedValueOnce(new Error('offline'));
    render(<MemoryRouter><RegisterPage /></MemoryRouter>);
    await screen.findByText(/hoy no se puede crear una cuenta/i);
    await user.type(screen.getByLabelText(/^nombre/i), VALID_FIRST_NAME);
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    await waitFor(() => expect(screen.getByRole('button', { name: /crear cuenta/i })).toBeEnabled());
    expect(screen.getByLabelText(/^nombre/i)).toHaveValue(VALID_FIRST_NAME);
    expect(consentCheckbox()).not.toBeChecked();
    expect(registerUserMock).not.toHaveBeenCalled();
  });

  it('marks the consent checkbox when the backend rejects consent.policy_version', async () => {
    const user = userEvent.setup();
    registerUserMock.mockRejectedValue(buildAxiosError(422, {
      detail: [{ loc: ['body', 'consent', 'policy_version'], msg: 'Debe tener como máximo 32 caracteres.', type: 'string_too_long' }],
    }));
    await renderRegisterPage();
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    await waitFor(() => expect(consentCheckbox()).toHaveFocus());
    expect(consentCheckbox()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Debe tener como máximo 32 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('Condiciones de privacidad: debe tener como máximo 32 caracteres.')).toBeInTheDocument();
  });

  it('marks the consent checkbox when the backend refuses consent.granted', async () => {
    const user = userEvent.setup();
    const message = 'Necesita aceptar las condiciones de privacidad para crear una cuenta.';
    registerUserMock.mockRejectedValue(buildAxiosError(422, {
      detail: [{ loc: ['body', 'consent', 'granted'], msg: message, type: 'value_error' }],
    }));
    await renderRegisterPage();
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    await waitFor(() => expect(consentCheckbox()).toHaveFocus());
    expect(consentCheckbox()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByText('Condiciones de privacidad: necesita aceptar las condiciones de privacidad para crear una cuenta.')).toBeInTheDocument();
  });

  it('shows the Spanish message the backend wrote for each field', async () => {
    const user = userEvent.setup();
    registerUserMock.mockRejectedValue(buildAxiosError(422, {
      detail: [{ loc: ['body', 'password'], msg: 'Debe tener como máximo 72 caracteres.', type: 'string_too_long' }],
    }));
    await renderRegisterPage();
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    await waitFor(() => expect(screen.getByLabelText(/^contraseña/i)).toHaveFocus());
    expect(screen.getByText('Debe tener como máximo 72 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('Contraseña: debe tener como máximo 72 caracteres.')).toBeInTheDocument();
  });

  it('shows the rate limit message and keeps what was typed', async () => {
    const user = userEvent.setup();
    registerUserMock.mockRejectedValue(buildAxiosError(429, {
      detail: 'Demasiados intentos. Esperá unos minutos y volvé a intentar.',
    }));
    await renderRegisterPage();
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(await screen.findByText('Demasiados intentos. Esperá unos minutos y volvé a intentar.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^correo electrónico/i)).toHaveValue(VALID_EMAIL);
    expect(consentCheckbox()).toBeChecked();
  });

  it('validates the full name and password limits before calling the API', async () => {
    const user = userEvent.setup();
    await renderRegisterPage();
    await fillValidForm(user);
    await user.type(screen.getByLabelText(/^apellido/i), 'x'.repeat(120));
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(await screen.findByText(/pueden tener hasta 120 caracteres/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^apellido/i)).toHaveFocus();
    expect(registerUserMock).not.toHaveBeenCalled();
  });
});
