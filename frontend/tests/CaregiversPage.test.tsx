import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import type * as AuthServiceModule from '../src/services/authService';
import type { CaredPerson, Caregiver } from '../src/types/caregiver';

const refreshSession = vi.hoisted(() => vi.fn());
const service = vi.hoisted(() => ({
  listCaregivers: vi.fn(),
  inviteCaregiver: vi.fn(),
  cancelInvitation: vi.fn(),
  listCaredPeople: vi.fn(),
  acceptInvitation: vi.fn(),
  declineInvitation: vi.fn(),
}));

vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(), refreshSession,
}));
vi.mock('../src/services/caregiverService', () => service);

const SESSION = {
  user: { id: 'synthetic-user', full_name: 'Persona Sintética', email: 'persona@example.invalid',
    is_active: true, created_at: '2026-10-07T00:00:00Z' },
  token: { access_token: 'synthetic-token', token_type: 'bearer', expires_in: 900 },
};

function httpError(status: number, body: unknown): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: body, status, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

function caregiver(id: number, overrides: Partial<Caregiver> = {}): Caregiver {
  return {
    id, status: 'pending', email: `cuidador${id}@example.invalid`, full_name: null,
    invited_at: '2026-10-20T15:00:00Z', responded_at: null, ...overrides,
  };
}

function caredPerson(id: number, overrides: Partial<CaredPerson> = {}): CaredPerson {
  return {
    id, status: 'pending', full_name: `Paciente ${id}`, email: `paciente${id}@example.invalid`,
    invited_at: '2026-10-20T15:00:00Z', responded_at: null, ...overrides,
  };
}

function renderAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

function itemOf(element: HTMLElement): HTMLElement {
  const item = element.closest('li');
  if (item === null) throw new Error('Not inside a list item.');
  return item;
}

beforeEach(() => {
  refreshSession.mockReset().mockResolvedValue(SESSION);
  for (const mock of Object.values(service)) mock.mockReset();
  service.listCaregivers.mockResolvedValue([]);
  service.listCaredPeople.mockResolvedValue([]);
});

