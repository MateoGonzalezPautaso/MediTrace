import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { formatTimeInput, padTimeInput } from '../src/utils/timeInput';
import { ScheduleForm } from '../src/features/treatments/ScheduleForm';

describe('formatTimeInput', () => {
  it.each([
    ['', ''],
    ['2', '2'],
    ['20', '20'],
    ['203', '20:3'],
    ['2030', '20:30'],
    ['20305', '20:30'],
    ['20:30', '20:30'],
    ['8:30', '8:30'],
    ['20:', '20:'],
    ['ab12:3x4', '12:34'],
  ])('keeps %o as %o', (raw, expected) => {
    expect(formatTimeInput(raw)).toBe(expected);
  });
});

describe('padTimeInput', () => {
  it.each([
    ['8:30', '08:30'], ['08:30', '08:30'], ['8:3', '8:3'], ['', ''],
    // A11Y-11: an hour alone is that hour sharp; an hour past 23 stays for the validation.
    ['8', '08:00'], ['08', '08:00'], ['20', '20:00'], ['8:', '08:00'], ['0', '00:00'], ['24', '24'],
  ])('pads %o as %o', (value, expected) => {
    expect(padTimeInput(value)).toBe(expected);
  });
});

describe('Times in the 24-hour format', () => {
  it('uses a numeric text field described by the 24-hour hint', () => {
    render(<ScheduleForm savedTimes={[]} requiredTimes={1} frequencyHours={24} onSubmit={vi.fn()} />);
    const field = screen.getByLabelText(/^Horario 1/);
    expect(field).toHaveAttribute('type', 'text');
    expect(field).toHaveAttribute('inputmode', 'numeric');
    expect(field).toHaveAccessibleDescription(/Usá el formato de 24 horas, por ejemplo 08:00 o 20:30\./);
  });

  it('adds the colon while typing and saves the time as typed', async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockResolvedValue(undefined);
    render(<ScheduleForm savedTimes={[]} requiredTimes={1} frequencyHours={24} onSubmit={submit} />);
    await user.type(screen.getByLabelText(/^Horario 1/), '2030');
    expect(screen.getByLabelText(/^Horario 1/)).toHaveValue('20:30');
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));
    expect(submit).toHaveBeenCalledWith({ times: ['20:30'] });
  });

  it('completes a one-digit hour when leaving the field', async () => {
    const user = userEvent.setup();
    render(<ScheduleForm savedTimes={[]} requiredTimes={2} frequencyHours={12} onSubmit={vi.fn()} />);
    await user.type(screen.getByLabelText(/^Horario 1/), '8:30');
    await user.tab();
    expect(screen.getByLabelText(/^Horario 1/)).toHaveValue('08:30');
    expect(screen.getByLabelText(/^Horario 2/)).toHaveValue('20:30');
  });

  it('rejects an hour past 23 with a message about the format', async () => {
    const user = userEvent.setup();
    const submit = vi.fn();
    render(<ScheduleForm savedTimes={[]} requiredTimes={1} frequencyHours={24} onSubmit={submit} />);
    await user.type(screen.getByLabelText(/^Horario 1/), '2500');
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Horario 1/)).toHaveAccessibleDescription(/Ingresá un horario válido en formato 24 horas/);
  });
});
