import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { WorkspaceSection } from '../src/components/layout/shellSections';
import { AuthContext } from '../src/context/AuthContext';
import { CaredPeopleContext } from '../src/context/CaredPeopleContext';
import { StockAlertsContext } from '../src/context/StockAlertsContext';
import { AgendaShell } from '../src/features/agenda/AgendaShell';
import { ProfilePage } from '../src/features/profile/ProfilePage';
import type { UseCaredPeopleResult } from '../src/hooks/useCaredPeople';
import type { AccountActivityEvent } from '../src/types/activity';
import type { CaredPerson } from '../src/types/caregiver';
import type { StockAlert } from '../src/types/stockAlert';
import type { User } from '../src/types/user';
import { initialsOf } from '../src/utils/initials';

const getAccountActivity = vi.hoisted(() => vi.fn());
vi.mock('../src/services/activityService', () => ({ getAccountActivity }));

const ACCOUNT: User = {
  id: 'cuenta-sintetica', email: 'elena.rios@example.invalid', full_name: 'Elena Ríos', is_active: true,
  timezone: 'America/Argentina/Buenos_Aires', created_at: '2026-10-09T15:00:00Z',
};

function stockAlert(id: number): StockAlert {
  return { id, medication_id: id, medication_name: `Medicamento ${id}`, presentation: 'Comprimidos', remaining_doses: 2, threshold_doses: 5, created_at: '2026-11-01T12:00:00Z' };
}

function invitation(id: number): CaredPerson {
  return {
    id, status: 'pending', full_name: `Paciente ${id}`, email: `paciente${id}@example.invalid`, invited_at: '2026-11-01T12:00:00Z', responded_at: null,
    permissions: { active_treatments: false, upcoming_doses: false, skipped_doses: false, stock: false, dose_alerts: false },
  };
}

function caredPeople(people: CaredPerson[]): UseCaredPeopleResult {
  return { people, isLoading: false, loadError: null, reload: vi.fn(), revalidate: vi.fn(), accept: vi.fn(), decline: vi.fn() };
}

interface ShellOptions {
  section?: WorkspaceSection;
  alerts?: StockAlert[];
  people?: CaredPerson[];
  onLogout?: () => void;
  isLoggingOut?: boolean;
}

function renderShell({ section = 'agenda', alerts = [], people = [], onLogout = vi.fn(), isLoggingOut = false }: ShellOptions = {}) {
  return render(
    <AuthContext.Provider value={{ status: 'authenticated', user: ACCOUNT, login: vi.fn(), logout: vi.fn(), deleteAccount: vi.fn(), getValidAccessToken: vi.fn() }}>
      <StockAlertsContext.Provider value={{ alerts, loadError: null, isLoading: false, reload: vi.fn() }}>
        <CaredPeopleContext.Provider value={caredPeople(people)}>
          <MemoryRouter>
            <AgendaShell activeSection={section} isLoggingOut={isLoggingOut} onLogout={onLogout}>
              <main id="contenido-principal"><h1>Página sintética</h1></main>
            </AgendaShell>
          </MemoryRouter>
        </CaredPeopleContext.Provider>
      </StockAlertsContext.Provider>
    </AuthContext.Provider>,
  );
}

/** The full label of each link (the bottom bar may show a shorter one beside it, hidden from screen readers). */
function linkNames(list: HTMLElement): string[] {
  return within(list).getAllByRole('link').map((link) => link.querySelector('.shell-nav-label')?.textContent ?? '');
}

