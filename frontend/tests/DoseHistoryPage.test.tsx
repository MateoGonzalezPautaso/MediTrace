import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthContext } from '../src/context/AuthContext';
import { formatFullDate } from '../src/features/agenda/agendaCalendar';
import { DoseHistoryPage } from '../src/features/doses/DoseHistoryPage';
import { initialHistoryPeriod, isHistoryPeriod } from '../src/features/doses/historyDates';
import type { Dose, DoseHistory, DoseHistoryQuery } from '../src/types/dose';
import { historyPage } from './fixtures/doseHistory';

const { getDoseHistory } = vi.hoisted(() => ({ getDoseHistory: vi.fn() }));
vi.mock('../src/services/doseService', () => ({ getDoseHistory }));
const ZONE = 'America/Argentina/Buenos_Aires';
const PERIOD = { start_date: '2026-10-15', end_date: '2026-10-21' };
const SUMMARY = { total: 242, counts: { taken: 180, skipped: 20, postponed: 2, not_registered: 40 } };

function renderHistory(path = '/historial') {
  return render(<MemoryRouter initialEntries={[path]}><AuthContext.Provider value={{
    status: 'authenticated', user: { id: 'synthetic', email: 'synthetic@example.invalid', full_name: 'Persona sintética', is_active: true, timezone: ZONE, created_at: '2026-10-01T00:00:00Z' },
    login: vi.fn(), logout: vi.fn(), deleteAccount: vi.fn(), getValidAccessToken: vi.fn(),
  }}><DoseHistoryPage /></AuthContext.Provider></MemoryRouter>);
}

async function openCalendar(user = userEvent.setup()) {
  await user.click(screen.getByRole('button', { name: /15 de octubre de 2026 — 21 de octubre de 2026/ }));
  return { user, dialog: screen.getByRole('dialog', { name: 'Elegir período' }) };
}

function day(dialog: HTMLElement, value: string) {
  return within(dialog).getByRole('button', { name: new RegExp(`^${formatFullDate(value)}`) });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-22T15:00:00Z'));
  getDoseHistory.mockReset().mockImplementation((query: DoseHistoryQuery) => Promise.resolve(historyPage(query)));
});
afterEach(() => vi.useRealTimers());

