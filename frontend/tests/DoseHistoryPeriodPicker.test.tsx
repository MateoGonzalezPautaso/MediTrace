import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { formatFullDate } from '../src/features/agenda/agendaCalendar';
import { DoseHistoryPeriodPicker } from '../src/features/doses/DoseHistoryPeriodPicker';

const PERIOD = { start_date: '2026-09-28', end_date: '2026-10-05' };

async function setup() {
  const confirm = vi.fn();
  render(<StrictMode><DoseHistoryPeriodPicker period={PERIOD} today="2026-10-22" maxDate="2026-10-21" timeZone="America/Argentina/Buenos_Aires" onConfirm={confirm} /></StrictMode>);
  const user = userEvent.setup();
  const trigger = screen.getByRole('button', { name: /28 de septiembre.*5 de octubre/ });
  await user.click(trigger);
  return { user, confirm, trigger, dialog: screen.getByRole('dialog') };
}

function day(dialog: HTMLElement, date: string) {
  return within(dialog).getByRole('button', { name: new RegExp(`^${formatFullDate(date)}`) });
}

describe('History range calendar', () => {
  it('keeps the first endpoint across months, normalizes reversed selection and selects the interval accessibly', async () => {
    const { user, dialog, confirm } = await setup();
    await user.click(day(dialog, '2026-10-10'));
    expect(within(dialog).getByRole('status')).toHaveTextContent('Elegí la fecha de fin');
    await user.click(within(dialog).getByRole('button', { name: 'Mes anterior' }));
    await user.click(day(dialog, '2026-09-25'));
    expect(within(dialog).getByRole('status')).toHaveTextContent('viernes, 25 de septiembre de 2026');
    expect(within(dialog).getByRole('status')).toHaveTextContent('sábado, 10 de octubre de 2026');
    expect(day(dialog, '2026-09-25').closest('td')).toHaveAttribute('aria-selected', 'true');
    expect(day(dialog, '2026-09-26').closest('td')).toHaveAttribute('aria-selected', 'true');
    expect(confirm).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Aplicar período' }));
    expect(confirm).toHaveBeenCalledExactlyOnceWith({ start_date: '2026-09-25', end_date: '2026-10-10' });
  });

  it('accepts one day by selecting it twice and restores focus', async () => {
    const { user, dialog, confirm, trigger } = await setup();
    await user.click(day(dialog, '2026-10-12'));
    expect(within(dialog).getByRole('button', { name: 'Aplicar período' })).toBeDisabled();
    await user.click(day(dialog, '2026-10-12'));
    expect(day(dialog, '2026-10-12')).toHaveAccessibleName(/inicio del período, fin del período/);
    await user.click(within(dialog).getByRole('button', { name: 'Aplicar período' }));
    expect(confirm).toHaveBeenCalledExactlyOnceWith({ start_date: '2026-10-12', end_date: '2026-10-12' });
    expect(trigger).toHaveFocus();
  });

  it('navigates with arrows, Home, End, PageUp and PageDown while clamping to yesterday', async () => {
    const { user, dialog } = await setup();
    expect(day(dialog, PERIOD.end_date)).toHaveFocus();
    await user.keyboard('{Home}');
    expect(day(dialog, '2026-10-05')).toHaveFocus();
    await user.keyboard('{End}');
    expect(day(dialog, '2026-10-11')).toHaveFocus();
    await user.keyboard('{PageDown}');
    expect(day(dialog, '2026-10-21')).toHaveFocus();
    await user.keyboard('{ArrowRight}{ArrowDown}');
    expect(day(dialog, '2026-10-21')).toHaveFocus();
    await user.keyboard('{PageUp}');
    expect(day(dialog, '2026-09-21')).toHaveFocus();
    expect(dialog.querySelectorAll('td button[tabindex="0"]')).toHaveLength(1);
    await user.keyboard('{PageUp}');
    expect(day(dialog, '2026-08-21')).toHaveFocus();
  });

  it('retains an incomplete anchor during year navigation and discards it on native Escape', async () => {
    const { user, dialog, trigger, confirm } = await setup();
    await user.click(day(dialog, '2026-10-01'));
    await user.selectOptions(within(dialog).getByLabelText('Año'), '2025');
    expect(within(dialog).getByRole('status')).toHaveTextContent('jueves, 1 de octubre de 2026');
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(trigger).toHaveFocus();
    expect(confirm).not.toHaveBeenCalled();
    expect(document.body.style.overflow).not.toBe('hidden');
    await user.click(trigger);
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Aplicar período' })).toBeEnabled();
  });

  it('wraps keyboard focus around the complete dialog', async () => {
    const { user, dialog } = await setup();
    const apply = within(dialog).getByRole('button', { name: 'Aplicar período' });
    const close = within(dialog).getByRole('button', { name: 'Cerrar calendario' });
    apply.focus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(apply).toHaveFocus();
  });
});
