import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

import { AuthContext } from '../src/context/AuthContext';
import { ReminderSettings } from '../src/features/privacy/ReminderSettings';
import type { ReminderSettings as Settings } from '../src/types/reminder';

const service = vi.hoisted(() => ({
  getReminderSettings: vi.fn(),
  updateReminderSettings: vi.fn(),
  addPushSubscription: vi.fn(),
  removePushSubscription: vi.fn(),
  sendTestReminder: vi.fn(),
  resendEmailConfirmation: vi.fn(),
}));
vi.mock('../src/services/reminderService', () => service);

const browser = vi.hoisted(() => ({
  pushSupport: vi.fn(),
  currentPushSubscription: vi.fn(),
  subscribeThisBrowser: vi.fn(),
  unsubscribeThisBrowser: vi.fn(),
  rememberedPushEndpoint: vi.fn(),
  rememberPushEndpoint: vi.fn(),
  rememberPushOwner: vi.fn(),
  needsHomeScreenForPush: vi.fn(),
}));
vi.mock('../src/utils/pushNotifications', () => browser);

const SUBSCRIPTION = { endpoint: 'https://push.example.com/synthetic', keys: { p256dh: 'synthetic-key', auth: 'synthetic-auth' } };

function settings(overrides: Partial<Settings> = {}): Settings {
  return {
    email_enabled: false,
    email: 'persona@example.invalid',
    email_verified: true,
    push_subscriptions: 0,
    channels: { push_available: true, push_public_key: 'synthetic-public-key', email_available: true },
    ...overrides,
  };
}

function validationError(field: string, msg: string): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: { detail: [{ type: 'value_error', loc: ['body', field], msg }] }, status: 422, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

beforeEach(() => {
  Object.values(service).forEach((mock) => mock.mockReset());
  Object.values(browser).forEach((mock) => mock.mockReset());
  service.getReminderSettings.mockResolvedValue(settings());
  browser.pushSupport.mockReturnValue('default');
  browser.currentPushSubscription.mockResolvedValue(null);
  browser.rememberedPushEndpoint.mockReturnValue(null);
  browser.needsHomeScreenForPush.mockReturnValue(false);
});

