import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PostponeForm } from '../src/features/agenda/PostponeForm';
import type { Dose } from '../src/types/dose';

const { postponeDose } = vi.hoisted(() => ({ postponeDose: vi.fn() }));
vi.mock('../src/services/doseService', () => ({ postponeDose }));

const DOSE: Dose = {
  id: 1, treatment_id: 1, scheduled_at: '2026-10-13T08:00:00Z', local_time: '08:00',
  status: 'not_registered', status_label: 'No registrada', registered_at: null, skip_reason: null, skip_reason_label: null, skip_note: null, quantity: '1.000', remind_at: null,
  medication: { id: 1, name: 'Medicamento de prueba', presentation: 'Comprimidos 500 mg', created_at: '2026-10-01T00:00:00Z' },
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
