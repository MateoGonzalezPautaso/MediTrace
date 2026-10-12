import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { AgendaPage } from '../src/features/agenda/AgendaPage';
import { AgendaShell } from '../src/features/agenda/AgendaShell';

function renderAgenda() {
  return render(<MemoryRouter><AgendaShell isLoggingOut={false} onLogout={vi.fn()}><AgendaPage /></AgendaShell></MemoryRouter>);
}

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
