import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthContext } from '../src/context/AuthContext';
import { DoseHistoryPage } from '../src/features/doses/DoseHistoryPage';
import { initialHistoryPeriod } from '../src/features/doses/historyDates';
import type { Dose, DoseHistory, DoseHistoryQuery } from '../src/types/dose';
import { historyPage } from './fixtures/doseHistory';

const { getDoseHistory } = vi.hoisted(() => ({ getDoseHistory: vi.fn() }));
vi.mock('../src/services/doseService', () => ({ getDoseHistory }));
const ZONE = 'America/Argentina/Buenos_Aires';
const PERIOD = { start_date: '2026-10-15', end_date: '2026-10-21' };

function renderHistory() {
  return render(<MemoryRouter><AuthContext.Provider value={{
    status: 'authenticated', user: { id: 'synthetic', email: 'synthetic@example.invalid', full_name: 'Persona sintética', is_active: true, timezone: ZONE, created_at: '2026-10-01T00:00:00Z' },
    login: vi.fn(), logout: vi.fn(), getValidAccessToken: vi.fn(),
  }}><DoseHistoryPage /></AuthContext.Provider></MemoryRouter>);
}

function changePeriod(start = PERIOD.start_date, end = PERIOD.end_date) {
  fireEvent.change(screen.getByLabelText(/^Desde/), { target: { value: start } });
  fireEvent.change(screen.getByLabelText(/^Hasta/), { target: { value: end } });
}

