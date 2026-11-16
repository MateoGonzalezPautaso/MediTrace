import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as AuthServiceModule from '../src/services/authService';
import type * as TreatmentServiceModule from '../src/services/treatmentService';
import type * as ConsentServiceModule from '../src/services/consentService';
import { App } from '../src/App';

const refreshSessionMock = vi.hoisted(() => vi.fn());
const loginUserMock = vi.hoisted(() => vi.fn());
const fetchPrivacyNoticeMock = vi.hoisted(() => vi.fn());
const listTreatmentsMock = vi.hoisted(() => vi.fn());
const fetchConsentStateMock = vi.hoisted(() => vi.fn());
const fetchConsentHistoryMock = vi.hoisted(() => vi.fn());
const revokeConsentMock = vi.hoisted(() => vi.fn());

const getReminderSettings = vi.hoisted(() => vi.fn());
const getNextReminder = vi.hoisted(() => vi.fn());
const getAccountActivity = vi.hoisted(() => vi.fn());
vi.mock('../src/services/activityService', () => ({ getAccountActivity }));
vi.mock('../src/services/reminderService', () => ({ getReminderSettings, getNextReminder }));
vi.mock('../src/services/authService', async (importOriginal) => {
  const actual = await importOriginal<typeof AuthServiceModule>();
  return { ...actual, refreshSession: refreshSessionMock, loginUser: loginUserMock };
});

vi.mock('../src/services/consentService', async (importOriginal) => {
  const actual = await importOriginal<typeof ConsentServiceModule>();
  return {
    ...actual,
    fetchPrivacyNotice: fetchPrivacyNoticeMock,
    fetchConsentState: fetchConsentStateMock,
    fetchConsentHistory: fetchConsentHistoryMock,
    revokeConsent: revokeConsentMock,
  };
});

