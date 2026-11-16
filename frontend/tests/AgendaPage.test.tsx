import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthContext } from '../src/context/AuthContext';
import { AgendaNextReminder } from '../src/features/agenda/AgendaNextReminder';
import { AgendaPage } from '../src/features/agenda/AgendaPage';
import { AgendaShell } from '../src/features/agenda/AgendaShell';
import { StockAlertsProvider } from '../src/context/StockAlertsProvider';
import { formatFullDate, getWeekDates, localDateValue } from '../src/features/agenda/agendaCalendar';
import { AGENDA_VIEW_STORAGE_KEY } from '../src/features/agenda/useAgendaView';
import type { DayDoses, Dose } from '../src/types/dose';
import type { StockAlert } from '../src/types/stockAlert';

const { getDayDoses, registerDoseTaken, registerDoseSkipped } = vi.hoisted(() => ({ getDayDoses: vi.fn(), registerDoseTaken: vi.fn(), registerDoseSkipped: vi.fn() }));
vi.mock('../src/services/doseService', () => ({ getDayDoses, registerDoseTaken, registerDoseSkipped }));
const { getNextReminder } = vi.hoisted(() => ({ getNextReminder: vi.fn() }));
vi.mock('../src/services/reminderService', () => ({ getNextReminder }));
const { listCaredPeople } = vi.hoisted(() => ({ listCaredPeople: vi.fn() }));
vi.mock('../src/services/caregiverService', () => ({ listCaredPeople }));
const { listStockAlerts } = vi.hoisted(() => ({ listStockAlerts: vi.fn() }));
vi.mock('../src/services/stockAlertService', () => ({ listStockAlerts }));

const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

function dayOf(date: string, doses: Dose[] = []): DayDoses {
  return { date, today: localDateValue(new Date()), timezone: TIME_ZONE, available_until: '2100-12-31', doses };
}

function dose(id: number, localTime: string, name: string, overrides: Partial<Dose> = {}): Dose {
  return {
    id, treatment_id: 1, scheduled_at: `2026-10-13T${localTime}:00Z`, local_time: localTime,
    status: 'not_registered', status_label: 'No registrada', registered_at: null, skip_reason: null, skip_reason_label: null, skip_note: null, remind_at: null, quantity: '1.000',
    medication: { id, name, presentation: 'Comprimidos 500 mg', stock_quantity: null, stock_updated_at: null, low_stock_threshold: null, created_at: '2026-10-01T00:00:00Z', deleted_at: null },
    ...overrides,
  };
}

/** A date far from today is not in the year list of the calendar: open it from the link, as a reminder does. */
/** The shell shows whose account it is, so it needs a session. */
function withAccount(children: ReactNode) {
  const account = { id: 'cuenta', email: 'persona@example.invalid', full_name: 'Persona Sintética', is_active: true, created_at: '2026-10-01T00:00:00Z', timezone: TIME_ZONE };
  return (
    <AuthContext.Provider value={{ status: 'authenticated', user: account, login: vi.fn(), logout: vi.fn(), deleteAccount: vi.fn(), getValidAccessToken: vi.fn() }}>
      {children}
    </AuthContext.Provider>
  );
}

function renderAgenda(path = '/agenda') {
  // Same frame as MainLayout: one shared request for the low-stock alerts.
  return render(withAccount(<MemoryRouter initialEntries={[path]}><StockAlertsProvider><AgendaShell isLoggingOut={false} onLogout={vi.fn()}><AgendaPage /></AgendaShell></StockAlertsProvider></MemoryRouter>));
}

async function chooseDate(value: string) {
  const user = userEvent.setup();
  const wasWeek = screen.getByRole('button', { name: 'Semana' }).getAttribute('aria-pressed') === 'true';
  if (wasWeek) await user.click(screen.getByRole('button', { name: 'Día' }));
  await user.click(screen.getByRole('button', { name: /^Cambiar día:/ }));
  const dialog = within(screen.getByRole('dialog'));
  await user.selectOptions(dialog.getByLabelText('Año'), value.slice(0, 4));
  await user.selectOptions(dialog.getByLabelText('Mes'), String(Number(value.slice(5, 7)) - 1));
  await user.click(dialog.getByRole('button', { name: formatFullDate(value) }));
  if (wasWeek) await user.click(screen.getByRole('button', { name: 'Semana' }));
}

function expectSelectedDate(value: string) {
  expect(screen.getByRole('region', { name: 'El día en registros' }).querySelector('time')).toHaveAttribute('datetime', value);
}

function httpError(status: number, detail: unknown): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_RESPONSE', undefined, undefined, {
    data: { detail }, status, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

const NO_NEXT_REMINDER = { dose: null, date: null, push_subscriptions: 0, email_enabled: false };

beforeEach(() => {
  listCaredPeople.mockReset().mockResolvedValue([]);
  listStockAlerts.mockReset().mockResolvedValue([]);
  getNextReminder.mockReset().mockResolvedValue(NO_NEXT_REMINDER);
  registerDoseTaken.mockReset();
  registerDoseSkipped.mockReset();
  getDayDoses.mockReset().mockImplementation((date: string) => Promise.resolve(dayOf(date)));
  localStorage.removeItem(AGENDA_VIEW_STORAGE_KEY);
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.removeItem(AGENDA_VIEW_STORAGE_KEY);
});

