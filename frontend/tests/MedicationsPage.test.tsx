import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../src/App';
import { MedicationItem } from '../src/features/medications/MedicationItem';
import {
  NAME_MAX_LENGTH,
  PRESENTATION_MAX_LENGTH,
  validateMedicationForm,
} from '../src/hooks/useMedicationForm';
import type * as AuthServiceModule from '../src/services/authService';
import type * as TreatmentServiceModule from '../src/services/treatmentService';
import type { Medication } from '../src/types/medication';
import { addCatalogMedication, searchCatalog } from '../src/services/catalogService';
import type { CatalogMedication } from '../src/types/catalog';

vi.mock('../src/services/catalogService', () => ({ searchCatalog: vi.fn(), addCatalogMedication: vi.fn() }));

const refreshSession = vi.hoisted(() => vi.fn());
const listMedications = vi.hoisted(() => vi.fn());
const createMedication = vi.hoisted(() => vi.fn());
const updateMedication = vi.hoisted(() => vi.fn());
const deleteMedication = vi.hoisted(() => vi.fn());

vi.mock('../src/services/authService', async (importOriginal) => ({
  ...await importOriginal<typeof AuthServiceModule>(), refreshSession,
}));
vi.mock('../src/services/medicationService', () => ({
  listMedications, createMedication, updateMedication, deleteMedication,
}));
const listStockAlerts = vi.hoisted(() => vi.fn());
vi.mock('../src/services/stockAlertService', () => ({ listStockAlerts }));
const listTreatments = vi.hoisted(() => vi.fn());vi.mock('../src/services/treatmentService', async (importOriginal) => ({
  ...await importOriginal<typeof TreatmentServiceModule>(), listTreatments,
}));

const SESSION = {
  user: { id: 'synthetic-user', full_name: 'Persona Sintética', email: 'persona@example.invalid',
    is_active: true, created_at: '2026-10-07T00:00:00Z' },
  token: { access_token: 'synthetic-token', token_type: 'bearer', expires_in: 900 },
};

const CONSENT_REQUIRED_DETAIL =
  'Para cargar o modificar datos de salud necesitás aceptar las condiciones de privacidad vigentes.';

function medication(
  id: number,
  name: string,
  presentation = 'Comprimidos 500 mg',
  stock: string | null = null,
): Medication {
  return {
    id,
    name,
    presentation,
    stock_quantity: stock,
    stock_updated_at: stock === null ? null : '2026-10-07T00:00:00Z',
    low_stock_threshold: null,
    created_at: '2026-10-07T00:00:00Z',
  };
}

function httpError(status: number, body: unknown): Error {
  return new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data: body, status, statusText: '', headers: {}, config: { headers: {} },
  } as never);
}

const CONSENT_REQUIRED = () => httpError(403, { detail: CONSENT_REQUIRED_DETAIL, code: 'consent_required' });

function renderPage() {
  return render(<MemoryRouter initialEntries={['/medicamentos']}><App /></MemoryRouter>);
}

function listItemOf(element: HTMLElement): HTMLLIElement {
  const item = element.closest('li');
  if (item === null) throw new Error('The element is not inside a list item.');
  return item;
}

async function showPersonalList() {
  const tab = await screen.findByRole('tab', { name: /Mi lista/ });
  if (tab.getAttribute('aria-selected') !== 'true') await userEvent.click(tab);
}

async function waitForList() {
  await showPersonalList();
  return screen.findByRole('list', { name: 'Mi lista de medicamentos' });
}

async function openManualForm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Cargar manualmente' }));
  return screen.findByRole('form', { name: 'Agregar medicamento' });
}

beforeEach(() => {
  vi.mocked(searchCatalog).mockReset();
  vi.mocked(addCatalogMedication).mockReset();
  refreshSession.mockReset().mockResolvedValue(SESSION);
  listMedications.mockReset().mockResolvedValue([
    medication(2, 'Sintetizol'), medication(1, 'Ácido sintético', 'Jarabe 120 ml'),
  ]);
  createMedication.mockReset();
  updateMedication.mockReset();
  deleteMedication.mockReset();
  listTreatments.mockReset().mockResolvedValue([]);
  listStockAlerts.mockReset().mockResolvedValue([]);

});

