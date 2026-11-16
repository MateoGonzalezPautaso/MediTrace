import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import type * as AuthServiceModule from '../src/services/authService';
import type * as TreatmentServiceModule from '../src/services/treatmentService';
import type { Medication } from '../src/types/medication';
import type { StockAlert } from '../src/types/stockAlert';

vi.mock('../src/services/catalogService', () => ({ searchCatalog: vi.fn(), addCatalogMedication: vi.fn() }));

const refreshSession = vi.hoisted(() => vi.fn());
const listMedications = vi.hoisted(() => vi.fn());
const createMedication = vi.hoisted(() => vi.fn());
const updateMedication = vi.hoisted(() => vi.fn());
const deleteMedication = vi.hoisted(() => vi.fn());
const listStockAlerts = vi.hoisted(() => vi.fn());
const listTreatments = vi.hoisted(() => vi.fn());

vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(), refreshSession,
}));
vi.mock('../src/services/medicationService', () => ({
  listMedications, createMedication, updateMedication, deleteMedication,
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

function medication(id: number, name: string, threshold: number | null = null, stock: string | null = null): Medication {
  return {
    id, name, presentation: 'Comprimidos 500 mg', stock_quantity: stock,
    stock_updated_at: stock === null ? null : '2026-10-07T00:00:00Z',
    low_stock_threshold: threshold, created_at: '2026-10-07T00:00:00Z',
  };
}

function stockAlert(overrides: Partial<StockAlert> = {}): StockAlert {
  return {
    id: 1, medication_id: 2, medication_name: 'Sintetizol', presentation: 'Comprimidos 500 mg',
    remaining_doses: 3, threshold_doses: 5, created_at: '2026-11-03T12:00:00Z', ...overrides,
  };
}

function httpError(status: number, body: unknown): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: body, status, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

function renderPage(path = '/medicamentos') {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

async function showPersonalList() {
  const tab = await screen.findByRole('tab', { name: /Mi lista/ });
  if (tab.getAttribute('aria-selected') !== 'true') await userEvent.click(tab);
  await screen.findByRole('list', { name: 'Mi lista de medicamentos' });
}

/** The stock and its threshold change in «Stock y reposición», the only place for them. */
async function openStockUpdate(user: ReturnType<typeof userEvent.setup>, name: string) {
  const list = await screen.findByRole('list', { name: 'Stock de tus medicamentos' });
  await user.click(within(list).getByRole('button', { name: `Actualizar stock de ${name}` }));
  return screen.getByRole('form', { name: `Actualizar el stock de ${name}` });
}

beforeEach(() => {
  refreshSession.mockReset().mockResolvedValue(SESSION);
  listMedications.mockReset().mockResolvedValue([medication(2, 'Sintetizol', null, '10')]);
  createMedication.mockReset();
  updateMedication.mockReset();
  deleteMedication.mockReset();
  listTreatments.mockReset().mockResolvedValue([]);
  listStockAlerts.mockReset().mockResolvedValue([]);
});

describe('Low stock on the medications page (HU20)', () => {
  it('shows a short notice that leads to Stock y reposición', async () => {
    listStockAlerts.mockResolvedValue([stockAlert()]);
    renderPage();

    const notice = await screen.findByRole('region', { name: 'Se te está acabando un medicamento' });
    expect(notice).toHaveTextContent('Sintetizol · Comprimidos 500 mg: te alcanza para 3 tomas.');
    expect(within(notice).getByRole('link', { name: 'Ver stock y reposición' })).toHaveAttribute('href', '/stock');
    // The full alerts and their actions live in «Stock y reposición».
    expect(screen.queryByRole('button', { name: /en mi lista/ })).not.toBeInTheDocument();
  });

  it('marks the low medication in Mi lista and links to its stock update', async () => {
    listStockAlerts.mockResolvedValue([stockAlert()]);
    renderPage();
    await showPersonalList();

    const item = screen.getByRole('heading', { name: 'Sintetizol' }).closest('li') as HTMLElement;
    expect(await within(item).findByText('Stock bajo: te alcanza para 3 tomas')).toBeInTheDocument();
    expect(within(item).getByRole('link', { name: 'Actualizar stock de Sintetizol' })).toHaveAttribute('href', '/stock?medicamento=2');
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Stock y reposición' })).toHaveAttribute('href', '/stock');
  });

  it('shows no notice when nothing is low', async () => {
    renderPage();
    await showPersonalList();

    expect(screen.queryByRole('region', { name: /Se te está acabando/ })).not.toBeInTheDocument();
  });

  it('keeps the stock out of the edition in Mi lista', async () => {
    const user = userEvent.setup();
    renderPage();
    await showPersonalList();

    await user.click(screen.getByRole('button', { name: 'Editar Sintetizol' }));
    const form = screen.getByRole('form', { name: 'Editar Sintetizol' });
    expect(within(form).getByLabelText(/^nombre del medicamento/i)).toBeInTheDocument();
    expect(within(form).queryByLabelText(/^cantidad disponible/i)).not.toBeInTheDocument();
    expect(within(form).queryByLabelText(/^avisarme cuando queden/i)).not.toBeInTheDocument();
  });

  it('shows the current threshold in words, also when there is none', async () => {
    listMedications.mockResolvedValue([medication(2, 'Sintetizol', 5, '10'), medication(1, 'Ácido', null)]);
    renderPage();
    await showPersonalList();

    const items = screen.getAllByRole('listitem').filter((item) => item.matches('.medication-item'));
    expect(items[0]).toHaveTextContent('Aviso de stock bajo: Sin aviso configurado (opcional)');
    expect(items[1]).toHaveTextContent('Aviso de stock bajo: Avisarme con 5 tomas o menos');
  });
});

describe('Threshold in Stock y reposición (HU20)', () => {
  it('is optional, numeric and explains that it is counted in doses and buys nothing', async () => {
    const user = userEvent.setup();
    renderPage('/stock');

    const form = await openStockUpdate(user, 'Sintetizol');
    const threshold = within(form).getByLabelText(/^avisarme cuando queden \(tomas\)/i);

    expect(threshold).not.toBeRequired();
    expect(threshold).toHaveAttribute('type', 'number');
    expect(threshold).toHaveAttribute('min', '1');
    expect(threshold).toHaveAttribute('max', '365');
    expect(threshold).toHaveValue(null);
    expect(within(form).getByText(/tratamientos activos/)).toBeInTheDocument();
    expect(within(form).getByText(/no compra nada/i)).toBeInTheDocument();
  });

  it('sends only the threshold when it is the only change, and checks the alerts again', async () => {
    const user = userEvent.setup();
    updateMedication.mockResolvedValue(medication(2, 'Sintetizol', 5, '10'));
    renderPage('/stock');

    const form = await openStockUpdate(user, 'Sintetizol');
    expect(listStockAlerts).toHaveBeenCalledTimes(1);
    await user.type(within(form).getByLabelText(/^avisarme cuando queden/i), '5');
    await user.click(within(form).getByRole('button', { name: 'Guardar stock' }));

    await screen.findByText('Se guardó el stock de «Sintetizol».');
    expect(updateMedication).toHaveBeenCalledExactlyOnceWith(2, { low_stock_threshold: 5 });
    expect(screen.getByRole('heading', { name: 'Sintetizol' }).closest('li'))
      .toHaveTextContent('Avisarme con 5 tomas o menos');
    expect(listStockAlerts).toHaveBeenCalledTimes(2);
  });

  it('prefills the saved threshold and does not resend it when unchanged', async () => {
    const user = userEvent.setup();
    listMedications.mockResolvedValue([medication(2, 'Sintetizol', 5, '10')]);
    renderPage('/stock');

    const form = await openStockUpdate(user, 'Sintetizol');
    expect(within(form).getByLabelText(/^avisarme cuando queden/i)).toHaveValue(5);
    await user.click(within(form).getByRole('button', { name: 'Guardar stock' }));

    expect(updateMedication).not.toHaveBeenCalled();
  });

  it('removes the alert by sending null when the field is cleared', async () => {
    const user = userEvent.setup();
    listMedications.mockResolvedValue([medication(2, 'Sintetizol', 5, '10')]);
    updateMedication.mockResolvedValue(medication(2, 'Sintetizol', null, '10'));
    renderPage('/stock');

    const form = await openStockUpdate(user, 'Sintetizol');
    await user.clear(within(form).getByLabelText(/^avisarme cuando queden/i));
    await user.click(within(form).getByRole('button', { name: 'Guardar stock' }));

    await screen.findByText('Se guardó el stock de «Sintetizol».');
    expect(updateMedication).toHaveBeenCalledExactlyOnceWith(2, { low_stock_threshold: null });
  });

  it('validates before calling the API and focuses the field', async () => {
    const user = userEvent.setup();
    renderPage('/stock');

    const form = await openStockUpdate(user, 'Sintetizol');
    const threshold = within(form).getByLabelText(/^avisarme cuando queden/i);
    await user.type(threshold, '400');
    await user.click(within(form).getByRole('button', { name: 'Guardar stock' }));

    expect(await within(form).findByText('Ingresá un número entero de tomas entre 1 y 365.')).toBeInTheDocument();
    expect(threshold).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(threshold).toHaveFocus());
    expect(updateMedication).not.toHaveBeenCalled();
  });

  it('marks the field a 422 points at', async () => {
    const user = userEvent.setup();
    updateMedication.mockRejectedValue(httpError(422, {
      detail: [{ type: 'less_than_equal', loc: ['body', 'low_stock_threshold'], msg: 'Input should be less than or equal to 365' }],
    }));
    renderPage('/stock');

    const form = await openStockUpdate(user, 'Sintetizol');
    await user.type(within(form).getByLabelText(/^avisarme cuando queden/i), '5');
    await user.click(within(form).getByRole('button', { name: 'Guardar stock' }));

    await waitFor(() => expect(within(form).getByLabelText(/^avisarme cuando queden/i)).toHaveAttribute('aria-invalid', 'true'));
  });
});

describe('Creating a medication with stock (HU18–HU20)', () => {
  it('creates a medication with a threshold', async () => {
    const user = userEvent.setup();
    createMedication.mockResolvedValue(medication(3, 'Nuevo sintético', 8, '20'));
    renderPage();
    await showPersonalList();

    await user.click(screen.getByRole('button', { name: 'Cargar manualmente' }));
    const form = await screen.findByRole('form', { name: 'Agregar medicamento' });
    await user.type(within(form).getByLabelText(/^nombre del medicamento/i), 'Nuevo sintético');
    await user.type(within(form).getByLabelText(/^presentación/i), 'Gotas 20 ml');
    await user.type(within(form).getByLabelText(/^cantidad disponible/i), '20');
    await user.type(within(form).getByLabelText(/^avisarme cuando queden/i), '8');
    await user.click(within(form).getByRole('button', { name: 'Agregar medicamento' }));

    await screen.findByText('Se agregó «Nuevo sintético» a tus medicamentos.');
    expect(createMedication).toHaveBeenCalledExactlyOnceWith({
      name: 'Nuevo sintético', presentation: 'Gotas 20 ml', stock_quantity: '20', low_stock_threshold: 8,
    });
  });

  it('leaves the threshold out of the payload when it is not informed', async () => {
    const user = userEvent.setup();
    createMedication.mockResolvedValue(medication(3, 'Nuevo sintético'));
    renderPage();
    await showPersonalList();

    await user.click(screen.getByRole('button', { name: 'Cargar manualmente' }));
    const form = await screen.findByRole('form', { name: 'Agregar medicamento' });
    await user.type(within(form).getByLabelText(/^nombre del medicamento/i), 'Nuevo sintético');
    await user.type(within(form).getByLabelText(/^presentación/i), 'Gotas 20 ml');
    await user.click(within(form).getByRole('button', { name: 'Agregar medicamento' }));

    await screen.findByText('Se agregó «Nuevo sintético» a tus medicamentos.');
    expect(createMedication).toHaveBeenCalledExactlyOnceWith({ name: 'Nuevo sintético', presentation: 'Gotas 20 ml' });
  });
});
