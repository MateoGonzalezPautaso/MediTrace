import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import type * as AuthServiceModule from '../src/services/authService';
import type * as UserDataServiceModule from '../src/services/userDataService';

const refreshSession = vi.hoisted(() => vi.fn());
const fetchPrivacyNotice = vi.hoisted(() => vi.fn());
const fetchConsentState = vi.hoisted(() => vi.fn());
const fetchConsentHistory = vi.hoisted(() => vi.fn());
const grantConsent = vi.hoisted(() => vi.fn());
const revokeConsent = vi.hoisted(() => vi.fn());

const getReminderSettings = vi.hoisted(() => vi.fn());
const getAccountDeletionInfo = vi.hoisted(() => vi.fn());
const getAccountActivity = vi.hoisted(() => vi.fn());
vi.mock('../src/services/activityService', () => ({ getAccountActivity }));
vi.mock('../src/services/userDataService', async (importOriginal) => ({
  ...await importOriginal<typeof UserDataServiceModule>(), getAccountDeletionInfo,
}));
vi.mock('../src/services/reminderService', () => ({ getReminderSettings }));
vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(), refreshSession,
}));
vi.mock('../src/services/consentService', () => ({
  fetchPrivacyNotice, fetchConsentState, fetchConsentHistory, grantConsent, revokeConsent,
}));

const USER_ID = '00000000-0000-4000-8000-000000000009';
const SESSION = {
  user: { id: USER_ID, email: 'persona@example.invalid', full_name: 'Persona Sintética', is_active: true, created_at: '2026-10-01T00:00:00Z' },
  token: { access_token: 'synthetic-token', token_type: 'bearer', expires_in: 900 },
};
const NOTICE = {
  policy_version: '1.1', effective_from: '2026-10-01', summary: 'Aviso sintético.',
  data_categories: [{ category: 'Datos de salud', purpose: 'Finalidad sintética.', required: true }],
  revocation_consequences: [
    'Consecuencia sintética anticipada.',
    'Segunda consecuencia sintética anticipada.',
  ],
  revocation_options: [
    { code: 'contact_privacy_team', label: 'Opción sintética disponible', description: 'Descripción sintética.', available: true },
    { code: 'delete_account', label: 'Opción sintética pendiente', description: 'Otra descripción sintética.', available: false },
  ],
};
const GRANTED = {
  granted: true, policy_version: '1.1', granted_at: '2026-10-06T10:00:00Z', revoked_at: null,
  revoked_reason: null, is_current_version: true, user_id: USER_ID,
};
const REVOKED = { ...GRANTED, granted: false, revoked_at: '2026-10-07T10:00:00Z' };
const HISTORY = {
  user_id: USER_ID, current_version: '1.1',
  records: [{ id: 'r1', event: 'granted', policy_version: '1.1', reason: null, revoked_record_id: null, created_at: '2026-10-06T10:00:00Z' }],
};
const REVOCATION = {
  message: 'Revocamos el consentimiento que habías otorgado.', revoked_at: '2026-10-07T10:00:00Z', policy_version: '1.1',
  consequences: ['Consecuencia sintética de la revocación.'], available_options: [],
};

const ACTIVITY = [
  { id: 'a2', action: 'login', action_label: 'Inicio de sesión', outcome: 'failure', reason: 'invalid_credentials', resource_type: null, resource_id: null, created_at: '2026-10-06T10:05:00Z' },
  { id: 'a1', action: 'login', action_label: 'Inicio de sesión', outcome: 'success', reason: null, resource_type: null, resource_id: null, created_at: '2026-10-06T10:00:00Z' },
];

function renderPage() {
  return render(<MemoryRouter initialEntries={['/privacidad']}><App /></MemoryRouter>);
}

beforeEach(() => {
  getAccountActivity.mockReset().mockResolvedValue(ACTIVITY);
  getReminderSettings.mockReset().mockResolvedValue({
    email_enabled: false, email: 'persona@example.invalid', push_subscriptions: 0,
    channels: { push_available: false, push_public_key: null, email_available: false },
  });
  getAccountDeletionInfo.mockReset().mockResolvedValue({ policy_version: '1.1', consequences: ['Consecuencia sintética de eliminar.'] });
  refreshSession.mockReset().mockResolvedValue(SESSION);
  fetchPrivacyNotice.mockReset().mockResolvedValue(NOTICE);
  fetchConsentState.mockReset().mockResolvedValue(GRANTED);
  fetchConsentHistory.mockReset().mockResolvedValue(HISTORY);
  grantConsent.mockReset();
  revokeConsent.mockReset();
  window.localStorage.clear();
  document.documentElement.style.fontSize = '';
  delete document.documentElement.dataset.highContrast;
});