describe('validateMedicationForm', () => {
  it('asks for both fields', () => {
    expect(validateMedicationForm({ name: '  ', presentation: '', stock_quantity: '', low_stock_threshold: '' })).toEqual({
      name: 'Ingresá el nombre del medicamento.',
      presentation: 'Ingresá la presentación del medicamento.',
    });
  });

  it('applies the backend limits to the trimmed values', () => {
    expect(validateMedicationForm({
      name: ` ${'a'.repeat(NAME_MAX_LENGTH)} `,
      presentation: ` ${'b'.repeat(PRESENTATION_MAX_LENGTH)} `,
      stock_quantity: '',
      low_stock_threshold: '',
    })).toEqual({});
    expect(validateMedicationForm({
      name: 'a'.repeat(NAME_MAX_LENGTH + 1),
      presentation: 'b'.repeat(PRESENTATION_MAX_LENGTH + 1),
      stock_quantity: '',
      low_stock_threshold: '',
    })).toEqual({
      name: `El nombre no puede superar los ${NAME_MAX_LENGTH} caracteres.`,
      presentation: `La presentación no puede superar los ${PRESENTATION_MAX_LENGTH} caracteres.`,
    });
  });

  it('accepts an empty or zero stock and rejects invalid quantities', () => {
    const base = { name: 'Sintetizol', presentation: 'Comprimidos 500 mg' };

    expect(validateMedicationForm({ ...base, stock_quantity: '', low_stock_threshold: '' })).toEqual({});
    expect(validateMedicationForm({ ...base, stock_quantity: '0', low_stock_threshold: '' })).toEqual({});
    expect(validateMedicationForm({ ...base, stock_quantity: '20.500', low_stock_threshold: '' })).toEqual({});
    expect(validateMedicationForm({ ...base, stock_quantity: '999999999.999', low_stock_threshold: '' })).toEqual({});
    expect(validateMedicationForm({ ...base, stock_quantity: '-1', low_stock_threshold: '' })).toEqual({
      stock_quantity: 'Ingresá una cantidad válida, mayor o igual a 0.',
    });
    expect(validateMedicationForm({ ...base, stock_quantity: '1,5', low_stock_threshold: '' })).toEqual({
      stock_quantity: 'Ingresá una cantidad válida, mayor o igual a 0.',
    });
    expect(validateMedicationForm({ ...base, stock_quantity: '1.2345', low_stock_threshold: '' })).toEqual({
      stock_quantity: 'La cantidad puede tener hasta 3 decimales.',
    });
    expect(validateMedicationForm({ ...base, stock_quantity: '1000000000', low_stock_threshold: '' })).toEqual({
      stock_quantity: 'La cantidad supera la precisión permitida.',
    });
    expect(validateMedicationForm({ ...base, stock_quantity: '1234567890123', low_stock_threshold: ''})).toEqual({
      stock_quantity: 'La cantidad supera la precisión permitida.',
    });
  });
});

it('distinguishes imported and manual records and keeps the imported product identity complete', async () => {
  const imported: Medication = {
    ...medication(3, 'Producto Inventado Alfa', 'Descripción combinada de origen'),
    catalog_medication_id: 12,
    catalog_snapshot: {
      source_code: '00001', laboratory: 'Laboratorio Sintético', pharmaceutical_form: 'CÁPSULA FICTICIA',
      presentation: 'ENVASE SINTÉTICO '.repeat(20).trim(), composition: 'SUSTANCIA FICTICIA 100 MG...',
      composition_is_truncated: true, barcode: null, source_url: 'https://example.com/catalog',
      extracted_on: '2026-10-15', import_batch_id: 1,
    },
  };
  listMedications.mockResolvedValue([imported, medication(1, 'Registro manual sintético')]);
  const { container } = renderPage();
  await waitForList();
  const item = listItemOf(await screen.findByRole('heading', { name: imported.name }));
  expect(within(item).getByText('Catálogo VNM')).toBeInTheDocument();
  expect(within(item).getByText('Solo lectura')).toBeInTheDocument();
  expect(within(item).getByText('SUSTANCIA FICTICIA 100 MG...')).toBeInTheDocument();
  expect(within(item).getByText('CÁPSULA FICTICIA')).toBeInTheDocument();
  expect(within(item).getByText('ENVASE SINTÉTICO '.repeat(20).trim())).toBeInTheDocument();
  expect(within(item).getByText('Laboratorio Sintético')).toBeInTheDocument();
  expect(within(item).getByText(/Composición incompleta/)).toBeInTheDocument();
  expect(within(item).getByRole('button', { name: /^Editar/ })).toBeInTheDocument();
  expect(within(item).getByRole('button', { name: /^Eliminar/ })).toBeInTheDocument();
  const manual = listItemOf(screen.getByRole('heading', { name: 'Registro manual sintético' }));
  expect(within(manual).getByText('Carga manual')).toBeInTheDocument();
  expect(within(manual).getByRole('button', { name: /^Editar/ })).toBeInTheDocument();
  expect((await axe(container)).violations).toEqual([]);
});

