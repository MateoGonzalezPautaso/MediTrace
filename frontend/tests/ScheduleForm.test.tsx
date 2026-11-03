import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import axios from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { ScheduleForm } from '../src/features/treatments/ScheduleForm';

const CONSENT_REQUIRED_DETAIL =
  'Para cargar o modificar datos de salud necesitás aceptar las condiciones de privacidad vigentes.';

function consentRequiredError(): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: { detail: CONSENT_REQUIRED_DETAIL, code: 'consent_required' },
    status: 403, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

function validationError(detail: { loc: (string | number)[]; msg: string; type: string }[]): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: { detail }, status: 422, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

function setTime(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), { target: { value } });
}

describe('ScheduleForm', () => {
  it('starts with as many empty times as the frequency asks for', () => {
    render(<ScheduleForm savedTimes={[]} requiredTimes={3} frequencyHours={8} onSubmit={vi.fn()} />);
    expect(screen.getAllByLabelText(/^horario \d/i)).toHaveLength(3);
    expect(screen.getByText('El tratamiento es cada 8 horas: indicá 3 horarios por día.')).toBeInTheDocument();
  });

  it('submits the times sorted chronologically', async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockResolvedValue(undefined);
    render(<ScheduleForm savedTimes={[]} requiredTimes={2} frequencyHours={12} onSubmit={submit} />);
    setTime('Horario 1', '20:00');
    setTime('Horario 2', '08:00');
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));
    expect(submit).toHaveBeenCalledExactlyOnceWith({ times: ['08:00', '20:00'] });
    await waitFor(() => expect(screen.getByLabelText(/^horario 1/i)).toHaveValue('08:00'));
  });

  it('loads saved times so they can be modified', async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockResolvedValue(undefined);
    render(<ScheduleForm savedTimes={['09:00']} requiredTimes={1} frequencyHours={24} onSubmit={submit} />);
    expect(screen.getByLabelText(/^horario 1/i)).toHaveValue('09:00');
    setTime('Horario 1', '21:30');
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));
    expect(submit).toHaveBeenCalledWith({ times: ['21:30'] });
  });

  it('blocks invalid and repeated times and focuses the first one', async () => {
    const user = userEvent.setup();
    const submit = vi.fn();
    const { container } = render(
      <ScheduleForm savedTimes={[]} requiredTimes={2} frequencyHours={12} onSubmit={submit} />,
    );
    setTime('Horario 1', '08:00');
    setTime('Horario 2', '08:00');
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^horario 2/i)).toHaveFocus();
    expect(screen.getByLabelText(/^horario 2/i)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(/ya está cargado/)).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('reports when the amount does not match the frequency', async () => {
    const user = userEvent.setup();
    const submit = vi.fn();
    render(<ScheduleForm savedTimes={[]} requiredTimes={3} frequencyHours={8} onSubmit={submit} />);
    setTime('Horario 1', '08:00');
    setTime('Horario 2', '16:00');
    await user.click(screen.getByRole('button', { name: 'Quitar horario 3' }));
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByText('El tratamiento es cada 8 horas: indicá 3 horarios por día.', { selector: 'p.font-semibold' }))
      .toBeInTheDocument();
  });

  it('adds and removes times with the keyboard', async () => {
    const user = userEvent.setup();
    render(<ScheduleForm savedTimes={['08:00']} requiredTimes={1} frequencyHours={5} onSubmit={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Quitar horario 1' })).toBeDisabled();
    screen.getByRole('button', { name: 'Agregar horario' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByLabelText(/^horario 2/i)).toHaveFocus());
    await user.click(screen.getByRole('button', { name: 'Quitar horario 2' }));
    expect(screen.queryByLabelText(/^horario 2/i)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^horario 1/i)).toHaveFocus());
  });

  it('keeps the times and shows the server error when saving fails', async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockRejectedValue(Object.assign(new Error(), {
      isAxiosError: true, response: { data: { detail: 'Tratamiento no encontrado.' } },
    }));
    render(<ScheduleForm savedTimes={[]} requiredTimes={1} frequencyHours={24} onSubmit={submit} />);
    setTime('Horario 1', '08:00');
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));
    expect(await screen.findByText('Tratamiento no encontrado.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^horario 1/i)).toHaveValue('08:00');
    expect(screen.getByRole('button', { name: 'Guardar horarios' })).toBeEnabled();
  });

  it('shows a 422 about the whole schedule next to the times', async () => {
    const user = userEvent.setup();
    const message = 'Los horarios tienen que estar separados cada 12 horas (con hasta 60 minutos de diferencia).';
    const submit = vi.fn().mockRejectedValue(
      validationError([{ type: 'value_error', loc: ['body', 'times'], msg: message }]),
    );
    const { container } = render(
      <ScheduleForm savedTimes={['08:00', '20:00']} requiredTimes={2} frequencyHours={12} onSubmit={submit} />,
    );
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));

    const first = screen.getByLabelText(/^horario 1/i);
    await waitFor(() => expect(first).toHaveFocus());
    // Every time is described by the message about the group…
    expect(first).toHaveAccessibleDescription(`Usá el formato de 24 horas, por ejemplo 08:00 o 20:30. ${message}`);
    expect(screen.getByLabelText(/^horario 2/i)).toHaveAccessibleDescription(`Usá el formato de 24 horas, por ejemplo 08:00 o 20:30. ${message}`);
    // …and the form-level alert names the field.
    expect(screen.getByText(`Horarios: ${message.charAt(0).toLowerCase()}${message.slice(1)}`)).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('marks the time a 422 points at, even if it was sent in another order', async () => {
    const user = userEvent.setup();
    // The times are sent sorted: position 0 of the request is the second field.
    const submit = vi.fn().mockRejectedValue(
      validationError([{ type: 'time_parsing', loc: ['body', 'times', 0], msg: 'Ingresá un horario válido, por ejemplo 08:00.' }]),
    );
    render(<ScheduleForm savedTimes={['20:00', '08:00']} requiredTimes={2} frequencyHours={12} onSubmit={submit} />);
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));

    const second = screen.getByLabelText(/^horario 2/i);
    await waitFor(() => expect(second).toHaveFocus());
    expect(second).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/^horario 1/i)).toHaveAttribute('aria-invalid', 'false');
    expect(screen.getByText('Horario 2: ingresá un horario válido, por ejemplo 08:00.')).toBeInTheDocument();
  });

  it('prevents duplicate submissions while saving', async () => {
    const user = userEvent.setup();
    let finish: (() => void) | undefined;
    const submit = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(<ScheduleForm savedTimes={['08:00']} requiredTimes={1} frequencyHours={24} onSubmit={submit} />);
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));
    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
    expect(screen.getByLabelText(/^horario 1/i)).toBeDisabled();
    finish?.();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar horarios' })).toBeEnabled());
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('has no axe violations', async () => {
    const { container } = render(
      <ScheduleForm savedTimes={['08:00', '20:00']} requiredTimes={2} frequencyHours={12} onSubmit={vi.fn()} />,
    );
    expect((await axe(container)).violations).toEqual([]);
  });

  it('shows the consent message with a link to accept it when the API asks for consent', async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockRejectedValue(consentRequiredError());
    render(<MemoryRouter><ScheduleForm savedTimes={['08:00']} requiredTimes={1} frequencyHours={24} onSubmit={submit} /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));

    expect(await screen.findByText(CONSENT_REQUIRED_DETAIL)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /privacidad y consentimiento/i })).toHaveAttribute('href', '/privacidad');
  });

  it('blocks times that are not evenly spread for the frequency', async () => {
    const user = userEvent.setup();
    const submit = vi.fn();
    render(<ScheduleForm savedTimes={[]} requiredTimes={2} frequencyHours={12} onSubmit={submit} />);
    setTime('Horario 1', '08:00');
    setTime('Horario 2', '10:00');
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));

    expect(await screen.findByText(
      'Los horarios tienen que estar separados cada 12 horas (con hasta 60 minutos de diferencia).',
    )).toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText('Los horarios tienen que estar separados cada 12 horas (con hasta 60 minutos de diferencia).').closest('[tabindex]')).toHaveFocus());
  });
});

