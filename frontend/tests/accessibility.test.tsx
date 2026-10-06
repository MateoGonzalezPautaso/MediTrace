import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as AuthServiceModule from '../src/services/authService';
import { App } from '../src/App';

const refreshSessionMock = vi.hoisted(() => vi.fn());
const loginUserMock = vi.hoisted(() => vi.fn());

vi.mock('../src/services/authService', async (importOriginal) => {
  const actual = await importOriginal<typeof AuthServiceModule>();
  return { ...actual, refreshSession: refreshSessionMock, loginUser: loginUserMock };
});

const AUTHENTICATED_SESSION = {
  user: {
    id: '3f1b0c2e-0000-4000-8000-000000000001',
    email: 'ana.perez@example.com',
    full_name: 'Ana Pérez',
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
  },
  token: { access_token: 'token', token_type: 'bearer', expires_in: 900 },
};

function renderApp(path = '/registro') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

async function audit(element: HTMLElement) {
  const results = await axe(element);
  const summary = results.violations.map(
    (violation) =>
      `[${violation.impact}] ${violation.id}: ${violation.help} -> ${violation.nodes
        .map((node) => node.target.join(' '))
        .join(', ')}`,
  );
  expect(summary, 'violaciones de accesibilidad detectadas').toEqual([]);
}

beforeEach(() => {
  refreshSessionMock.mockReset().mockRejectedValue(new Error('sin cookie'));
  loginUserMock.mockReset();
});

describe('accesibilidad WCAG 2.2 AA', () => {
  it('la pantalla de registro no tiene violaciones', async () => {
    const { container } = renderApp();

    await audit(container);
  });

  it('la pantalla con errores visibles no tiene violaciones', async () => {
    const user = userEvent.setup();
    const { container } = renderApp();

    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    expect(await screen.findByText(/revisá los campos marcados/i)).toBeInTheDocument();

    await audit(container);
  });

  it('la pantalla completa con layout, header y footer no tiene violaciones', async () => {
    renderApp();

    expect(
      await screen.findByRole('heading', { level: 1, name: /crear tu cuenta/i }),
    ).toBeInTheDocument();
    await audit(document.body);
  });

  it('la pantalla de inicio de sesión no tiene violaciones', async () => {
    const { container } = renderApp('/login');

    await screen.findByRole('heading', { level: 1, name: /iniciar sesión/i });
    await audit(container);
  });

  it('la pantalla de inicio de sesión con errores visibles no tiene violaciones', async () => {
    const user = userEvent.setup();
    const { container } = renderApp('/login');

    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));
    expect(await screen.findByText(/revisá los campos marcados/i)).toBeInTheDocument();

    await audit(container);
  });

  it('el aviso de credenciales inválidas no tiene violaciones', async () => {
    const user = userEvent.setup();
    loginUserMock.mockRejectedValue(
      Object.assign(new Error('Request failed'), {
        isAxiosError: true,
        response: { data: { detail: 'Credenciales inválidas.' } },
      }),
    );
    const { container } = renderApp('/login');

    await user.type(await screen.findByLabelText(/^correo electrónico/i), 'ana.perez@example.com');
    await user.type(screen.getByLabelText(/^contraseña/i), 'Synthetic#2026');
    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }));
    expect(await screen.findByText(/credenciales inválidas/i)).toBeInTheDocument();

    await audit(container);
  });

  it('la pantalla de sesión iniciada no tiene violaciones', async () => {
    refreshSessionMock.mockReset().mockResolvedValue(AUTHENTICATED_SESSION);
    const { container } = renderApp('/login');

    expect(await screen.findByText(/iniciaste sesión correctamente/i)).toBeInTheDocument();
    await audit(container);
  });

  it('el layout de la pantalla de inicio de sesión no tiene violaciones', async () => {
    renderApp('/login');

    await screen.findByRole('heading', { level: 1, name: /iniciar sesión/i });
    await audit(document.body);
  });
});