function apiError(detail: unknown) {
  return new axios.AxiosError('Synthetic rejection', 'ERR_BAD_RESPONSE', undefined, undefined, {
    data: { detail }, status: 422, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

beforeEach(() => {
  getDoseHistory.mockReset().mockImplementation((query: DoseHistoryQuery) => Promise.resolve(historyPage(query)));
});

describe('Dose history', () => {
  it('starts with seven inclusive days in the account zone even across device midnight and year boundaries', async () => {
    expect(initialHistoryPeriod(ZONE, new Date('2026-01-01T01:00:00Z'))).toEqual({ start_date: '2025-12-25', end_date: '2025-12-31' });
    expect(initialHistoryPeriod('Asia/Tokyo', new Date('2026-10-21T23:00:00Z'))).toEqual({ start_date: '2026-10-16', end_date: '2026-10-22' });
    renderHistory();
    await screen.findByText('Realizada');
    expect(getDoseHistory).toHaveBeenCalledWith({ ...initialHistoryPeriod(ZONE), limit: 50, offset: 0 });
  });

  it('shows all four states, full registration dates, omission reasons and postponed dates under their scheduled day', async () => {
    const base = historyPage(PERIOD).doses[0];
    const dose = (id: number, changes: Partial<Dose>): Dose => ({ ...base, id, scheduled_at: '2026-10-21T02:00:00Z', ...changes });
    getDoseHistory.mockResolvedValue(historyPage(PERIOD, { doses: [
      dose(1, { status: 'taken', registered_at: '2026-10-22T01:05:00Z' }),
      dose(2, { status: 'not_registered' }),
      dose(3, { status: 'postponed', remind_at: '2026-10-21T04:00:00Z' }),
      dose(4, { status: 'skipped', skip_reason: 'not_available', skip_reason_label: 'No la tenía' }),
      dose(5, { status: 'skipped', skip_reason: 'other', skip_reason_label: 'Otro', skip_note: 'Motivo sintético de prueba.' }),
      dose(6, { status: 'skipped' }),
    ] }));
    renderHistory();
    expect(await screen.findByText('Realizada')).toBeInTheDocument();
    expect(screen.getByText('No registrada')).toBeInTheDocument();
    expect(screen.getByText('Pospuesta')).toBeInTheDocument();
    expect(screen.getAllByText('Omitida')).toHaveLength(3);
    expect(screen.getByText('Motivo: No la tenía.')).toBeInTheDocument();
    expect(screen.getByText('Motivo: Otro.')).toBeInTheDocument();
    expect(screen.getByText('Motivo sintético de prueba.')).toBeInTheDocument();
    expect(screen.getByText('Sin motivo registrado.')).toBeInTheDocument();
    expect(screen.getByText('Todavía no registraste qué ocurrió.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sin registro no significa omitida' })).toBeInTheDocument();
    const day = screen.getByRole('region', { name: 'martes, 20 de octubre de 2026' });
    expect(within(day).getAllByRole('listitem')).toHaveLength(6);
    expect(day).toHaveTextContent('21/10/2026, 22:05');
    expect(day).toHaveTextContent('21/10/2026, 01:00');
    expect(day).toHaveTextContent('Cantidad: 1');
    expect(screen.queryByRole('button', { name: /Realizada|Omitida|Posponer/ })).not.toBeInTheDocument();
  });

  it('keeps drafts separate, paginates within the confirmed period and starts over after confirmation', async () => {
    const user = userEvent.setup();
    getDoseHistory.mockImplementation((query: DoseHistoryQuery) => Promise.resolve(historyPage(query, { offset: query.offset, has_more: query.offset === 0 })));
    renderHistory();
    await screen.findByText('Realizada');
    const calls = getDoseHistory.mock.calls.length;
    changePeriod();
    expect(getDoseHistory).toHaveBeenCalledTimes(calls);
    await user.click(screen.getByRole('button', { name: 'Consultar' }));
    await screen.findByText('Realizada');
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await screen.findByText('Realizada');
    expect(getDoseHistory).toHaveBeenLastCalledWith({ ...PERIOD, limit: 50, offset: 50 });
    expect(screen.getByRole('heading', { name: /^Del / })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Anterior' }));
    await screen.findByText('Realizada');
    expect(getDoseHistory).toHaveBeenLastCalledWith({ ...PERIOD, limit: 50, offset: 0 });
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await screen.findByText('Realizada');
    changePeriod('2026-10-20', '2026-10-22');
    await user.click(screen.getByRole('button', { name: 'Consultar' }));
    await screen.findByText('Realizada');
    expect(getDoseHistory).toHaveBeenLastCalledWith({ start_date: '2026-10-20', end_date: '2026-10-22', limit: 50, offset: 0 });
  });

  it('validates required dates, bounds and reversed periods without querying and focuses the associated error', async () => {
    const user = userEvent.setup();
    renderHistory();
    await screen.findByText('Realizada');
    const calls = getDoseHistory.mock.calls.length;
    changePeriod('', PERIOD.end_date);
    await user.click(screen.getByRole('button', { name: 'Consultar' }));
    expect(screen.getByLabelText(/^Desde/)).toHaveFocus();
    expect(screen.getByLabelText(/^Desde/)).toHaveAccessibleDescription('Ingresá una fecha válida.');
    changePeriod('1899-12-31');
    await user.click(screen.getByRole('button', { name: 'Consultar' }));
    expect(screen.getByLabelText(/^Desde/)).toHaveAccessibleDescription('Elegí una fecha entre 1900 y 2100.');
    changePeriod('2026-10-22');
    await user.click(screen.getByRole('button', { name: 'Consultar' }));
    expect(screen.getByLabelText(/^Hasta/)).toHaveFocus();
    expect(screen.getByLabelText(/^Hasta/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/^Hasta/)).toHaveAccessibleDescription('Hasta debe ser igual o posterior a Desde.');
    expect(getDoseHistory).toHaveBeenCalledTimes(calls);
  });

  it('hides previous rows during a new query, disables the form and focuses the results on success', async () => {
    renderHistory();
    await screen.findByText('Realizada');
    let resolve: ((value: DoseHistory) => void) | undefined;
    getDoseHistory.mockReturnValue(new Promise<DoseHistory>((done) => { resolve = done; }));
    changePeriod();
    fireEvent.submit(screen.getByRole('form'));
    expect(screen.queryByText('Realizada')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Desde/)).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Consultando tus tomas…');
    await act(async () => { resolve?.(historyPage(PERIOD)); });
    expect(screen.getByRole('heading', { name: /^Del / })).toHaveFocus();
  });

  it('shows an error instead of an empty result and retries the same query with focus recovery', async () => {
    const user = userEvent.setup();
    getDoseHistory.mockRejectedValueOnce(new Error('Synthetic failure'));
    renderHistory();
    await screen.findByText('No pudimos consultar tu historial');
    await waitFor(() => expect(screen.getByText('No pudimos consultar tu historial').closest('[tabindex]')).toHaveFocus());
    expect(screen.queryByText('No hay tomas programadas en este período')).not.toBeInTheDocument();
    const query = getDoseHistory.mock.calls[0]?.[0];
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByText('Realizada');
    expect(getDoseHistory).toHaveBeenLastCalledWith(query);
    expect(screen.getByRole('heading', { name: /^Del / })).toHaveFocus();
  });

  it('associates server query validation with its date and focuses it again after a repeated failure', async () => {
    const user = userEvent.setup();
    getDoseHistory.mockRejectedValue(apiError([{ loc: ['query', 'end_date'], msg: 'Fecha sintética rechazada.', type: 'value_error' }]));
    renderHistory();
    await screen.findByText('No pudimos consultar tu historial');
    await waitFor(() => expect(screen.getByLabelText(/^Hasta/)).toHaveFocus());
    expect(screen.getByLabelText(/^Hasta/)).toHaveAccessibleDescription('Fecha sintética rechazada.');
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Consultar' }));
    await waitFor(() => expect(screen.getByLabelText(/^Hasta/)).toHaveFocus());
  });

  it.each([
    { generation_limited_by_consent: true },
    { available_until: '2026-01-01' },
  ])('does not claim a true empty period when generation is limited: %j', async (limitation) => {
    getDoseHistory.mockResolvedValue(historyPage(PERIOD, { doses: [], ...limitation }));
    renderHistory();
    expect(await screen.findByText('No hay tomas guardadas para mostrar')).toBeInTheDocument();
    expect(screen.queryByText('No hay tomas programadas en este período')).not.toBeInTheDocument();
    if ('generation_limited_by_consent' in limitation) expect(screen.getByRole('link', { name: 'Revisar mi consentimiento' })).toHaveAttribute('href', '/privacidad');
    else expect(screen.getByText('Parte del período todavía no está disponible')).toBeInTheDocument();
  });

  it.each([
    { generation_limited_by_consent: true },
    { available_until: '2026-01-01' },
  ])('keeps saved doses readable when generation is limited: %j', async (limitation) => {
    getDoseHistory.mockResolvedValue(historyPage(PERIOD, limitation));
    const { container } = renderHistory();
    expect(await screen.findByText('Realizada')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Medicamento sintético Alfa' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 toma en esta página');
    expect(screen.queryByText('No hay tomas guardadas para mostrar')).not.toBeInTheDocument();
    if ('generation_limited_by_consent' in limitation) {
      expect(screen.getByText('Se muestran las tomas guardadas')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Revisar mi consentimiento' })).toHaveAttribute('href', '/privacidad');
    } else {
      expect(screen.getByText('Parte del período todavía no está disponible')).toBeInTheDocument();
    }
    expect((await axe(container)).violations).toEqual([]);
  });

  it('retries the confirmed period while preserving a different draft for the next consultation', async () => {
    const user = userEvent.setup();
    getDoseHistory.mockRejectedValueOnce(new Error('Synthetic failure'));
    renderHistory();
    await screen.findByText('No pudimos consultar tu historial');
    const confirmed = getDoseHistory.mock.calls[0]?.[0];
    changePeriod('2026-10-01', '2026-10-05');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByText('Realizada');
    expect(getDoseHistory).toHaveBeenLastCalledWith(confirmed);
    expect(screen.getByLabelText(/^Desde/)).toHaveValue('2026-10-01');
    expect(screen.getByLabelText(/^Hasta/)).toHaveValue('2026-10-05');
    await user.click(screen.getByRole('button', { name: 'Consultar' }));
    await screen.findByText('Realizada');
    expect(getDoseHistory).toHaveBeenLastCalledWith({ start_date: '2026-10-01', end_date: '2026-10-05', limit: 50, offset: 0 });
  });

  it('shows a successful empty period and has no axe violations with the real form', async () => {
    getDoseHistory.mockResolvedValue(historyPage(PERIOD, { doses: [] }));
    const { container } = renderHistory();
    await screen.findByText('No hay tomas programadas en este período');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('has no axe violations with states, a long free-text reason and pagination', async () => {
    const base = historyPage(PERIOD).doses[0];
    getDoseHistory.mockResolvedValue(historyPage(PERIOD, { has_more: true, doses: [base, { ...base, id: 2, status: 'skipped', skip_reason: 'other', skip_reason_label: 'Otro', skip_note: 'Texto sintético '.repeat(30) }] }));
    const { container } = renderHistory();
    await screen.findByText('Realizada');
    expect((await axe(container)).violations).toEqual([]);
  });
});
