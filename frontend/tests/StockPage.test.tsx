import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import type * as AuthServiceModule from '../src/services/authService';
import type * as TreatmentServiceModule from '../src/services/treatmentService';
import type { Medication } from '../src/types/medication';
import type { StockAlert } from '../src/types/stockAlert';
import type { TreatmentDetail } from '../src/types/treatment';

const refreshSession = vi.hoisted(() => vi.fn());
const listMedications = vi.hoisted(() => vi.fn());
const updateMedication = vi.hoisted(() => vi.fn());
const listStockAlerts = vi.hoisted(() => vi.fn());
const listTreatments = vi.hoisted(() => vi.fn());

vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(), refreshSession,
}));
vi.mock('../src/services/medicationService', () => ({
  listMedications, createMedication: vi.fn(), updateMedication, deleteMedication: vi.fn(),
}));
vi.mock('../src/services/stockAlertService', () => ({ listStockAlerts }));
vi.mock('../src/services/treatmentService', async (importOriginal) => ({
  ...await importOriginal<typeof TreatmentServiceModule>(), listTreatments,
}));

const SESSION = {
  user: { id: 'synthetic-user', full_name: 'Persona Sintética', email: 'persona@example.invalid',
    is_active: true, created_at: '2026-10-07T00:00:00Z' },
  token: { access_token: 'synthetic-token', token_type: 'bearer', expires_in: 900 },
};

function medication(id: number, name: string, stock: string | null, threshold: number | null = null): Medication {
  return {
    id, name, presentation: 'Comprimidos 500 mg', stock_quantity: stock,
    stock_updated_at: stock === null ? null : '2026-11-10T15:30:00Z',
    low_stock_threshold: threshold, created_at: '2026-10-07T00:00:00Z',
  };
}

function stockAlert(medicationId: number, name: string, remaining: number): StockAlert {
  return {
    id: medicationId, medication_id: medicationId, medication_name: name, presentation: 'Comprimidos 500 mg',
    remaining_doses: remaining, threshold_doses: 5, created_at: '2026-11-03T12:00:00Z',
  };
}

function activeTreatment(of: Medication): TreatmentDetail {
  return {
    id: of.id, medication: of, quantity: '1.000', schedule_type: 'fixed', frequency_hours: 8, start_date: '2026-11-01',
    end_date: null, is_continuous: true, is_active: true, status: 'active', status_label: 'Activo', created_at: '2026-11-01T00:00:00Z',
  };
}

function httpError(status: number, body: unknown): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: body, status, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

const PLACEBINA = medication(1, 'Placebina', '30');
const SINTETIZOL = medication(2, 'Sintetizol', '6', 5);
const DEMOSTRINA = medication(3, 'Demostrina', null);

function renderStock() {
  return render(<MemoryRouter initialEntries={['/stock']}><App /></MemoryRouter>);
}

async function stockList() {
  return within(await screen.findByRole('list', { name: 'Stock de tus medicamentos' }));
}

beforeEach(() => {
  // jsdom does not scroll; opening an update from an alert brings the item into view.
  Element.prototype.scrollIntoView = vi.fn();
  refreshSession.mockReset().mockResolvedValue(SESSION);
  listMedications.mockReset().mockResolvedValue([PLACEBINA, SINTETIZOL, DEMOSTRINA]);
  updateMedication.mockReset();
  listStockAlerts.mockReset().mockResolvedValue([stockAlert(2, 'Sintetizol', 3)]);
  listTreatments.mockReset().mockResolvedValue([activeTreatment(SINTETIZOL)]);
});

