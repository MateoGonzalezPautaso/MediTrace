import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AgendaWeek } from '../src/features/agenda/AgendaWeek';
import { formatFullDate, getWeekDates } from '../src/features/agenda/agendaCalendar';
import type { DayDoses, Dose } from '../src/types/dose';

const { getDayDoses } = vi.hoisted(() => ({ getDayDoses: vi.fn() }));
vi.mock('../src/services/doseService', () => ({ getDayDoses }));

const SELECTED_DATE = '2026-10-14';
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

function day(date: string, doses: Dose[] = []): DayDoses {
  return { date, today: SELECTED_DATE, timezone, available_until: '2027-01-01', doses };
}

function dose(id: number, localTime: string, name: string, overrides: Partial<Dose> = {}): Dose {
  return {
    id, treatment_id: 1, scheduled_at: `2026-10-13T${localTime}:00Z`, local_time: localTime,
    status: 'not_registered', status_label: 'No registrada', registered_at: null, skip_reason: null, skip_reason_label: null, skip_note: null, remind_at: null, quantity: '0.500',
    medication: { id: 1, name, presentation: 'Presentación de prueba', stock_quantity: null, stock_updated_at: null, low_stock_threshold: null, created_at: '2026-10-01T00:00:00Z' },
    ...overrides,
  };
}

const reloadSelectedDay = vi.fn();
const onOpenDay = vi.fn();
const onSelectDay = vi.fn();

function week(selectedDate = SELECTED_DATE, selectedDay = day(selectedDate)) {
  return <MemoryRouter><AgendaWeek dates={getWeekDates(selectedDate)} selectedDate={selectedDate}
    today={SELECTED_DATE} selectedDay={{ day: selectedDay, isLoading: false, loadError: null, reload: reloadSelectedDay }}
    onSelectDay={onSelectDay} onOpenDay={onOpenDay} /><div id="agenda-day-summary" /></MemoryRouter>;
}

/** The other days of the week load on their own: let those requests end inside act(). */
async function settle() {
  await act(async () => { await Promise.resolve(); });
}

function region(date: string) {
  return screen.getByRole('region', { name: formatFullDate(date) });
}

beforeEach(() => {
  getDayDoses.mockReset().mockImplementation((date: string) => Promise.resolve(day(date)));
  reloadSelectedDay.mockReset();
  onOpenDay.mockReset();
  onSelectDay.mockReset();
});