describe('ReminderSettings', () => {
  it('shows unavailable channels without offering actions that cannot work', async () => {
    service.getReminderSettings.mockResolvedValue(settings({
      channels: { push_available: false, push_public_key: null, email_available: false },
    }));
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    expect(await screen.findAllByText('No disponible')).toHaveLength(1);
    expect(screen.getByText('No disponibles')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('asks for permission and subscribes this browser', async () => {
    const user = userEvent.setup();
    browser.subscribeThisBrowser.mockResolvedValue(SUBSCRIPTION);
    service.addPushSubscription.mockResolvedValue(settings({ push_subscriptions: 1 }));
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    await user.click(await screen.findByRole('button', { name: 'Solicitar permiso de notificaciones' }));

    expect(browser.subscribeThisBrowser).toHaveBeenCalledWith('synthetic-public-key');
    expect(service.addPushSubscription).toHaveBeenCalledWith(SUBSCRIPTION);
    expect(await screen.findByText('Activaste las notificaciones en este navegador.')).toBeInTheDocument();
    expect(screen.getByText('Activadas en este navegador')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desactivar en este navegador' })).toBeInTheDocument();
  });

  it('tells iPhone and iPad users to add MediTrace to the home screen (JD-5)', async () => {
    browser.pushSupport.mockReturnValue('unsupported');
    browser.needsHomeScreenForPush.mockReturnValue(true);
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    expect(await screen.findByText('En iPhone y iPad, desde la pantalla de inicio')).toBeInTheDocument();
    expect(screen.getByText(/tocá Compartir y después «Agregar a inicio»/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Solicitar permiso de notificaciones' })).not.toBeInTheDocument();
  });

  it('explains a refused permission without saving anything', async () => {
    const user = userEvent.setup();
    browser.subscribeThisBrowser.mockImplementation(() => {
      browser.pushSupport.mockReturnValue('denied');
      return Promise.resolve(null);
    });
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    await user.click(await screen.findByRole('button', { name: 'Solicitar permiso de notificaciones' }));

    expect(await screen.findByText(/No diste el permiso/)).toBeInTheDocument();
    expect(screen.getByText('Bloqueadas en este navegador')).toBeInTheDocument();
    expect(service.addPushSubscription).not.toHaveBeenCalled();
  });

  it('turns the notifications off in this browser', async () => {
    const user = userEvent.setup();
    browser.pushSupport.mockReturnValue('granted');
    browser.currentPushSubscription.mockResolvedValue({ endpoint: SUBSCRIPTION.endpoint });
    service.getReminderSettings
      .mockResolvedValueOnce(settings({ push_subscriptions: 1 }))
      .mockResolvedValueOnce(settings({ push_subscriptions: 0 }));
    browser.unsubscribeThisBrowser.mockResolvedValue(SUBSCRIPTION.endpoint);
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    await user.click(await screen.findByRole('button', { name: 'Desactivar en este navegador' }));

    expect(service.removePushSubscription).toHaveBeenCalledWith(SUBSCRIPTION.endpoint);
    expect(await screen.findByText('Desactivaste las notificaciones en este navegador.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Activar en este navegador' })).toBeInTheDocument();
  });

  it('forgets on the server a subscription the browser dropped without telling the page', async () => {
    browser.rememberedPushEndpoint.mockReturnValue('https://push.example.com/dropped');
    service.removePushSubscription.mockResolvedValue(undefined);
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    expect(await screen.findByRole('button', { name: 'Solicitar permiso de notificaciones' })).toBeInTheDocument();
    expect(service.removePushSubscription).toHaveBeenCalledWith('https://push.example.com/dropped');
    expect(browser.rememberPushEndpoint).toHaveBeenCalledWith(null);
    // The settings are read after the cleanup, so the old browser is not counted.
    expect(service.removePushSubscription.mock.invocationCallOrder[0]).toBeLessThan(service.getReminderSettings.mock.invocationCallOrder[0]);
  });

  it('remembers the subscription of this browser after turning it on', async () => {
    const user = userEvent.setup();
    browser.subscribeThisBrowser.mockResolvedValue(SUBSCRIPTION);
    service.addPushSubscription.mockResolvedValue(settings({ push_subscriptions: 1 }));
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    await user.click(await screen.findByRole('button', { name: 'Solicitar permiso de notificaciones' }));

    await waitFor(() => expect(browser.rememberPushEndpoint).toHaveBeenCalledWith(SUBSCRIPTION.endpoint));
  });

  it('turns the email on with the account address as soon as the box is checked', async () => {
    const user = userEvent.setup();
    service.updateReminderSettings.mockResolvedValue(settings({ email_enabled: true }));
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    await user.click(await screen.findByRole('checkbox', { name: /Recibir también los recordatorios por correo/ }));

    expect(service.updateReminderSettings).toHaveBeenCalledWith({ email_enabled: true, email: 'persona@example.invalid' });
    expect(await screen.findByText('Activaste los recordatorios por correo en persona@example.invalid.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Correo para los recordatorios/)).toHaveValue('persona@example.invalid');
    expect(screen.queryByRole('button', { name: 'Guardar correo' })).not.toBeInTheDocument();
  });

  it('offers to save only when the address changes', async () => {
    const user = userEvent.setup();
    service.getReminderSettings.mockResolvedValue(settings({ email_enabled: true }));
    service.updateReminderSettings.mockResolvedValue(settings({ email_enabled: true, email: 'otro@example.invalid' }));
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    const field = await screen.findByLabelText(/Correo para los recordatorios/);
    expect(screen.queryByRole('button', { name: 'Guardar correo' })).not.toBeInTheDocument();
    await user.clear(field);
    await user.type(field, 'otro@example.invalid');
    await user.click(screen.getByRole('button', { name: 'Guardar correo' }));

    expect(service.updateReminderSettings).toHaveBeenCalledWith({ email_enabled: true, email: 'otro@example.invalid' });
    expect(await screen.findByText('Guardado. Vas a recibir los recordatorios también en otro@example.invalid.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar correo' })).not.toBeInTheDocument();
  });

  it('turns the email off as soon as the box is unchecked', async () => {
    const user = userEvent.setup();
    service.getReminderSettings.mockResolvedValue(settings({ email_enabled: true }));
    service.updateReminderSettings.mockResolvedValue(settings({ email_enabled: false }));
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    await user.click(await screen.findByRole('checkbox', { name: /Recibir también/ }));

    expect(service.updateReminderSettings).toHaveBeenCalledWith({ email_enabled: false });
    expect(await screen.findByText('Desactivaste los recordatorios por correo.')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Correo para los recordatorios/)).not.toBeInTheDocument();
  });

  it('keeps the box as it was when saving it fails', async () => {
    const user = userEvent.setup();
    service.getReminderSettings.mockResolvedValue(settings({ email_enabled: true }));
    service.updateReminderSettings.mockRejectedValue(new Error('offline'));
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    const box = await screen.findByRole('checkbox', { name: /Recibir también/ });
    await user.click(box);

    expect(await screen.findByText('No pudimos guardar el correo')).toBeInTheDocument();
    expect(box).toBeChecked();
  });

  it('requires the email and focuses the field', async () => {
    const user = userEvent.setup();
    service.getReminderSettings.mockResolvedValue(settings({ email_enabled: true }));
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    const field = await screen.findByLabelText(/Correo para los recordatorios/);
    await user.clear(field);
    await user.click(screen.getByRole('button', { name: 'Guardar correo' }));

    expect(field).toHaveAccessibleDescription(/Ingresá el correo/);
    expect(field).toHaveFocus();
    expect(service.updateReminderSettings).not.toHaveBeenCalled();
  });

  it('rejects a malformed email before calling the server', async () => {
    const user = userEvent.setup();
    service.getReminderSettings.mockResolvedValue(settings({ email_enabled: true }));
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    const field = await screen.findByLabelText(/Correo para los recordatorios/);
    await user.clear(field);
    await user.type(field, 'persona@sin-dominio');
    await user.click(screen.getByRole('button', { name: 'Guardar correo' }));

    expect(field).toHaveAccessibleDescription(/no tiene un formato válido/);
    expect(field).toHaveFocus();
    expect(service.updateReminderSettings).not.toHaveBeenCalled();
  });

  it('shows the error of the server at the email field', async () => {
    const user = userEvent.setup();
    service.getReminderSettings.mockResolvedValue(settings({ email_enabled: true }));
    service.updateReminderSettings.mockRejectedValue(validationError('email', 'Ingresá un correo electrónico válido.'));
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    const field = await screen.findByLabelText(/Correo para los recordatorios/);
    await user.clear(field);
    await user.type(field, 'rechazado@example.invalid');
    await user.click(screen.getByRole('button', { name: 'Guardar correo' }));

    await waitFor(() => expect(field).toHaveFocus());
    expect(field).toHaveAccessibleDescription(/Ingresá un correo electrónico válido/);
  });

  it('sends a test reminder once a channel is on', async () => {
    const user = userEvent.setup();
    service.getReminderSettings.mockResolvedValue(settings({ email_enabled: true, push_subscriptions: 1 }));
    service.sendTestReminder.mockResolvedValue({ push_delivered: 1, email_delivered: true });
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    await user.click(await screen.findByRole('button', { name: 'Enviar recordatorio de prueba' }));

    expect(await screen.findByText(/Enviamos la notificación a 1 navegador y el correo\./)).toBeInTheDocument();
  });

  it('asks to confirm a new mailbox and sends no reminder there until then', async () => {
    const user = userEvent.setup();
    service.getReminderSettings.mockResolvedValue(settings({ email_verified: false }));
    service.updateReminderSettings.mockResolvedValue(settings({ email_enabled: true, email_verified: false }));
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    await user.click(await screen.findByRole('checkbox', { name: /Recibir también los recordatorios por correo/ }));

    expect(await screen.findByText(/Te mandamos un correo a persona@example.invalid con un enlace para confirmarlo/)).toBeInTheDocument();
    expect(screen.getByText('Falta confirmar persona@example.invalid')).toBeInTheDocument();
    // An unconfirmed mailbox is not a channel yet.
    expect(screen.queryByRole('button', { name: 'Enviar recordatorio de prueba' })).not.toBeInTheDocument();
  });

  it('sends the confirmation link again', async () => {
    const user = userEvent.setup();
    service.getReminderSettings.mockResolvedValue(settings({ email_enabled: true, email_verified: false }));
    service.resendEmailConfirmation.mockResolvedValue(settings({ email_enabled: true, email_verified: false }));
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    await user.click(await screen.findByRole('button', { name: 'Reenviar el enlace' }));

    expect(service.resendEmailConfirmation).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Te mandamos otro enlace a persona@example.invalid/)).toBeInTheDocument();
  });

  it('remembers which account turned the notifications on in this browser', async () => {
    const user = userEvent.setup();
    browser.subscribeThisBrowser.mockResolvedValue(SUBSCRIPTION);
    service.addPushSubscription.mockResolvedValue(settings({ push_subscriptions: 1 }));
    render(
      <AuthContext.Provider value={{ status: 'authenticated', user: { id: 'cuenta-1' } as never, login: vi.fn(), logout: vi.fn(), deleteAccount: vi.fn(), getValidAccessToken: vi.fn() }}>
        <ReminderSettings />
      </AuthContext.Provider>,
      { wrapper: MemoryRouter },
    );

    await user.click(await screen.findByRole('button', { name: 'Solicitar permiso de notificaciones' }));

    await waitFor(() => expect(browser.rememberPushOwner).toHaveBeenCalledWith('cuenta-1'));
    expect(browser.rememberPushOwner.mock.invocationCallOrder[0]).toBeLessThan(browser.subscribeThisBrowser.mock.invocationCallOrder[0]);
  });

  it('offers no test without an active channel', async () => {
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    expect(await screen.findByText('Activá las notificaciones o el correo para enviar un aviso de prueba.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar recordatorio de prueba' })).not.toBeInTheDocument();
  });

  it('retries when the settings cannot be loaded', async () => {
    const user = userEvent.setup();
    service.getReminderSettings.mockRejectedValueOnce(new Error('offline'));
    render(<ReminderSettings />, { wrapper: MemoryRouter });

    await user.click(await screen.findByRole('button', { name: 'Reintentar recordatorios' }));

    expect(await screen.findByRole('button', { name: 'Solicitar permiso de notificaciones' })).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    service.getReminderSettings.mockResolvedValue(settings({ email_enabled: true, push_subscriptions: 1 }));
    const { container } = render(<main><ReminderSettings /></main>, { wrapper: MemoryRouter });
    await screen.findByLabelText(/Correo para los recordatorios/);

    expect((await axe(container)).violations).toEqual([]);
  });
});
