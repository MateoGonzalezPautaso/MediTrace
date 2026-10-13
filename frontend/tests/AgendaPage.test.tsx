import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AgendaPage } from '../src/features/agenda/AgendaPage';
import { AgendaShell } from '../src/features/agenda/AgendaShell';
import { localDateValue } from '../src/features/agenda/agendaCalendar';
import { AGENDA_VIEW_STORAGE_KEY } from '../src/features/agenda/useAgendaView';
import type { DayDoses, Dose } from '../src/types/dose';

const { getDayDoses, registerDoseTaken, registerDoseSkipped } = vi.hoisted(() => ({ getDayDoses: vi.fn(), registerDoseTaken: vi.fn(), registerDoseSkipped: vi.fn() }));
vi.mock('../src/services/doseService', () => ({ getDayDoses, registerDoseTaken, registerDoseSkipped }));

const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

function dayOf(date: string, doses: Dose[] = []): DayDoses {
  return { date, today: localDateValue(new Date()), timezone: TIME_ZONE, available_until: '2100-12-31', doses };
}

function dose(id: number, localTime: string, name: string, overrides: Partial<Dose> = {}): Dose {
  return {
    id, treatment_id: 1, scheduled_at: `2026-10-13T${localTime}:00Z`, local_time: localTime,
    status: 'not_registered', status_label: 'No registrada', registered_at: null, skip_reason: null, skip_reason_label: null, skip_note: null, quantity: '1.000',
    medication: { id, name, presentation: 'Comprimidos 500 mg', created_at: '2026-10-01T00:00:00Z', deleted_at: null },
    ...overrides,
  };
}

function renderAgenda() {
  return render(<MemoryRouter><AgendaShell isLoggingOut={false} onLogout={vi.fn()}><AgendaPage /></AgendaShell></MemoryRouter>);
}

function httpError(status: number, detail: unknown): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_RESPONSE', undefined, undefined, {
    data: { detail }, status, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