describe('PrivacyPage', () => {
  it('shows the current conditions without fabricating historical versions or actions', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('button', { name: 'Revocar el consentimiento' });
    expect(screen.getByRole('link', { name: 'Privacidad y consentimiento' })).toHaveAttribute('aria-current', 'page');
    await user.click(screen.getByText('Leer las condiciones vigentes'));
    expect(screen.getByText('Aviso sintético.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Eliminar mi cuenta' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Solicitar exportación|Guardar correo|Solicitar permiso/ })).not.toBeInTheDocument();
  });

  it('loads and retries consent independently from the current notice', async () => {
    const user = userEvent.setup();
    fetchConsentState.mockRejectedValueOnce(new Error('offline'));
    renderPage();
    await screen.findByText('No pudimos leer tu consentimiento');
    expect(screen.getByText('Aviso sintético.')).toBeVisible();
    fetchConsentState.mockResolvedValue(GRANTED);
    await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));
    expect(await screen.findByText('Tu consentimiento está vigente')).toBeInTheDocument();
  });

  it('uses voseo in the introduction', async () => {
    renderPage();
    expect(await screen.findByText(/cambiá tu decisión cuando quieras/)).toBeInTheDocument();
  });

  it('keeps consent available when the history fails and retries only the history', async () => {
    const user = userEvent.setup();
    fetchConsentHistory.mockRejectedValueOnce(new Error('synthetic history failure'));
    const { container } = renderPage();

    expect(await screen.findByText('Tu consentimiento está vigente')).toBeInTheDocument();
    await screen.findByText('No pudimos actualizar tu historial');
    expect(screen.queryByText('No pudimos leer tu consentimiento')).not.toBeInTheDocument();
    expect(screen.queryByText('Todavía no hay decisiones registradas.')).not.toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Reintentar historial' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(fetchConsentHistory).toHaveBeenCalledTimes(2);
    expect(fetchConsentState).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('No pudimos actualizar tu historial')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Historial de decisiones' })).toHaveFocus();
  });

  it('shows a successful revocation when reloading the history fails', async () => {
    const user = userEvent.setup();
    revokeConsent.mockResolvedValue(REVOCATION);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Revocar el consentimiento' }));
    fetchConsentState.mockResolvedValue(REVOKED);
    fetchConsentHistory.mockRejectedValue(new Error('synthetic history failure'));
    await user.click(screen.getByRole('button', { name: 'Confirmar revocación' }));

    await screen.findByText('No pudimos actualizar tu historial');
    expect(screen.getByText(REVOCATION.message)).toBeInTheDocument();
    expect(screen.getByText('No tenés un consentimiento vigente')).toBeInTheDocument();
    expect(screen.queryByText('Tu consentimiento está vigente')).not.toBeInTheDocument();
    expect(screen.queryByText('No pudimos leer tu consentimiento')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Revocar el consentimiento' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Qué pasa ahora' })).toHaveFocus();
  });

  it('preserves the confirmed revocation and reason when both background reads fail', async () => {
    const user = userEvent.setup();
    revokeConsent.mockResolvedValue(REVOCATION);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Revocar el consentimiento' }));
    expect(screen.getByLabelText('Motivo (opcional)')).toHaveAccessibleDescription('Hasta 255 caracteres. Se guarda junto con la fecha de la revocación.');
    await user.type(screen.getByLabelText('Motivo (opcional)'), 'Motivo sintético');
    fetchConsentState.mockRejectedValue(new Error('synthetic state failure'));
    fetchConsentHistory.mockRejectedValue(new Error('synthetic history failure'));
    await user.click(screen.getByRole('button', { name: 'Confirmar revocación' }));

    await screen.findByText('No pudimos leer tu consentimiento');
    await screen.findByText('No pudimos actualizar tu historial');
    expect(revokeConsent).toHaveBeenCalledExactlyOnceWith({ reason: 'Motivo sintético' });
    expect(screen.getByText(/La revocación ya fue confirmada/)).toBeInTheDocument();
    expect(screen.getByText('No tenés un consentimiento vigente')).toBeInTheDocument();
    expect(screen.getByText(/Lo revocaste el/)).toHaveTextContent('Motivo: Motivo sintético.');
    expect(screen.queryByText('Tu consentimiento está vigente')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Qué pasa ahora' })).toHaveFocus();
  });

  it('preserves the confirmed acceptance when the history cannot be refreshed', async () => {
    const user = userEvent.setup();
    fetchConsentState.mockResolvedValue(REVOKED);
    grantConsent.mockResolvedValue(GRANTED);
    renderPage();
    const accept = await screen.findByRole('button', { name: 'Aceptar las condiciones (versión 1.1)' });
    fetchConsentState.mockResolvedValue(GRANTED);
    fetchConsentHistory.mockRejectedValue(new Error('synthetic history failure'));
    await user.click(accept);

    await screen.findByText('No pudimos actualizar tu historial');
    expect(grantConsent).toHaveBeenCalledExactlyOnceWith({ granted: true, policy_version: '1.1' });
    expect(screen.getByText('Tu consentimiento está vigente')).toBeInTheDocument();
    expect(screen.queryByText('No tenés un consentimiento vigente')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tu consentimiento' })).toHaveFocus();
  });

  it('keeps the revocation result mounted while it reloads and focuses its heading', async () => {
    const user = userEvent.setup();
    revokeConsent.mockResolvedValue(REVOCATION);
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Revocar el consentimiento' }));
    fetchConsentState.mockResolvedValue(REVOKED);
    await user.click(screen.getByRole('button', { name: 'Confirmar revocación' }));

    const heading = await screen.findByRole('heading', { name: 'Qué pasa ahora' });
    await waitFor(() => expect(heading).toHaveFocus());
    // The state and history are read again in the background…
    await waitFor(() => expect(fetchConsentState).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('No tenés un consentimiento vigente')).toBeInTheDocument();
    // …without unmounting the consequences the person is reading.
    expect(screen.getByRole('heading', { name: 'Qué pasa ahora' })).toBe(heading);
    expect(screen.getByText('Consecuencia sintética de la revocación.')).toBeInTheDocument();
    expect(screen.queryByText('Cargando tu consentimiento…')).not.toBeInTheDocument();
  });

  it('shows the consequences and the options before confirming the revocation', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Revocar el consentimiento' }));

    const step = screen.getByRole('region', { name: 'Revocar el consentimiento' });
    const heading = within(step).getByRole('heading', { level: 4, name: 'Si revocás tu consentimiento' });
    expect(heading).toBeInTheDocument();
    const [consequences, options] = within(step).getAllByRole('list');
    expect(within(consequences).getAllByRole('listitem').map((item) => item.textContent)).toEqual(
      NOTICE.revocation_consequences,
    );
    expect(within(step).getByRole('heading', { level: 4, name: 'Qué opciones te quedan después' })).toBeInTheDocument();
    expect(within(options).getByText('Opción sintética disponible')).toBeInTheDocument();
    expect(within(options).getByText('Todavía no disponible')).toBeInTheDocument();
    expect(screen.queryByText(/en el paso siguiente/i)).not.toBeInTheDocument();
    // The confirm button is described by what it implies.
    expect(within(step).getByRole('button', { name: 'Confirmar revocación' })).toHaveAccessibleDescription(
      'Consecuencia sintética anticipada. Segunda consecuencia sintética anticipada.',
    );
    expect(revokeConsent).not.toHaveBeenCalled();
    expect((await axe(document.body)).violations).toEqual([]);
  });

  it('offers to retry when the consequences cannot be loaded, without blocking the revocation', async () => {
    const user = userEvent.setup();
    fetchPrivacyNotice.mockReset().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(NOTICE);
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Revocar el consentimiento' }));

    expect(await screen.findByText('No pudimos cargar qué implica revocar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar revocación' })).toBeEnabled();
    expect((await axe(document.body)).violations).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));

    expect(await screen.findByRole('heading', { name: 'Si revocás tu consentimiento' })).toBeInTheDocument();
    expect(screen.getByText('Consecuencia sintética anticipada.')).toBeInTheDocument();
  });

  it('moves the focus to the revocation step when it opens and back to its button on cancel', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Revocar el consentimiento' }));
    const heading = screen.getByRole('heading', { level: 3, name: 'Revocar el consentimiento' });
    await waitFor(() => expect(heading).toHaveFocus());

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('region', { name: 'Revocar el consentimiento' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Revocar el consentimiento' })).toHaveFocus());
    expect(revokeConsent).not.toHaveBeenCalled();
  });

  it('closes the revocation step with Escape without revoking', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Revocar el consentimiento' }));
    await user.type(screen.getByLabelText('Motivo (opcional)'), 'Motivo sintético');
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('region', { name: 'Revocar el consentimiento' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Revocar el consentimiento' })).toHaveFocus());
    expect(revokeConsent).not.toHaveBeenCalled();
    // The reason typed is discarded, as with "Cancelar".
    await user.click(screen.getByRole('button', { name: 'Revocar el consentimiento' }));
    expect(screen.getByLabelText('Motivo (opcional)')).toHaveValue('');
  });

  it('moves the focus to the error when the revocation fails', async () => {
    const user = userEvent.setup();
    revokeConsent.mockRejectedValue(new Error('offline'));
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Revocar el consentimiento' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar revocación' }));

    const alert = (await screen.findByText('No pudimos completar la operación')).closest('[tabindex="-1"]');
    await waitFor(() => expect(alert).toHaveFocus());
    // The step stays open so the person can try again.
    expect(screen.getByRole('button', { name: 'Confirmar revocación' })).toBeEnabled();
    expect(screen.getByText('Tu consentimiento está vigente')).toBeInTheDocument();
  });

  it('moves the focus to the error when accepting fails', async () => {
    const user = userEvent.setup();
    fetchConsentState.mockResolvedValue(REVOKED);
    grantConsent.mockRejectedValue(new Error('offline'));
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Aceptar las condiciones (versión 1.1)' }));

    const alert = (await screen.findByText('No pudimos completar la operación')).closest('[tabindex="-1"]');
    await waitFor(() => expect(alert).toHaveFocus());
  });

  it('makes the scrollable history reachable and named for the keyboard', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();

    const region = await screen.findByRole('region', { name: 'Historial de decisiones (desplazable)' });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(within(region).getByRole('table')).toBeInTheDocument();
    // Tab reaches the history through the conditions and reading controls.
    await user.click(screen.getByRole('button', { name: 'Revocar el consentimiento' }));
    await user.keyboard('{Escape}');
    for (let step = 0; step < 8 && document.activeElement !== region; step += 1) {
      await user.tab();
    }
    expect(region).toHaveFocus();
    const results = await axe(container, { rules: { 'scrollable-region-focusable': { enabled: true } } });
    expect(results.violations).toEqual([]);
  });

  it('ends the dates of the consent state with a single period', async () => {
    fetchConsentState.mockResolvedValue({ ...REVOKED, revoked_reason: 'Motivo sintético.' });
    renderPage();

    const revokedText = await screen.findByText(/Lo revocaste el/);
    expect(revokedText.textContent).toMatch(/\d{2}:\d{2}\. Motivo: Motivo sintético\. MediTrace/);
    expect(revokedText.textContent).not.toContain('..');
  });

  it('does not repeat the period after the acceptance date', async () => {
    renderPage();

    const grantedText = await screen.findByText(/Aceptaste la versión/);
    expect(grantedText.textContent).toMatch(/\d{2}:\d{2}\.$/);
    expect(grantedText.textContent).not.toContain('..');
  });

  it('moves the focus to the consent state after accepting', async () => {
    const user = userEvent.setup();
    fetchConsentState.mockResolvedValue(REVOKED);
    grantConsent.mockResolvedValue(GRANTED);
    renderPage();

    const accept = await screen.findByRole('button', { name: 'Aceptar las condiciones (versión 1.1)' });
    fetchConsentState.mockResolvedValue(GRANTED);
    await user.click(accept);

    expect(grantConsent).toHaveBeenCalledExactlyOnceWith({ granted: true, policy_version: '1.1' });
    expect(await screen.findByText('Tu consentimiento está vigente')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Tu consentimiento' })).toHaveFocus());
  });

  it('groups the settings under one heading per topic', async () => {
    renderPage();
    await screen.findByRole('button', { name: 'Revocar el consentimiento' });

    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Consentimiento', 'Recordatorios', 'Lectura y accesibilidad', 'Tu información y tu cuenta',
    ]);
    const consent = screen.getByRole('region', { name: 'Consentimiento' });
    // The state, the conditions and the history of decisions are read together.
    expect(within(consent).getByRole('heading', { level: 3, name: 'Tu consentimiento' })).toBeInTheDocument();
    expect(within(consent).getByRole('heading', { level: 3, name: 'Condiciones de privacidad' })).toBeInTheDocument();
    expect(within(consent).getByRole('heading', { level: 3, name: 'Historial de decisiones' })).toBeInTheDocument();
    expect(within(consent).queryByText(/todavía no está disponible/)).not.toBeInTheDocument();
    // The account activity is read next to the export and the deletion, not mixed with the decisions.
    const data = screen.getByRole('region', { name: 'Tu información y tu cuenta' });
    expect(within(data).getByRole('heading', { level: 3, name: 'Actividad de tu cuenta' })).toBeInTheDocument();
    expect(await within(data).findByText('No se completó: la contraseña era incorrecta.')).toBeInTheDocument();
    expect(within(consent).queryByText('Inicio de sesión')).not.toBeInTheDocument();
  });

  it('moves from the account deletion to the export step without deleting', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Eliminar mi cuenta' }));
    await screen.findByText('Consecuencia sintética de eliminar.');
    expect((await axe(container)).violations).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Exportar mis datos primero' }));

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Qué incluye tu copia' })).toHaveFocus());
    expect(screen.queryByRole('heading', { name: 'Antes de eliminar tu cuenta' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Eliminar mi cuenta' })).toBeVisible();
  });
});
