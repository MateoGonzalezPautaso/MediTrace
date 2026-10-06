import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as AuthServiceModule from '../src/services/authService';
import { RegisterPage } from '../src/features/auth/RegisterPage';

const VALID_EMAIL = 'ana.perez@example.com';
const VALID_FULL_NAME = 'Ana Pérez';
const VALID_PASSWORD = 'Synthetic#2026';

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

vi.mock('../src/services/authService', async (importOriginal) => {
  const actual = await importOriginal<typeof AuthServiceModule>();
  return { ...actual, registerUser: registerUserMock };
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

function renderRegisterPage() {
  return render(
    <MemoryRouter initialEntries={['/registro']}>
      <Routes>
        <Route path="/registro" element={<RegisterPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/^correo electrónico/i), VALID_EMAIL);
  await user.type(screen.getByLabelText(/^nombre completo/i), VALID_FULL_NAME);
  await user.type(screen.getByLabelText(/^contraseña/i), VALID_PASSWORD);
}

beforeEach(() => {
  registerUserMock.mockReset();
});

describe('RegisterPage', () => {
  it('exposes every field with an accessible label', () => {
    renderRegisterPage();

    expect(screen.getByLabelText(/^correo electrónico/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^nombre completo/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^contraseña/i)).toBeInTheDocument();
  });

  it('marks every field as required for assistive technology', () => {
    renderRegisterPage();

    const fields = [
      screen.getByLabelText(/^correo electrónico/i),
      screen.getByLabelText(/^nombre completo/i),
      screen.getByLabelText(/^contraseña/i),
    ];

    for (const field of fields) {
      expect(field).toBeRequired();
      expect(field).toHaveAttribute('aria-required', 'true');
    }
  });

  it('blocks the request and shows an accessible error when the form is empty', async () => {
    const user = userEvent.setup();
    renderRegisterPage();

    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(registerUserMock).not.toHaveBeenCalled();
    expect(await screen.findByText(/revisá los campos marcados/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^correo electrónico/i)).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('moves the focus to the first invalid field', async () => {
    const user = userEvent.setup();
    renderRegisterPage();

    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/^correo electrónico/i)).toHaveFocus();
    });
  });

  it('does not submit an email with an invalid format', async () => {
    const user = userEvent.setup();
    renderRegisterPage();

    await user.type(screen.getByLabelText(/^correo electrónico/i), 'no-es-mail');
    await user.type(screen.getByLabelText(/^nombre completo/i), VALID_FULL_NAME);
    await user.type(screen.getByLabelText(/^contraseña/i), VALID_PASSWORD);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(registerUserMock).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/el correo electrónico no tiene un formato válido/i),
    ).toBeInTheDocument();
  });

  it('does not submit a password shorter than the minimum', async () => {
    const user = userEvent.setup();
    renderRegisterPage();

    await user.type(screen.getByLabelText(/^correo electrónico/i), VALID_EMAIL);
    await user.type(screen.getByLabelText(/^nombre completo/i), VALID_FULL_NAME);
    await user.type(screen.getByLabelText(/^contraseña/i), '1234567');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(registerUserMock).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/la contraseña debe tener al menos 8 caracteres/i),
    ).toBeInTheDocument();
  });

  it('clears the field error as soon as the user types again', async () => {
    const user = userEvent.setup();
    renderRegisterPage();

    const emailInput = screen.getByLabelText(/^correo electrónico/i);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    expect(await screen.findByText(/ingresá tu correo electrónico/i)).toBeInTheDocument();

    await user.type(emailInput, 'a');

    await waitFor(() => {
      expect(screen.queryByText(/ingresá tu correo electrónico/i)).not.toBeInTheDocument();
    });
  });

  it('sends the trimmed payload when the data is valid', async () => {
    const user = userEvent.setup();
    registerUserMock.mockResolvedValue(CREATED_SESSION);
    renderRegisterPage();

    await user.type(screen.getByLabelText(/^correo electrónico/i), `  ${VALID_EMAIL}  `);
    await user.type(screen.getByLabelText(/^nombre completo/i), `  ${VALID_FULL_NAME}  `);
    await user.type(screen.getByLabelText(/^contraseña/i), VALID_PASSWORD);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    await waitFor(() => {
      expect(registerUserMock).toHaveBeenCalledWith({
        email: VALID_EMAIL,
        full_name: VALID_FULL_NAME,
        password: VALID_PASSWORD,
      });
    });
  });

  it('confirms the registration and shows the created account', async () => {
    const user = userEvent.setup();
    registerUserMock.mockResolvedValue(CREATED_SESSION);
    renderRegisterPage();

    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(
      await screen.findByText(/tu cuenta fue creada correctamente/i),
    ).toBeInTheDocument();
    expect(await screen.findByText(VALID_EMAIL)).toBeInTheDocument();
  });

  it('surfaces the conflict message when the email is already registered', async () => {
    const user = userEvent.setup();
    registerUserMock.mockRejectedValue(
      buildAxiosError(409, {
        detail: 'Ya existe una cuenta registrada con ese correo electrónico.',
      }),
    );
    renderRegisterPage();

    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(
      await screen.findByText(/ya existe una cuenta registrada con ese correo electrónico/i),
    ).toBeInTheDocument();
  });

  it('can be completed using only the keyboard', async () => {
    const user = userEvent.setup();
    registerUserMock.mockResolvedValue(CREATED_SESSION);
    renderRegisterPage();

    const emailInput = screen.getByLabelText(/^correo electrónico/i);
    emailInput.focus();
    expect(emailInput).toHaveFocus();

    await user.keyboard(VALID_EMAIL);
    await user.tab();
    expect(screen.getByLabelText(/^nombre completo/i)).toHaveFocus();
    await user.keyboard(VALID_FULL_NAME);
    await user.tab();
    expect(screen.getByLabelText(/^contraseña/i)).toHaveFocus();
    await user.keyboard(VALID_PASSWORD);

    await user.tab();
    expect(screen.getByRole('button', { name: /mostrar contraseña/i })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: /crear cuenta/i })).toHaveFocus();

    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(registerUserMock).toHaveBeenCalled();
    });
  });

  it('toggles the password visibility with an accessible button', async () => {
    const user = userEvent.setup();
    renderRegisterPage();

    const passwordInput = screen.getByLabelText(/^contraseña/i);
    await user.type(passwordInput, VALID_PASSWORD);
    expect(passwordInput).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: /mostrar contraseña/i }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    await user.click(screen.getByRole('button', { name: /ocultar contraseña/i }));
    expect(passwordInput).toHaveAttribute('type', 'password');
  });
});