beforeEach(() => {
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

describe('Daily agenda in progress', () => {
  it('explains what is still in progress and prevents unimplemented writes', async () => {
    renderAgenda();
    expect(screen.getByRole('heading', { name: 'Trabajo en progreso' })).toBeInTheDocument();
    expect(screen.getAllByText('No disponible')).toHaveLength(4);
    expect(await screen.findByRole('heading', { name: 'No hay tomas programadas para este día' })).toBeInTheDocument();
    for (const name of ['Posponer', 'Registrar toma según necesidad', 'Gestionar reposición']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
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
    renderAgenda();
    const input = screen.getByLabelText('Elegir fecha');
    const initialDate = (input as HTMLInputElement).value;
    fireEvent.change(input, { target: { value: start } });
    expect(screen.getByRole('heading', { level: 1, name: 'Tu agenda diaria' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Día siguiente' }));
    expect(input).toHaveValue(next);
    await user.click(screen.getByRole('button', { name: 'Día anterior' }));
    expect(input).toHaveValue(start);
    await user.click(screen.getByRole('button', { name: 'Hoy' }));
    expect(input).toHaveValue(initialDate);
    expect(screen.getByRole('heading', { level: 1, name: 'Tu agenda de hoy' })).toBeInTheDocument();
  });

  it('retains a valid date after clearing and respects calendar boundaries', async () => {
    const user = userEvent.setup();
    renderAgenda();
    const input = screen.getByLabelText('Elegir fecha');
    fireEvent.change(input, { target: { value: '1900-01-01' } });
    expect(screen.getByRole('button', { name: 'Día anterior' })).toBeDisabled();
    fireEvent.change(input, { target: { value: '' } });
    expect(input).toHaveValue('1900-01-01');
    fireEvent.change(input, { target: { value: '2100-12-31' } });
    expect(screen.getByRole('button', { name: 'Día siguiente' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Día anterior' }));
    expect(input).toHaveValue('2100-12-30');
  });

  it('has one main, an active navigation item and no axe violations', async () => {
    const { container } = renderAgenda();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Agenda' })).toHaveAttribute('aria-current', 'page');
    expect((await axe(container)).violations).toEqual([]);
  });
});

describe('Day and week views', () => {
  it('starts in day view on mobile and week view on desktop', () => {
    const mobile = renderAgenda();
    expect(screen.getByRole('button', { name: 'Día', pressed: true })).toBeInTheDocument();
    mobile.unmount();
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    renderAgenda();
    expect(screen.getByRole('button', { name: 'Semana', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tu agenda semanal' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Ver día:/ })).toHaveLength(7);
    expect(screen.getAllByText('Abrí el día para ver sus tomas.')).toHaveLength(7);
  });

  it('retains the date when changing views and remembers the chosen view across visits', async () => {
    const user = userEvent.setup();
    const visit = renderAgenda();
    fireEvent.change(screen.getByLabelText('Elegir fecha'), { target: { value: '2026-12-31' } });
    await user.click(screen.getByRole('button', { name: 'Semana' }));
    expect(screen.getByLabelText('Elegir fecha')).toHaveValue('2026-12-31');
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
    renderAgenda();
    fireEvent.change(screen.getByLabelText('Elegir fecha'), { target: { value: start } });
    await user.click(screen.getByRole('button', { name: 'Semana' }));
    expect(screen.getByRole('heading', { name: monday })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: sunday })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    expect(screen.getByLabelText('Elegir fecha')).toHaveValue(next);
    await user.click(screen.getByRole('button', { name: 'Semana anterior' }));
    expect(screen.getByLabelText('Elegir fecha')).toHaveValue(start);
    await user.click(screen.getByRole('button', { name: 'Hoy' }));
    expect(screen.getByRole('button', { name: 'Semana', pressed: true })).toBeInTheDocument();
    expect(screen.getByText('Seleccionado')).toBeInTheDocument();
  });

  it('opens the requested day, focuses its details and keeps that date when returning to the week', async () => {
    const user = userEvent.setup();
    renderAgenda();
    fireEvent.change(screen.getByLabelText('Elegir fecha'), { target: { value: '2026-10-12' } });
    await user.click(screen.getByRole('button', { name: 'Semana' }));
    await user.click(screen.getByRole('button', { name: /Ver día: viernes.*16.*octubre.*2026/i }));
    expect(screen.getByLabelText('Elegir fecha')).toHaveValue('2026-10-16');
    expect(screen.getByRole('button', { name: 'Día', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tomas programadas' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Semana' }));
    expect(screen.getByLabelText('Elegir fecha')).toHaveValue('2026-10-16');
    expect(screen.getAllByText('Seleccionado')).toHaveLength(1);
  });

  it('blocks weeks and days outside the supported interval', async () => {
    const user = userEvent.setup();
    renderAgenda();
    await user.click(screen.getByRole('button', { name: 'Semana' }));
    fireEvent.change(screen.getByLabelText('Elegir fecha'), { target: { value: '1900-01-01' } });
    expect(screen.getByRole('button', { name: 'Semana anterior' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Elegir fecha'), { target: { value: '2100-12-31' } });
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

    const list = await screen.findByRole('list');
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
    fireEvent.change(screen.getByLabelText('Elegir fecha'), { target: { value: '2026-10-12' } });
    await user.click(screen.getByRole('button', { name: 'Día siguiente' }));
    await waitFor(() => expect(getDayDoses).toHaveBeenLastCalledWith('2026-10-13'));
  });

  it('marks doses of a medication deleted from the list, which stay in the history', async () => {
    getDayDoses.mockImplementation((date: string) => Promise.resolve(dayOf(date, [
      dose(1, '08:00', 'Medicamento Demo A', {
        medication: { id: 1, name: 'Medicamento Demo A', presentation: 'Jarabe', created_at: '2026-10-01T00:00:00Z', deleted_at: '2026-10-10T00:00:00Z' },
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
    const [first, second] = within(screen.getByRole('list')).getAllByRole('listitem');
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
    expect(within(screen.getByRole('listitem')).getByText('No registrada')).toBeInTheDocument();
  });

  it('does not offer to register doses of a later day', async () => {
    getDayDoses.mockImplementation((date: string) => Promise.resolve({ ...dayOf(date, [dose(1, '08:00', 'Medicamento Demo A')]), today: '2026-01-01' }));
    renderAgenda();

    expect(await screen.findByText('Vas a poder registrar estas tomas a partir de su día.')).toBeInTheDocument();
    expect(within(screen.getByRole('listitem')).queryByRole('button')).not.toBeInTheDocument();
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
    const item = screen.getByRole('listitem');
    expect(within(item).getByText('Omitida')).toBeInTheDocument();
    expect(within(item).getByText(/Motivo: Me la olvidé\./)).toBeInTheDocument();
    expect(within(item).getByRole('heading')).toHaveFocus();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Registraste como omitida la toma de las 08:00 de Medicamento Demo A.');
    expect(within(item).getByRole('button', { name: /Registrar realizada/ })).toBeEnabled();
    expect(within(item).queryByRole('button', { name: /Registrar omitida/ })).not.toBeInTheDocument();
  });

  it('does not ask for a reason: it can be left out', async () => {
    const pending = dose(1, '08:00', 'Medicamento Demo A');
    registerDoseSkipped.mockResolvedValue(skipped(pending));
    const { user } = setup([pending]);

    await user.click(await screen.findByRole('button', { name: /Registrar omitida/ }));
    await user.click(screen.getByRole('button', { name: 'Guardar omisión' }));

    expect(registerDoseSkipped).toHaveBeenCalledWith(1, { reason: null, note: null });
    expect(within(screen.getByRole('listitem')).queryByText(/Motivo:/)).not.toBeInTheDocument();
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
    expect(within(screen.getByRole('listitem')).getByText('No registrada')).toBeInTheDocument();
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