describe('MedicationsPage', () => {
  it.each(['/medicamentos', '/medicamentos/', '/MEDICAMENTOS'])('uses the approved tabs and manual dialog from %s', async (path) => {
    const user = userEvent.setup();
    const { container } = render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
    const catalogTab = await screen.findByRole('tab', { name: 'Catálogo argentino' });
    expect(catalogTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('link', { name: 'Medicamentos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1');
    expect(screen.queryByRole('form', { name: 'Agregar medicamento' })).not.toBeInTheDocument();
    catalogTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: /Mi lista/ })).toHaveFocus();
    expect(screen.getByRole('tab', { name: /Mi lista/ })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Home}');
    expect(catalogTab).toHaveFocus();
    expect(screen.getByLabelText('Buscar un medicamento')).toBeVisible();
    const form = await openManualForm(user);
    expect(screen.getByRole('dialog', { name: 'Cargar un medicamento manualmente' })).toBeInTheDocument();
    expect(within(form).getByLabelText(/^nombre del medicamento/i)).toHaveFocus();
    expect(within(form).getByLabelText(/^presentación/i)).toHaveAccessibleDescription(expect.stringContaining('no es la cantidad indicada para cada toma'));
    expect((await axe(container)).violations).toEqual([]);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cargar manualmente' })).toHaveFocus();
  });

  it('takes the personal empty state back to catalog search', async () => {
    const user = userEvent.setup();
    listMedications.mockResolvedValue([]);
    const { container } = renderPage();
    await showPersonalList();
    await screen.findByRole('heading', { name: 'Todavía no registraste medicamentos' });
    await user.click(screen.getByRole('button', { name: 'Buscar en el catálogo' }));
    expect(screen.getByLabelText('Buscar un medicamento')).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Catálogo argentino' })).toHaveAttribute('aria-selected', 'true');
    expect((await axe(container)).violations).toEqual([]);
  });

  it.each([false, true])('keeps a newly created medication when a late list response arrives (includes creation: %s)', async (includesCreated) => {
    const user = userEvent.setup();
    let resolveList: (items: Medication[]) => void = () => { throw new Error('List request has not started.'); };
    listMedications.mockImplementation(() => new Promise<Medication[]>((resolve) => { resolveList = resolve; }));
    createMedication.mockResolvedValue(medication(3, 'Nuevo sintético', 'Gotas 20 ml'));
    renderPage();
    await screen.findByRole('tab', { name: 'Catálogo argentino' });
    const form = await openManualForm(user);
    await user.type(within(form).getByLabelText(/^nombre del medicamento/i), 'Nuevo sintético');
    await user.type(within(form).getByLabelText(/^presentación/i), 'Gotas 20 ml');
    await user.click(within(form).getByRole('button', { name: 'Agregar medicamento' }));
    expect(await screen.findByText('Se agregó «Nuevo sintético» a tus medicamentos.')).toBeInTheDocument();
    resolveList([medication(1, 'Ácido sintético'), ...(includesCreated ? [medication(3, 'Nuevo sintético', 'Gotas 20 ml')] : [])]);
    const list = await waitForList();
    expect(within(list).getByRole('heading', { name: 'Nuevo sintético' })).toBeInTheDocument();
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  });

  it('lists the medications sorted by name and has no axe violations', async () => {
    const { container } = renderPage();
    const list = await waitForList();
    const names = within(list).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);

    expect(names).toEqual(['Ácido sintético', 'Sintetizol']);
    expect(listMedications).toHaveBeenCalledOnce();
    expect(document.title).toBe('Medicamentos | MediTrace');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('creates a medication, closes the dialog and focuses the updated personal list', async () => {
    const user = userEvent.setup();
    createMedication.mockResolvedValue(medication(3, 'Nuevo sintético', 'Gotas 20 ml'));
    renderPage();
    await waitForList();

    const form = await openManualForm(user);
    await user.type(within(form).getByLabelText(/^nombre del medicamento/i), '  Nuevo sintético ');
    await user.type(within(form).getByLabelText(/^presentación/i), 'Gotas 20 ml');
    await user.click(within(form).getByRole('button', { name: 'Agregar medicamento' }));

    expect(await screen.findByText('Se agregó «Nuevo sintético» a tus medicamentos.')).toBeInTheDocument();
    expect(createMedication).toHaveBeenCalledExactlyOnceWith({ name: 'Nuevo sintético', presentation: 'Gotas 20 ml' });
    expect(within(screen.getByRole('list')).getByRole('heading', { name: 'Nuevo sintético' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Mi lista/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Medicamentos registrados' })).toHaveFocus();
  });

  it('creates a medication with the informed stock and shows it in the list', async () => {
    const user = userEvent.setup();
    createMedication.mockResolvedValue(medication(3, 'Nuevo sintético', 'Gotas 20 ml', '20.5'));
    renderPage();
    await waitForList();

    const form = await openManualForm(user);
    await user.type(within(form).getByLabelText(/^nombre del medicamento/i), 'Nuevo sintético');
    await user.type(within(form).getByLabelText(/^presentación/i), 'Gotas 20 ml');
    const stock = within(form).getByLabelText(/^cantidad disponible/i);
    expect(stock).not.toBeRequired();
    await user.type(stock, '20.5');
    await user.click(within(form).getByRole('button', { name: 'Agregar medicamento' }));

    expect(await screen.findByText('Se agregó «Nuevo sintético» a tus medicamentos.')).toBeInTheDocument();
    expect(createMedication).toHaveBeenCalledExactlyOnceWith({
      name: 'Nuevo sintético',
      presentation: 'Gotas 20 ml',
      stock_quantity: '20.5',
    });
    const item = listItemOf(screen.getByRole('heading', { name: 'Nuevo sintético' }));
    expect(item).toHaveTextContent('Cantidad disponible: 20,5 unidades');
  });

  it('shows the current stock in words and never invents a quantity', async () => {
    listMedications.mockResolvedValue([
      medication(1, 'Con stock', 'Comprimidos 500 mg', '20.000'),
      medication(2, 'Sin unidades', 'Jarabe 120 ml', '0'),
      medication(3, 'Sin informar', 'Gotas 20 ml'),
      medication(4, 'Una unidad', 'Ampollas 1 ml', '1.000'),
    ]);
    renderPage();
    const list = await waitForList();

    const stocked = listItemOf(within(list).getByRole('heading', { name: 'Con stock' }));
    expect(stocked).toHaveTextContent('Cantidad disponible: 20 unidades');
    const empty = listItemOf(within(list).getByRole('heading', { name: 'Sin unidades' }));
    expect(empty).toHaveTextContent('Cantidad disponible: 0 unidades (no queda ninguna)');
    const uninformed = listItemOf(within(list).getByRole('heading', { name: 'Sin informar' }));
    expect(uninformed).toHaveTextContent('Cantidad disponible: Sin informar');
    const single = listItemOf(within(list).getByRole('heading', { name: 'Una unidad' }));
    expect(single).toHaveTextContent('Cantidad disponible: 1 unidad');
  });

  it('validates before calling the API and focuses the first invalid field', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await waitForList();

    const form = await openManualForm(user);
    await user.click(within(form).getByRole('button', { name: 'Agregar medicamento' }));

    expect(await within(form).findByText('Revisá los campos marcados para poder continuar.')).toBeInTheDocument();
    expect(within(form).getByText('Ingresá el nombre del medicamento.')).toBeInTheDocument();
    expect(within(form).getByLabelText(/^nombre del medicamento/i)).toHaveFocus();
    expect(within(form).getByLabelText(/^nombre del medicamento/i)).toHaveAttribute('aria-invalid', 'true');
    expect(createMedication).not.toHaveBeenCalled();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('marks the field a 422 points at and focuses it', async () => {
    const user = userEvent.setup();
    createMedication.mockRejectedValue(httpError(422, {
      detail: [{ type: 'string_too_long', loc: ['body', 'presentation'], msg: 'Debe tener como máximo 100 caracteres.' }],
    }));
    renderPage();
    await waitForList();

    const form = await openManualForm(user);
    await user.type(within(form).getByLabelText(/^nombre del medicamento/i), 'Nuevo sintético');
    await user.type(within(form).getByLabelText(/^presentación/i), 'Gotas 20 ml');
    await user.click(within(form).getByRole('button', { name: 'Agregar medicamento' }));

    const presentation = within(form).getByLabelText(/^presentación/i);
    await waitFor(() => expect(presentation).toHaveFocus());
    expect(presentation).toHaveAttribute('aria-invalid', 'true');
    expect(presentation).toHaveAccessibleDescription(expect.stringContaining('Debe tener como máximo 100 caracteres.'));
    expect(within(form).getByText('Presentación: debe tener como máximo 100 caracteres.')).toBeInTheDocument();
    expect(within(form).getByLabelText(/^nombre del medicamento/i)).toHaveAttribute('aria-invalid', 'false');
  });

  it('marks the stock field a 422 points at and focuses it', async () => {
    const user = userEvent.setup();
    const serverMessage = 'La cantidad indicada no es válida.';
    createMedication.mockRejectedValue(httpError(422, {
      detail: [{ type: 'value_error', loc: ['body', 'stock_quantity'], msg: serverMessage }],
    }));
    renderPage();
    await waitForList();

    const form = await openManualForm(user);
    await user.type(within(form).getByLabelText(/^nombre del medicamento/i), 'Nuevo sintético');
    await user.type(within(form).getByLabelText(/^presentación/i), 'Gotas 20 ml');
    await user.type(within(form).getByLabelText(/^cantidad disponible/i), '5');
    await user.click(within(form).getByRole('button', { name: 'Agregar medicamento' }));

    const stock = within(form).getByLabelText(/^cantidad disponible/i);
    await waitFor(() => expect(stock).toHaveFocus());
    expect(stock).toHaveAttribute('aria-invalid', 'true');
    expect(stock).toHaveAccessibleDescription(expect.stringContaining(serverMessage));
    expect(within(form).getByText(`Cantidad disponible: ${serverMessage.charAt(0).toLowerCase()}${serverMessage.slice(1)}`)).toBeInTheDocument();
  });

  it('shows the consent message and a link to accept it when the API asks for consent', async () => {
    const user = userEvent.setup();
    createMedication.mockRejectedValue(CONSENT_REQUIRED());
    const { container } = renderPage();
    await waitForList();

    const form = await openManualForm(user);
    await user.type(within(form).getByLabelText(/^nombre del medicamento/i), 'Nuevo sintético');
    await user.type(within(form).getByLabelText(/^presentación/i), 'Gotas 20 ml');
    await user.click(within(form).getByRole('button', { name: 'Agregar medicamento' }));

    expect(await within(form).findByText(CONSENT_REQUIRED_DETAIL)).toBeInTheDocument();
    expect(within(form).getByRole('link', { name: /privacidad y consentimiento/i })).toHaveAttribute('href', '/privacidad');
    // The fields were disabled while sending: the focus goes to the alert, not to <body>.
    const alert = within(form).getByText(CONSENT_REQUIRED_DETAIL).closest('[tabindex="-1"]');
    await waitFor(() => expect(alert).toHaveFocus());
    // The typed data is kept so it can be saved after accepting.
    expect(within(form).getByLabelText(/^nombre del medicamento/i)).toHaveValue('Nuevo sintético');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('edits a medication and returns the focus to its edit button', async () => {
    const user = userEvent.setup();
    updateMedication.mockResolvedValue(medication(2, 'Sintetizol', 'Comprimidos 1 g'));
    renderPage();
    await waitForList();

    await user.click(screen.getByRole('button', { name: 'Editar Sintetizol' }));
    const form = screen.getByRole('form', { name: 'Editar Sintetizol' });
    expect(within(form).getByLabelText(/^nombre del medicamento/i)).toHaveFocus();
    const presentation = within(form).getByLabelText(/^presentación/i);
    await user.clear(presentation);
    await user.type(presentation, 'Comprimidos 1 g');
    await user.click(within(form).getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Se guardaron los cambios de «Sintetizol».')).toBeInTheDocument();
    expect(updateMedication).toHaveBeenCalledExactlyOnceWith(2, { presentation: 'Comprimidos 1 g' });
    expect(screen.getByText('Comprimidos 1 g')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Editar Sintetizol' })).toHaveFocus());
  });

  it('does not call the API when the edition has no changes', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitForList();

    await user.click(screen.getByRole('button', { name: 'Editar Sintetizol' }));
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(updateMedication).not.toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Editar Sintetizol' })).toBeInTheDocument();
  });

  it('updates only the stock, leaving the name and presentation out of the payload', async () => {
    const user = userEvent.setup();
    updateMedication.mockResolvedValue(medication(2, 'Sintetizol', 'Comprimidos 500 mg', '12.5'));
    renderPage();
    await waitForList();

    await user.click(screen.getByRole('button', { name: 'Editar Sintetizol' }));
    const form = screen.getByRole('form', { name: 'Editar Sintetizol' });
    const stock = within(form).getByLabelText(/^cantidad disponible/i);
    expect(stock).toHaveValue(null);
    await user.type(stock, '12.5');
    await user.click(within(form).getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Se guardaron los cambios de «Sintetizol».')).toBeInTheDocument();
    expect(updateMedication).toHaveBeenCalledExactlyOnceWith(2, { stock_quantity: '12.5' });
    expect(listItemOf(screen.getByRole('heading', { name: 'Sintetizol' }))).toHaveTextContent(
      'Cantidad disponible: 12,5 unidades',
    );
  });

  it('clears an informed stock back to "Sin informar"', async () => {
    const user = userEvent.setup();
    listMedications.mockResolvedValue([
      medication(2, 'Sintetizol', 'Comprimidos 500 mg', '20.000'),
    ]);
    updateMedication.mockResolvedValue(medication(2, 'Sintetizol', 'Comprimidos 500 mg', null));
    renderPage();
    await waitForList();

    await user.click(screen.getByRole('button', { name: 'Editar Sintetizol' }));
    const form = screen.getByRole('form', { name: 'Editar Sintetizol' });
    const stock = within(form).getByLabelText(/^cantidad disponible/i);
    expect(stock).toHaveValue(20);
    await user.clear(stock);
    await user.click(within(form).getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Se guardaron los cambios de «Sintetizol».')).toBeInTheDocument();
    expect(updateMedication).toHaveBeenCalledExactlyOnceWith(2, { stock_quantity: null });
    expect(listItemOf(screen.getByRole('heading', { name: 'Sintetizol' }))).toHaveTextContent(
      'Cantidad disponible: Sin informar',
    );
  });

  it('does not resend a stock that only differs in trailing zeros', async () => {
    const user = userEvent.setup();
    listMedications.mockResolvedValue([
      medication(2, 'Sintetizol', 'Comprimidos 500 mg', '20.000'),
    ]);
    renderPage();
    await waitForList();

    await user.click(screen.getByRole('button', { name: 'Editar Sintetizol' }));
    const form = screen.getByRole('form', { name: 'Editar Sintetizol' });
    expect(within(form).getByLabelText(/^cantidad disponible/i)).toHaveValue(20);
    await user.click(within(form).getByRole('button', { name: 'Guardar cambios' }));

    expect(updateMedication).not.toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Editar Sintetizol' })).toBeInTheDocument();
  });

  it('asks for confirmation, starts on the safe option and can cancel', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await waitForList();

    await user.click(screen.getByRole('button', { name: 'Eliminar Sintetizol' }));
    const confirmation = screen.getByRole('group', { name: 'Confirmar eliminación de Sintetizol' });
    expect(within(confirmation).getByText(/Si lo usaste en tratamientos finalizados, ese historial se conserva/)).toBeInTheDocument();
    expect(within(confirmation).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    expect((await axe(container)).violations).toEqual([]);

    await user.click(within(confirmation).getByRole('button', { name: 'Cancelar' }));
    expect(deleteMedication).not.toHaveBeenCalled();
    // The focus goes back to the button that opened the confirmation.
    expect(screen.getByRole('button', { name: 'Eliminar Sintetizol' })).toHaveFocus();
  });

  it('cancels the deletion with Escape and returns the focus to its button', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitForList();

    await user.click(screen.getByRole('button', { name: 'Eliminar Sintetizol' }));
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('group', { name: /confirmar eliminación/i })).not.toBeInTheDocument();
    expect(deleteMedication).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Eliminar Sintetizol' })).toHaveFocus();
  });

  it('cancels an edition with Escape and returns the focus to its edit button', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitForList();

    await user.click(screen.getByRole('button', { name: 'Editar Sintetizol' }));
    const form = screen.getByRole('form', { name: 'Editar Sintetizol' });
    await user.type(within(form).getByLabelText(/^presentación/i), ' recubiertos');
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('form', { name: 'Editar Sintetizol' })).not.toBeInTheDocument();
    expect(updateMedication).not.toHaveBeenCalled();
    const item = listItemOf(screen.getByRole('heading', { level: 3, name: 'Sintetizol' }));
    expect(within(item).getByText('Comprimidos 500 mg')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Editar Sintetizol' })).toHaveFocus());
  });

  it('deletes after confirming and moves the focus to the list heading', async () => {
    const user = userEvent.setup();
    deleteMedication.mockResolvedValue(undefined);
    renderPage();
    await waitForList();

    await user.click(screen.getByRole('button', { name: 'Eliminar Sintetizol' }));
    await user.click(screen.getByRole('button', { name: 'Sí, eliminar' }));

    expect(await screen.findByText('Se eliminó «Sintetizol».')).toBeInTheDocument();
    expect(deleteMedication).toHaveBeenCalledExactlyOnceWith(2);
    expect(screen.queryByRole('heading', { name: 'Sintetizol' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Medicamentos registrados' })).toHaveFocus();
  });

  it('says right away that a medication of an active treatment cannot be deleted (A11Y-5)', async () => {
    const user = userEvent.setup();
    listTreatments.mockResolvedValue([
      { id: 9, medication: medication(2, 'Sintetizol'), is_active: true },
      { id: 8, medication: medication(1, 'Ácido sintético', 'Jarabe 120 ml'), is_active: false },
    ]);
    listStockAlerts.mockReset().mockResolvedValue([]);
    const { container } = renderPage();
    await waitForList();
    await waitFor(() => expect(listTreatments).toHaveBeenCalled());

    await user.click(screen.getByRole('button', { name: 'Eliminar Sintetizol' }));
    const group = await screen.findByRole('group', { name: 'No se puede eliminar Sintetizol' });
    expect(within(group).getByText(/se usa en un tratamiento activo/)).toBeInTheDocument();
    expect(within(group).queryByRole('button', { name: 'Sí, eliminar' })).not.toBeInTheDocument();
    expect(within(group).getByRole('link', { name: 'Tratamientos' })).toHaveAttribute('href', '/tratamientos');
    expect((await axe(container)).violations).toEqual([]);
    await user.click(within(group).getByRole('button', { name: 'Entendido' }));
    expect(screen.getByRole('button', { name: 'Eliminar Sintetizol' })).toHaveFocus();
    expect(deleteMedication).not.toHaveBeenCalled();

    // A medication of a finished treatment still asks to confirm.
    await user.click(screen.getByRole('button', { name: 'Eliminar Ácido sintético' }));
    expect(screen.getByRole('button', { name: 'Sí, eliminar' })).toBeInTheDocument();
  });

  it('keeps the medication and explains why when it is used in an active treatment', async () => {
    const user = userEvent.setup();
    const detail = 'No se puede eliminar un medicamento que forma parte de un tratamiento activo.';
    deleteMedication.mockRejectedValue(httpError(409, { detail }));
    const { container } = renderPage();
    await waitForList();

    await user.click(screen.getByRole('button', { name: 'Eliminar Sintetizol' }));
    await user.click(screen.getByRole('button', { name: 'Sí, eliminar' }));

    expect(await screen.findByText(detail)).toBeInTheDocument();
    const item = listItemOf(screen.getByRole('heading', { level: 3, name: 'Sintetizol' }));
    expect(within(item).getByText(detail)).toBeInTheDocument();
    // The confirmation closed: the focus goes to the explanation, not to a button.
    await waitFor(() => expect(within(item).getByText(detail).closest('[tabindex="-1"]')).toHaveFocus());
    expect(screen.queryByRole('group', { name: /confirmar eliminación/i })).not.toBeInTheDocument();
    // Not a consent problem: no link to the consent screen inside the item.
    expect(within(item).queryByRole('link')).not.toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('allows retry when the list cannot be loaded', async () => {
    const user = userEvent.setup();
    listMedications.mockRejectedValueOnce(new axios.AxiosError('Network Error', 'ERR_NETWORK'));
    renderPage();
    await showPersonalList();

    expect(await screen.findByText(/No pudimos conectar con el servidor/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await waitForList()).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Medicamentos registrados' })).toHaveFocus();
    expect(listMedications).toHaveBeenCalledTimes(2);
  });
});

describe('Catalog medication workspace', () => {
  const source = { id: 1, source_url: 'https://example.com/synthetic-catalog', extracted_on: '2026-10-15', imported_at: '2026-10-22T00:00:00Z', row_count: 1 };
  const product: CatalogMedication = { id: 12, source_code: '00001', name: 'Producto Alfa', laboratory: 'Laboratorio Demo',
    pharmaceutical_form: 'Comprimidos', presentation: 'Caja de 30 unidades', composition: 'Compuesto de ejemplo 100 mg...',
    composition_is_truncated: true, barcode: '00000000000017', import_batch: source };

  it('offers manual entry only after a successful empty search, preserving the query on cancel', async () => {
    const user = userEvent.setup();
    vi.mocked(searchCatalog).mockRejectedValueOnce(new Error('Falla sintética'))
      .mockResolvedValueOnce({ items: [], total: 0, next_offset: null, source });
    const { container } = renderPage();
    const input = await screen.findByLabelText('Buscar un medicamento');
    expect(screen.queryByRole('region', { name: 'Sin coincidencias' })).not.toBeInTheDocument();
    await user.type(input, 'Producto inexistente{Enter}');
    await screen.findByText(/Podés volver a buscar/);
    expect(screen.queryByRole('region', { name: 'Sin coincidencias' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    const empty = await screen.findByRole('region', { name: 'Sin coincidencias' });
    expect(screen.getByText('No encontramos presentaciones para «Producto inexistente».')).toHaveFocus();
    const manual = within(empty).getByRole('button', { name: 'Cargar manualmente' });
    await user.click(manual);
    const dialog = screen.getByRole('dialog');
    const name = within(dialog).getByLabelText(/^Nombre del medicamento/);
    expect(name).toHaveValue('Producto inexistente');
    expect(name).toHaveFocus();
    expect(within(dialog).getByLabelText(/^Presentación/)).toHaveValue('');
    expect(createMedication).not.toHaveBeenCalled();
    expect((await axe(container)).violations).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(manual).toHaveFocus();
    expect(input).toHaveValue('Producto inexistente');
    expect(searchCatalog).toHaveBeenCalledTimes(2);
  });

  it('saves a manually entered presentation from the empty search into the personal list', async () => {
    const user = userEvent.setup();
    vi.mocked(searchCatalog).mockResolvedValue({ items: [], total: 0, next_offset: null, source });
    createMedication.mockResolvedValue(medication(3, 'Producto inexistente', 'Envase de ejemplo'));
    renderPage();
    await user.type(await screen.findByLabelText('Buscar un medicamento'), 'Producto inexistente{Enter}');
    await user.click(within(await screen.findByRole('region', { name: 'Sin coincidencias' })).getByRole('button', { name: 'Cargar manualmente' }));
    await user.type(screen.getByLabelText(/^Presentación/), 'Envase de ejemplo');
    await user.click(screen.getByRole('button', { name: 'Agregar medicamento' }));
    await screen.findByRole('heading', { name: 'Producto inexistente' });
    expect(createMedication).toHaveBeenCalledExactlyOnceWith({ name: 'Producto inexistente', presentation: 'Envase de ejemplo' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Medicamentos registrados' })).toHaveFocus();
  });

  it('compares presentations, expands details and keeps search results across tabs after adding', async () => {
    const user = userEvent.setup();
    vi.mocked(searchCatalog).mockResolvedValue({ items: [product], total: 1, next_offset: null, source });
    vi.mocked(addCatalogMedication).mockResolvedValue({ ...medication(4, product.name), catalog_medication_id: product.id });
    const { container } = renderPage();
    await user.type(await screen.findByLabelText('Buscar un medicamento'), 'Producto Alfa{Enter}');
    const list = await screen.findByRole('list', { name: 'Presentaciones del catálogo' });
    expect(within(list).getByText('Caja de 30 unidades')).toBeVisible();
    expect(within(list).getByText('Laboratorio Demo')).toBeVisible();
    expect(within(list).getByText(/Composición incompleta/)).toBeVisible();
    expect(screen.queryByText('Código de barras: 00000000000017')).not.toBeInTheDocument();
    const details = within(list).getByRole('button', { name: /^Ver detalles:/ });
    await user.click(details);
    expect(details).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Código de barras: 00000000000017')).toBeVisible();
    details.focus();
    await user.keyboard('{Escape}');
    expect(details).toHaveAttribute('aria-expanded', 'false');
    expect(details).toHaveFocus();
    await user.click(within(list).getByRole('button', { name: /^Agregar a mi lista:/ }));
    expect(await screen.findByRole('button', { name: /^Ya agregado:/ })).toBeDisabled();
    expect(addCatalogMedication).toHaveBeenCalledExactlyOnceWith(12);
    expect(screen.getByText('En tu lista')).toBeVisible();
    await user.click(screen.getByRole('tab', { name: /Mi lista/ }));
    expect(await screen.findByRole('heading', { name: product.name })).toBeVisible();
    await user.click(screen.getByRole('tab', { name: 'Catálogo argentino' }));
    expect(screen.getByLabelText('Buscar un medicamento')).toHaveValue('Producto Alfa');
    expect(searchCatalog).toHaveBeenCalledOnce();
    expect((await axe(container)).violations).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));
    expect(screen.getByLabelText('Buscar un medicamento')).toHaveValue('');
    expect(screen.getByLabelText('Buscar un medicamento')).toHaveFocus();
    expect(screen.queryByRole('list', { name: 'Presentaciones del catálogo' })).not.toBeInTheDocument();
  });

  it('prevents closing or duplicating a pending manual save', async () => {
    const user = userEvent.setup();
    let finish: (value: Medication) => void = () => { throw new Error('No pending save'); };
    createMedication.mockImplementation(() => new Promise<Medication>((resolve) => { finish = resolve; }));
    renderPage();
    await screen.findByRole('tab', { name: 'Catálogo argentino' });
    const form = await openManualForm(user);
    await user.type(within(form).getByLabelText(/^Nombre del medicamento/), 'Producto de ejemplo');
    await user.type(within(form).getByLabelText(/^Presentación/), 'Envase de ejemplo');
    await user.click(within(form).getByRole('button', { name: 'Agregar medicamento' }));
    expect(screen.getByRole('button', { name: 'Cerrar carga manual' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(createMedication).toHaveBeenCalledOnce();
    await act(async () => { finish(medication(4, 'Producto de ejemplo', 'Envase de ejemplo')); });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Producto de ejemplo' })).toBeVisible();
  });
});

describe('MedicationItem', () => {
  function renderItem(onDelete = vi.fn(), onUpdate = vi.fn()) {
    render(
      <MemoryRouter>
        <ul>
          <MedicationItem medication={medication(5, 'Sintetizol')} onUpdate={onUpdate} onDelete={onDelete} />
        </ul>
      </MemoryRouter>,
    );
    return { onDelete, onUpdate };
  }

  it('links to the consent screen when deleting requires consent', async () => {
    const user = userEvent.setup();
    const { onDelete } = renderItem(vi.fn().mockRejectedValue(CONSENT_REQUIRED()));

    await user.click(screen.getByRole('button', { name: 'Eliminar Sintetizol' }));
    await user.click(screen.getByRole('button', { name: 'Sí, eliminar' }));

    expect(await screen.findByText(CONSENT_REQUIRED_DETAIL)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /privacidad y consentimiento/i })).toHaveAttribute('href', '/privacidad');
    expect(onDelete).toHaveBeenCalledExactlyOnceWith(medication(5, 'Sintetizol'));
  });

  it('shows the consent link when an edition requires consent', async () => {
    const user = userEvent.setup();
    renderItem(vi.fn(), vi.fn().mockRejectedValue(CONSENT_REQUIRED()));

    await user.click(screen.getByRole('button', { name: 'Editar Sintetizol' }));
    await user.type(screen.getByLabelText(/^presentación/i), ' recubiertos');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText(CONSENT_REQUIRED_DETAIL)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /privacidad y consentimiento/i })).toHaveAttribute('href', '/privacidad');
    expect(screen.getByLabelText(/^presentación/i)).toHaveValue('Comprimidos 500 mg recubiertos');
    await waitFor(() => expect(screen.getByText(CONSENT_REQUIRED_DETAIL).closest('[tabindex="-1"]')).toHaveFocus());
  });

  it('disables both options while the deletion is pending', async () => {
    const user = userEvent.setup();
    renderItem(vi.fn(() => new Promise<void>(() => undefined)));

    await user.click(screen.getByRole('button', { name: 'Eliminar Sintetizol' }));
    await user.click(screen.getByRole('button', { name: 'Sí, eliminar' }));

    expect(screen.getByRole('button', { name: 'Eliminando…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
  });

  it('shows the stock of a catalog medication and edits only that value', async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const imported: Medication = {
      ...medication(6, 'Producto de catálogo', 'Caja de 30', '3.000'),
      catalog_medication_id: 12,
    };
    render(
      <MemoryRouter>
        <ul>
          <MedicationItem medication={imported} onUpdate={onUpdate} onDelete={vi.fn()} />
        </ul>
      </MemoryRouter>,
    );

    const item = listItemOf(screen.getByRole('heading', { name: imported.name }));
    expect(item).toHaveTextContent('Cantidad disponible: 3 unidades');
    expect(within(item).getByText('Solo lectura')).toBeInTheDocument();

    await user.click(within(item).getByRole('button', { name: `Editar ${imported.name}` }));
    const name = screen.getByLabelText(/^nombre del medicamento/i);
    const presentation = screen.getByLabelText(/^presentación/i);
    const stock = screen.getByLabelText(/^cantidad disponible/i);
    expect(name).toHaveAttribute('readonly');
    expect(presentation).toHaveAttribute('readonly');
    expect(stock).not.toHaveAttribute('readonly');
    expect(stock).toHaveFocus();

    await user.clear(stock);
    await user.type(stock, '4');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(onUpdate).toHaveBeenCalledExactlyOnceWith(6, { stock_quantity: '4' });
  });
});