describe('Weekly dose overview', () => {
  it('selects dates by keyboard independently from opening the complete day', async () => {
    const user = userEvent.setup();
    const { rerender } = render(week());
    const tuesday = within(region('2026-10-13'));
    const select = tuesday.getByRole('button', { name: /^Seleccionar día:/ });
    expect(select).toHaveAttribute('aria-pressed', 'false');
    expect(select).toHaveAttribute('aria-controls', 'agenda-day-summary');
    select.focus();
    await user.keyboard('{Enter}');
    expect(onSelectDay).toHaveBeenCalledWith('2026-10-13');
    expect(onOpenDay).not.toHaveBeenCalled();
    expect(select).toHaveFocus();
    rerender(week('2026-10-13'));
    expect(select).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard(' ');
    expect(onSelectDay).toHaveBeenCalledTimes(2);
    await user.click(tuesday.getByRole('button', { name: /^Ver día:/ }));
    expect(onOpenDay).toHaveBeenCalledWith('2026-10-13');
    expect(onSelectDay).toHaveBeenCalledTimes(2);
  });

  it('loads each other day once and reuses the selected day data', async () => {
    render(week(SELECTED_DATE, day(SELECTED_DATE, [dose(8, '09:00', 'Medicamento seleccionado')])));
    expect(within(region(SELECTED_DATE)).getByText('Medicamento seleccionado')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText('Sin tomas programadas.')).toHaveLength(6));
    expect(getDayDoses.mock.calls.map(([date]) => date)).toEqual(getWeekDates(SELECTED_DATE).filter(date => date !== SELECTED_DATE));
    expect(screen.queryByText('Abrí el día para ver sus tomas.')).not.toBeInTheDocument();
  });

  it('previews the first two doses in order and explains that the day has more doses', async () => {
    getDayDoses.mockImplementation((date: string) => Promise.resolve(day(date, date === '2026-10-13' ? [
      dose(1, '08:00', 'Medicamento de prueba A', { status: 'taken', status_label: 'Realizada' }),
      dose(2, '10:00', 'Medicamento de prueba B', { treatment_id: 2 }),
      dose(3, '12:00', 'Medicamento de prueba A', { status: 'skipped', status_label: 'Omitida' }),
      dose(4, '20:00', 'Medicamento de prueba C', { treatment_id: 2, status: 'postponed', status_label: 'Pospuesta' }),
    ] : [])));
    const user = userEvent.setup();
    const { container } = render(week());
    const tuesday = within(region('2026-10-13'));
    expect(await tuesday.findByText('4 tomas')).toBeInTheDocument();
    expect(tuesday.getByText('08:00')).toHaveAttribute('datetime', '2026-10-13T08:00:00Z');
    expect(tuesday.getByText('10:00')).toBeInTheDocument();
    expect(tuesday.getAllByRole('listitem')).toHaveLength(2);
    expect(tuesday.getByText('Y 2 tomas más')).toBeVisible();
    expect(tuesday.queryByText('12:00')).not.toBeInTheDocument();
    expect(tuesday.queryByText('Medicamento de prueba C')).not.toBeInTheDocument();
    expect(tuesday.queryByText('Presentación de prueba')).not.toBeInTheDocument();
    expect(tuesday.queryByText(/Cantidad:/)).not.toBeInTheDocument();
    expect(tuesday.queryByText('Realizada')).not.toBeInTheDocument();
    expect(container.querySelector('details')).toBeNull();
    expect(tuesday.queryByRole('button', { name: /Registrar realizada/ })).not.toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
    await user.click(tuesday.getByRole('button', { name: /^Ver día:/ }));
    expect(onOpenDay).toHaveBeenCalledWith('2026-10-13');
  });

  it.each([1, 2, 3, 10, 30])('shows at most two previews and the exact remaining count for %i doses', async (count) => {
    const doses = Array.from({ length: count }, (_, index) => dose(index + 1, '08:00', `Toma sintética ${index + 1}`));
    render(week(SELECTED_DATE, day(SELECTED_DATE, doses)));
    await settle();
    const selected = within(region(SELECTED_DATE));
    expect(selected.getByText(`${count} ${count === 1 ? 'toma' : 'tomas'}`)).toBeVisible();
    expect(selected.getAllByRole('listitem')).toHaveLength(Math.min(count, 2));
    if (count > 2) {
      const remaining = count - 2;
      expect(selected.getByText(`Y ${remaining} ${remaining === 1 ? 'toma más' : 'tomas más'}`)).toBeVisible();
      expect(selected.queryByText('Toma sintética 3')).not.toBeInTheDocument();
    } else {
      expect(selected.queryByText(/^Y \d+ toma/)).not.toBeInTheDocument();
    }
  });

  it('keeps successful days visible when another day fails, retries only that day and preserves focus', async () => {
    let attempts = 0;
    getDayDoses.mockImplementation((date: string) => {
      if (date === '2026-10-15' && attempts++ === 0) return Promise.reject(new Error('Network Error'));
      return Promise.resolve(day(date, [dose(1, '08:00', `Toma del ${date}`)]));
    });
    const user = userEvent.setup();
    render(week());
    const thursday = within(region('2026-10-15'));
    expect(await thursday.findByText('No pudimos cargar las tomas.')).toBeInTheDocument();
    expect(await within(region('2026-10-12')).findByText('Toma del 2026-10-12')).toBeVisible();
    const count = getDayDoses.mock.calls.length;
    await user.click(thursday.getByRole('button', { name: /^Reintentar las tomas/ }));
    expect(onSelectDay).not.toHaveBeenCalled();
    expect(onOpenDay).not.toHaveBeenCalled();
    expect(await thursday.findByText('Toma del 2026-10-15')).toBeVisible();
    expect(thursday.getByRole('heading')).toHaveFocus();
    expect(getDayDoses).toHaveBeenCalledTimes(count + 1);
    expect(getDayDoses).toHaveBeenLastCalledWith('2026-10-15');
  });

  it('distinguishes loading, an empty day and dates outside the generation window', async () => {
    getDayDoses.mockImplementation((date: string) => date === '2026-10-16'
      ? new Promise<DayDoses>(() => undefined)
      : Promise.resolve({ ...day(date), available_until: '2026-10-17' }));
    render(week());
    expect(within(region('2026-10-16')).getByRole('status')).toHaveTextContent('Cargando tomas…');
    expect(await within(region('2026-10-17')).findByText('Sin tomas programadas.')).toBeInTheDocument();
    const sunday = within(region('2026-10-18'));
    expect(await sunday.findByText('Tomas aún no generadas')).toBeInTheDocument();
    expect(sunday.getByText(/Disponibles hasta el sábado, 17 de octubre de 2026/)).toBeInTheDocument();
    expect(sunday.queryByText('Sin tomas programadas.')).not.toBeInTheDocument();
  });

  it('discards a late response after navigating to another week', async () => {
    let resolveOld: (value: DayDoses) => void = () => undefined;
    getDayDoses.mockImplementation((date: string) => date === '2026-10-13'
      ? new Promise<DayDoses>(resolve => { resolveOld = resolve; })
      : Promise.resolve(day(date)));
    const { rerender } = render(week());
    expect(within(region('2026-10-13')).getByRole('status')).toBeInTheDocument();
    rerender(week('2026-10-21'));
    await act(async () => { resolveOld(day('2026-10-13', [dose(1, '08:00', 'Toma de la semana anterior')])); });
    expect(screen.queryByText('Toma de la semana anterior')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: formatFullDate('2026-10-13') })).not.toBeInTheDocument();
    expect(region('2026-10-20')).toBeInTheDocument();
  });

  it('does not request unsupported dates and keeps their day controls disabled', async () => {
    render(week('2100-12-31'));
    await waitFor(() => expect(getDayDoses).toHaveBeenCalledTimes(4));
    for (const date of ['2101-01-01', '2101-01-02']) {
      const outside = within(region(date));
      expect(outside.getByText('Fuera del intervalo de fechas')).toBeInTheDocument();
      for (const button of outside.getAllByRole('button')) expect(button).toBeDisabled();
      expect(getDayDoses).not.toHaveBeenCalledWith(date);
    }
  });

  it('explains the account timezone and includes doses of deleted medications in the preview', async () => {
    render(week(SELECTED_DATE, { ...day(SELECTED_DATE, [dose(1, '11:00', 'Medicamento de prueba', {
      medication: { id: 1, name: 'Medicamento de prueba', presentation: 'Presentación de prueba', stock_quantity: null, stock_updated_at: null, low_stock_threshold: null, created_at: '2026-10-01T00:00:00Z', deleted_at: '2026-10-12T00:00:00Z' },
    })]), timezone: 'Pacific/Synthetic' }));
    await settle();
    const selected = within(region(SELECTED_DATE));
    expect(selected.getByText('Horarios de tu cuenta: Pacific/Synthetic.')).toBeInTheDocument();
    expect(selected.getByText('Medicamento de prueba')).toBeInTheDocument();
    expect(selected.getByText('1 toma')).toBeInTheDocument();
  });
});