describe('Workspace shell', () => {
  it('groups the sections under plain names and keeps the clinical notice', () => {
    renderShell({ section: 'stock' });
    const navigation = screen.getByRole('navigation', { name: 'Secciones' });

    expect(linkNames(within(navigation).getByRole('list', { name: 'Seguimiento' }))).toEqual(['Agenda', 'Tratamientos', 'Historial']);
    expect(linkNames(within(navigation).getByRole('list', { name: 'Botiquín' }))).toEqual(['Medicamentos', 'Stock y reposición']);
    expect(linkNames(within(navigation).getByRole('list', { name: 'Con otras personas' }))).toEqual(['Mis cuidadores', 'Personas que cuido', 'Compartir resumen']);
    expect(within(navigation).getByRole('link', { name: 'Agenda' })).toHaveAttribute('href', '/agenda');
    expect(within(navigation).getByRole('link', { name: 'Stock y reposición' })).toHaveAttribute('aria-current', 'page');
    expect(within(navigation).getByRole('link', { name: 'Privacidad y consentimiento' })).toHaveAttribute('href', '/privacidad');
    expect(within(navigation).getByText('MediTrace organiza lo que vos cargás. No toma decisiones clínicas.')).toBeInTheDocument();
    expect(screen.queryByText(/Tu espacio personal|Mi organización diaria/)).not.toBeInTheDocument();
  });

  it('shows whose account it is and keeps the way out inside the account panel', async () => {
    const user = userEvent.setup();
    const onLogout = vi.fn();
    renderShell({ onLogout });
    const trigger = screen.getByRole('button', { name: 'Cuenta de Elena Ríos' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument();

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('elena.rios@example.invalid')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mi perfil' })).toHaveAttribute('href', '/perfil');
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(onLogout).toHaveBeenCalledTimes(1);

    await user.keyboard('{Escape}');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  it('closes the account panel when the focus or a click goes elsewhere', async () => {
    const user = userEvent.setup();
    renderShell();
    const trigger = screen.getByRole('button', { name: 'Cuenta de Elena Ríos' });

    await user.click(trigger);
    await user.click(screen.getByRole('heading', { name: 'Página sintética' }));
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument();

    await user.click(trigger);
    await user.tab();
    await user.tab();
    await user.tab();
    await user.tab();
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument();
  });

  it('says that the session is closing and blocks a second attempt', async () => {
    const user = userEvent.setup();
    renderShell({ isLoggingOut: true });
    await user.click(screen.getByRole('button', { name: 'Cuenta de Elena Ríos' }));
    expect(screen.getByRole('button', { name: 'Cerrando sesión…' })).toBeDisabled();
  });

  it('gathers low-stock alerts and caregiver invitations in the notices', async () => {
    const user = userEvent.setup();
    renderShell({ alerts: [stockAlert(1), stockAlert(2)], people: [invitation(1), { ...invitation(2), status: 'accepted' }] });

    await user.click(screen.getByRole('button', { name: 'Avisos, 3 pendientes' }));
    const notices = screen.getByRole('group', { name: 'Avisos' });
    expect(within(notices).getByRole('link', { name: '2 avisos de stock bajo' })).toHaveAttribute('href', '/stock');
    expect(within(notices).getByRole('link', { name: '1 invitación para ser cuidador' })).toHaveAttribute('href', '/personas-que-cuido');
    expect(screen.getByRole('link', { name: 'Stock y reposición, 2 avisos de stock bajo' })).toBeInTheDocument();
  });

  it('says when nothing is pending', async () => {
    const user = userEvent.setup();
    renderShell();
    await user.click(screen.getByRole('button', { name: 'Avisos, ninguno pendiente' }));
    expect(screen.getByText('No tenés avisos pendientes.')).toBeInTheDocument();
  });

  it('opens the rest of the sections from «Más» and returns the focus when closed', async () => {
    const user = userEvent.setup();
    renderShell({ section: 'caregivers' });
    const more = screen.getByRole('button', { name: 'Más, incluye la sección actual' });

    await user.click(more);
    const dialog = screen.getByRole('dialog', { name: 'Más secciones' });
    expect(linkNames(within(dialog).getByRole('list', { name: 'Botiquín' }))).toEqual(['Medicamentos']);
    expect(within(dialog).getByRole('link', { name: 'Mis cuidadores' })).toHaveAttribute('aria-current', 'page');
    expect(within(dialog).getByRole('link', { name: 'Privacidad y consentimiento' })).toHaveAttribute('href', '/privacidad');
    expect(within(dialog).queryByRole('link', { name: 'Agenda' })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(more).toHaveFocus();
  });

  it('has no axe violations with the panels open', async () => {
    const user = userEvent.setup();
    const { container } = renderShell({ alerts: [stockAlert(1)] });
    await user.click(screen.getByRole('button', { name: 'Avisos, 1 pendiente' }));
    expect((await axe(container)).violations).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Cuenta de Elena Ríos' }));
    expect((await axe(container)).violations).toEqual([]);
  });
});

function activityEvent(id: number, action: string, outcome: 'success' | 'failure' = 'success', reason: string | null = null): AccountActivityEvent {
  const labels: Record<string, string> = { login: 'Inicio de sesión', dose_taken: 'Toma registrada', session_reuse_detected: 'Sesión cerrada por seguridad' };
  return {
    id: `evento-${id}`, action, action_label: labels[action] ?? action, outcome, reason, resource_type: null, resource_id: null,
    created_at: `2026-11-${String(16 - id).padStart(2, '0')}T13:00:00Z`,
  };
}

function renderProfile(account: User = ACCOUNT) {
  return render(
    <AuthContext.Provider value={{ status: 'authenticated', user: account, login: vi.fn(), logout: vi.fn(), deleteAccount: vi.fn(), getValidAccessToken: vi.fn() }}>
      <MemoryRouter><ProfilePage /></MemoryRouter>
    </AuthContext.Provider>,
  );
}

const DEVICE_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

describe('Profile page', () => {
  beforeEach(() => {
    getAccountActivity.mockReset().mockResolvedValue([]);
  });

  it('shows the account data read only, with no edit buttons', async () => {
    renderProfile({ ...ACCOUNT, timezone: DEVICE_ZONE });

    expect(screen.getByRole('heading', { level: 1, name: 'Mi perfil' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Elena Ríos' })).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`\\(${DEVICE_ZONE}\\)|^${DEVICE_ZONE}$`))).toBeInTheDocument();
    expect(screen.getByText('9 de octubre de 2026')).toBeInTheDocument();
    expect(screen.queryByText('Este dispositivo está en otra zona horaria')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Privacidad y consentimiento/ })).toHaveAttribute('href', '/privacidad');
    expect(await screen.findByText('No hay inicios de sesión entre los últimos 200 registros de tu actividad.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says when this device is in another time zone than the account', () => {
    const otherZone = DEVICE_ZONE === 'Asia/Tokyo' ? 'Europe/Madrid' : 'Asia/Tokyo';
    renderProfile({ ...ACCOUNT, timezone: otherZone });

    expect(screen.getByText(new RegExp(`\\(${otherZone}\\)`))).toBeInTheDocument();
    expect(screen.getByText('Este dispositivo está en otra zona horaria')).toBeInTheDocument();
    expect(screen.getByText(/siguen la zona de tu cuenta/)).toBeInTheDocument();
  });

  it('lists the latest sign-ins among the activity and counts the ones not completed', async () => {
    getAccountActivity.mockResolvedValue([
      activityEvent(1, 'dose_taken'),
      activityEvent(2, 'login'),
      activityEvent(3, 'login', 'failure', 'invalid_credentials'),
      activityEvent(4, 'session_reuse_detected', 'failure', 'refresh_token_reused'),
      activityEvent(5, 'login'),
    ]);
    renderProfile();

    const list = await screen.findByRole('list', { name: 'Inicios de sesión recientes' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
    expect(within(list).queryByText('Toma registrada')).not.toBeInTheDocument();
    expect(within(list).getByText('No se completó: la contraseña era incorrecta.')).toBeInTheDocument();
    expect(screen.getByText('2 intentos sin completar entre tus registros recientes.')).toBeInTheDocument();
    expect(getAccountActivity).toHaveBeenCalledWith({ limit: 200, offset: 0 });
    expect(screen.getByRole('link', { name: 'Ver toda la actividad en Privacidad y consentimiento' })).toHaveAttribute('href', '/privacidad');
  });

  it('explains a failure and retries, focusing the heading when it loads', async () => {
    const user = userEvent.setup();
    getAccountActivity.mockRejectedValueOnce(new Error('Synthetic network failure')).mockResolvedValueOnce([activityEvent(2, 'login')]);
    const { container } = renderProfile();

    expect(await screen.findByText('No pudimos cargar los inicios de sesión')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Ningún intento sin completar entre tus registros recientes.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Seguridad de la cuenta' })).toHaveFocus());
    expect((await axe(container)).violations).toEqual([]);
  });
});

describe('initialsOf', () => {
  it.each([
    ['Elena Ríos', 'ER'],
    ['María de los Ángeles Pérez', 'MP'],
    ['ámbar', 'Á'],
    ['   ', 'Z'],
  ])('%s → %s', (name, expected) => {
    expect(initialsOf(name, 'zeta@example.invalid')).toBe(expected);
  });
});
