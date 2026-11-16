import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import axios from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { TreatmentForm } from '../src/features/treatments/TreatmentForm';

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

const MEDICATIONS = [{ id: 7, name: 'Medicamento de prueba', presentation: 'Comprimidos', stock_quantity: null, stock_updated_at: null, low_stock_threshold: null, created_at: '2026-10-07T00:00:00Z' }];

async function fillForm(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText(/^medicamento/i), '7');
  await user.type(screen.getByLabelText(/^cantidad por toma/i), '0.5');
  await user.type(screen.getByLabelText(/^frecuencia/i), '8');
  fireEvent.change(screen.getByLabelText(/^fecha de inicio/i), { target: { value: '2026-10-07' } });
  fireEvent.change(screen.getByLabelText(/^fecha de finalización/i), { target: { value: '2026-10-21' } });
}

describe('TreatmentForm', () => {
  it('submits the selected medication, fractional quantity, interval and duration', async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockResolvedValue(undefined);
    render(<MemoryRouter><TreatmentForm medications={MEDICATIONS} onSubmit={submit} /></MemoryRouter>);
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Crear tratamiento' }));
    expect(submit).toHaveBeenCalledExactlyOnceWith({
      medication_id: 7, quantity: '0.5', frequency_hours: 8,
      start_date: '2026-10-07', end_date: '2026-10-21', is_continuous: false,
    });
    await waitFor(() => expect(screen.getByLabelText(/^cantidad por toma/i)).toHaveValue(null));
  });

  it('clears the previous end date when continuous is selected', async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockResolvedValue(undefined);
    render(<MemoryRouter><TreatmentForm medications={MEDICATIONS} onSubmit={submit} /></MemoryRouter>);
    await fillForm(user);
    await user.click(screen.getByRole('checkbox', { name: 'Tratamiento continuo' }));
    expect(screen.queryByLabelText(/^fecha de finalización/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Crear tratamiento' }));
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ end_date: null, is_continuous: true }));
  });

  it('restores an empty required end date when continuous is unchecked', async () => {
    const user = userEvent.setup();
    const submit = vi.fn();
    render(<MemoryRouter><TreatmentForm medications={MEDICATIONS} onSubmit={submit} /></MemoryRouter>);
    await fillForm(user);
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('checkbox'));
    expect(screen.getByLabelText(/^fecha de finalización/i)).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Crear tratamiento' }));
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^fecha de finalización/i)).toHaveFocus();
  });

  it('blocks empty fields and focuses the first error on repeated submissions', async () => {
    const user = userEvent.setup();
    const submit = vi.fn();
    const { container } = render(<MemoryRouter><TreatmentForm medications={MEDICATIONS} onSubmit={submit} /></MemoryRouter>);
    for (let attempt = 0; attempt < 2; attempt++) {
      await user.click(screen.getByRole('button', { name: 'Crear tratamiento' }));
      expect(screen.getByLabelText(/^medicamento/i)).toHaveFocus();
    }
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^medicamento/i)).toHaveAttribute('aria-invalid', 'true');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('rejects an end date before the start date', async () => {
    const user = userEvent.setup();
    const submit = vi.fn();
    render(<MemoryRouter><TreatmentForm medications={MEDICATIONS} onSubmit={submit} /></MemoryRouter>);
    await fillForm(user);
    fireEvent.change(screen.getByLabelText(/^fecha de finalización/i), { target: { value: '2026-10-06' } });
    await user.click(screen.getByRole('button', { name: 'Crear tratamiento' }));
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^fecha de finalización/i)).toHaveAttribute('aria-invalid', 'true');
  });

  it('keeps values on server failure and allows retry', async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockRejectedValue(Object.assign(new Error(), {
      isAxiosError: true, response: { data: { detail: 'Medicamento no encontrado.' } },
    }));
    render(<MemoryRouter><TreatmentForm medications={MEDICATIONS} onSubmit={submit} /></MemoryRouter>);
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Crear tratamiento' }));
    expect(await screen.findByText('Medicamento no encontrado.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^cantidad por toma/i)).toHaveValue(0.5);
    expect(screen.getByRole('button', { name: 'Crear tratamiento' })).toBeEnabled();
  });

  it('shows each 422 message next to its field and lists them in the alert', async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockRejectedValue(validationError([
      { type: 'value_error', loc: ['body', 'end_date'], msg: 'La fecha de finalización no puede ser anterior a la de inicio.' },
      { type: 'greater_than', loc: ['body', 'quantity'], msg: 'Debe ser mayor que 0.' },
    ]));
    render(<MemoryRouter><TreatmentForm medications={MEDICATIONS} onSubmit={submit} /></MemoryRouter>);
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Crear tratamiento' }));

    const quantity = screen.getByLabelText(/^cantidad por toma/i);
    // The first field of the form with an error gets the focus.
    await waitFor(() => expect(quantity).toHaveFocus());
    expect(quantity).toHaveAttribute('aria-invalid', 'true');
    expect(quantity).toHaveAccessibleDescription(expect.stringContaining('Debe ser mayor que 0.'));
    const endDate = screen.getByLabelText(/^fecha de finalización/i);
    expect(endDate).toHaveAttribute('aria-invalid', 'true');
    expect(endDate).toHaveAccessibleDescription('La fecha de finalización no puede ser anterior a la de inicio.');
    expect(screen.getByText(
      'Fecha de finalización: la fecha de finalización no puede ser anterior a la de inicio. Cantidad por toma: debe ser mayor que 0.',
    )).toBeInTheDocument();
  });

  it('shows a 422 for a field without its own message only in the alert', async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockRejectedValue(validationError([
      { type: 'bool_type', loc: ['body', 'is_continuous'], msg: 'Este campo debe ser verdadero o falso.' },
    ]));
    render(<MemoryRouter><TreatmentForm medications={MEDICATIONS} onSubmit={submit} /></MemoryRouter>);
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Crear tratamiento' }));

    expect(await screen.findByText('Este campo debe ser verdadero o falso.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^cantidad por toma/i)).toHaveAttribute('aria-invalid', 'false');
  });

  it('prevents duplicate submissions while saving', async () => {
    const user = userEvent.setup();
    let finish: (() => void) | undefined;
    const submit = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(<MemoryRouter><TreatmentForm medications={MEDICATIONS} onSubmit={submit} /></MemoryRouter>);
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Crear tratamiento' }));
    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
    expect(screen.getByLabelText(/^medicamento/i)).toBeDisabled();
    finish?.();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Crear tratamiento' })).toBeEnabled());
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('has no axe violations for finite and continuous treatments', async () => {
    const user = userEvent.setup();
    const { container } = render(<MemoryRouter><TreatmentForm medications={MEDICATIONS} onSubmit={vi.fn()} /></MemoryRouter>);
    expect((await axe(container)).violations).toEqual([]);
    await user.click(screen.getByRole('checkbox'));
    expect((await axe(container)).violations).toEqual([]);
  });

  it('can submit a continuous treatment using keyboard navigation', async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockResolvedValue(undefined);
    render(<MemoryRouter><TreatmentForm medications={MEDICATIONS} onSubmit={submit} /></MemoryRouter>);
    await fillForm(user);
    screen.getByLabelText(/^fecha de inicio/i).focus();
    await user.tab();
    expect(screen.getByRole('checkbox')).toHaveFocus();
    await user.keyboard(' ');
    await user.tab();
    expect(screen.getByRole('button', { name: 'Crear tratamiento' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({ is_continuous: true })));
  });

  it('shows the consent message with a link to accept it when the API asks for consent', async () => {
    const user = userEvent.setup();
    const submit = vi.fn().mockRejectedValue(consentRequiredError());
    render(<MemoryRouter><TreatmentForm medications={MEDICATIONS} onSubmit={submit} /></MemoryRouter>);
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Crear tratamiento' }));

    expect(await screen.findByText(CONSENT_REQUIRED_DETAIL)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /privacidad y consentimiento/i })).toHaveAttribute('href', '/privacidad');
  });
});
