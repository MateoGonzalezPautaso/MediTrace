import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AgendaDoseList } from '../src/features/agenda/AgendaDoseList';
import type { DayDoses, Dose } from '../src/types/dose';

const { registerDoseTaken, registerDoseSkipped, postponeDose } = vi.hoisted(() => ({
  registerDoseTaken: vi.fn(), registerDoseSkipped: vi.fn(), postponeDose: vi.fn(),
}));
vi.mock('../src/services/doseService', () => ({ registerDoseTaken, registerDoseSkipped, postponeDose }));

const DOSE: Dose = {
  id: 1, treatment_id: 1, scheduled_at: '2026-10-13T11:00:00Z', local_time: '08:00',
  status: 'not_registered', status_label: 'No registrada', registered_at: null, skip_reason: null, skip_reason_label: null, skip_note: null,
  remind_at: null, quantity: '1.000',
  medication: { id: 1, name: 'Medicamento Demo A', presentation: 'Comprimidos 500 mg', stock_quantity: null, stock_updated_at: null, low_stock_threshold: null, created_at: '2026-10-01T00:00:00Z', deleted_at: null },
};
const DAY: DayDoses = { date: '2026-10-13', today: '2026-10-13', timezone: 'UTC', available_until: '2100-12-31', doses: [DOSE] };
const LABEL = 'la toma de las 08:00 de Medicamento Demo A';

function consentRequiredError(): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: { detail: 'Necesitás aceptar las condiciones vigentes.', code: 'consent_required' },
    status: 403, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

/** The list with the day kept in state, as AgendaDosesSection does. */
function DoseListHarness({ initialDay = DAY }: { initialDay?: DayDoses }) {
  const [day, setDay] = useState(initialDay);
  const replace = (updated: Dose) => setDay((current) => ({ ...current, doses: current.doses.map((item) => (item.id === updated.id ? updated : item)) }));
  return <AgendaDoseList day={day} isLoading={false} loadError={null} onRetry={vi.fn()} onDoseRegistered={replace} onDosePostponed={replace} />;
}

function renderList() {
  return { user: userEvent.setup(), ...render(<MemoryRouter><DoseListHarness /></MemoryRouter>) };
}

function pending<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

beforeEach(() => {
  registerDoseTaken.mockReset();
  registerDoseSkipped.mockReset();
  postponeDose.mockReset();
});

