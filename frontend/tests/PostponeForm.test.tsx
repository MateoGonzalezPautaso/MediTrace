import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PostponeForm } from '../src/features/agenda/PostponeForm';
import type { Dose } from '../src/types/dose';

const { postponeDose } = vi.hoisted(() => ({ postponeDose: vi.fn() }));
vi.mock('../src/services/doseService', () => ({ postponeDose }));

const DOSE: Dose = {
  id: 1, treatment_id: 1, scheduled_at: '2026-10-13T08:00:00Z', local_time: '08:00',
  status: 'not_registered', status_label: 'No registrada', registered_at: null, skip_reason: null, skip_reason_label: null, skip_note: null, quantity: '1.000', remind_at: null,
  medication: { id: 1, name: 'Medicamento de prueba', presentation: 'Comprimidos 500 mg', stock_quantity: null, stock_updated_at: null, low_stock_threshold: null, created_at: '2026-10-01T00:00:00Z' },
};

function renderForm() {
  return render(<PostponeForm dose={DOSE} timeZone="UTC" onPostponed={vi.fn()} onCancel={vi.fn()} />);
}

beforeEach(() => {
  postponeDose.mockReset().mockResolvedValue({ ...DOSE, status: 'postponed' });
});

describe('Exact reminder time in the 24-hour format', () => {
  it('adds the colon while typing and sends that time', async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole('radio', { name: 'A una hora exacta' }));
    const field = screen.getByLabelText('Hora del recordatorio, en formato 24 horas');
    expect(field).toHaveAttribute('type', 'text');
    await user.type(field, '2030');
    expect(field).toHaveValue('20:30');
    await user.click(screen.getByRole('button', { name: 'Posponer toma' }));
    expect(postponeDose).toHaveBeenCalledWith(1, { remind_at: expect.stringMatching(/T20:30:00\.000Z$/) });
  });

  it('rejects an hour past 23 without calling the API', async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole('radio', { name: 'A una hora exacta' }));
    const field = screen.getByLabelText('Hora del recordatorio, en formato 24 horas');
    await user.type(field, '2500');
    await user.click(screen.getByRole('button', { name: 'Posponer toma' }));
    expect(postponeDose).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Ingresá una hora válida en formato 24 horas, por ejemplo 08:00 o 20:30.');
    expect(field).toHaveFocus();
  });
});

describe('Focus and keyboard in the postpone form', () => {
  it('moves the focus to the time field when the exact time is chosen with a pointer', async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole('radio', { name: 'A una hora exacta' }));
    expect(screen.getByLabelText('Hora del recordatorio, en formato 24 horas')).toHaveFocus();
  });

  it('keeps the focus on the options while moving with the arrows', async () => {
    const user = userEvent.setup();
    renderForm();
    expect(screen.getByRole('radio', { name: 'En 15 minutos' })).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    const exact = screen.getByRole('radio', { name: 'A una hora exacta' });
    expect(exact).toBeChecked();
    expect(exact).toHaveFocus();
    expect(screen.getByLabelText('Hora del recordatorio, en formato 24 horas')).toBeEnabled();
  });

  it('closes with Escape, but not while it is saving', async () => {
    const user = userEvent.setup();
    let finish: (dose: Dose) => void = () => undefined;
    postponeDose.mockReturnValue(new Promise<Dose>((resolve) => { finish = resolve; }));
    const onCancel = vi.fn();
    const onPostponed = vi.fn();
    render(<PostponeForm dose={DOSE} timeZone="UTC" onPostponed={onPostponed} onCancel={onCancel} />);

    await user.click(screen.getByRole('button', { name: 'Posponer toma' }));
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'En 15 minutos' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(onCancel).not.toHaveBeenCalled();

    finish({ ...DOSE, status: 'postponed' });
    await vi.waitFor(() => expect(onPostponed).toHaveBeenCalledTimes(1));
  });

  it('closes with Escape when nothing is being saved', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(<PostponeForm dose={DOSE} timeZone="UTC" onPostponed={vi.fn()} onCancel={onCancel} />);
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('focuses the error alert when the server refuses, and keeps the form open', async () => {
    const user = userEvent.setup();
    postponeDose.mockRejectedValue(new Error('Synthetic failure'));
    const onSavingChange = vi.fn();
    render(<PostponeForm dose={DOSE} timeZone="UTC" onPostponed={vi.fn()} onCancel={vi.fn()} onSavingChange={onSavingChange} />);

    await user.click(screen.getByRole('button', { name: 'Posponer toma' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No pudimos completar la operación. Intentá de nuevo en unos instantes.');
    await vi.waitFor(() => expect(within(alert).getByText(/No pudimos completar/).closest('[tabindex="-1"]')).toHaveFocus());
    expect(onSavingChange.mock.calls).toEqual([[true], [false]]);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeEnabled();
  });
});

describe('Exact time that already passed (A11Y-2)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('says before confirming that the reminder moves to the next day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-13T16:00:00Z'));
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole('radio', { name: 'A una hora exacta' }));
    const field = screen.getByLabelText('Hora del recordatorio, en formato 24 horas');
    await user.type(field, '1500');
    const preview = screen.getByText('Esa hora ya pasó: te lo recordamos el 14/10/2026 a las 15:00.');
    expect(field.getAttribute('aria-describedby')?.split(' ')).toContain(preview.id);

    await user.clear(field);
    await user.type(field, '1700');
    expect(screen.getByText('Te lo recordamos a las 17:00.')).toBeInTheDocument();
  });
});
