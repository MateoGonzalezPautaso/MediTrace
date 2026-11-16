import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import type * as AuthServiceModule from '../src/services/authService';
import type { CaredPerson, CaredPersonOverview, Caregiver, CaregiverPermissions } from '../src/types/caregiver';

const refreshSession = vi.hoisted(() => vi.fn());
const service = vi.hoisted(() => ({
  listCaregivers: vi.fn(),
  inviteCaregiver: vi.fn(),
  cancelInvitation: vi.fn(),
  listCaredPeople: vi.fn(),
  acceptInvitation: vi.fn(),
  declineInvitation: vi.fn(),
  updatePermissions: vi.fn(),
  getCaredPerson: vi.fn(),
  revokeCaregiver: vi.fn(),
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

const NOTHING: CaregiverPermissions = { active_treatments: false, upcoming_doses: false, skipped_doses: false, stock: false, dose_alerts: false };
const EVERYTHING: CaregiverPermissions = { active_treatments: true, upcoming_doses: true, skipped_doses: true, stock: true, dose_alerts: true };

function caregiver(id: number, overrides: Partial<Caregiver> = {}): Caregiver {
  return {
    id, status: 'pending', email: `cuidador${id}@example.invalid`, full_name: null,
    invited_at: '2026-10-20T15:00:00Z', responded_at: null, revoked_at: null, permissions: NOTHING, ...overrides,
  };
}

function caredPerson(id: number, overrides: Partial<CaredPerson> = {}): CaredPerson {
  return {
    id, status: 'pending', full_name: `Paciente ${id}`, email: `paciente${id}@example.invalid`,
    invited_at: '2026-10-20T15:00:00Z', responded_at: null, permissions: NOTHING, ...overrides,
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

const CODES_KEY = 'meditrace.invitation-codes';
const LINK = 'http://localhost:5173/invitacion-cuidador#invitacion=7&codigo=codigo-sintetico&correo=nueva@example.invalid';

/** The code of the invitation link opened in this tab (see invitationCodes). */
function openedLinkOf(id: number) {
  window.sessionStorage.setItem(CODES_KEY, JSON.stringify({ [id]: 'codigo-sintetico' }));
}

beforeEach(() => {
  window.sessionStorage.clear();
  refreshSession.mockReset().mockResolvedValue(SESSION);
  for (const mock of Object.values(service)) mock.mockReset();
  service.listCaregivers.mockResolvedValue([]);
  service.listCaredPeople.mockResolvedValue([]);
});

describe('Mis cuidadores', () => {
  it('revokes an accepted caregiver after an accessible confirmation and preserves the record', async () => {
    const user = userEvent.setup();
    const accepted = caregiver(2, { status: 'accepted', full_name: 'Cuidadora Demo', permissions: EVERYTHING });
    const revoked = { ...accepted, status: 'revoked' as const, permissions: NOTHING, revoked_at: '2026-11-05T19:00:00Z' };
    service.listCaregivers.mockResolvedValue([accepted]);
    service.revokeCaregiver.mockResolvedValue(revoked);
    const { container } = renderAt('/cuidadores');
    const open = await screen.findByRole('button', { name: 'Revocar el acceso de Cuidadora Demo' });
    await user.click(open);
    expect(screen.getByRole('button', { name: 'No, mantener el acceso' })).toHaveFocus();
    expect((await axe(container)).violations).toEqual([]);
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Revocar el acceso de Cuidadora Demo' })).toHaveFocus();
    expect(service.revokeCaregiver).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Revocar el acceso de Cuidadora Demo' }));
    await user.click(screen.getByRole('button', { name: 'Sí, revocar acceso' }));
    expect(await screen.findByText('Acceso revocado')).toBeInTheDocument();
    expect(service.revokeCaregiver).toHaveBeenCalledExactlyOnceWith(2);
    expect(screen.getByText('Revocaste el acceso de Cuidadora Demo.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Elegir qué puede ver Cuidadora/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Quitar de la lista/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver a invitar a cuidador2@example.invalid' })).toHaveFocus();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('keeps the accepted relationship and focuses the error if revocation fails', async () => {
    const user = userEvent.setup();
    service.listCaregivers.mockResolvedValue([caregiver(2, { status: 'accepted', full_name: 'Cuidadora Demo' })]);
    service.revokeCaregiver.mockRejectedValue(httpError(503, { detail: 'No pudimos guardar el cambio.' }));
    renderAt('/cuidadores');
    await user.click(await screen.findByRole('button', { name: 'Revocar el acceso de Cuidadora Demo' }));
    await user.click(screen.getByRole('button', { name: 'Sí, revocar acceso' }));
    expect(await screen.findByText('No pudimos guardar el cambio.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('No pudimos guardar el cambio.').closest('[tabindex="-1"]')).toHaveFocus());
    expect(screen.getByText('Es tu cuidador')).toBeInTheDocument();
    expect(screen.queryByText('Acceso revocado')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revocar el acceso de Cuidadora Demo' })).toBeEnabled();
  });

  it('reinvites a revoked caregiver with no inherited permissions and waits for acceptance', async () => {
    const user = userEvent.setup();
    service.listCaregivers.mockResolvedValue([caregiver(2, {
      status: 'revoked', full_name: 'Cuidadora Demo', revoked_at: '2026-11-05T19:00:00Z',
    })]);
    service.inviteCaregiver.mockResolvedValue({ ...caregiver(2), email_sent: true, invitation_link: LINK });
    renderAt('/cuidadores');
    await user.click(await screen.findByRole('button', { name: 'Volver a invitar a cuidador2@example.invalid' }));
    expect(service.inviteCaregiver).toHaveBeenCalledExactlyOnceWith('cuidador2@example.invalid', NOTHING);
    expect(await screen.findByText('Invitación pendiente')).toBeInTheDocument();
    expect(screen.getByText('Si acepta, no va a ver nada hasta que elijas qué compartir.')).toBeInTheDocument();
  });

  it('lists each invitation with its state in words', async () => {
    service.listCaregivers.mockResolvedValue([
      caregiver(3),
      caregiver(2, { status: 'accepted', full_name: 'Cuidadora Demo', responded_at: '2026-10-21T15:00:00Z' }),
      caregiver(1, { status: 'declined', responded_at: '2026-10-21T15:00:00Z' }),
    ]);
    const { container } = renderAt('/cuidadores');

    expect(await screen.findByRole('heading', { level: 1, name: 'Mis cuidadores' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mis cuidadores' })).toHaveAttribute('aria-current', 'page');
    const list = await within(screen.getByRole('main')).findByRole('list');
    const [pending, accepted, declined] = within(list).getAllByRole('listitem');
    expect(within(pending!).getByText('Invitación pendiente')).toBeInTheDocument();
    expect(within(accepted!).getByRole('heading', { name: 'Cuidadora Demo' })).toBeInTheDocument();
    expect(within(accepted!).getByText('Es tu cuidador')).toBeInTheDocument();
    expect(within(accepted!).getByText('Por ahora no ve ninguna información tuya.')).toBeInTheDocument();
    expect(within(accepted!).getAllByRole('button').map((button) => button.textContent)).toEqual(['Elegir qué puede ver', 'Revocar acceso']);
    expect(within(pending!).getByText('Si acepta, no va a ver nada hasta que elijas qué compartir.')).toBeInTheDocument();
    expect(within(declined!).getByText('No aceptó la invitación')).toBeInTheDocument();
    // El número se lee con su descripción, no como un «3» suelto.
    expect(screen.getByText('3 personas invitadas')).toHaveClass('sr-only');
    expect(screen.getByText('3', { selector: '.caregiver-count > span' })).toHaveAttribute('aria-hidden', 'true');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('invites by email and says when the email could not be sent', async () => {
    const user = userEvent.setup();
    service.inviteCaregiver.mockResolvedValue({ ...caregiver(7, { email: 'nueva@example.invalid' }), email_sent: false, invitation_link: LINK });
    renderAt('/cuidadores');
    await screen.findByText('Todavía no invitaste a nadie');

    const field = screen.getByLabelText(/Correo de la persona/);
    await user.type(field, ' nueva@example.invalid ');
    await user.click(screen.getByRole('button', { name: 'Enviar invitación' }));

    expect(service.inviteCaregiver).toHaveBeenCalledWith('nueva@example.invalid', NOTHING);
    expect(await screen.findByText('Guardamos la invitación a nueva@example.invalid.')).toBeInTheDocument();
    expect(screen.getByText(/No pudimos enviarle el correo/)).toBeInTheDocument();
    // The link to pass on by hand, with the code that accepting needs.
    expect(screen.getByLabelText('Enlace de la invitación')).toHaveValue(LINK);
    expect(within(within(screen.getByRole('main')).getByRole('list')).getByRole('heading', { name: 'nueva@example.invalid' })).toBeInTheDocument();
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
  });

  it('confirms when the email went out', async () => {
    const user = userEvent.setup();
    service.inviteCaregiver.mockResolvedValue({ ...caregiver(7), email_sent: true, invitation_link: LINK });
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
      caregiver(1, { status: 'declined', responded_at: '2026-10-21T15:00:00Z', permissions: { ...NOTHING, stock: true } }),
      caregiver(2, { status: 'declined', responded_at: '2026-10-21T15:00:00Z' }),
    ]);
    service.inviteCaregiver.mockResolvedValue({ ...caregiver(1), email_sent: true, invitation_link: LINK });
    service.cancelInvitation.mockResolvedValue(undefined);
    renderAt('/cuidadores');

    await user.click(await screen.findByRole('button', { name: 'Volver a invitar a cuidador1@example.invalid' }));
    // Again with what had been chosen for that person.
    expect(service.inviteCaregiver).toHaveBeenCalledWith('cuidador1@example.invalid', { ...NOTHING, stock: true });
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

describe('Qué puede ver cada cuidador (HU22)', () => {
  it('chooses the categories when inviting and starts again with none', async () => {
    const user = userEvent.setup();
    service.inviteCaregiver.mockResolvedValue({ ...caregiver(7, { permissions: { ...NOTHING, upcoming_doses: true } }), email_sent: true, invitation_link: LINK });
    renderAt('/cuidadores');
    await screen.findByText('Todavía no invitaste a nadie');
    const form = screen.getByRole('form', { name: 'Invitar a un cuidador' });
    const group = within(form).getByRole('group', { name: 'Qué va a poder ver' });
    for (const box of within(group).getAllByRole('checkbox')) expect(box).not.toBeChecked();

    await user.type(within(form).getByLabelText(/Correo de la persona/), 'cuidador7@example.invalid');
    await user.click(within(group).getByRole('checkbox', { name: /Próximas tomas/ }));
    await user.click(within(form).getByRole('button', { name: 'Enviar invitación' }));

    expect(service.inviteCaregiver).toHaveBeenCalledWith('cuidador7@example.invalid', { ...NOTHING, upcoming_doses: true });
    const item = itemOf(await screen.findByRole('heading', { name: 'cuidador7@example.invalid' }));
    expect(within(item).getByText('Si acepta, va a poder ver: Próximas tomas.')).toBeInTheDocument();
    expect(within(group).getByRole('checkbox', { name: /Próximas tomas/ })).not.toBeChecked();
  });

  it('changes what an accepted caregiver sees and returns the focus', async () => {
    const user = userEvent.setup();
    const accepted = caregiver(2, { status: 'accepted', full_name: 'Cuidadora Demo', responded_at: '2026-10-21T15:00:00Z',
      permissions: { ...NOTHING, active_treatments: true } });
    service.listCaregivers.mockResolvedValue([accepted]);
    service.updatePermissions.mockResolvedValue({ ...accepted, permissions: { ...NOTHING, skipped_doses: true } });
    const { container } = renderAt('/cuidadores');
    const item = itemOf(await screen.findByRole('heading', { name: 'Cuidadora Demo' }));
    expect(within(item).getByText('Puede ver: Tratamientos activos.')).toBeInTheDocument();

    await user.click(within(item).getByRole('button', { name: 'Elegir qué puede ver Cuidadora Demo' }));
    const editor = within(item).getByRole('form', { name: 'Qué puede ver Cuidadora Demo' });
    const treatments = within(editor).getByRole('checkbox', { name: /Tratamientos activos/ });
    expect(treatments).toBeChecked();
    expect(treatments).toHaveFocus();
    expect((await axe(container)).violations).toEqual([]);

    await user.click(treatments);
    await user.click(within(editor).getByRole('checkbox', { name: /Tomas omitidas/ }));
    await user.click(within(editor).getByRole('button', { name: 'Guardar' }));

    expect(service.updatePermissions).toHaveBeenCalledWith(2, { ...NOTHING, skipped_doses: true });
    expect(await screen.findByText('Listo: Cuidadora Demo puede ver tomas omitidas.')).toBeInTheDocument();
    expect(screen.getByText('El cambio se aplica desde la próxima vez que consulte tu información.')).toBeInTheDocument();
    expect(within(item).getByText('Puede ver: Tomas omitidas.')).toBeInTheDocument();
    expect(within(item).queryByRole('form')).not.toBeInTheDocument();
    expect(within(item).getByRole('button', { name: 'Elegir qué puede ver Cuidadora Demo' })).toHaveFocus();
  });

  it('closes the choice with Escape or Cancelar without saving', async () => {
    const user = userEvent.setup();
    service.listCaregivers.mockResolvedValue([caregiver(1)]);
    renderAt('/cuidadores');
    const open = await screen.findByRole('button', { name: 'Elegir qué puede ver cuidador1@example.invalid' });

    const item = itemOf(open);
    await user.click(open);
    await user.click(within(item).getByRole('checkbox', { name: /Stock/ }));
    await user.keyboard('{Escape}');
    expect(within(item).getByRole('button', { name: 'Elegir qué puede ver cuidador1@example.invalid' })).toHaveFocus();

    await user.click(within(item).getByRole('button', { name: 'Elegir qué puede ver cuidador1@example.invalid' }));
    expect(within(item).getByRole('checkbox', { name: /Stock/ })).not.toBeChecked();
    await user.click(within(item).getByRole('button', { name: 'Cancelar' }));
    // Saving without changes does not call the server either.
    await user.click(within(item).getByRole('button', { name: 'Elegir qué puede ver cuidador1@example.invalid' }));
    await user.click(within(item).getByRole('button', { name: 'Guardar' }));
    expect(service.updatePermissions).not.toHaveBeenCalled();
  });

  it('keeps the choice open and links to the consent when sharing more is refused', async () => {
    const user = userEvent.setup();
    service.listCaregivers.mockResolvedValue([caregiver(1, { status: 'accepted', full_name: 'Cuidadora Demo' })]);
    service.updatePermissions.mockRejectedValue(httpError(403, {
      detail: 'Para compartir más información con un cuidador necesitás aceptar las condiciones de privacidad vigentes.',
      code: 'consent_required',
    }));
    renderAt('/cuidadores');

    const open = await screen.findByRole('button', { name: 'Elegir qué puede ver Cuidadora Demo' });
    const item = itemOf(open);
    await user.click(open);
    await user.click(within(item).getByRole('checkbox', { name: /Próximas tomas/ }));
    await user.click(within(item).getByRole('button', { name: 'Guardar' }));

    const alert = await within(item).findByText(/Para compartir más información/);
    await waitFor(() => expect(alert.closest('[tabindex="-1"]')).toHaveFocus());
    expect(within(item).getByRole('link', { name: /Revisar y aceptar las condiciones/ })).toBeInTheDocument();
    expect(within(item).getByRole('checkbox', { name: /Próximas tomas/ })).toBeChecked();
  });

  it('tells the invited person what they would see', async () => {
    service.listCaredPeople.mockResolvedValue([caredPerson(5, { permissions: { ...NOTHING, upcoming_doses: true, stock: true } })]);
    renderAt('/personas-que-cuido');

    expect(await screen.findByText('Por ahora te compartiría: Próximas tomas y Stock de medicamentos.')).toBeInTheDocument();
  });
});

function overview(overrides: Partial<CaredPersonOverview> = {}): CaredPersonOverview {
  return {
    id: 5, full_name: 'Paciente 5', email: 'paciente5@example.invalid', permissions: NOTHING,
    timezone: 'America/Argentina/Buenos_Aires', today: '2026-10-12', sharing_paused: false,
    active_treatments: null, upcoming_doses: null, skipped_doses: null, stock: null, dose_alerts: null, ...overrides,
  };
}

const UPCOMING = {
  medication_name: 'Enalapril', presentation: 'Comprimidos', quantity: '1.000',
  status: 'not_registered', status_label: 'No registrada', remind_at: null, skip_reason_label: null,
} as const;

describe('Lo que comparte una persona que cuido (HU22)', () => {
  it('shows only the categories the person shares', async () => {
    service.getCaredPerson.mockResolvedValue(overview({
      permissions: { ...NOTHING, active_treatments: true, upcoming_doses: true },
      active_treatments: [{
        medication_name: 'Enalapril', presentation: 'Comprimidos 10 mg', quantity: '0.500', schedule_type: 'fixed',
        frequency_hours: 12, times: ['08:00', '20:00'], start_date: '2026-10-01', end_date: null, is_continuous: true,
      }],
      upcoming_doses: [
        { ...UPCOMING, scheduled_at: '2026-10-13T11:00:00Z', local_date: '2026-10-13', local_time: '08:00' },
        { ...UPCOMING, scheduled_at: '2026-10-13T23:00:00Z', local_date: '2026-10-13', local_time: '20:00',
          status: 'postponed', status_label: 'Pospuesta', remind_at: '2026-10-13T23:30:00Z' },
        { ...UPCOMING, scheduled_at: '2026-10-14T11:00:00Z', local_date: '2026-10-14', local_time: '08:00' },
      ],
    }));
    const { container } = renderAt('/personas-que-cuido/5');

    expect(await screen.findByRole('heading', { level: 1, name: 'Paciente 5' })).toBeInTheDocument();
    expect(service.getCaredPerson).toHaveBeenCalledWith(5);
    // Inside the private navigation, under «Personas que cuido».
    expect(screen.getByRole('link', { name: 'Personas que cuido' })).toHaveAttribute('aria-current', 'page');
    const treatments = screen.getByRole('region', { name: 'Tratamientos activos' });
    expect(within(treatments).getByText('0,5 por toma · Cada 12 horas · 08:00, 20:00')).toBeInTheDocument();
    const upcoming = screen.getByRole('region', { name: 'Próximas tomas' });
    expect(within(upcoming).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      'Martes, 13 de octubre de 2026', 'Miércoles, 14 de octubre de 2026',
    ]);
    expect(within(upcoming).getByText('Pospuesta: se le recuerda a las 20:30.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Tomas omitidas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Stock de medicamentos' })).not.toBeInTheDocument();
    expect(screen.getByText('No te comparte: tomas omitidas, alertas de tomas sin registrar y stock de medicamentos.')).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('shows the skipped doses with the reason and the stock of each medication', async () => {
    service.getCaredPerson.mockResolvedValue(overview({
      permissions: { ...EVERYTHING },
      active_treatments: [], upcoming_doses: [],
      stock: [
        { medication_name: 'Amoxicilina', presentation: 'Cápsulas', stock_quantity: null, stock_updated_at: null },
        { medication_name: 'Enalapril', presentation: 'Comprimidos', stock_quantity: '12.500', stock_updated_at: '2026-10-12T23:30:00Z' },
      ],
      skipped_doses: [{ ...UPCOMING, scheduled_at: '2026-10-12T19:00:00Z', local_date: '2026-10-12', local_time: '16:00',
        status: 'skipped', status_label: 'Omitida', skip_reason_label: 'Me la olvidé' }],
    }));
    renderAt('/personas-que-cuido/5');

    const skipped = await screen.findByRole('region', { name: 'Tomas omitidas' });
    expect(within(skipped).getByText('Motivo: Me la olvidé')).toBeInTheDocument();
    expect(screen.getByText('No tiene tratamientos activos.')).toBeInTheDocument();
    expect(screen.getByText('No tiene tomas pendientes en los próximos 7 días.')).toBeInTheDocument();
    const stock = screen.getByRole('region', { name: 'Stock de medicamentos' });
    expect(within(stock).getByText('Cantidad disponible: Sin informar')).toBeInTheDocument();
    expect(within(stock).getByText('Cantidad disponible: 12,5 unidades')).toBeInTheDocument();
    // In the person's time zone: 20:30 of 12/10 in Buenos Aires.
    expect(within(stock).getByText('Actualizado el 12 de octubre de 2026')).toBeInTheDocument();
    expect(screen.queryByText(/No te comparte/)).not.toBeInTheDocument();
  });

  it('shows the alerts of unregistered doses with their current status (HU24)', async () => {
    const ALERT = {
      alerted_at: '2026-10-12T20:01:00Z', scheduled_at: '2026-10-12T19:00:00Z', local_date: '2026-10-12', local_time: '16:00',
      postponed_to: null, medication_name: 'Enalapril', presentation: 'Comprimidos', quantity: '1.000',
      status: 'not_registered', status_label: 'No registrada', registered_at: null, last_sync_at: '2026-10-12T17:40:00Z',
    } as const;
    service.getCaredPerson.mockResolvedValue(overview({
      permissions: { ...NOTHING, dose_alerts: true },
      dose_alerts: [
        { ...ALERT, id: 2, local_time: '20:00', postponed_to: '20:30', last_sync_at: null },
        { ...ALERT, id: 1, status: 'taken', status_label: 'Realizada', registered_at: '2026-10-12T20:15:00Z' },
      ],
    }));
    const { container } = renderAt('/personas-que-cuido/5');

    const alerts = await screen.findByRole('region', { name: 'Alertas de tomas sin registrar' });
    const [pending, registered] = within(alerts).getAllByRole('listitem');
    expect(within(pending).getByText('Todavía sin registrar')).toBeInTheDocument();
    expect(within(pending).getByText('La había pospuesto para las 20:30.')).toBeInTheDocument();
    expect(within(pending).getByText(/No había registro de que su MediTrace/)).toBeInTheDocument();
    // The person registered it after the alert: the caregiver sees it.
    expect(within(registered).getByText('Registrada después del aviso: realizada (12 de octubre, 17:15)')).toBeInTheDocument();
    expect(within(registered).getByText('Última sincronización de su MediTrace antes del aviso: 12 de octubre, 14:40.')).toBeInTheDocument();
    expect(within(alerts).getByText(/no significa que no la haya tomado/)).toBeInTheDocument();
    expect(within(alerts).getByRole('link', { name: 'Configuración y privacidad' })).toHaveAttribute('href', '/privacidad');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('reads it again on Actualizar, so a change of the person shows up', async () => {
    const user = userEvent.setup();
    service.getCaredPerson
      .mockResolvedValueOnce(overview({ permissions: { ...NOTHING, upcoming_doses: true }, upcoming_doses: [] }))
      .mockResolvedValueOnce(overview());
    renderAt('/personas-que-cuido/5');
    expect(await screen.findByRole('region', { name: 'Próximas tomas' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Actualizar' }));

    expect(await screen.findByText('Paciente 5 todavía no comparte nada con vos')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Próximas tomas' })).not.toBeInTheDocument();
    expect(service.getCaredPerson).toHaveBeenCalledTimes(2);
  });

  it('discards shared information when returning to a tab after access was revoked', async () => {
    service.getCaredPerson
      .mockResolvedValueOnce(overview({ permissions: EVERYTHING, active_treatments: [], upcoming_doses: [], skipped_doses: [], stock: [], dose_alerts: [] }))
      .mockRejectedValueOnce(httpError(404, { detail: 'No encontramos a esa persona entre las que cuidás.' }));
    renderAt('/personas-que-cuido/5');
    expect(await screen.findByRole('region', { name: 'Tratamientos activos' })).toBeInTheDocument();
    fireEvent.focus(window);
    expect(await screen.findByText('No encontramos a esa persona entre las que cuidás.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Tratamientos activos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Alertas de tomas sin registrar' })).not.toBeInTheDocument();
    expect(service.getCaredPerson).toHaveBeenCalledTimes(2);
  });

  it('says when sharing is paused by the person consent', async () => {
    service.getCaredPerson.mockResolvedValue(overview({ permissions: EVERYTHING, sharing_paused: true }));
    renderAt('/personas-que-cuido/5');

    expect(await screen.findByText('Por ahora Paciente 5 no comparte su información')).toBeInTheDocument();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('says when the person is not among the cared ones', async () => {
    service.getCaredPerson.mockRejectedValue(httpError(404, { detail: 'No encontramos a esa persona entre las que cuidás.' }));
    renderAt('/personas-que-cuido/9');

    expect(await screen.findByText('No encontramos a esa persona entre las que cuidás.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a Personas que cuido' })).toBeInTheDocument();
  });

  it('does not ask the server for an id that is not one', async () => {
    renderAt('/personas-que-cuido/1e3');

    expect(await screen.findByText('No encontramos a esa persona entre las que cuidás.')).toBeInTheDocument();
    expect(service.getCaredPerson).not.toHaveBeenCalled();
  });
});

describe('Personas que cuido', () => {
  it('shows who invites and accepts the invitation', async () => {
    const user = userEvent.setup();
    openedLinkOf(5);
    service.listCaredPeople.mockResolvedValue([caredPerson(5)]);
    service.acceptInvitation.mockResolvedValue(caredPerson(5, { status: 'accepted', responded_at: '2026-10-22T15:00:00Z' }));
    const { container } = renderAt('/personas-que-cuido');

    expect(await screen.findByRole('heading', { name: 'Paciente 5 te invitó a ser su cuidador' })).toBeInTheDocument();
    expect(screen.getByText('paciente5@example.invalid')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Personas que cuido' })).toHaveAttribute('aria-current', 'page');
    expect((await axe(container)).violations).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Aceptar la invitación de Paciente 5' }));

    expect(service.acceptInvitation).toHaveBeenCalledWith(5, 'codigo-sintetico');
    expect(await screen.findByText('Aceptaste la invitación. Ahora sos cuidador de Paciente 5.')).toBeInTheDocument();
    expect(window.sessionStorage.getItem(CODES_KEY)).toBeNull();
    expect(screen.getByText('No tenés invitaciones pendientes.')).toBeInTheDocument();
    const caredSection = screen.getByRole('region', { name: /Personas que cuidás/ });
    expect(within(caredSection).getByRole('heading', { name: 'Paciente 5' })).toBeInTheDocument();
    expect(within(caredSection).getByText('Por ahora no te comparte ninguna información.')).toBeInTheDocument();
    expect(within(caredSection).getByRole('link', { name: 'Ver lo que comparte Paciente 5' })).toHaveAttribute('href', '/personas-que-cuido/5');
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

  it('asks to open the invitation link before accepting', async () => {
    service.listCaredPeople.mockResolvedValue([caredPerson(5)]);
    const { container } = renderAt('/personas-que-cuido');

    const button = await screen.findByRole('button', { name: 'Aceptar la invitación de Paciente 5' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(
      'Para aceptarla, abrí el enlace del correo de invitación o el que te pasó Paciente 5.',
    );
    expect(screen.getByRole('button', { name: 'Rechazar la invitación de Paciente 5' })).toBeEnabled();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('keeps the invitation and focuses the error when accepting fails', async () => {
    const user = userEvent.setup();
    openedLinkOf(5);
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
    expect(screen.getByText('0 invitaciones pendientes')).toHaveClass('sr-only');
    expect(screen.getByText('1 persona que cuidás')).toHaveClass('sr-only');
  });

  it('protects both screens behind the session', async () => {
    refreshSession.mockRejectedValue(httpError(401, { detail: 'La sesión es inválida o expirada.' }));
    renderAt('/personas-que-cuido');

    expect(await screen.findByRole('heading', { name: /Iniciá sesión|Iniciar sesión/ })).toBeInTheDocument();
    expect(service.listCaredPeople).not.toHaveBeenCalled();
  });
});
