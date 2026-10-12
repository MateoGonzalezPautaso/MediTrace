import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AgendaPage } from '../src/features/agenda/AgendaPage';
import { AgendaShell } from '../src/features/agenda/AgendaShell';
import { AGENDA_VIEW_STORAGE_KEY } from '../src/features/agenda/useAgendaView';

function renderAgenda() {
  return render(<MemoryRouter><AgendaShell isLoggingOut={false} onLogout={vi.fn()}><AgendaPage /></AgendaShell></MemoryRouter>);
}

beforeEach(() => {
  localStorage.removeItem(AGENDA_VIEW_STORAGE_KEY);
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.removeItem(AGENDA_VIEW_STORAGE_KEY);
});

describe('Daily agenda in progress', () => {
  it('explains unavailable data and prevents unimplemented writes', () => {
    renderAgenda();
    expect(screen.getByRole('heading', { name: 'Trabajo en progreso' })).toBeInTheDocument();
    expect(screen.getByText(/Esto no significa que no tengas tratamientos/)).toBeInTheDocument();
    expect(screen.getAllByText('No disponible')).toHaveLength(4);
    for (const name of ['Registrar realizada', 'Posponer', 'Omitida', 'Registrar toma según necesidad', 'Gestionar reposición']) {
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
    expect(screen.getAllByText('Tomas no disponibles')).toHaveLength(7);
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