describe('Unified history and follow-up', () => {
  it('starts with seven closed days in the account zone across midnight and year boundaries', async () => {
    expect(initialHistoryPeriod(ZONE, new Date('2026-01-01T01:00:00Z'))).toEqual({ start_date: '2025-12-24', end_date: '2025-12-30' });
    expect(initialHistoryPeriod('Asia/Tokyo', new Date('2026-10-21T23:00:00Z'))).toEqual({ start_date: '2026-10-15', end_date: '2026-10-21' });
    renderHistory();
    await screen.findByText('Realizada');
    expect(getDoseHistory).toHaveBeenCalledWith({ ...PERIOD, limit: 10, offset: 0 });
    expect(screen.getByRole('heading', { name: 'Historial y seguimiento' })).toBeInTheDocument();
  });

  it('shows all four states, registration times, omission reasons and reminders under the scheduled day', async () => {
    const base = historyPage(PERIOD).doses[0];
    const dose = (id: number, changes: Partial<Dose>): Dose => ({ ...base, id, scheduled_at: '2026-10-21T02:00:00Z', ...changes });
    getDoseHistory.mockResolvedValue(historyPage(PERIOD, { summary: SUMMARY, doses: [
      dose(1, { status: 'taken', registered_at: '2026-10-22T01:05:00Z' }),
      dose(2, { status: 'not_registered', registered_at: null }),
      dose(3, { status: 'postponed', remind_at: '2026-10-22T04:00:00Z' }),
      dose(4, { status: 'skipped', skip_reason: 'not_available', skip_reason_label: 'No la tenía' }),
      dose(5, { status: 'skipped', skip_reason: 'other', skip_reason_label: 'Otro', skip_note: 'Motivo sintético de prueba.' }),
      dose(6, { status: 'skipped' }),
    ] }));
    renderHistory();
    await screen.findByText('Realizada');
    expect(screen.getByText('No registrada')).toBeInTheDocument();
    expect(screen.getByText('Pospuesta')).toBeInTheDocument();
    expect(screen.getAllByText('Omitida')).toHaveLength(3);
    expect(screen.getByText('Motivo: No la tenía.')).toBeInTheDocument();
    expect(screen.getByText('Motivo: Otro.')).toBeInTheDocument();
    expect(screen.getByText('Motivo sintético de prueba.')).toBeInTheDocument();
    expect(screen.getByText('Sin motivo registrado.')).toBeInTheDocument();
    expect(screen.getByText('Todavía no registraste qué ocurrió.')).toBeInTheDocument();
    const group = screen.getByRole('region', { name: 'martes, 20 de octubre de 2026' });
    expect(within(group).getAllByRole('article')).toHaveLength(6);
    expect(group).toHaveTextContent('21/10/2026, 22:05');
    expect(group).toHaveTextContent('22/10/2026, 01:00');
    expect(group).toHaveTextContent('Cantidad: 1');
    expect(screen.queryByRole('button', { name: /Realizada|Omitida|Posponer/ })).not.toBeInTheDocument();
    expect(screen.getByText(/ni constituyen una evaluación clínica/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Resumen del período' })).toHaveTextContent('242 tomas guardadas');
  });

  it('keeps draft clicks separate, appends doses into one point and starts over after confirmation', async () => {
    getDoseHistory.mockImplementation((query: DoseHistoryQuery) => Promise.resolve(historyPage(query, { summary: SUMMARY, offset: query.offset, has_more: query.offset === 0 })));
    renderHistory();
    await screen.findByText('Realizada');
    const { user, dialog } = await openCalendar();
    const calls = getDoseHistory.mock.calls.length;
    await user.click(day(dialog, '2026-10-20'));
    expect(within(dialog).getByRole('button', { name: 'Aplicar período' })).toBeDisabled();
    await user.click(day(dialog, '2026-10-19'));
    expect(getDoseHistory).toHaveBeenCalledTimes(calls);
    await user.click(within(dialog).getByRole('button', { name: 'Aplicar período' }));
    await screen.findByText('Realizada');
    const confirmed = { start_date: '2026-10-19', end_date: '2026-10-20' };
    expect(getDoseHistory).toHaveBeenLastCalledWith({ ...confirmed, limit: 10, offset: 0 });
    await user.click(screen.getByRole('button', { name: 'Cargar más' }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));
    expect(getDoseHistory).toHaveBeenLastCalledWith({ ...confirmed, limit: 10, offset: 10 });
    expect(screen.getByRole('heading', { name: /08:00 2 tomas programadas/ })).toBeInTheDocument();
    await waitFor(() => expect(document.getElementById('history-dose-11')).toHaveFocus());
    expect(screen.getByRole('region', { name: 'Resumen del período' })).toHaveTextContent('242 tomas guardadas');
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Últimos 30 días' }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));
    expect(getDoseHistory).toHaveBeenLastCalledWith({ start_date: '2026-09-22', end_date: '2026-10-21', limit: 10, offset: 0 });
  });

  it('keeps loaded cards and summary visible while more doses are loading', async () => {
    const user = userEvent.setup();
    getDoseHistory.mockResolvedValueOnce(historyPage(PERIOD, { summary: SUMMARY, has_more: true }));
    renderHistory();
    await screen.findByText('Realizada');
    let resolve: ((value: DoseHistory) => void) | undefined;
    getDoseHistory.mockReturnValue(new Promise<DoseHistory>(done => { resolve = done; }));
    await user.click(screen.getByRole('button', { name: 'Cargar más' }));
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByRole('region', { name: 'Resumen del período' })).toHaveTextContent('242 tomas guardadas');
    expect(screen.getByRole('button', { name: 'Cargando más…' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando más tomas…');
    await act(async () => resolve?.(historyPage(PERIOD, { summary: SUMMARY, offset: 10 })));
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(document.getElementById('history-dose-11')).toHaveFocus();
  });

  it('preserves the timeline on a load-more error and retries the same offset', async () => {
    const user = userEvent.setup();
    getDoseHistory.mockResolvedValueOnce(historyPage(PERIOD, { has_more: true }))
      .mockRejectedValueOnce(new Error('Synthetic load-more failure'))
      .mockResolvedValueOnce(historyPage(PERIOD, { offset: 10 }));
    renderHistory();
    await screen.findByText('Realizada');
    await user.click(screen.getByRole('button', { name: 'Cargar más' }));
    await screen.findByText('No pudimos cargar más tomas');
    expect(screen.getAllByRole('article')).toHaveLength(1);
    await waitFor(() => expect(screen.getByText('No pudimos cargar más tomas').closest('[tabindex]')).toHaveFocus());
    expect(screen.queryByText('No pudimos consultar tu historial')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar carga' }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));
    expect(getDoseHistory).toHaveBeenLastCalledWith({ ...PERIOD, limit: 10, offset: 10 });
    await waitFor(() => expect(document.getElementById('history-dose-11')).toHaveFocus());
  });

  it('cancels the draft, restores focus and disables today, future months and years', async () => {
    renderHistory();
    await screen.findByText('Realizada');
    const { user, dialog } = await openCalendar();
    await user.click(day(dialog, '2026-10-18'));
    expect(day(dialog, '2026-10-22')).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Mes siguiente' })).toBeDisabled();
    expect(within(dialog).queryByRole('option', { name: '2027' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('button', { name: /15 de octubre de 2026 — 21 de octubre de 2026/ })).toHaveFocus();
    expect(getDoseHistory).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Realizada')).toBeInTheDocument();
  });

  it.each(['2026-10-22', '2026-10-23', '2026-02-30', '1899-12-31'])('rejects invalid or non-past URL dates without querying: %s', async (date) => {
    renderHistory(`/historial?start_date=${date}&end_date=${date}`);
    expect(getDoseHistory).not.toHaveBeenCalled();
    expect(screen.getByText('El período del enlace no es válido')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Últimos 7 días' }));
    await screen.findByText('Realizada');
    expect(getDoseHistory).toHaveBeenCalledExactlyOnceWith({ ...PERIOD, limit: 10, offset: 0 });
  });

  it('reads a valid closed-day URL and rejects reversed or missing endpoints', async () => {
    expect(isHistoryPeriod({ start_date: '2026-10-20', end_date: '2026-10-01' }, PERIOD.end_date)).toBe(false);
    expect(isHistoryPeriod({ start_date: '', end_date: PERIOD.end_date }, PERIOD.end_date)).toBe(false);
    renderHistory('/historial?start_date=2026-10-01&end_date=2026-10-05');
    await screen.findByText('Realizada');
    expect(getDoseHistory).toHaveBeenLastCalledWith({ start_date: '2026-10-01', end_date: '2026-10-05', limit: 10, offset: 0 });
  });

  it('hides previous counts and rows together while another period loads', async () => {
    renderHistory();
    await screen.findByText('Realizada');
    let resolve: ((value: DoseHistory) => void) | undefined;
    getDoseHistory.mockReturnValue(new Promise<DoseHistory>((done) => { resolve = done; }));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Últimos 30 días' }));
    expect(screen.queryByText('Realizada')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Resumen del período' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Consultando tus tomas…');
    await act(async () => { resolve?.(historyPage(PERIOD)); });
    expect(screen.getByRole('heading', { name: 'Detalle de las tomas' })).toHaveFocus();
  });

  it('shows an error without fake zero counts and retries the confirmed period with focus recovery', async () => {
    getDoseHistory.mockRejectedValueOnce(new Error('Synthetic failure'));
    renderHistory();
    await screen.findByText('No pudimos consultar tu historial');
    await waitFor(() => expect(screen.getByText('No pudimos consultar tu historial').closest('[tabindex]')).toHaveFocus());
    expect(screen.queryByText('No hay tomas programadas en este período')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Resumen del período' })).not.toBeInTheDocument();
    const confirmed = getDoseHistory.mock.calls[0]?.[0];
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByText('Realizada');
    expect(getDoseHistory).toHaveBeenLastCalledWith(confirmed);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Detalle de las tomas' })).toHaveFocus());
  });

  it('shows a server date rejection and allows correcting the shared period', async () => {
    const error = new axios.AxiosError('Synthetic rejection');
    error.response = { data: { detail: [{ loc: ['query', 'end_date'], msg: 'Elegí días cerrados.', type: 'value_error' }] }, status: 422, statusText: '', headers: {}, config: { headers: new axios.AxiosHeaders() } };
    getDoseHistory.mockRejectedValueOnce(error);
    renderHistory();
    await screen.findByText('No pudimos consultar tu historial');
    expect(screen.getByText(/Revisá el período desde el calendario/)).toBeInTheDocument();
    const rangeTrigger = screen.getByRole('button', { name: /15 de octubre de 2026 — 21 de octubre de 2026/ });
    expect(rangeTrigger).toHaveAttribute('aria-invalid', 'true');
    expect(rangeTrigger).toHaveAccessibleDescription(/Elegí días cerrados/i);
    await waitFor(() => expect(rangeTrigger).toHaveFocus());
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Últimos 7 días' }));
    await screen.findByText('Realizada');
  });

  it.each([true, false])('keeps consent-limited saved records readable, including an empty page: %s', async (empty) => {
    getDoseHistory.mockResolvedValue(historyPage(PERIOD, { generation_limited_by_consent: true, ...(empty ? { doses: [], summary: { total: 0, counts: { taken: 0, skipped: 0, postponed: 0, not_registered: 0 } } } : {}) }));
    const { container } = renderHistory();
    await screen.findByText('Se muestran las tomas guardadas');
    expect(screen.getByRole('link', { name: 'Revisar mi consentimiento' })).toHaveAttribute('href', '/privacidad');
    if (empty) {
      expect(screen.getByText('No hay tomas guardadas para mostrar')).toBeInTheDocument();
      expect(screen.queryByText('No hay tomas programadas en este período')).not.toBeInTheDocument();
    } else expect(screen.getByText('Realizada')).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('shows an empty period with four zero counts and no axe violations', async () => {
    getDoseHistory.mockResolvedValue(historyPage(PERIOD, { doses: [], summary: { total: 0, counts: { taken: 0, skipped: 0, postponed: 0, not_registered: 0 } } }));
    const { container } = renderHistory();
    await screen.findByText('No hay tomas programadas en este período');
    const summary = screen.getByRole('region', { name: 'Resumen del período' });
    expect(within(summary).getAllByRole('definition').map((item) => item.textContent)).toEqual(['0', '0', '0', '0']);
    expect((await axe(container)).violations).toEqual([]);
  });

  it('has no axe violations with a long reason, load-more control and the range calendar open', async () => {
    const base = historyPage(PERIOD).doses[0];
    getDoseHistory.mockResolvedValue(historyPage(PERIOD, { summary: SUMMARY, has_more: true, doses: [base, { ...base, id: 2, status: 'skipped', skip_reason: 'other', skip_reason_label: 'Otro', skip_note: 'Texto sintético '.repeat(30) }] }));
    const { container } = renderHistory();
    await screen.findByText('Realizada');
    expect((await axe(container)).violations).toEqual([]);
    await openCalendar();
    expect((await axe(container)).violations).toEqual([]);
  });
});