describe('Dose actions without a current consent', () => {
  it('offers the privacy link when registering a dose as taken needs consent', async () => {
    registerDoseTaken.mockRejectedValue(consentRequiredError());
    const { user, container } = renderList();

    const button = screen.getByRole('button', { name: `Registrar realizada ${LABEL}` });
    await user.click(button);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Necesitás aceptar las condiciones vigentes.');
    expect(within(alert).getByRole('link', { name: /privacidad y consentimiento/i })).toHaveAttribute('href', '/privacidad');
    expect(button).toHaveAccessibleDescription(/Necesitás aceptar las condiciones vigentes\./);
    expect(screen.getByText('No registrada')).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('offers the privacy link when registering a dose as skipped needs consent', async () => {
    registerDoseSkipped.mockRejectedValue(consentRequiredError());
    const { user } = renderList();

    await user.click(screen.getByRole('button', { name: `Registrar omitida ${LABEL}` }));
    await user.click(screen.getByRole('button', { name: 'Guardar omisión' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Necesitás aceptar las condiciones vigentes.');
    expect(within(alert).getByRole('link', { name: /privacidad y consentimiento/i })).toHaveAttribute('href', '/privacidad');
  });

  it('offers the privacy link when postponing a dose needs consent', async () => {
    postponeDose.mockRejectedValue(consentRequiredError());
    const { user } = renderList();

    await user.click(screen.getByRole('button', { name: `Posponer ${LABEL}` }));
    await user.click(screen.getByRole('button', { name: 'Posponer toma' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Necesitás aceptar las condiciones vigentes.');
    expect(within(alert).getByRole('link', { name: /privacidad y consentimiento/i })).toHaveAttribute('href', '/privacidad');
  });

  it('shows no privacy link for other failures', async () => {
    registerDoseTaken.mockRejectedValue(new Error('Synthetic failure'));
    const { user } = renderList();

    await user.click(screen.getByRole('button', { name: `Registrar realizada ${LABEL}` }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /privacidad y consentimiento/i })).not.toBeInTheDocument();
  });
});

describe('One action at a time for each dose', () => {
  it('waits for a registration before offering the other actions of the dose', async () => {
    const request = pending<Dose>();
    registerDoseTaken.mockReturnValue(request.promise);
    const { user } = renderList();

    await user.click(screen.getByRole('button', { name: `Registrar realizada ${LABEL}` }));

    expect(screen.getByRole('button', { name: `Registrando ${LABEL}` })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: `Registrar omitida ${LABEL}` })).toBeDisabled();
    expect(screen.getByRole('button', { name: `Posponer ${LABEL}` })).toBeDisabled();

    request.resolve({ ...DOSE, status: 'taken', status_label: 'Realizada', registered_at: '2026-10-13T11:05:00Z' });
    expect(await screen.findByText('Realizada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Registrar omitida ${LABEL}` })).toBeEnabled();
    expect(screen.queryByRole('button', { name: `Posponer ${LABEL}` })).not.toBeInTheDocument();
  });

  it('registers another dose while the first one is still saving (FE-8)', async () => {
    const second: Dose = { ...DOSE, id: 2, scheduled_at: '2026-10-13T12:00:00Z', local_time: '09:00' };
    const secondLabel = 'la toma de las 09:00 de Medicamento Demo A';
    const first = pending<Dose>();
    registerDoseTaken.mockImplementation((id: number) => (id === 1 ? first.promise
      : Promise.resolve({ ...second, status: 'taken', status_label: 'Realizada', registered_at: '2026-10-13T12:05:00Z' })));
    const user = userEvent.setup();
    render(<MemoryRouter><DoseListHarness initialDay={{ ...DAY, doses: [DOSE, second] }} /></MemoryRouter>);

    await user.click(screen.getByRole('button', { name: `Registrar realizada ${LABEL}` }));
    const other = screen.getByRole('button', { name: `Registrar realizada ${secondLabel}` });
    expect(other).toBeEnabled();
    await user.click(other);

    expect(registerDoseTaken).toHaveBeenCalledTimes(2);
    expect(registerDoseTaken).toHaveBeenLastCalledWith(2);
    expect(await screen.findByText(`Registraste como realizada ${secondLabel}.`)).toBeInTheDocument();
    // The first one is still saving, and still says so.
    expect(screen.getByRole('button', { name: `Registrando ${LABEL}` })).toHaveAttribute('aria-disabled', 'true');
    first.resolve({ ...DOSE, status: 'taken', status_label: 'Realizada', registered_at: '2026-10-13T11:05:00Z' });
    expect(await screen.findByText(`Registraste como realizada ${LABEL}.`)).toBeInTheDocument();
  });

  it('sends one request for a double click on the same dose', async () => {
    const request = pending<Dose>();
    registerDoseTaken.mockReturnValue(request.promise);
    const { user } = renderList();
    const button = screen.getByRole('button', { name: `Registrar realizada ${LABEL}` });
    await user.dblClick(button);
    expect(registerDoseTaken).toHaveBeenCalledTimes(1);
    request.resolve({ ...DOSE, status: 'taken', status_label: 'Realizada', registered_at: '2026-10-13T11:05:00Z' });
    expect(await screen.findByText('Realizada')).toBeInTheDocument();
  });

  it('says whether the postpone form is open and waits for it before the other actions', async () => {
    const request = pending<Dose>();
    postponeDose.mockReturnValue(request.promise);
    const { user } = renderList();
    const toggle = screen.getByRole('button', { name: `Posponer ${LABEL}` });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('form', { name: /Posponer la toma/ })).toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('form', { name: /Posponer la toma/ })).not.toBeInTheDocument();

    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: 'Posponer toma' }));
    expect(screen.getByRole('button', { name: 'Posponiendo…' })).toHaveAttribute('aria-disabled', 'true');
    expect(toggle).toBeDisabled();
    expect(screen.getByRole('button', { name: `Registrar realizada ${LABEL}` })).toBeDisabled();
    expect(screen.getByRole('button', { name: `Registrar omitida ${LABEL}` })).toBeDisabled();

    request.resolve({ ...DOSE, status: 'postponed', status_label: 'Pospuesta', remind_at: '2026-10-13T11:15:00Z' });
    expect(await screen.findByText('Pospuesta')).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: /Posponer la toma/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Registrar realizada ${LABEL}` })).toBeEnabled();
    await waitFor(() => expect(screen.getByRole('heading', { name: /Medicamento Demo A/ })).toHaveFocus());
  });
});

describe('Postponing to an hour that already passed (A11Y-2)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('announces the day of the reminder, not only the hour', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-13T16:00:00Z'));
    postponeDose.mockImplementation(async (_id: number, body: { remind_at: string }) => ({ ...DOSE, status: 'postponed', remind_at: body.remind_at }));
    const user = userEvent.setup();
    renderList();
    await user.click(screen.getByRole('button', { name: `Posponer ${LABEL}` }));
    await user.click(screen.getByRole('radio', { name: 'A una hora exacta' }));
    await user.type(screen.getByLabelText('Hora del recordatorio, en formato 24 horas'), '1500');
    await user.click(screen.getByRole('button', { name: 'Posponer toma' }));

    expect(postponeDose).toHaveBeenCalledWith(1, { remind_at: '2026-10-14T15:00:00.000Z' });
    expect(await screen.findByText(/Pospusiste la toma de las 08:00 de Medicamento Demo A\..*Te lo recordamos el 14\/10\/2026 a las 15:00\./)).toBeInTheDocument();
  });
});