describe('Daily agenda', () => {
  it('shows the day without a work-in-progress notice and links to related screens', async () => {
    renderAgenda();
    expect(screen.getByRole('heading', { level: 1, name: 'Tu agenda de hoy' })).toBeInTheDocument();
    expect(screen.queryByText(/en progreso/i)).not.toBeInTheDocument();
    expect(screen.getAllByText('No disponible')).toHaveLength(4);
    expect(await screen.findByRole('heading', { name: 'No hay tomas programadas para este día' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar toma según necesidad' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Ver stock y reposición' })).toHaveAttribute('href', '/stock');
    expect(screen.getByRole('link', { name: 'Ver mis tratamientos' })).toHaveAttribute('href', '/tratamientos');
    expect(screen.queryByText(/Amoxicilina|Metformina|Losartán|Elena Ríos/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacidad y consentimiento' })).toHaveAttribute('href', '/privacidad');
  });

  it.each([
    ['2026-12-31', '2027-01-01'],
    ['2028-02-28', '2028-02-29'],
    ['2026-10-31', '2026-11-01'],
  ])('moves between calendar dates and returns to today (%s)', async (start, next) => {
    const user = userEvent.setup();
    renderAgenda(`/agenda?fecha=${start}`);
    const initialDate = localDateValue(new Date());
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu agenda diaria' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Día siguiente' }));
    expectSelectedDate(next);
    await user.click(screen.getByRole('button', { name: 'Día anterior' }));
    expectSelectedDate(start);
    await user.click(screen.getByRole('button', { name: 'Hoy' }));
    expectSelectedDate(initialDate);
    expect(screen.getByRole('heading', { level: 1, name: 'Tu agenda de hoy' })).toBeInTheDocument();
  });

  it('retains the selected date after cancelling and respects calendar boundaries', async () => {
    const user = userEvent.setup();
    const { unmount } = renderAgenda('/agenda?fecha=1900-01-01');
    expect(await screen.findByRole('button', { name: 'Día anterior' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /^Cambiar día:/ }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expectSelectedDate('1900-01-01');
    unmount();
    renderAgenda('/agenda?fecha=2100-12-31');
    expect(await screen.findByRole('button', { name: 'Día siguiente' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Día anterior' }));
    expectSelectedDate('2100-12-30');
  });

  it('has one main, an active navigation item and no axe violations', async () => {
    const { container } = renderAgenda();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Agenda' })).toHaveAttribute('aria-current', 'page');
    // Stock y reposición (HU18–HU20) tiene su propia sección en el menú.
    expect(within(screen.getByRole('navigation', { name: 'Secciones' })).getByRole('link', { name: 'Stock y reposición' })).toHaveAttribute('href', '/stock');
    // Let the day, the next reminder and the invitations finish loading inside act(), before axe.
    await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
    expect((await axe(container)).violations).toEqual([]);
  });
});

describe('Caregiver invitations on the agenda (HU21)', () => {
  const invitation = (id: number, name: string) => ({
    id, status: 'pending' as const, full_name: name, email: `persona${id}@example.invalid`,
    invited_at: '2026-10-20T15:00:00Z', responded_at: null,
  });

  it('tells the person who invited them and links to the invitation', async () => {
    getDayDoses.mockResolvedValue(dayOf(localDateValue(new Date())));
    listCaredPeople.mockResolvedValue([invitation(1, 'Paciente Demo')]);
    const { container } = renderAgenda();

    const notice = await screen.findByRole('region', { name: 'Tenés una invitación para ser cuidador' });
    expect(within(notice).getByText('Paciente Demo te invitó a ser su cuidador.')).toBeInTheDocument();
    expect(within(notice).getByRole('link', { name: 'Ver la invitación' })).toHaveAttribute('href', '/personas-que-cuido');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('counts several invitations', async () => {
    getDayDoses.mockResolvedValue(dayOf(localDateValue(new Date())));
    listCaredPeople.mockResolvedValue([invitation(1, 'Paciente Uno'), invitation(2, 'Paciente Dos'), invitation(3, 'Paciente Tres')]);
    renderAgenda();

    const notice = await screen.findByRole('region', { name: 'Tenés 3 invitaciones para ser cuidador' });
    expect(within(notice).getByText('Paciente Uno y otras 2 personas te invitaron a ser su cuidador.')).toBeInTheDocument();
  });

  it('shows nothing when there is no pending invitation', async () => {
    getDayDoses.mockResolvedValue(dayOf(localDateValue(new Date())));
    listCaredPeople.mockResolvedValue([{ ...invitation(1, 'Paciente Demo'), status: 'accepted' as const }]);
    renderAgenda();
    await waitFor(() => expect(listCaredPeople).toHaveBeenCalled());
    expect(screen.queryByText(/invitación para ser cuidador/)).not.toBeInTheDocument();
  });
});

describe('Day and week views', () => {
  it('updates the day summary from a weekly card without changing view or losing keyboard focus', async () => {
    localStorage.setItem(AGENDA_VIEW_STORAGE_KEY, 'week');
    const current = localDateValue(new Date());
    const [target, other] = getWeekDates(current).filter(value => value !== current);
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, date === target ? [
      dose(1, '08:00', 'Medicamento de prueba A', { status: 'taken', status_label: 'Realizada' }),
      dose(2, '12:00', 'Medicamento de prueba B', { status: 'taken', status_label: 'Realizada' }),
      dose(3, '16:00', 'Medicamento de prueba C'),
    ] : [dose(4, '08:00', 'Medicamento de prueba D')])));
    const user = userEvent.setup();
    renderAgenda();
    const summary = within(screen.getByRole('region', { name: 'El día en registros' }));
    expect(await summary.findByText('1 programada')).toBeInTheDocument();
    expect(getDayDoses).toHaveBeenCalledTimes(7);
    await user.click(screen.getByRole('button', { name: `Seleccionar día: ${formatFullDate(current)}` }));
    expect(getDayDoses).toHaveBeenCalledTimes(7);
    const select = screen.getByRole('button', { name: `Seleccionar día: ${formatFullDate(target)}` });
    select.focus();
    await user.keyboard('{Enter}');
    expect(await summary.findByText('3 programadas')).toBeInTheDocument();
    expectSelectedDate(target);
    expect(screen.getByRole('heading', { name: 'Tu agenda semanal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Semana', pressed: true })).toBeInTheDocument();
    expect(localStorage.getItem(AGENDA_VIEW_STORAGE_KEY)).toBe('week');
    expect(select).toHaveFocus();
    expect(select).toHaveAttribute('aria-pressed', 'true');
    expect(select).toHaveAttribute('aria-controls', 'agenda-day-summary');
    expect(summary.getByText('Realizada').closest('div')).toHaveTextContent('2');
    expect(summary.getByText('No registrada').closest('div')).toHaveTextContent('1');
    expect(document.getElementById('agenda-period-title')).toHaveTextContent(formatFullDate(target));
    expect(getDayDoses.mock.calls.slice(7).every(([date]) => date === target || date === current)).toBe(true);
    const count = getDayDoses.mock.calls.length;
    await user.click(select);
    expect(getDayDoses).toHaveBeenCalledTimes(count);
    const next = screen.getByRole('button', { name: `Seleccionar día: ${formatFullDate(other)}` });
    next.focus();
    await user.keyboard(' ');
    expect(await summary.findByText('1 programada')).toBeInTheDocument();
    expectSelectedDate(other);
    expect(next).toHaveFocus();
    expect(screen.getAllByRole('button', { name: /^Seleccionar día:/, pressed: true })).toHaveLength(1);
  });

  it('does not replace a more recently selected day with an earlier response', async () => {
    localStorage.setItem(AGENDA_VIEW_STORAGE_KEY, 'week');
    const current = localDateValue(new Date());
    const [first, second] = getWeekDates(current).filter(value => value !== current);
    let attempts = 0;
    let finish: (value: DayDoses) => void = () => undefined;
    getDayDoses.mockImplementation((date: string) => date === first && ++attempts === 2
      ? new Promise<DayDoses>(resolve => { finish = resolve; })
      : Promise.resolve(dayOf(date, [dose(1, '08:00', 'Medicamento de prueba A')])));
    const user = userEvent.setup();
    renderAgenda();
    await screen.findByText('1 programada');
    const summary = within(screen.getByRole('region', { name: 'El día en registros' }));
    await user.click(screen.getByRole('button', { name: `Seleccionar día: ${formatFullDate(first)}` }));
    expect(summary.getByText('Cargando el recuento…')).toBeInTheDocument();
    expect(summary.getAllByText('No disponible')).toHaveLength(4);
    await user.click(screen.getByRole('button', { name: `Seleccionar día: ${formatFullDate(second)}` }));
    expect(await summary.findByText('1 programada')).toBeInTheDocument();
    await act(async () => { finish(dayOf(first, [])); });
    expectSelectedDate(second);
    expect(summary.getByText('1 programada')).toBeInTheDocument();
    expect(summary.queryByText('0 programadas')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Seleccionar día: ${formatFullDate(second)}` })).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the selected card and summary aligned after a failed query and retry', async () => {
    localStorage.setItem(AGENDA_VIEW_STORAGE_KEY, 'week');
    const current = localDateValue(new Date());
    const target = getWeekDates(current).find(value => value !== current) ?? current;
    let attempts = 0;
    getDayDoses.mockImplementation((date: string) => date === target && ++attempts === 2
      ? Promise.reject(new Error('Network Error'))
      : Promise.resolve(dayOf(date, [dose(1, '08:00', 'Medicamento de prueba A')])));
    const user = userEvent.setup();
    renderAgenda();
    await screen.findByText('1 programada');
    await user.click(screen.getByRole('button', { name: `Seleccionar día: ${formatFullDate(target)}` }));
    const summary = within(screen.getByRole('region', { name: 'El día en registros' }));
    expect(await summary.findByText('No pudimos cargar el recuento.')).toBeInTheDocument();
    expect(summary.getAllByText('No disponible')).toHaveLength(4);
    const card = within(screen.getByRole('region', { name: formatFullDate(target) }));
    await user.click(card.getByRole('button', { name: /^Reintentar las tomas/ }));
    expect(await summary.findByText('1 programada')).toBeInTheDocument();
    expect(card.getByRole('heading')).toHaveFocus();
    expect(card.getByRole('button', { name: /^Seleccionar día:/ })).toHaveAttribute('aria-pressed', 'true');
    expectSelectedDate(target);
    expect(screen.getByRole('button', { name: 'Semana', pressed: true })).toBeInTheDocument();
  });

  it('keeps the weekly overview compact and opens the complete day with its quantities and statuses by keyboard', async () => {
    const doses = Array.from({ length: 10 }, (_, index) => dose(index + 1, `${String(6 + index).padStart(2, '0')}:00`, `Medicamento de prueba ${index + 1}`,
      index === 0 ? { status: 'taken', status_label: 'Realizada' } : {}));
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, doses)));
    const user = userEvent.setup();
    renderAgenda();
    await chooseDate('2026-10-13');
    await screen.findByRole('heading', { name: '10 tomas programadas' });
    await user.click(screen.getByRole('button', { name: 'Semana' }));
    const selected = within(screen.getByRole('region', { name: formatFullDate('2026-10-13') }));
    expect(selected.getAllByRole('listitem')).toHaveLength(2);
    expect(selected.getByText('Y 8 tomas más')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'El día en registros' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tus recordatorios, en un solo lugar' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Próximo recordatorio' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Stock y reposición' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Según necesidad' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Vos decidís' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Consultar historial de tomas' })).toHaveAttribute('href', '/historial');
    expect(screen.getByRole('button', { name: 'Registrar toma según necesidad' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Ver stock y reposición' })).toHaveAttribute('href', '/stock');
    expect(screen.getByText(/Sin registro no significa omitida/)).toBeInTheDocument();

    selected.getByRole('button', { name: /^Ver día:/ }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { name: '10 tomas programadas' })).toHaveFocus();
    const list = within(within(screen.getByRole('main')).getByRole('list'));
    expect(list.getAllByRole('listitem')).toHaveLength(10);
    expect(list.getByRole('heading', { name: /^Medicamento de prueba 10 ·/ })).toBeInTheDocument();
    expect(list.getAllByText(/Cantidad: 1/)).toHaveLength(10);
    expect(list.getByText('Realizada')).toBeInTheDocument();
    expect(list.getAllByText('No registrada')).toHaveLength(9);
    expect(screen.getByRole('heading', { name: 'El día en registros' })).toBeInTheDocument();
  });

  it('shows the daily dose list between the week grid and the day summary, and registers without leaving the week', async () => {
    localStorage.setItem(AGENDA_VIEW_STORAGE_KEY, 'week');
    const today = localDateValue(new Date());
    const pending = dose(1, '08:00', 'Medicamento de prueba A');
    const taken: Dose = { ...pending, status: 'taken', status_label: 'Realizada', registered_at: `${today}T12:00:00Z` };
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, date === today ? [pending] : [])));
    registerDoseTaken.mockResolvedValue(taken);
    const user = userEvent.setup();
    const { container } = renderAgenda();

    const doses = await screen.findByRole('region', { name: '1 toma programada' });
    const weekHeading = screen.getByRole('heading', { name: 'Primeras tomas de cada día' });
    const summaryHeading = screen.getByRole('heading', { name: 'El día en registros' });
    expect(weekHeading.compareDocumentPosition(doses) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(doses.compareDocumentPosition(summaryHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(doses).getAllByRole('listitem')).toHaveLength(1);

    await user.click(within(doses).getByRole('button', { name: 'Registrar realizada la toma de las 08:00 de Medicamento de prueba A' }));
    expect(registerDoseTaken).toHaveBeenCalledWith(1);
    expect(screen.getByRole('button', { name: 'Semana', pressed: true })).toBeInTheDocument();
    const updated = screen.getByRole('region', { name: '1 toma programada' });
    expect(within(updated).getByText('Realizada')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'El día en registros' })).getByText('Realizada').closest('div')).toHaveTextContent('1');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('shows the selected day counts rather than weekly totals and updates them when the date changes', async () => {
    localStorage.setItem(AGENDA_VIEW_STORAGE_KEY, 'week');
    const selectedDate = localDateValue(new Date());
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, date === selectedDate ? [
      dose(1, '08:00', 'Medicamento de prueba A', { status: 'taken', status_label: 'Realizada' }),
      dose(2, '10:00', 'Medicamento de prueba B', { status: 'taken', status_label: 'Realizada' }),
      dose(3, '12:00', 'Medicamento de prueba C', { status: 'skipped', status_label: 'Omitida' }),
      dose(4, '14:00', 'Medicamento de prueba D', { status: 'postponed', status_label: 'Pospuesta' }),
      dose(5, '16:00', 'Medicamento de prueba E'),
    ] : [dose(6, '09:00', 'Medicamento de prueba F')])));
    renderAgenda();
    const summary = within(screen.getByRole('region', { name: 'El día en registros' }));
    expect(await summary.findByText('5 programadas')).toBeInTheDocument();
    expect(summary.getByText(formatFullDate(selectedDate)).closest('p')).toHaveTextContent(`Día seleccionado · ${formatFullDate(selectedDate)}`);
    for (const [label, count] of [['Realizada', '2'], ['Omitida', '1'], ['Pospuesta', '1'], ['No registrada', '1']]) {
      expect(summary.getByText(label).closest('div')).toHaveTextContent(count);
    }
    expect(getDayDoses.mock.calls.filter(([date]) => date === selectedDate)).toHaveLength(1);

    await chooseDate('2026-10-12' === selectedDate ? '2026-10-13' : '2026-10-12');
    const updatedSummary = within(screen.getByRole('region', { name: 'El día en registros' }));
    expect(await updatedSummary.findByText('1 programada')).toBeInTheDocument();
    expect(updatedSummary.queryByText('5 programadas')).not.toBeInTheDocument();
    expect(updatedSummary.getAllByText('0')).toHaveLength(3);
    expect(updatedSummary.getByText('No registrada').closest('div')).toHaveTextContent('1');
  });

  it.each(['loading', 'error', 'unavailable', 'empty'])('keeps the weekly day summary honest when its state is %s', async (state) => {
    localStorage.setItem(AGENDA_VIEW_STORAGE_KEY, 'week');
    const selectedDate = localDateValue(new Date());
    getDayDoses.mockImplementation((date: string) => {
      if (date !== selectedDate) return Promise.resolve(dayOf(date, [dose(1, '08:00', 'Medicamento de prueba A')]));
      if (state === 'loading') return new Promise<DayDoses>(() => undefined);
      if (state === 'error') return Promise.reject(new Error('Network Error'));
      return Promise.resolve({ ...dayOf(date), available_until: state === 'unavailable' ? '1900-01-01' : '2100-12-31' });
    });
    renderAgenda();
    const summary = within(screen.getByRole('region', { name: 'El día en registros' }));
    const message = state === 'loading' ? 'Cargando el recuento…' : state === 'error' ? 'No pudimos cargar el recuento.' : state === 'unavailable' ? 'Tomas aún no generadas para esta fecha.' : '0 programadas';
    expect(await summary.findByText(message)).toBeInTheDocument();
    if (state === 'empty') {
      expect(summary.getAllByText('0')).toHaveLength(4);
      expect(summary.queryByText('No disponible')).not.toBeInTheDocument();
    } else {
      expect(summary.getAllByText('No disponible')).toHaveLength(4);
      expect(summary.queryByText('0')).not.toBeInTheDocument();
      expect(summary.queryByText('0 programadas')).not.toBeInTheDocument();
    }
  });

  it('starts in day view on mobile and week view on desktop', async () => {
    const mobile = renderAgenda();
    expect(screen.getByRole('button', { name: 'Día', pressed: true })).toBeInTheDocument();
    mobile.unmount();
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    renderAgenda();
    expect(screen.getByRole('button', { name: 'Semana', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tu agenda semanal' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Ver día:/ })).toHaveLength(7);
    await waitFor(() => expect(screen.getAllByText('Sin tomas programadas.')).toHaveLength(7));
  });

  it('retains the date when changing views and remembers the chosen view across visits', async () => {
    const user = userEvent.setup();
    const visit = renderAgenda();
    await chooseDate('2026-12-31');
    await user.click(screen.getByRole('button', { name: 'Semana' }));
    expectSelectedDate('2026-12-31');
    expect(screen.getByRole('button', { name: 'Semana' })).toHaveFocus();
    expect(localStorage.getItem(AGENDA_VIEW_STORAGE_KEY)).toBe('week');
    visit.unmount();
    renderAgenda();
    expect(screen.getByRole('button', { name: 'Semana', pressed: true })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Día' }));
    expect(localStorage.getItem(AGENDA_VIEW_STORAGE_KEY)).toBe('day');
  });

  it.each([
    ['2026-12-31', '2027-01-07', /lunes.*28.*diciembre.*2026/i, /domingo.*3.*enero.*2027/i],
    ['2028-02-29', '2028-03-07', /lunes.*28.*febrero.*2028/i, /domingo.*5.*marzo.*2028/i],
  ])('shows a Monday to Sunday week across calendar boundaries (%s)', async (start, next, monday, sunday) => {
    const user = userEvent.setup();
    renderAgenda(`/agenda?fecha=${start}`);
    await user.click(await screen.findByRole('button', { name: 'Semana' }));
    expect(screen.getByRole('heading', { name: monday })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: sunday })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    expectSelectedDate(next);
    await user.click(screen.getByRole('button', { name: 'Semana anterior' }));
    expectSelectedDate(start);
    await user.click(screen.getByRole('button', { name: 'Esta semana' }));
    expect(screen.getByRole('button', { name: 'Semana', pressed: true })).toBeInTheDocument();
    expect(screen.getByText('Seleccionado')).toBeInTheDocument();
  });

  it('opens the requested day, focuses its details and keeps that date when returning to the week', async () => {
    const user = userEvent.setup();
    renderAgenda();
    await chooseDate('2026-10-12');
    await user.click(screen.getByRole('button', { name: 'Semana' }));
    await user.click(screen.getByRole('button', { name: /Ver día: viernes.*16.*octubre.*2026/i }));
    expectSelectedDate('2026-10-16');
    expect(screen.getByRole('button', { name: 'Día', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tomas programadas' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Semana' }));
    expectSelectedDate('2026-10-16');
    expect(screen.getAllByText('Seleccionado')).toHaveLength(1);
  });

  it('blocks weeks and days outside the supported interval', async () => {
    const user = userEvent.setup();
    const { unmount } = renderAgenda('/agenda?fecha=1900-01-01');
    await user.click(await screen.findByRole('button', { name: 'Semana' }));
    expect(screen.getByRole('button', { name: 'Semana anterior' })).toBeDisabled();
    unmount();
    renderAgenda('/agenda?fecha=2100-12-31');
    await user.click(await screen.findByRole('button', { name: 'Semana' }));
    expect(screen.getByRole('button', { name: 'Semana siguiente' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Ver día: sábado.*1.*enero.*2101/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Ver día: domingo.*2.*enero.*2101/i })).toBeDisabled();
  });

  it('ignores invalid saved preferences and allows changes when browser storage is blocked', async () => {
    const user = userEvent.setup();
    localStorage.setItem(AGENDA_VIEW_STORAGE_KEY, 'invalid');
    const first = renderAgenda();
    expect(screen.getByRole('button', { name: 'Día', pressed: true })).toBeInTheDocument();
    first.unmount();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Storage disabled'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage disabled'); });
    renderAgenda();
    await user.click(screen.getByRole('button', { name: 'Semana' }));
    expect(screen.getByRole('button', { name: 'Semana', pressed: true })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Día' }));
    expect(screen.getByRole('button', { name: 'Día', pressed: true })).toBeInTheDocument();
  });

  it('supports keyboard view changes and passes axe in the weekly view', async () => {
    const user = userEvent.setup();
    const { container } = renderAgenda();
    screen.getByRole('button', { name: 'Semana' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Semana', pressed: true })).toHaveFocus();
    expect((await axe(container)).violations).toEqual([]);
  });
});

describe('Generated doses (HU08)', () => {
  it('lists the doses of the selected day in order, with their status as text and the day count', async () => {
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, [
      dose(1, '08:00', 'Medicamento Demo A'),
      dose(2, '13:00', 'Medicamento Demo B', { status: 'taken', status_label: 'Realizada' }),
      dose(3, '21:00', 'Medicamento Demo A', { quantity: '0.500' }),
    ])));
    const { container } = renderAgenda();

    const list = await within(screen.getByRole('main')).findByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => within(item).getByRole('heading').textContent)).toEqual([
      'Medicamento Demo A · Comprimidos 500 mg', 'Medicamento Demo B · Comprimidos 500 mg', 'Medicamento Demo A · Comprimidos 500 mg',
    ]);
    expect(within(items[0]).getByText('08:00')).toHaveAttribute('dateTime', '2026-10-13T08:00:00Z');
    expect(within(items[0]).getByText('No registrada')).toBeInTheDocument();
    expect(within(items[0]).getByText(/Todavía no registraste qué ocurrió/)).toBeInTheDocument();
    expect(within(items[1]).getByText('Realizada')).toBeInTheDocument();
    expect(within(items[2]).getByText(/Cantidad: 0,5/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '3 tomas programadas' })).toBeInTheDocument();
    expect(screen.getByText('3 programadas')).toBeInTheDocument();
    expect(screen.queryAllByText('No disponible')).toHaveLength(0);
    expect(within(items[0]).getByRole('button', { name: 'Registrar realizada la toma de las 08:00 de Medicamento Demo A' })).toBeEnabled();
    expect(within(items[1]).queryByRole('button', { name: /Registrar realizada/ })).not.toBeInTheDocument();
    expect(within(items[1]).getByRole('button', { name: 'Registrar omitida la toma de las 13:00 de Medicamento Demo B' })).toBeEnabled();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('asks for the doses of the date being shown', async () => {
    const user = userEvent.setup();
    renderAgenda();
    await chooseDate('2026-10-12');
    await user.click(screen.getByRole('button', { name: 'Día siguiente' }));
    await waitFor(() => expect(getDayDoses).toHaveBeenLastCalledWith('2026-10-13'));
  });

  it('marks doses of a medication deleted from the list, which stay in the history', async () => {
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, [
      dose(1, '08:00', 'Medicamento Demo A', {
        medication: { id: 1, name: 'Medicamento Demo A', presentation: 'Jarabe', stock_quantity: null, stock_updated_at: null, low_stock_threshold: null, created_at: '2026-10-01T00:00:00Z', deleted_at: '2026-10-10T00:00:00Z' },
      }),
    ])));
    renderAgenda();
    expect(await screen.findByText(/Medicamento eliminado de tu lista/)).toBeInTheDocument();
  });

  it('explains that far dates have no doses generated yet', async () => {
    getDayDoses.mockImplementation((date: string) => Promise.resolve({ ...dayOf(date), available_until: '2026-01-10' }));
    renderAgenda();
    expect(await screen.findByRole('heading', { name: 'Todavía no hay tomas generadas para esta fecha' })).toBeInTheDocument();
    expect(screen.getByText(/Las tomas se generan hasta el sábado, 10 de enero de 2026/)).toBeInTheDocument();
    expect(screen.getByText('Tomas aún no generadas para esta fecha.')).toBeInTheDocument();
    expect(screen.getAllByText('No disponible')).toHaveLength(4);
    expect(screen.queryByText('0 programadas')).not.toBeInTheDocument();
  });

  it('says when the times are shown in the account zone instead of the device zone', async () => {
    getDayDoses.mockImplementation((date: string) => Promise.resolve({ ...dayOf(date), timezone: 'Pacific/Synthetic' }));
    renderAgenda();
    expect(await screen.findByText('Los horarios se muestran en la zona horaria de tu cuenta (Pacific/Synthetic).')).toBeInTheDocument();
  });

  it('shows the error and retries', async () => {
    const user = userEvent.setup();
    getDayDoses.mockRejectedValueOnce(new Error('Network Error'));
    renderAgenda();
    expect(await screen.findByText('No pudimos cargar las tomas de este día.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('heading', { name: 'No hay tomas programadas para este día' })).toBeInTheDocument();
    expect(getDayDoses).toHaveBeenCalledTimes(2);
  });
});

describe('Registering a dose as taken (HU12)', () => {
  const taken = (item: Dose): Dose => ({ ...item, status: 'taken', status_label: 'Realizada', registered_at: `${localDateValue(new Date())}T12:00:00Z` });

  it('registers the dose, shows the new status and keeps the place in the list', async () => {
    const user = userEvent.setup();
    const pending = dose(1, '08:00', 'Medicamento Demo A');
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, [pending, dose(2, '20:00', 'Medicamento Demo B')])));
    registerDoseTaken.mockResolvedValue(taken(pending));
    const { container } = renderAgenda();

    await user.click(await screen.findByRole('button', { name: 'Registrar realizada la toma de las 08:00 de Medicamento Demo A' }));

    expect(registerDoseTaken).toHaveBeenCalledWith(1);
    const [first, second] = within(within(screen.getByRole('main')).getByRole('list')).getAllByRole('listitem');
    expect(within(first).getByText('Realizada')).toBeInTheDocument();
    expect(within(first).getByText(/Registrada (el \d{2}\/\d{2}\/\d{4} )?a las \d{2}:\d{2}\./)).toBeInTheDocument();
    expect(within(first).queryByRole('button', { name: /Registrar realizada/ })).not.toBeInTheDocument();
    expect(within(first).getByRole('heading')).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Registraste como realizada la toma de las 08:00 de Medicamento Demo A.');
    expect(within(second).getByRole('button', { name: /Registrar realizada/ })).toBeEnabled();
    const summary = screen.getByRole('heading', { name: 'El día en registros' }).closest('section') as HTMLElement;
    expect(within(summary).getByText('Realizada').closest('div')).toHaveTextContent('1');
    expect(getDayDoses).toHaveBeenCalledTimes(1);
    expect((await axe(container)).violations).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Semana' }));
    const weekSummary = within(screen.getByRole('region', { name: 'El día en registros' }));
    expect(weekSummary.getByText('Realizada').closest('div')).toHaveTextContent('1');
    expect(weekSummary.getByText('No registrada').closest('div')).toHaveTextContent('1');
  });

  it('reads the status of a dose right after its name, before its actions', async () => {
    const pending = dose(1, '08:00', 'Medicamento Demo A');
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, [pending])));
    renderAgenda();

    const button = await screen.findByRole('button', { name: 'Registrar realizada la toma de las 08:00 de Medicamento Demo A' });
    const item = button.closest('li') as HTMLElement;
    const status = within(item).getByText('No registrada');
    expect(within(item).getByRole('heading').compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(status.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('sends one request while the registration is in progress', async () => {
    const user = userEvent.setup();
    const pending = dose(1, '08:00', 'Medicamento Demo A');
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, [pending])));
    let finish: (value: Dose) => void = () => undefined;
    registerDoseTaken.mockReturnValue(new Promise<Dose>((resolve) => { finish = resolve; }));
    renderAgenda();

    const button = await screen.findByRole('button', { name: /Registrar realizada/ });
    await user.click(button);
    expect(button).toHaveTextContent('Registrando…');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);
    expect(registerDoseTaken).toHaveBeenCalledTimes(1);
    finish(taken(pending));
    expect(await screen.findByText('Realizada', { selector: '.agenda-dose-item *' })).toBeInTheDocument();
  });

  it('explains why the registration failed and leaves the dose as it was', async () => {
    const user = userEvent.setup();
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, [dose(1, '08:00', 'Medicamento Demo A')])));
    registerDoseTaken.mockRejectedValue(httpError(409, 'Esta toma ya está registrada como realizada.'));
    renderAgenda();

    const button = await screen.findByRole('button', { name: /Registrar realizada/ });
    await user.click(button);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Esta toma ya está registrada como realizada.');
    expect(button).toHaveAccessibleDescription('Esta toma ya está registrada como realizada.');
    expect(within(within(screen.getByRole('main')).getByRole('listitem')).getByText('No registrada')).toBeInTheDocument();
  });

  it('offers to register a dose from an hour before its time, and to postpone it before that', async () => {
    const inTwoHours = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const inHalfAnHour = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, [
      dose(1, '08:00', 'Medicamento Demo A', { scheduled_at: inTwoHours }),
      dose(2, '09:00', 'Medicamento Demo B', { scheduled_at: inHalfAnHour }),
    ])));
    renderAgenda();

    expect(
      await screen.findByText('Podés registrar una toma como realizada u omitida desde una hora antes de su horario. Mientras tanto, podés posponerla.'),
    ).toBeInTheDocument();
    const [later, soon] = within(screen.getByRole('main')).getAllByRole('listitem').map((element) => within(element));
    expect(later.queryByRole('button', { name: /^Registrar realizada/ })).not.toBeInTheDocument();
    expect(later.queryByRole('button', { name: /^Registrar omitida/ })).not.toBeInTheDocument();
    expect(later.getByText(/Podés registrarla desde (las|el)/)).toBeInTheDocument();
    expect(later.getByRole('button', { name: 'Posponer la toma de las 08:00 de Medicamento Demo A' })).toBeInTheDocument();
    expect(soon.getByRole('button', { name: 'Registrar realizada la toma de las 09:00 de Medicamento Demo B' })).toBeInTheDocument();
  });
});

describe('Registering a dose as skipped (HU14)', () => {
  const skipped = (item: Dose, overrides: Partial<Dose> = {}): Dose => ({
    ...item, status: 'skipped', status_label: 'Omitida', registered_at: `${localDateValue(new Date())}T12:00:00Z`, ...overrides,
  });

  function setup(doses: Dose[]) {
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, doses)));
    return { user: userEvent.setup(), ...renderAgenda() };
  }

  it('registers the omission with one of the preset reasons and shows it', async () => {
    const pending = dose(1, '08:00', 'Medicamento Demo A');
    registerDoseSkipped.mockResolvedValue(skipped(pending, { skip_reason: 'forgot', skip_reason_label: 'Me la olvidé' }));
    const { user, container } = setup([pending]);

    await user.click(await screen.findByRole('button', { name: 'Registrar omitida la toma de las 08:00 de Medicamento Demo A' }));
    const form = screen.getByRole('form', { name: 'Registrar omitida la toma de las 08:00' });
    expect(within(form).getByRole('heading')).toHaveFocus();
    const reasons = within(form).getByRole('group', { name: 'Motivo (opcional)' });
    expect(within(reasons).getAllByRole('radio').map((radio) => radio.closest('label')?.textContent)).toEqual([
      'Prefiero no indicarlo', 'Me la olvidé', 'No la tenía', 'Efecto no deseado', 'Indicación profesional', 'Otro',
    ]);
    expect(within(reasons).getByRole('radio', { name: 'Prefiero no indicarlo' })).toBeChecked();
    expect((await axe(container)).violations).toEqual([]);

    await user.click(within(reasons).getByRole('radio', { name: 'Me la olvidé' }));
    await user.click(within(form).getByRole('button', { name: 'Guardar omisión' }));

    expect(registerDoseSkipped).toHaveBeenCalledWith(1, { reason: 'forgot', note: null });
    const item = within(screen.getByRole('main')).getByRole('listitem');
    expect(within(item).getByText('Omitida')).toBeInTheDocument();
    expect(within(item).getByText(/Motivo: Me la olvidé\./)).toBeInTheDocument();
    expect(within(item).getByRole('heading')).toHaveFocus();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Registraste como omitida la toma de las 08:00 de Medicamento Demo A.');
    expect(within(item).getByRole('button', { name: /Registrar realizada/ })).toBeEnabled();
    expect(within(item).queryByRole('button', { name: /Registrar omitida/ })).not.toBeInTheDocument();
  });

  it('lets a postponed dose be registered as skipped, and a skipped one is no longer postponed', async () => {
    const postponed = dose(1, '08:00', 'Medicamento Demo A', {
      status: 'postponed', status_label: 'Pospuesta', registered_at: `${localDateValue(new Date())}T11:00:00Z`,
      remind_at: `${localDateValue(new Date())}T12:00:00Z`,
    });
    registerDoseSkipped.mockResolvedValue(skipped(postponed, { remind_at: null }));
    const { user } = setup([postponed]);

    await user.click(await screen.findByRole('button', { name: 'Cambiar el recordatorio de la toma de las 08:00 de Medicamento Demo A' }));
    expect(screen.getByRole('form', { name: /Posponer la toma/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Registrar omitida la toma de las 08:00 de Medicamento Demo A' }));
    expect(screen.queryByRole('form', { name: /Posponer la toma/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Guardar omisión' }));

    const item = within(within(screen.getByRole('main')).getByRole('listitem'));
    expect(item.getByText('Omitida')).toBeInTheDocument();
    expect(item.queryByText(/Te lo recordamos/)).not.toBeInTheDocument();
    expect(item.queryByRole('button', { name: /Posponer|Cambiar el recordatorio/ })).not.toBeInTheDocument();
  });

  it('does not ask for a reason: it can be left out', async () => {
    const pending = dose(1, '08:00', 'Medicamento Demo A');
    registerDoseSkipped.mockResolvedValue(skipped(pending));
    const { user } = setup([pending]);

    await user.click(await screen.findByRole('button', { name: /Registrar omitida/ }));
    await user.click(screen.getByRole('button', { name: 'Guardar omisión' }));

    expect(registerDoseSkipped).toHaveBeenCalledWith(1, { reason: null, note: null });
    expect(within(within(screen.getByRole('main')).getByRole('listitem')).queryByText(/Motivo:/)).not.toBeInTheDocument();
  });

  it('asks to write the reason when it is «Otro» and sends it trimmed', async () => {
    const pending = dose(1, '08:00', 'Medicamento Demo A');
    registerDoseSkipped.mockResolvedValue(skipped(pending, { skip_reason: 'other', skip_reason_label: 'Otro', skip_note: 'Estaba de viaje' }));
    const { user } = setup([pending]);

    await user.click(await screen.findByRole('button', { name: /Registrar omitida/ }));
    await user.click(screen.getByRole('radio', { name: 'Otro' }));
    await user.click(screen.getByRole('button', { name: 'Guardar omisión' }));

    const note = screen.getByRole('textbox', { name: /Contá el motivo/ });
    expect(note).toHaveAttribute('aria-invalid', 'true');
    expect(note).toHaveAccessibleDescription(/Contá el motivo o elegí otra opción\./);
    expect(note).toHaveFocus();
    expect(registerDoseSkipped).not.toHaveBeenCalled();

    await user.type(note, '  Estaba de viaje ');
    await user.click(screen.getByRole('button', { name: 'Guardar omisión' }));

    expect(registerDoseSkipped).toHaveBeenCalledWith(1, { reason: 'other', note: 'Estaba de viaje' });
    expect(await screen.findByText(/Motivo: Estaba de viaje\./)).toBeInTheDocument();
  });

  it('shows next to the field a reason the server refused', async () => {
    registerDoseSkipped.mockRejectedValue(httpError(422, [{ loc: ['body', 'note'], msg: 'Debe tener como máximo 200 caracteres.', type: 'string_too_long' }]));
    const { user } = setup([dose(1, '08:00', 'Medicamento Demo A')]);

    await user.click(await screen.findByRole('button', { name: /Registrar omitida/ }));
    await user.click(screen.getByRole('radio', { name: 'Otro' }));
    await user.type(screen.getByRole('textbox', { name: /Contá el motivo/ }), 'Motivo sintético');
    await user.click(screen.getByRole('button', { name: 'Guardar omisión' }));

    expect(await screen.findByText('Debe tener como máximo 200 caracteres.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Contá el motivo/ })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('textbox', { name: /Contá el motivo/ })).toHaveFocus();
    expect(within(within(screen.getByRole('main')).getByRole('listitem')).getByText('No registrada')).toBeInTheDocument();
  });

  it.each(['Cancelar', 'Escape'])('closes the form with %s without registering and returns the focus', async (way) => {
    const { user } = setup([dose(1, '08:00', 'Medicamento Demo A')]);

    await user.click(await screen.findByRole('button', { name: /Registrar omitida/ }));
    await user.click(screen.getByRole('radio', { name: 'No la tenía' }));
    if (way === 'Cancelar') await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    else await user.keyboard('{Escape}');

    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /Registrar omitida/ })).toHaveFocus());
    expect(registerDoseSkipped).not.toHaveBeenCalled();
  });

  it('counts skipped doses apart from taken ones and never shows a reason the person did not give', async () => {
    const first = dose(1, '08:00', 'Medicamento Demo A');
    setup([skipped(first), dose(2, '20:00', 'Medicamento Demo B')]);

    const summary = (await screen.findByRole('heading', { name: 'El día en registros' })).closest('section') as HTMLElement;
    await waitFor(() => expect(within(summary).getByText('Omitida').closest('div')).toHaveTextContent('1'));
    expect(within(summary).getByText('Realizada').closest('div')).toHaveTextContent('0');
    expect(within(summary).getByText('No registrada').closest('div')).toHaveTextContent('1');
    expect(screen.queryByText(/Motivo:/)).not.toBeInTheDocument();
  });
});

describe('Reminders in the agenda (HU11)', () => {
  const NEXT = {
    dose: {
      id: 41, scheduled_at: '2026-10-13T11:00:00Z', local_time: '08:00', remind_at: '2026-10-13T11:00:00Z', remind_time: '08:00', postponed: false,
      medication_name: 'Medicamento Sintético', presentation: 'Comprimidos 500 mg', quantity: '0.500',
    },
    date: '2100-01-05', push_subscriptions: 1, email_enabled: true,
  };

  function renderAt(path: string) {
    return render(withAccount(<MemoryRouter initialEntries={[path]}><AgendaShell isLoggingOut={false} onLogout={vi.fn()}><AgendaPage /></AgendaShell></MemoryRouter>));
  }

  it('shows the next dose to remind and the active channels', async () => {
    getNextReminder.mockResolvedValue(NEXT);
    renderAgenda();
    await user().click(screen.getByRole('button', { name: 'Día' }));

    const panel = screen.getByRole('region', { name: 'Próximo recordatorio' });
    expect(await within(panel).findByText('Medicamento Sintético · Comprimidos 500 mg')).toBeInTheDocument();
    expect(within(panel).getByText(/· 08:00/)).toBeInTheDocument();
    expect(within(panel).getByText('Cantidad: 0,5')).toBeInTheDocument();
    expect(within(panel).getByText('Te avisamos por notificación del navegador y por correo.')).toBeInTheDocument();
    expect(within(panel).getByText(/no registra la toma/)).toBeInTheDocument();
  });

  it('shows when a postponed dose is reminded', async () => {
    getNextReminder.mockResolvedValue({ ...NEXT, dose: { ...NEXT.dose, remind_at: '2026-10-13T11:30:00Z', remind_time: '08:30', postponed: true } });
    renderAgenda();
    await user().click(screen.getByRole('button', { name: 'Día' }));

    const panel = screen.getByRole('region', { name: 'Próximo recordatorio' });
    expect(await within(panel).findByText(/· 08:30/)).toBeInTheDocument();
    expect(within(panel).getByText('Pospusiste la toma de las 08:00.')).toBeInTheDocument();
    expect(within(panel).getByText(/Posponer solo cambia el recordatorio/)).toBeInTheDocument();
  });

  it('links to the settings when no channel is on', async () => {
    renderAgenda();
    await user().click(screen.getByRole('button', { name: 'Día' }));

    const panel = screen.getByRole('region', { name: 'Próximo recordatorio' });
    expect(await within(panel).findByText(/No hay tomas para recordar/)).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: 'Activar recordatorios' })).toHaveAttribute('href', '/privacidad');
  });

  it('shows the next reminder in the weekly view too', async () => {
    getNextReminder.mockResolvedValue(NEXT);
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    renderAgenda();

    const block = await screen.findByRole('region', { name: 'Próximo recordatorio' });
    expect(await within(block).findByText('Medicamento Sintético · Comprimidos 500 mg')).toBeInTheDocument();
  });

  it('opens the day of the reminder in the daily view and focuses its dose', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, [dose(40, '07:00', 'Otro Medicamento'), dose(41, '08:00', 'Medicamento Sintético')])));
    renderAt('/agenda?fecha=2026-10-20&toma=41');

    const heading = await screen.findByRole('heading', { name: 'Medicamento Sintético · Comprimidos 500 mg' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(getDayDoses).toHaveBeenCalledWith('2026-10-20');
    expect(screen.getByRole('button', { name: 'Día' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Toma del recordatorio')).toBeInTheDocument();
    // Opening from a reminder does not change the saved view preference.
    expect(localStorage.getItem(AGENDA_VIEW_STORAGE_KEY)).toBeNull();
  });

  it('ignores a malformed reminder link', async () => {
    renderAt('/agenda?fecha=no-es-fecha&toma=41');

    await screen.findByRole('heading', { name: 'No hay tomas programadas para este día' });
    expect(getDayDoses).toHaveBeenCalledWith(localDateValue(new Date()));
    expect(screen.queryByText('Toma del recordatorio')).not.toBeInTheDocument();
  });

  it('asks for the next reminder again after registering a dose', async () => {
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, [dose(41, '08:00', 'Medicamento Sintético')])));
    registerDoseTaken.mockResolvedValue(dose(41, '08:00', 'Medicamento Sintético', { status: 'taken', status_label: 'Realizada', registered_at: '2026-10-13T11:05:00Z' }));
    renderAgenda();
    await user().click(screen.getByRole('button', { name: 'Día' }));
    await waitFor(() => expect(getNextReminder).toHaveBeenCalledTimes(1));

    await user().click(await screen.findByRole('button', { name: /Registrar realizada la toma de las 08:00/ }));

    await waitFor(() => expect(getNextReminder).toHaveBeenCalledTimes(2));
  });
});

function user() {
  return userEvent.setup();
}

describe('«Hoy» is the day of the account, not of the device (N3)', () => {
  // 12:00 UTC of 12/10: the device (west of UTC+12) is still on 12/10; Kiritimati (UTC+14) is on 13/10.
  const NOW = new Date('2026-10-12T12:00:00Z');
  const ACCOUNT_ZONE = 'Pacific/Kiritimati';

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens the account\'s today and calls it «hoy»', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    getNextReminder.mockResolvedValue({ dose: null, date: null, push_subscriptions: 0, email_enabled: false });
    getDayDoses.mockImplementation((date: string) => Promise.resolve({ date, today: '2026-10-13', timezone: ACCOUNT_ZONE, available_until: '2100-12-31', doses: [] }));
    const user = { id: 'cuenta', email: 'persona@example.invalid', full_name: 'Persona', is_active: true, created_at: '2026-10-01T00:00:00Z', timezone: ACCOUNT_ZONE };
    render(
      <AuthContext.Provider value={{ status: 'authenticated', user, login: vi.fn(), logout: vi.fn(), deleteAccount: vi.fn(), getValidAccessToken: vi.fn() }}>
        <MemoryRouter><AgendaShell isLoggingOut={false} onLogout={vi.fn()}><AgendaPage /></AgendaShell></MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Tu agenda de hoy' })).toBeInTheDocument();
    expect(getDayDoses.mock.calls[0][0]).toBe('2026-10-13');
  });

  it('says «Hoy» for a reminder due today in the account', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    const next = {
      dose: { id: 1, scheduled_at: '2026-10-12T18:00:00Z', local_time: '08:00', remind_at: '2026-10-12T18:00:00Z', remind_time: '08:00',
        postponed: false, medication_name: 'Medicamento A', presentation: 'Comp', quantity: '1.000' },
      date: '2026-10-13', push_subscriptions: 1, email_enabled: false,
    };
    render(<MemoryRouter><AgendaNextReminder today="2026-10-13" next={next} isLoading={false} error={null} onRetry={vi.fn()} /></MemoryRouter>);

    expect(screen.getByText(/Hoy · 08:00/)).toBeInTheDocument();
    expect(screen.queryByText(/Mañana/)).not.toBeInTheDocument();
  });
});

function lowStock(id: number, name: string, remaining: number): StockAlert {
  return { id, medication_id: id, medication_name: name, presentation: 'Comprimidos 500 mg', remaining_doses: remaining, threshold_doses: 5, created_at: '2026-11-03T12:00:00Z' };
}

describe('Low stock on the agenda (HU20)', () => {
  it('says there are no alerts once they were checked, without a notice', async () => {
    renderAgenda();
    const panel = screen.getByRole('region', { name: 'Stock y reposición' });
    expect(await within(panel).findByText('No tenés avisos de stock bajo.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Se te está acabando|Se te están acabando/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Secciones' })).getByRole('link', { name: 'Stock y reposición' })).toBeInTheDocument();
  });

  it('shows the open alerts on top, in the panel and as a count in the navigation', async () => {
    listStockAlerts.mockResolvedValue([lowStock(1, 'Sintetizol', 2), lowStock(2, 'Placebina', 0)]);
    const { container } = renderAgenda();

    const notice = await screen.findByRole('region', { name: 'Se te están acabando 2 medicamentos' });
    expect(notice).toHaveTextContent('Sintetizol · Comprimidos 500 mg: te alcanza para 2 tomas.');
    expect(notice).toHaveTextContent('Placebina · Comprimidos 500 mg: no te alcanza para ninguna toma.');
    expect(within(notice).getByRole('link', { name: 'Ver stock y reposición' })).toHaveAttribute('href', '/stock');
    expect(within(screen.getByRole('region', { name: 'Stock y reposición' })).getByText('Tenés 2 avisos de stock bajo.')).toBeInTheDocument();
    const navigation = within(screen.getByRole('navigation', { name: 'Secciones' }));
    expect(navigation.getByRole('link', { name: 'Stock y reposición, 2 avisos de stock bajo' })).toHaveAttribute('href', '/stock');
    // The notice never names a clinical consequence: it only says how many doses the stock covers.
    expect(notice).not.toHaveTextContent(/riesgo|peligro|urgente/i);
    await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
    expect((await axe(container)).violations).toEqual([]);
  });

  it('names three medications and summarizes the rest', async () => {
    listStockAlerts.mockResolvedValue([lowStock(1, 'Uno', 1), lowStock(2, 'Dos', 1), lowStock(3, 'Tres', 1), lowStock(4, 'Cuatro', 1)]);
    renderAgenda();
    const notice = await screen.findByRole('region', { name: 'Se te están acabando 4 medicamentos' });
    expect(within(notice).getAllByRole('listitem')).toHaveLength(3);
    expect(notice).toHaveTextContent('Y 1 medicamento más.');
  });

  it('checks the alerts again after registering a taken dose, which deducts the stock (HU19)', async () => {
    const today = localDateValue(new Date());
    const pending = dose(1, '08:00', 'Medicamento de prueba A');
    const taken: Dose = { ...pending, status: 'taken', status_label: 'Realizada', registered_at: `${today}T12:00:00Z` };
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, date === today ? [pending] : [])));
    registerDoseTaken.mockResolvedValue(taken);
    listStockAlerts.mockResolvedValueOnce([]).mockResolvedValue([lowStock(1, 'Medicamento de prueba A', 1)]);
    const user = userEvent.setup();
    renderAgenda();

    const doses = await screen.findByRole('region', { name: '1 toma programada' });
    await waitFor(() => expect(listStockAlerts).toHaveBeenCalledTimes(1));
    await user.click(within(doses).getByRole('button', { name: 'Registrar realizada la toma de las 08:00 de Medicamento de prueba A' }));
    expect(await screen.findByRole('region', { name: 'Se te está acabando un medicamento' })).toHaveTextContent('te alcanza para 1 toma.');
    expect(listStockAlerts).toHaveBeenCalledTimes(2);
  });

  it('keeps the agenda usable when the alerts cannot be checked', async () => {
    listStockAlerts.mockRejectedValue(new Error('network'));
    renderAgenda();
    const panel = screen.getByRole('region', { name: 'Stock y reposición' });
    expect(await within(panel).findByText('No pudimos revisar tus avisos de stock.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Se te está acabando/ })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('link')).not.toBeInTheDocument();
  });
});
