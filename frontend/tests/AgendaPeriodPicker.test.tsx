import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { StrictMode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { AuthContext } from '../src/context/AuthContext';
import { AgendaPeriodPicker } from '../src/features/agenda/AgendaPeriodPicker';
import { dateInSelectedWeek, formatFullDate, getMonthWeeks, shiftMonth } from '../src/features/agenda/agendaCalendar';
import type { AgendaView } from '../src/features/agenda/useAgendaView';

function Picker({ initialDate = '2026-10-15', view = 'week' }: { initialDate?: string; view?: AgendaView }) {
  const [date, setDate] = useState(initialDate);
  return <><AgendaPeriodPicker selectedDate={date} today="2026-10-15" view={view} onSelect={setDate} /><output aria-label="Fecha elegida">{date}</output></>;
}

async function openPicker() {
  const user = userEvent.setup();
  const trigger = screen.getByRole('button', { name: /^Cambiar/ });
  await user.click(trigger);
  return { user, trigger, dialog: screen.getByRole('dialog') };
}

describe('Unified agenda period picker', () => {
  it('selects entire Monday to Sunday weeks and preserves the selected weekday', async () => {
    render(<Picker />);
    const { user, trigger, dialog } = await openPicker();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const rows = within(dialog).getAllByRole('button', { name: /^Elegir semana:/ });
    expect(rows).toHaveLength(5);
    expect(rows[2]).toHaveFocus();
    expect(rows[2]).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).queryByRole('grid')).not.toBeInTheDocument();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(screen.getByLabelText('Fecha elegida')).toHaveTextContent('2026-10-22');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(document.body.style.overflow).not.toBe('hidden');
  });

  it('uses a day grid with roving focus in Day and selects a day across months', async () => {
    render(<Picker initialDate="2028-02-29" view="day" />);
    const { user, trigger, dialog } = await openPicker();
    expect(within(dialog).getByRole('grid')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: formatFullDate('2028-02-29') })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(within(dialog).getByRole('button', { name: formatFullDate('2028-03-01') })).toHaveFocus();
    expect(dialog.querySelectorAll('td button[tabindex="0"]')).toHaveLength(1);
    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('Fecha elegida')).toHaveTextContent('2028-03-01');
    expect(trigger).toHaveFocus();
  });

  it('browses month and year without changing the active agenda until a selection is made', async () => {
    const { container } = render(<Picker />);
    const { user, trigger, dialog } = await openPicker();
    await user.selectOptions(within(dialog).getByLabelText('Año'), '2027');
    await user.selectOptions(within(dialog).getByLabelText('Mes'), '0');
    expect(screen.getByLabelText('Fecha elegida')).toHaveTextContent('2026-10-15');
    expect((await axe(container)).violations).toEqual([]);
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Fecha elegida')).toHaveTextContent('2026-10-15');
    await user.click(trigger);
    expect(within(screen.getByRole('dialog')).getByLabelText('Año')).toHaveValue('2026');
    expect(within(screen.getByRole('dialog')).getByLabelText('Mes')).toHaveValue('9');
  });

  const ACCOUNT = { id: 'cuenta', email: 'persona@example.invalid', full_name: 'Persona', is_active: true, created_at: '2025-03-01T00:00:00Z', timezone: 'UTC' };
  function renderWithAccount(initialDate?: string) {
    return render(
      <AuthContext.Provider value={{ status: 'authenticated', user: ACCOUNT, login: vi.fn(), logout: vi.fn(), deleteAccount: vi.fn(), getValidAccessToken: vi.fn() }}>
        <Picker initialDate={initialDate} />
      </AuthContext.Provider>,
    );
  }

  it('offers a short list of years: from the account start to next year (A11Y-12)', async () => {
    renderWithAccount();
    const { dialog } = await openPicker();
    const years = within(within(dialog).getByLabelText('Año')).getAllByRole('option').map((option) => option.textContent);
    expect(years).toEqual(['2025', '2026', '2027']);
  });

  it('keeps the year on screen in the list when it is out of that range', async () => {
    renderWithAccount('2020-05-15');
    const { dialog } = await openPicker();
    const years = within(within(dialog).getByLabelText('Año')).getAllByRole('option').map((option) => option.textContent);
    expect(years).toEqual(['2020', '2021', '2022', '2023', '2024', '2025', '2026', '2027']);
    expect(within(dialog).getByLabelText('Año')).toHaveValue('2020');
  });

  it('selects weeks across years and returns focus after clicking a row', async () => {
    render(<Picker initialDate="2026-12-31" />);
    const { user, trigger, dialog } = await openPicker();
    await user.click(within(dialog).getByRole('button', { name: 'Mes siguiente' }));
    await user.click(within(dialog).getAllByRole('button', { name: /^Elegir semana:/ })[1]);
    expect(screen.getByLabelText('Fecha elegida')).toHaveTextContent('2027-01-07');
    expect(trigger).toHaveFocus();
  });

  it.each(['1900-01-01', '2100-12-31'])('keeps day keyboard navigation inside the supported interval (%s)', async (date) => {
    render(<Picker initialDate={date} view="day" />);
    const { user, dialog } = await openPicker();
    await user.keyboard(date === '1900-01-01' ? '{ArrowLeft}{PageUp}' : '{ArrowRight}{PageDown}');
    expect(within(dialog).getByRole('button', { name: formatFullDate(date) })).toHaveFocus();
    expect(within(dialog).getByRole('button', { name: date === '1900-01-01' ? 'Mes anterior' : 'Mes siguiente' })).toBeDisabled();
  });

  it('does not select anything when Cancel or Close is used', async () => {
    render(<Picker view="day" />);
    const { user, trigger, dialog } = await openPicker();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar calendario' }));
    expect(screen.getByLabelText('Fecha elegida')).toHaveTextContent('2026-10-15');
    expect(trigger).toHaveFocus();
  });

  it('wraps Tab and Shift+Tab inside the dialog', async () => {
    render(<Picker view="day" />);
    const { user, dialog } = await openPicker();
    const cancel = within(dialog).getByRole('button', { name: 'Cancelar' });
    const close = within(dialog).getByRole('button', { name: 'Cerrar calendario' });
    cancel.focus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(cancel).toHaveFocus();
  });

  it('restores scrolling when unmounted with the dialog open', async () => {
    const original = document.body.style.overflow;
    const { unmount } = render(<Picker />);
    await openPicker();
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe(original);
  });

  it('keeps Home and End inside the displayed month and browses months from a boundary row', async () => {
    render(<Picker />);
    const { user, dialog } = await openPicker();
    await user.keyboard('{Home}');
    expect(within(dialog).getByLabelText('Mes')).toHaveValue('9');
    expect(within(dialog).getAllByRole('button', { name: /^Elegir semana:/ })[0]).toHaveFocus();
    await user.keyboard('{PageDown}{End}');
    expect(within(dialog).getByLabelText('Mes')).toHaveValue('10');
    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('Fecha elegida')).toHaveTextContent('2026-12-03');
  });

  it('focuses the selected week and restores scrolling in StrictMode', async () => {
    render(<StrictMode><Picker /></StrictMode>);
    const { user, dialog } = await openPicker();
    expect(within(dialog).getByRole('button', { pressed: true })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(document.body.style.overflow).not.toBe('hidden');
  });
});

describe('Calendar period boundaries', () => {
  it('preserves weekdays and clamps the last partial week to supported dates', () => {
    expect(dateInSelectedWeek('2027-01-04', '2026-12-31')).toBe('2027-01-07');
    expect(dateInSelectedWeek('2100-12-27', '2026-10-18')).toBe('2100-12-31');
    expect(getMonthWeeks('2028-02-29').at(-1)).toEqual(['2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02', '2028-03-03', '2028-03-04', '2028-03-05']);
    expect(shiftMonth('2028-01-31', 1)).toBe('2028-02-29');
    expect(shiftMonth('2028-02-29', 12)).toBe('2029-02-28');
  });
});