describe('Times calculated from the first one', () => {
  const field = (index: number) => screen.getByLabelText(new RegExp(`^Horario ${index}`));

  it('fills the other times every N hours, crossing midnight, and says so', () => {
    render(<ScheduleForm savedTimes={[]} requiredTimes={3} frequencyHours={8} onSubmit={vi.fn()} />);
    expect(screen.getByText('Cargá el horario 1 y completamos los demás cada 8 horas.')).toBeInTheDocument();

    setTime('Horario 1', '08:00');

    expect([field(1), field(2), field(3)].map((input) => (input as HTMLInputElement).value)).toEqual(['08:00', '16:00', '00:00']);
    expect(screen.getByRole('status')).toHaveTextContent('Completamos los demás horarios cada 8 horas a partir de las 08:00. Podés cambiarlos.');
  });

  it('takes an hour alone as that hour sharp when leaving the field, and fills the rest (A11Y-11)', async () => {
    const user = userEvent.setup();
    render(<ScheduleForm savedTimes={[]} requiredTimes={3} frequencyHours={8} onSubmit={vi.fn()} />);
    await user.type(field(1), '8');
    await user.tab();

    expect([field(1), field(2), field(3)].map((input) => (input as HTMLInputElement).value)).toEqual(['08:00', '16:00', '00:00']);
  });

  it('recalculates the times it filled but keeps the ones typed by hand', () => {
    render(<ScheduleForm savedTimes={[]} requiredTimes={4} frequencyHours={6} onSubmit={vi.fn()} />);
    setTime('Horario 1', '06:00');
    setTime('Horario 3', '18:30');

    setTime('Horario 1', '07:00');

    expect([1, 2, 3, 4].map((index) => (field(index) as HTMLInputElement).value)).toEqual(['07:00', '13:00', '18:30', '01:00']);
  });

  it('does not change saved times when the first one changes', () => {
    render(<ScheduleForm savedTimes={['08:00', '16:00', '00:00']} requiredTimes={3} frequencyHours={8} onSubmit={vi.fn()} />);
    setTime('Horario 1', '09:00');
    expect([1, 2, 3].map((index) => (field(index) as HTMLInputElement).value)).toEqual(['09:00', '16:00', '00:00']);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('recalculates every time on request, also the saved ones', async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockResolvedValue(undefined);
    render(<ScheduleForm savedTimes={['08:00', '16:00', '00:00']} requiredTimes={3} frequencyHours={8} onSubmit={submit} />);
    setTime('Horario 1', '09:30');

    await user.click(screen.getByRole('button', { name: 'Calcular desde el horario 1' }));

    expect([1, 2, 3].map((index) => (field(index) as HTMLInputElement).value)).toEqual(['09:30', '17:30', '01:30']);
    await user.click(screen.getByRole('button', { name: 'Guardar horarios' }));
    expect(submit).toHaveBeenCalledWith({ times: ['01:30', '09:30', '17:30'] });
  });

  it('asks for the first time before calculating and focuses it', async () => {
    const user = userEvent.setup();
    render(<ScheduleForm savedTimes={[]} requiredTimes={2} frequencyHours={12} onSubmit={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Calcular desde el horario 1' }));

    expect(field(1)).toHaveAccessibleDescription(/Ingresá el primer horario para calcular los demás\./);
    await waitFor(() => expect(field(1)).toHaveFocus());
    expect((field(2) as HTMLInputElement).value).toBe('');
  });

  it.each([24, 36, 5])('does not offer it when there is a single time (every %i hours)', (frequencyHours) => {
    render(<ScheduleForm savedTimes={[]} requiredTimes={1} frequencyHours={frequencyHours} onSubmit={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Calcular desde el horario 1' })).not.toBeInTheDocument();
    expect(screen.queryByText(/completamos los demás/)).not.toBeInTheDocument();
  });
});