vi.mock('../src/services/treatmentService', async (importOriginal) => {
  const actual = await importOriginal<typeof TreatmentServiceModule>();
  return { ...actual, listTreatments: listTreatmentsMock };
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
  revocation_consequences: [
    'MediTrace deja de usar tus datos para las finalidades descritas.',
    'Tu cuenta sigue activa.',
  ],
  revocation_options: [
    {
      code: 'contact_privacy_team',
      label: 'Escribir al equipo de privacidad',
      description: 'Escribí a meditrace.recordatorios@gmail.com.',
      available: true,
    },
    {
      code: 'delete_account',
      label: 'Solicitar la eliminación de la cuenta',
      description: 'Se atiende a pedido.',
      available: false,
    },
  ],
};

const CONSENT_STATE = {
  granted: true,
  policy_version: '1.0',
  granted_at: '2026-10-06T10:00:00.000000Z',
  revoked_at: null,
  revoked_reason: null,
  is_current_version: true,
  user_id: '3f1b0c2e-0000-4000-8000-000000000001',
};

const CONSENT_HISTORY = {
  user_id: '3f1b0c2e-0000-4000-8000-000000000001',
  current_version: '1.0',
  records: [
    {
      id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      event: 'granted',
      policy_version: '1.0',
      reason: null,
      revoked_record_id: null,
      created_at: '2026-10-06T10:00:00.000000Z',
    },
  ],
};

const REVOCATION = {
  message: 'Revocamos el consentimiento que habías otorgado.',
  revoked_at: '2026-10-06T11:00:00.000000Z',
  policy_version: '1.0',
  consequences: [
    'MediTrace deja de usar tus datos para las finalidades descritas.',
    'Tu cuenta sigue activa.',
  ],
  available_options: [
    {
      code: 'contact_privacy_team',
      label: 'Escribir al equipo de privacidad',
      description: 'Escribí a meditrace.recordatorios@gmail.com.',
      available: true,
    },
    {
      code: 'delete_account',
      label: 'Solicitar la eliminación de la cuenta',
      description: 'Se atiende a pedido.',
      available: false,
    },
  ],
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

async function renderAuthenticatedPrivacyPage() {
  refreshSessionMock.mockReset().mockResolvedValue(AUTHENTICATED_SESSION);
  fetchConsentStateMock.mockReset().mockResolvedValue(CONSENT_STATE);
  fetchConsentHistoryMock.mockReset().mockResolvedValue(CONSENT_HISTORY);
  const { container } = renderApp('/privacidad');

  await screen.findByRole('heading', { level: 1, name: /Tu configuración y privacidad/i });
  await screen.findByText(/tu consentimiento está vigente/i);
  // The account activity is audited with its events, a failed login included.
  await screen.findByText('No se completó: la contraseña era incorrecta.');

  return container;
}

const ACTIVITY = [
  { id: 'a2', action: 'login', action_label: 'Inicio de sesión', outcome: 'failure', reason: 'invalid_credentials', resource_type: null, resource_id: null, created_at: '2026-10-06T10:05:00Z' },
  { id: 'a1', action: 'login', action_label: 'Inicio de sesión', outcome: 'success', reason: null, resource_type: null, resource_id: null, created_at: '2026-10-06T10:00:00Z' },
];

beforeEach(() => {
  getAccountActivity.mockReset().mockResolvedValue(ACTIVITY);
  getNextReminder.mockReset().mockResolvedValue({ dose: null, date: null, push_subscriptions: 0, email_enabled: false });
  getReminderSettings.mockReset().mockResolvedValue({
    email_enabled: false, email: 'persona@example.invalid', push_subscriptions: 0,
    channels: { push_available: false, push_public_key: null, email_available: false },
  });
  refreshSessionMock.mockReset().mockRejectedValue(new Error('sin cookie'));
  loginUserMock.mockReset();
  listTreatmentsMock.mockReset().mockResolvedValue([]);
  fetchPrivacyNoticeMock.mockReset().mockResolvedValue(PRIVACY_NOTICE);
  fetchConsentStateMock.mockReset();
  fetchConsentHistoryMock.mockReset();
  revokeConsentMock.mockReset();
});

describe('accesibilidad WCAG 2.2 AA', () => {
  it('la pantalla de registro no tiene violaciones', async () => {
    const user = userEvent.setup();
    const { container } = renderApp();

    await screen.findByRole('heading', { name: /qué datos tratamos y para qué/i });
    await audit(container);
    await user.click(screen.getByText('Ver qué datos tratamos y para qué'));
    await audit(container);
  });

  it('la pantalla con errores visibles no tiene violaciones', async () => {
    const user = userEvent.setup();
    const { container } = renderApp();
    await waitForSubmitEnabled();

    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    expect(await screen.findByText(/revisá los campos marcados/i)).toBeInTheDocument();

    await audit(container);
  });

  it('la pantalla completa de registro con su layout no tiene violaciones', async () => {
    renderApp();
    await waitForSubmitEnabled();
    expect(
      screen.getByRole('heading', { level: 1, name: /creá tu cuenta/i }),
    ).toBeInTheDocument();
    await audit(document.body);
  });

  it('la pantalla de inicio de sesión no tiene violaciones', async () => {
    const { container } = renderApp('/login');

    await screen.findByRole('heading', { level: 1, name: /iniciá sesión/i });
    await audit(container);
  });

  it('la pantalla de inicio de sesión con errores visibles no tiene violaciones', async () => {
    const user = userEvent.setup();
    const { container } = renderApp('/login');

    await user.click(await screen.findByRole('button', { name: /iniciar sesión/i }));
    expect(await screen.findByText(/revisá los campos marcados/i)).toBeInTheDocument();

    await audit(container);
  });

  it('the public notice has no accessibility violations when expanded', async () => {
    const user = userEvent.setup();
    const { container } = renderApp('/login');
    await screen.findByLabelText(/^correo electrónico/i);

    const disclosure = screen.getByText('Leer el aviso de privacidad');
    await user.click(disclosure);
    await screen.findByRole('heading', { name: 'Qué datos tratamos y para qué' });

    expect(disclosure).toHaveFocus();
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

  it('el destino del login con sesión activa no tiene violaciones', async () => {
    refreshSessionMock.mockReset().mockResolvedValue(AUTHENTICATED_SESSION);
    const { container } = renderApp('/login');

    expect(await screen.findByRole('heading', { level: 1, name: 'Tu agenda de hoy' })).toBeInTheDocument();
    // Let the agenda finish its requests inside act(), before the audit.
    await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
    await audit(container);
  });

  it('el layout de la pantalla de inicio de sesión no tiene violaciones', async () => {
    renderApp('/login');

    await screen.findByRole('heading', { level: 1, name: /iniciá sesión/i });
    await audit(document.body);
  });

  it('la pantalla de privacidad autenticada no tiene violaciones', async () => {
    const container = await renderAuthenticatedPrivacyPage();

    await audit(container);
  });

  it('el formulario de confirmación de revocación no tiene violaciones', async () => {
    const user = userEvent.setup();
    const container = await renderAuthenticatedPrivacyPage();

    await user.click(screen.getByRole('button', { name: /revocar el consentimiento/i }));
    await screen.findByRole('heading', { name: /revocar el consentimiento/i });
    // Audited with the consequences already on screen, before confirming (HU03).
    await screen.findByRole('heading', { level: 4, name: 'Si revocás tu consentimiento' });

    await audit(container);
  });

  it('la pantalla con las consecuencias de la revocación no tiene violaciones', async () => {
    const user = userEvent.setup();
    revokeConsentMock.mockReset().mockResolvedValue(REVOCATION);
    const container = await renderAuthenticatedPrivacyPage();

    await user.click(screen.getByRole('button', { name: /revocar el consentimiento/i }));
    await user.click(await screen.findByRole('button', { name: /confirmar revocación/i }));
    await screen.findByRole('heading', { name: /qué pasa ahora/i });

    await audit(container);
  });

  it('la pantalla de privacidad sin consentimiento vigente no tiene violaciones', async () => {
    refreshSessionMock.mockReset().mockResolvedValue(AUTHENTICATED_SESSION);
    fetchConsentStateMock.mockReset().mockResolvedValue({
      ...CONSENT_STATE,
      granted: false,
      revoked_at: '2026-10-06T11:00:00.000000Z',
    });
    fetchConsentHistoryMock.mockReset().mockResolvedValue(CONSENT_HISTORY);
    const { container } = renderApp('/privacidad');

    await screen.findByRole('heading', { level: 1, name: /Tu configuración y privacidad/i });
    await screen.findByText(/no tenés un consentimiento vigente/i);

    await audit(container);
  });
});

async function waitForSubmitEnabled() {
  const button = await screen.findByRole('button', { name: /crear cuenta/i });
  await waitFor(() => {
    expect(button).toBeEnabled();
  });
}