describe('Mis cuidadores', () => {
  it('lists each invitation with its state in words', async () => {
    service.listCaregivers.mockResolvedValue([
      caregiver(3),
      caregiver(2, { status: 'accepted', full_name: 'Cuidadora Demo', responded_at: '2026-10-21T15:00:00Z' }),
      caregiver(1, { status: 'declined', responded_at: '2026-10-21T15:00:00Z' }),
    ]);
    const { container } = renderAt('/cuidadores');

    expect(await screen.findByRole('heading', { level: 1, name: 'Mis cuidadores' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mis cuidadores' })).toHaveAttribute('aria-current', 'page');
    const list = await screen.findByRole('list');
    const [pending, accepted, declined] = within(list).getAllByRole('listitem');
    expect(within(pending!).getByText('Invitación pendiente')).toBeInTheDocument();
    expect(within(accepted!).getByRole('heading', { name: 'Cuidadora Demo' })).toBeInTheDocument();
    expect(within(accepted!).getByText('Es tu cuidador')).toBeInTheDocument();
    expect(within(accepted!).getByText(/no ve tu información/)).toBeInTheDocument();
    expect(within(accepted!).queryByRole('button')).not.toBeInTheDocument();
    expect(within(declined!).getByText('No aceptó la invitación')).toBeInTheDocument();
    expect(screen.getByLabelText('3 personas invitadas')).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('invites by email and says when the email could not be sent', async () => {
    const user = userEvent.setup();
    service.inviteCaregiver.mockResolvedValue({ ...caregiver(7, { email: 'nueva@example.invalid' }), email_sent: false });
    renderAt('/cuidadores');
    await screen.findByText('Todavía no invitaste a nadie');

    const field = screen.getByLabelText(/Correo de la persona/);
    await user.type(field, ' nueva@example.invalid ');
    await user.click(screen.getByRole('button', { name: 'Enviar invitación' }));

    expect(service.inviteCaregiver).toHaveBeenCalledWith('nueva@example.invalid');
    expect(await screen.findByText('Guardamos la invitación a nueva@example.invalid.')).toBeInTheDocument();
    expect(screen.getByText(/No pudimos enviarle el correo/)).toBeInTheDocument();
    expect(within(screen.getByRole('list')).getByRole('heading', { name: 'nueva@example.invalid' })).toBeInTheDocument();
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
  });

  it('confirms when the email went out', async () => {
    const user = userEvent.setup();
    service.inviteCaregiver.mockResolvedValue({ ...caregiver(7), email_sent: true });
    renderAt('/cuidadores');
    await screen.findByText('Todavía no invitaste a nadie');

    await user.type(screen.getByLabelText(/Correo de la persona/), 'cuidador7@example.invalid');
    await user.click(screen.getByRole('button', { name: 'Enviar invitación' }));

    expect(await screen.findByText('Le enviamos la invitación a cuidador7@example.invalid.')).toBeInTheDocument();
  });

  it('checks the email before sending and focuses the field', async () => {
    const user = userEvent.setup();
    renderAt('/cuidadores');
    await screen.findByText('Todavía no invitaste a nadie');
    const field = screen.getByLabelText(/Correo de la persona/);

    await user.click(screen.getByRole('button', { name: 'Enviar invitación' }));
    expect(screen.getByText('Ingresá el correo de la persona que querés invitar.')).toBeInTheDocument();
    expect(field).toHaveFocus();
    expect(field).toHaveAttribute('aria-invalid', 'true');

    await user.type(field, 'sin-arroba');
    await user.click(screen.getByRole('button', { name: 'Enviar invitación' }));
    expect(screen.getByText('El correo electrónico no tiene un formato válido.')).toBeInTheDocument();
    expect(service.inviteCaregiver).not.toHaveBeenCalled();
  });

  it('shows the server message next to the field for the own email', async () => {
    const user = userEvent.setup();
    service.inviteCaregiver.mockRejectedValue(httpError(422, {
      detail: [{ type: 'value_error', loc: ['body', 'email'], msg: 'Ese es tu propio correo. Ingresá el de la persona que querés invitar.' }],
    }));
    renderAt('/cuidadores');
    await screen.findByText('Todavía no invitaste a nadie');
    const field = screen.getByLabelText(/Correo de la persona/);

    await user.type(field, 'persona@example.invalid');
    await user.click(screen.getByRole('button', { name: 'Enviar invitación' }));

    expect(await screen.findByText(/Ese es tu propio correo/)).toBeInTheDocument();
    await waitFor(() => expect(field).toHaveFocus());
  });

  it('focuses the error of a rejected invitation and links to the consent', async () => {
    const user = userEvent.setup();
    service.inviteCaregiver.mockRejectedValue(httpError(403, {
      detail: 'Para cargar o modificar datos de salud necesitás aceptar las condiciones de privacidad vigentes.',
      code: 'consent_required',
    }));
    renderAt('/cuidadores');
    await screen.findByText('Todavía no invitaste a nadie');

    await user.type(screen.getByLabelText(/Correo de la persona/), 'otra@example.invalid');
    await user.click(screen.getByRole('button', { name: 'Enviar invitación' }));

    const alert = await screen.findByText(/necesitás aceptar las condiciones/);
    await waitFor(() => expect(alert.closest('[tabindex="-1"]')).toHaveFocus());
    expect(screen.getByRole('link', { name: /Revisar y aceptar las condiciones/ })).toBeInTheDocument();
  });

  it('cancels a pending invitation after confirming, and Escape keeps it', async () => {
    const user = userEvent.setup();
    service.listCaregivers.mockResolvedValue([caregiver(1)]);
    service.cancelInvitation.mockResolvedValue(undefined);
    renderAt('/cuidadores');

    const cancel = await screen.findByRole('button', { name: 'Cancelar la invitación a cuidador1@example.invalid' });
    await user.click(cancel);
    expect(screen.getByRole('button', { name: 'No, mantenerla' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Cancelar la invitación a cuidador1@example.invalid' })).toHaveFocus();
    expect(service.cancelInvitation).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Cancelar la invitación a cuidador1@example.invalid' }));
    await user.click(screen.getByRole('button', { name: 'Sí, cancelar' }));

    expect(service.cancelInvitation).toHaveBeenCalledWith(1);
    expect(await screen.findByText('Cancelaste la invitación a cuidador1@example.invalid.')).toBeInTheDocument();
    expect(screen.getByText('Todavía no invitaste a nadie')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Personas que invitaste' })).toHaveFocus();
  });

  it('invites again someone who declined, or removes them from the list', async () => {
    const user = userEvent.setup();
    service.listCaregivers.mockResolvedValue([
      caregiver(1, { status: 'declined', responded_at: '2026-10-21T15:00:00Z' }),
      caregiver(2, { status: 'declined', responded_at: '2026-10-21T15:00:00Z' }),
    ]);
    service.inviteCaregiver.mockResolvedValue({ ...caregiver(1), email_sent: true });
    service.cancelInvitation.mockResolvedValue(undefined);
    renderAt('/cuidadores');

    await user.click(await screen.findByRole('button', { name: 'Volver a invitar a cuidador1@example.invalid' }));
    expect(service.inviteCaregiver).toHaveBeenCalledWith('cuidador1@example.invalid');
    const reinvited = itemOf(await screen.findByRole('heading', { name: 'cuidador1@example.invalid' }));
    await waitFor(() => expect(within(reinvited).getByText('Invitación pendiente')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Quitar de la lista a cuidador2@example.invalid' }));
    expect(service.cancelInvitation).toHaveBeenCalledWith(2);
    expect(await screen.findByText('Quitaste a cuidador2@example.invalid de la lista.')).toBeInTheDocument();
  });

  it('keeps the form usable when the list fails and offers a retry', async () => {
    const user = userEvent.setup();
    service.listCaregivers.mockRejectedValueOnce(httpError(500, { detail: 'Error sintético.' }));
    renderAt('/cuidadores');

    expect(await screen.findByText('No pudimos cargar tus cuidadores')).toBeInTheDocument();
    expect(screen.getByLabelText(/Correo de la persona/)).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Todavía no invitaste a nadie')).toBeInTheDocument();
  });
});

describe('Personas que cuido', () => {
  it('shows who invites and accepts the invitation', async () => {
    const user = userEvent.setup();
    service.listCaredPeople.mockResolvedValue([caredPerson(5)]);
    service.acceptInvitation.mockResolvedValue(caredPerson(5, { status: 'accepted', responded_at: '2026-10-22T15:00:00Z' }));
    const { container } = renderAt('/personas-que-cuido');

    expect(await screen.findByRole('heading', { name: 'Paciente 5 te invitó a ser su cuidador' })).toBeInTheDocument();
    expect(screen.getByText('paciente5@example.invalid')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Personas que cuido' })).toHaveAttribute('aria-current', 'page');
    expect((await axe(container)).violations).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Aceptar la invitación de Paciente 5' }));

    expect(service.acceptInvitation).toHaveBeenCalledWith(5);
    expect(await screen.findByText('Aceptaste la invitación. Ahora sos cuidador de Paciente 5.')).toBeInTheDocument();
    expect(screen.getByText('No tenés invitaciones pendientes.')).toBeInTheDocument();
    const caredSection = screen.getByRole('region', { name: /Personas que cuidás/ });
    expect(within(caredSection).getByRole('heading', { name: 'Paciente 5' })).toBeInTheDocument();
    expect(within(caredSection).getByText(/Todavía no podés ver su información/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Personas que cuidás' })).toHaveFocus();
  });

  it('declines an invitation', async () => {
    const user = userEvent.setup();
    service.listCaredPeople.mockResolvedValue([caredPerson(5)]);
    service.declineInvitation.mockResolvedValue(undefined);
    renderAt('/personas-que-cuido');

    await user.click(await screen.findByRole('button', { name: 'Rechazar la invitación de Paciente 5' }));

    expect(service.declineInvitation).toHaveBeenCalledWith(5);
    expect(await screen.findByText('Rechazaste la invitación de Paciente 5.')).toBeInTheDocument();
    expect(screen.getByText('Todavía no cuidás a nadie')).toBeInTheDocument();
  });

  it('keeps the invitation and focuses the error when accepting fails', async () => {
    const user = userEvent.setup();
    service.listCaredPeople.mockResolvedValue([caredPerson(5)]);
    service.acceptInvitation.mockRejectedValue(httpError(404, { detail: 'No encontramos esa invitación.' }));
    renderAt('/personas-que-cuido');

    await user.click(await screen.findByRole('button', { name: 'Aceptar la invitación de Paciente 5' }));

    const alert = await screen.findByText('No encontramos esa invitación.');
    await waitFor(() => expect(alert.closest('[tabindex="-1"]')).toHaveFocus());
    expect(screen.getByRole('button', { name: 'Aceptar la invitación de Paciente 5' })).toBeEnabled();
  });

  it('lists the people already cared for apart from the invitations', async () => {
    service.listCaredPeople.mockResolvedValue([
      caredPerson(1, { status: 'accepted', responded_at: '2026-10-21T15:00:00Z' }),
    ]);
    renderAt('/personas-que-cuido');

    const caredSection = await screen.findByRole('region', { name: /Personas que cuidás/ });
    expect(within(caredSection).getByRole('heading', { name: 'Paciente 1' })).toBeInTheDocument();
    expect(screen.getByLabelText('0 invitaciones pendientes')).toBeInTheDocument();
    expect(screen.getByLabelText('1 personas que cuidás')).toBeInTheDocument();
  });

  it('protects both screens behind the session', async () => {
    refreshSession.mockRejectedValue(httpError(401, { detail: 'La sesión es inválida o expirada.' }));
    renderAt('/personas-que-cuido');

    expect(await screen.findByRole('heading', { name: /Iniciá sesión|Iniciar sesión/ })).toBeInTheDocument();
    expect(service.listCaredPeople).not.toHaveBeenCalled();
  });
});
