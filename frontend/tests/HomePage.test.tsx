import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import type * as AuthServiceModule from '../src/services/authService';
import type * as TreatmentServiceModule from '../src/services/treatmentService';
import type * as ConsentServiceModule from '../src/services/consentService';
import { clearAccessToken } from '../src/services/accessTokenStore';

const refreshSessionMock = vi.hoisted(() => vi.fn());
const fetchPrivacyNoticeMock = vi.hoisted(() => vi.fn());
const listTreatmentsMock = vi.hoisted(() => vi.fn());

vi.mock('../src/services/authService', async (importOriginal) => {
  const actual = await importOriginal<typeof AuthServiceModule>();
  return { ...actual, refreshSession: refreshSessionMock };
});

vi.mock('../src/services/consentService', async (importOriginal) => {
  const actual = await importOriginal<typeof ConsentServiceModule>();
  return { ...actual, fetchPrivacyNotice: fetchPrivacyNoticeMock };
});

vi.mock('../src/services/treatmentService', async (importOriginal) => {
  const actual = await importOriginal<typeof TreatmentServiceModule>();
  return { ...actual, listTreatments: listTreatmentsMock };
});

const NOTICE = {
  policy_version: '1.0',
  effective_from: '2026-10-01',
  summary: 'Aviso sintético de privacidad para pruebas.',
  data_categories: [{ category: 'Datos de salud', purpose: 'Organizar tu tratamiento.', required: true }],
};

function renderHome(path = '/') {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

beforeEach(() => {
  clearAccessToken();
  listTreatmentsMock.mockReset().mockResolvedValue([]);
  refreshSessionMock.mockReset().mockRejectedValue(new Error('No session'));
  fetchPrivacyNoticeMock.mockReset().mockResolvedValue(NOTICE);
});

describe('Public landing page', () => {
  it('renders the landing at / without requiring a session and keeps its real destinations', async () => {
    renderHome();
    expect(await screen.findByRole('heading', { level: 1, name: /Más claridad/ })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Inicio | MediTrace'));
    expect(screen.getAllByRole('link', { name: 'Crear cuenta' })).toHaveLength(3);
    for (const link of screen.getAllByRole('link', { name: 'Crear cuenta' })) {
      expect(link).toHaveAttribute('href', '/registro');
    }
    expect(screen.getAllByRole('link', { name: 'Iniciar sesión' })).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Ya tengo cuenta' })).toHaveAttribute('href', '/login');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(fetchPrivacyNoticeMock).not.toHaveBeenCalled();
  });

  it('waits for restoration without flashing the landing', () => {
    refreshSessionMock.mockReturnValue(new Promise(() => {}));
    renderHome();
    expect(screen.getByRole('status')).toHaveTextContent('Verificando tu sesión…');
    expect(screen.queryByRole('heading', { level: 1, name: /Más claridad/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Crear cuenta' })).not.toBeInTheDocument();
    expect(listTreatmentsMock).not.toHaveBeenCalled();
  });

  it('opens agenda without marketing content after a session is restored', async () => {
    refreshSessionMock.mockResolvedValue({
      user: { id: '00000000-0000-4000-8000-000000000001', email: 'persona@example.invalid', full_name: 'Persona Sintética', is_active: true, created_at: '2026-10-11T00:00:00Z' },
      token: { access_token: 'synthetic-test-token', token_type: 'bearer', expires_in: 900 },
    });
    renderHome();
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu agenda de hoy' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: /Más claridad/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Crear cuenta' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacidad y consentimiento' })).toHaveAttribute('href', '/privacidad');
    expect(screen.getByRole('button', { name: 'Cuenta de Persona Sintética' })).toBeInTheDocument();
  });

  it('takes a visitor to the real login page', async () => {
    const user = userEvent.setup();
    renderHome();
    await screen.findByRole('heading', { level: 1, name: /Más claridad/ });
    await user.click(screen.getByRole('link', { name: 'Ya tengo cuenta' }));
    expect(await screen.findByRole('heading', { name: 'Iniciá sesión' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Correo electrónico/)).toHaveValue('');
  });

  it('takes a visitor to registration with consent still unchecked', async () => {
    const user = userEvent.setup();
    renderHome();
    await screen.findByRole('heading', { level: 1, name: /Más claridad/ });
    await user.click(screen.getAllByRole('link', { name: 'Crear cuenta' })[0]);
    expect(await screen.findByRole('heading', { name: 'Creá tu cuenta' })).toBeInTheDocument();
    expect(await screen.findByRole('checkbox', { name: /Acepto las condiciones/ })).not.toBeChecked();
  });

  it('loads the public privacy notice only on demand and recovers from an error', async () => {
    const user = userEvent.setup();
    fetchPrivacyNoticeMock.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(NOTICE);
    renderHome();
    await screen.findByRole('heading', { level: 1, name: /Más claridad/ });
    expect(fetchPrivacyNoticeMock).not.toHaveBeenCalled();
    await user.click(screen.getByText('Leer el aviso de privacidad'));
    expect(await screen.findByText('No pudimos cargar el aviso de privacidad')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Crear cuenta' })[0]).toHaveAttribute('href', '/registro');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText(NOTICE.summary)).toBeInTheDocument();
    expect(fetchPrivacyNoticeMock).toHaveBeenCalledTimes(2);
  });

  it('returns unknown URLs to the landing', async () => {
    renderHome('/unknown-route');
    expect(await screen.findByRole('heading', { level: 1, name: /Más claridad/ })).toBeInTheDocument();
    expect(document.title).toBe('Inicio | MediTrace');
  });

  it('keeps protected routes behind login', async () => {
    renderHome('/tratamientos');
    expect(await screen.findByRole('heading', { name: 'Iniciá sesión' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: /Más claridad/ })).not.toBeInTheDocument();
  });

  it('supports expandable questions and passes the automated accessibility scan', async () => {
    const user = userEvent.setup();
    const { container } = renderHome();
    await screen.findByRole('heading', { level: 1, name: /Más claridad/ });
    const question = screen.getByText('¿MediTrace me indica qué medicamento tomar?');
    await user.click(question);
    expect(question.closest('details')).toHaveAttribute('open');
    await user.click(question);
    expect(question.closest('details')).not.toHaveAttribute('open');
    expect((await axe(container)).violations).toEqual([]);
  });
});