describe('Stock y reposición (HU18–HU20)', () => {
  it('is a section of its own, with the alert count in the navigation', async () => {
    renderStock();
    expect(await screen.findByRole('heading', { level: 1, name: 'Stock y reposición' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Stock y reposición | MediTrace'));
    const link = within(screen.getByRole('navigation', { name: 'Secciones' })).getByRole('link', { name: 'Stock y reposición, 1 aviso de stock bajo' });
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(link).toHaveAttribute('href', '/stock');
  });

  it('lists every medication with its quantity, low stock first, saying each state with text', async () => {
    const { container } = renderStock();
    const list = await stockList();
    const items = list.getAllByRole('listitem').filter((item) => item.matches('.stock-item'));
    expect(items.map((item) => within(item).getByRole('heading', { level: 3 }).textContent)).toEqual(['Sintetizol', 'Demostrina', 'Placebina']);
    expect(items[0]).toHaveTextContent('Cantidad disponible6 unidades');
    expect(items[0]).toHaveTextContent('Stock bajo: te alcanza para 3 tomas');
    expect(items[0]).toHaveTextContent('Avisarme con 5 tomas o menos');
    expect(items[1]).toHaveTextContent('Cantidad disponibleSin informar');
    // Optional data not set up yet: information with its «Opcional» tag, not a low-stock warning.
    const optional = within(items[1] as HTMLElement).getByRole('list', { name: 'Datos opcionales sin cargar de Demostrina' });
    expect(within(optional).getAllByRole('listitem')).toHaveLength(2);
    expect(optional).toHaveTextContent('Cantidad sin informar Opcional Si la cargás, se descuenta sola con cada toma realizada.');
    expect(optional).toHaveTextContent('Sin aviso de stock bajo Opcional Si querés, elegí con cuántas tomas restantes te avisamos');
    expect(items[1]).not.toHaveTextContent('Stock bajo:');
    expect(within(items[2] as HTMLElement).getByRole('list', { name: /Datos opcionales/ })).toHaveTextContent('Sin aviso de stock bajo');
    expect(within(items[0] as HTMLElement).queryByRole('list', { name: /Datos opcionales/ })).not.toBeInTheDocument();
    expect(items[2]).toHaveTextContent('30 unidades');
    expect(items[2]).not.toHaveTextContent('Stock bajo');
    expect(screen.getByText('3 medicamentos · 1 con stock bajo · 1 sin cantidad informada')).toBeInTheDocument();

    const alerts = screen.getByRole('region', { name: 'Avisos de stock bajo' });
    expect(within(alerts).getByText('Se te está acabando Sintetizol')).toBeInTheDocument();
    expect(alerts).toHaveTextContent('Este aviso no compra nada ni cambia tu stock');
    await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
    expect((await axe(container)).violations).toEqual([]);
  });

  it('says when there are no alerts, and why a threshold without an active treatment does not alert', async () => {
    listStockAlerts.mockResolvedValue([]);
    listTreatments.mockResolvedValue([]);
    renderStock();
    const alerts = await screen.findByRole('region', { name: 'Avisos de stock bajo' });
    expect(await within(alerts).findByText(/No tenés avisos de stock bajo/)).toBeInTheDocument();
    const list = await stockList();
    const sintetizol = list.getByRole('heading', { name: 'Sintetizol' }).closest('li');
    expect(sintetizol).not.toBeNull();
    expect(await within(sintetizol as HTMLElement).findByText(/este medicamento no tiene ninguno/)).toBeInTheDocument();
  });

  it('updates only the stock from an alert, then reloads the alerts and returns the focus', async () => {
    const user = userEvent.setup();
    updateMedication.mockResolvedValue({ ...SINTETIZOL, stock_quantity: '40.000' });
    renderStock();
    await stockList();

    const alerts = screen.getByRole('region', { name: 'Avisos de stock bajo' });
    await user.click(within(alerts).getByRole('button', { name: 'Actualizar stock de Sintetizol' }));
    const form = screen.getByRole('form', { name: 'Actualizar el stock de Sintetizol' });
    const quantity = within(form).getByLabelText(/^Cantidad disponible/);
    expect(quantity).toHaveFocus();
    expect(within(form).queryByLabelText(/Nombre del medicamento/)).not.toBeInTheDocument();

    listStockAlerts.mockResolvedValue([]);
    await user.clear(quantity);
    await user.type(quantity, '40');
    await user.click(within(form).getByRole('button', { name: 'Guardar stock' }));

    expect(updateMedication).toHaveBeenCalledWith(2, { stock_quantity: '40' });
    expect(await screen.findByText('Se guardó el stock de «Sintetizol».')).toBeInTheDocument();
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Stock de tus medicamentos' })).getByRole('button', { name: 'Actualizar stock de Sintetizol' })).toHaveFocus());
    expect(listStockAlerts).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(within(screen.getByRole('navigation', { name: 'Secciones' })).getByRole('link', { name: 'Stock y reposición' })).toBeInTheDocument());
  });

  it('cancels with Escape without saving and returns the focus to its button', async () => {
    const user = userEvent.setup();
    renderStock();
    const list = await stockList();
    await user.click(list.getByRole('button', { name: 'Actualizar stock de Placebina' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('form', { name: 'Actualizar el stock de Placebina' })).not.toBeInTheDocument();
    expect(list.getByRole('button', { name: 'Actualizar stock de Placebina' })).toHaveFocus();
    expect(updateMedication).not.toHaveBeenCalled();
  });

  it('keeps the form open and focuses the field the API rejected', async () => {
    const user = userEvent.setup();
    updateMedication.mockRejectedValue(httpError(422, { detail: [{ type: 'value_error', loc: ['body', 'stock_quantity'], msg: 'La cantidad no es válida.' }] }));
    renderStock();
    const list = await stockList();
    await user.click(list.getByRole('button', { name: 'Actualizar stock de Placebina' }));
    const form = screen.getByRole('form', { name: 'Actualizar el stock de Placebina' });
    const quantity = within(form).getByLabelText(/^Cantidad disponible/);
    await user.clear(quantity);
    await user.type(quantity, '12');
    await user.click(within(form).getByRole('button', { name: 'Guardar stock' }));
    expect(await within(form).findByText('La cantidad no es válida.')).toBeInTheDocument();
    expect(quantity).toHaveFocus();
    expect(quantity).toHaveAttribute('aria-invalid', 'true');
  });

  it('points to Medicamentos when there is nothing to list yet', async () => {
    listMedications.mockResolvedValue([]);
    listStockAlerts.mockResolvedValue([]);
    renderStock();
    expect(await screen.findByRole('heading', { name: 'Todavía no registraste medicamentos' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a Medicamentos' })).toHaveAttribute('href', '/medicamentos');
  });

  it('explains a failed load and retries', async () => {
    const user = userEvent.setup();
    listMedications.mockRejectedValueOnce(httpError(500, { detail: 'Error sintético.' }));
    listStockAlerts.mockRejectedValueOnce(httpError(500, { detail: 'Error sintético.' }));
    renderStock();
    expect(await screen.findByText('No pudimos cargar tus medicamentos')).toBeInTheDocument();
    expect(await screen.findByText('No pudimos revisar tus avisos de stock')).toBeInTheDocument();
    // The medications section comes after the alerts: its button is the last one.
    const retries = screen.getAllByRole('button', { name: 'Reintentar' });
    await user.click(retries[retries.length - 1] as HTMLElement);
    expect(await stockList()).toBeDefined();
  });

  it('opens the update of the medication a link asks for, with the focus on its quantity', async () => {
    render(<MemoryRouter initialEntries={['/stock?medicamento=1']}><App /></MemoryRouter>);
    const form = await screen.findByRole('form', { name: 'Actualizar el stock de Placebina' });
    await waitFor(() => expect(within(form).getByLabelText(/^Cantidad disponible/)).toHaveFocus());
    expect(within(form).getByLabelText(/^Cantidad disponible/)).toHaveValue(30);
  });

  it('ignores a link to a medication that is not in the list', async () => {
    render(<MemoryRouter initialEntries={['/stock?medicamento=99']}><App /></MemoryRouter>);
    await stockList();
    expect(screen.queryByRole('form', { name: /Actualizar el stock/ })).not.toBeInTheDocument();
  });

  it('clears an informed stock back to «Sin informar» with null', async () => {
    const user = userEvent.setup();
    updateMedication.mockResolvedValue({ ...PLACEBINA, stock_quantity: null, stock_updated_at: null });
    renderStock();
    const list = await stockList();
    await user.click(list.getByRole('button', { name: 'Actualizar stock de Placebina' }));
    const form = screen.getByRole('form', { name: 'Actualizar el stock de Placebina' });
    await user.clear(within(form).getByLabelText(/^Cantidad disponible/));
    await user.click(within(form).getByRole('button', { name: 'Guardar stock' }));

    expect(updateMedication).toHaveBeenCalledExactlyOnceWith(1, { stock_quantity: null });
    const item = list.getByRole('heading', { name: 'Placebina' }).closest('li') as HTMLElement;
    await waitFor(() => expect(item).toHaveTextContent('Cantidad disponibleSin informar'));
  });

  it('does not resend a stock that only differs in trailing zeros', async () => {
    const user = userEvent.setup();
    listMedications.mockResolvedValue([{ ...PLACEBINA, stock_quantity: '30.000' }]);
    renderStock();
    const list = await stockList();
    await user.click(list.getByRole('button', { name: 'Actualizar stock de Placebina' }));
    const form = screen.getByRole('form', { name: 'Actualizar el stock de Placebina' });
    expect(within(form).getByLabelText(/^Cantidad disponible/)).toHaveValue(30);
    await user.click(within(form).getByRole('button', { name: 'Guardar stock' }));

    expect(updateMedication).not.toHaveBeenCalled();
    await waitFor(() => expect(list.getByRole('button', { name: 'Actualizar stock de Placebina' })).toHaveFocus());
  });
});
