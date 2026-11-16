import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AsNeededSection } from '../src/features/agenda/AsNeededSection';
import { AgendaDaySummary } from '../src/features/agenda/AgendaDaySummary';
import { AgendaDosesSection } from '../src/features/agenda/AgendaDosesSection';
import { DoseHistoryList } from '../src/features/doses/DoseHistoryList';
import { TreatmentForm } from '../src/features/treatments/TreatmentForm';
import type { DayDoses, Dose } from '../src/types/dose';
import type { TreatmentDetail } from '../src/types/treatment';

const { listTreatments, registerAsNeededDose } = vi.hoisted(() => ({
  listTreatments: vi.fn(), registerAsNeededDose: vi.fn(),
}));
vi.mock('../src/services/treatmentService', () => ({ listTreatments }));
vi.mock('../src/services/doseService', () => ({ registerAsNeededDose }));

const TREATMENT: TreatmentDetail = {
  id: 12, medication: { id: 7, name: 'Medicamento sintético', presentation: 'Unidades', stock_quantity: null, stock_updated_at: null, low_stock_threshold: null, created_at: '2020-01-01T00:00:00Z' },
  quantity: '1', frequency_hours: null, schedule_type: 'as_needed', start_date: '2020-01-01',
  end_date: null, is_continuous: true, is_active: true, status: 'active', status_label: 'Activo', created_at: '2020-01-01T00:00:00Z',
};
const DOSE: Dose = { id: 15, treatment_id: 12, medication: TREATMENT.medication, quantity: '0.5',
  scheduled_at: null, occurred_at: '2026-01-01T12:30:00Z', local_time: '09:30', status: 'taken',
  status_label: 'Realizada', registered_at: '2026-01-01T12:31:00Z', remind_at: null,
  skip_note: null, skip_reason: null, skip_reason_label: null };
const ZONE = 'America/Argentina/Buenos_Aires';

beforeEach(() => {
  listTreatments.mockReset().mockResolvedValue([TREATMENT]);
  registerAsNeededDose.mockReset().mockResolvedValue(DOSE);
});

function renderSection(onRegistered = vi.fn()) {
  return render(<MemoryRouter><AsNeededSection timeZone={ZONE} onRegistered={onRegistered} /></MemoryRouter>);
}

async function openAndFill(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Registrar toma según necesidad' }));
  await user.selectOptions(await screen.findByRole('combobox', { name: /Tratamiento/ }), '12');
  const quantity = screen.getByLabelText(/^Cantidad utilizada/);
  await user.clear(quantity); await user.type(quantity, '0.5');
  fireEvent.change(screen.getByLabelText(/^Fecha de la toma/), { target: { value: '2026-01-01' } });
  fireEvent.change(screen.getByLabelText(/^Hora de la toma/), { target: { value: '09:30' } });
}

describe('HU17', () => {
  it('creates an as-needed treatment without a frequency', async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockResolvedValue(undefined);
    const { container } = render(<MemoryRouter><TreatmentForm medications={[TREATMENT.medication]} onSubmit={submit} /></MemoryRouter>);
    const typeGroup = screen.getByRole('group', { name: 'Tipo de tratamiento' });
    expect(within(typeGroup).getByRole('radio', { name: 'Con frecuencia fija' })).toBeChecked();
    await user.click(within(typeGroup).getByRole('radio', { name: 'Según necesidad' }));
    expect(within(typeGroup).getByRole('radio', { name: 'Según necesidad' })).toHaveAccessibleDescription('Sin horarios fijos. Registrás cada toma desde la agenda.');
    expect(screen.queryByLabelText(/^Frecuencia/)).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/^Medicamento/), '7');
    await user.type(screen.getByLabelText(/^Cantidad por toma/), '1');
    fireEvent.change(screen.getByLabelText(/^Fecha de inicio/), { target: { value: '2026-01-01' } });
    await user.click(screen.getByRole('checkbox', { name: 'Tratamiento continuo' }));
    await user.click(screen.getByRole('button', { name: 'Crear tratamiento' }));
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ schedule_type: 'as_needed', frequency_hours: null }));
    expect((await axe(container)).violations).toEqual([]);
  });

  it('saves a manual quantity and account-local time through the real contract', async () => {
    const user = userEvent.setup();
    const registered = vi.fn();
    const { container } = renderSection(registered);
    await openAndFill(user);
    await user.click(screen.getByRole('button', { name: 'Guardar toma realizada' }));
    await screen.findByText(/Toma según necesidad registrada correctamente/);
    expect(registerAsNeededDose).toHaveBeenCalledExactlyOnceWith({ treatment_id: 12, quantity: '0.5',
      occurred_at: '2026-01-01T12:30:00.000Z', client_request_id: expect.any(String) });
    expect(registered).toHaveBeenCalledWith(DOSE);
    expect((await axe(container)).violations).toEqual([]);
  });

  it('reuses the request key after a lost response and preserves the inputs', async () => {
    registerAsNeededDose.mockRejectedValueOnce(new Error('synthetic network failure'));
    const user = userEvent.setup(); renderSection();
    await openAndFill(user);
    await user.click(screen.getByRole('button', { name: 'Guardar toma realizada' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar toma realizada' })).toBeEnabled());
    expect(screen.getByLabelText(/^Cantidad utilizada/)).toHaveValue(0.5);
    await user.click(screen.getByRole('button', { name: 'Guardar toma realizada' }));
    await screen.findByText(/Toma según necesidad registrada correctamente/);
    expect(registerAsNeededDose.mock.calls[0][0]).toEqual(registerAsNeededDose.mock.calls[1][0]);
  });

  it('closes with Escape and returns focus to the opener', async () => {
    const user = userEvent.setup(); renderSection();
    await openAndFill(user);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar toma según necesidad' })).toHaveFocus();
    expect(registerAsNeededDose).not.toHaveBeenCalled();
  });

  it('offers treatment creation when none exist', async () => {
    listTreatments.mockResolvedValue([]);
    const user = userEvent.setup(); renderSection();
    await user.click(screen.getByRole('button', { name: 'Registrar toma según necesidad' }));
    expect(await screen.findByRole('link', { name: 'Crear tratamiento' })).toHaveAttribute('href', '/tratamientos/nuevo');
    expect(screen.queryByRole('button', { name: 'Guardar toma realizada' })).not.toBeInTheDocument();
  });

  it('shows the event date in history and keeps it out of scheduled counts', () => {
    const day: DayDoses = { date: '2026-01-01', today: '2026-01-01', timezone: ZONE, available_until: '2026-02-01', doses: [DOSE] };
    render(<MemoryRouter><AgendaDaySummary selectedDate={day.date} day={day} loadError={null} /><DoseHistoryList doses={[DOSE]} timeZone={ZONE} />
      <AgendaDosesSection day={day} isLoading={false} loadError={null} onRetry={vi.fn()} onDoseRegistered={vi.fn()} onDosePostponed={vi.fn()} />
    </MemoryRouter>);
    expect(screen.getByText('0 programadas')).toBeInTheDocument();
    expect(screen.getByText(/Según necesidad: 1 toma registrada/)).toBeInTheDocument();
    expect(screen.getByText('Según necesidad · Sin horario programado')).toBeInTheDocument();
    expect(screen.getAllByText('09:30')[0]).toHaveAttribute('datetime', DOSE.occurred_at);
    expect(screen.getByRole('heading', { name: '1 toma del día' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Registrar omitida/ })).not.toBeInTheDocument();
  });
});
