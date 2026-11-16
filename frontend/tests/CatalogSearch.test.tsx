import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios, { AxiosHeaders } from 'axios';
import { axe } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CatalogSearch } from '../src/features/medications/CatalogSearch';
import { TreatmentForm } from '../src/features/treatments/TreatmentForm';
import { addCatalogMedication, searchCatalog } from '../src/services/catalogService';
import type { CatalogMedication, CatalogPage } from '../src/types/catalog';

vi.mock('../src/services/catalogService', () => ({
  searchCatalog: vi.fn(), addCatalogMedication: vi.fn(),
}));

const SOURCE = { id: 1, source_url: 'https://example.com/synthetic-catalog',
  extracted_on: '2026-10-15', imported_at: '2026-10-22T18:00:00Z', row_count: 2 };
const ITEM: CatalogMedication = {
  id: 12, source_code: '00001', name: 'Producto Inventado Alfa', laboratory: 'Laboratorio Sintético',
  pharmaceutical_form: 'COMPRIMIDO', presentation: '1 ENVASE por 20 UNIDADES',
  composition: 'SUSTANCIA FICTICIA 100 MG...', composition_is_truncated: true,
  barcode: '00000000000017', import_batch: SOURCE,
};
const PAGE: CatalogPage = { items: [ITEM], total: 1, next_offset: null, source: SOURCE };
const PERSONAL = { id: 81, name: ITEM.name, presentation: 'COMPRIMIDO · FICTICIA 100 MG · ENVASE',
  stock_quantity: null, stock_updated_at: null, low_stock_threshold: null,
  created_at: '2026-10-22T18:00:00Z', catalog_medication_id: ITEM.id };

beforeEach(() => {
  vi.mocked(searchCatalog).mockReset().mockResolvedValue(PAGE);
  vi.mocked(addCatalogMedication).mockReset().mockResolvedValue(PERSONAL);
});

function renderSearch(onSelect = vi.fn().mockResolvedValue(undefined)) {
  return { onSelect, ...render(<MemoryRouter><CatalogSearch onSelect={onSelect} /></MemoryRouter>) };
}

async function search(user: ReturnType<typeof userEvent.setup>, query = 'ficticia') {
  await user.type(screen.getByLabelText('Buscar en el catálogo'), query);
  await user.click(screen.getByRole('button', { name: 'Buscar' }));
  return screen.findByRole('list', { name: 'Presentaciones del catálogo' });
}

describe('CatalogSearch', () => {
  it('associates a short query error with the input and clears it when the person edits', async () => {
    const user = userEvent.setup();
    renderSearch();
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    const input = screen.getByLabelText('Buscar en el catálogo');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(expect.stringContaining('Escribí al menos 2 caracteres'));
    expect(input).toHaveFocus();
    expect(searchCatalog).not.toHaveBeenCalled();
    await user.type(input, 'ficticia{Enter}');
    await screen.findByRole('list', { name: 'Presentaciones del catálogo' });
    expect(input).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByText('Escribí al menos 2 caracteres para buscar.')).not.toBeInTheDocument();
  });

  it('announces an existing selection as already added instead of offering an unavailable add action', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const { container } = render(<MemoryRouter><CatalogSearch onSelect={onSelect} selectedIds={[ITEM.id]} /></MemoryRouter>);
    await search(user);
    const added = screen.getByRole('button', { name: /^Ya agregado:/ });
    expect(added).toBeDisabled();
    expect(added).toHaveAccessibleName(expect.stringContaining(ITEM.name));
    expect(screen.getByText('En tu lista')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Agregar a mis medicamentos:/ })).not.toBeInTheDocument();
    await user.click(added);
    expect(onSelect).not.toHaveBeenCalled();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('keeps the current page visible and blocks selection while the next page loads', async () => {
    const user = userEvent.setup();
    let resolve: (page: CatalogPage) => void = () => { throw new Error('No pending page'); };
    vi.mocked(searchCatalog).mockResolvedValueOnce({ ...PAGE, total: 21, next_offset: 20 })
      .mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    renderSearch();
    await search(user);
    await user.click(screen.getByRole('button', { name: 'Siguientes' }));
    expect(screen.getByRole('list', { name: 'Presentaciones del catálogo' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText(ITEM.name)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Agregar a mis medicamentos:/ })).toBeDisabled();
    expect(screen.getByText('Buscando presentaciones…')).toBeInTheDocument();
    await act(async () => { resolve({ ...PAGE, items: [{ ...ITEM, id: 13 }], total: 21 }); });
    const count = await screen.findByText('Mostrando 21 a 21 de 21 presentaciones.');
    await waitFor(() => expect(count).toHaveFocus());
    expect(screen.getByRole('list', { name: 'Presentaciones del catálogo' })).toHaveAttribute('aria-busy', 'false');
    expect(screen.getByRole('button', { name: /^Agregar a mis medicamentos:/ })).toBeEnabled();
  });

  it('shows product identity, incomplete data and dated provenance with keyboard selection', async () => {
    const user = userEvent.setup();
    const { container, onSelect } = renderSearch();
    expect(searchCatalog).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Buscar en el catálogo'), 'ficticia{Enter}');
    await screen.findByRole('list', { name: 'Presentaciones del catálogo' });
    expect(searchCatalog).toHaveBeenCalledWith('ficticia', 0, expect.any(AbortSignal));
    expect(screen.getByText(/Composición incompleta/)).toBeInTheDocument();
    expect(screen.getByText(/15 de octubre de 2026/)).toBeInTheDocument();
    expect(screen.getByText('Código de barras: 00000000000017')).toBeInTheDocument();
    const add = screen.getByRole('button', { name: /^Agregar a mis medicamentos:/ });
    add.focus();
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(ITEM);
    await screen.findByText(/Se agregó a tus medicamentos/);
    await waitFor(() => expect(screen.getByLabelText('Buscar en el catálogo')).toHaveFocus());
    expect((await axe(container)).violations).toEqual([]);
  });

  it('paginates on the server and can return to the previous page', async () => {
    const user = userEvent.setup();
    vi.mocked(searchCatalog).mockResolvedValueOnce({ ...PAGE, total: 21, next_offset: 20 });
    renderSearch();
    await search(user);
    await user.click(screen.getByRole('button', { name: 'Siguientes' }));
    await waitFor(() => expect(searchCatalog).toHaveBeenLastCalledWith('ficticia', 20, expect.any(AbortSignal)));
    await user.click(await screen.findByRole('button', { name: 'Anteriores' }));
    await waitFor(() => expect(searchCatalog).toHaveBeenLastCalledWith('ficticia', 0, expect.any(AbortSignal)));
  });

  it('discards late responses after the search text changes', async () => {
    const user = userEvent.setup();
    let resolve: (page: CatalogPage) => void = () => { throw new Error('No pending search'); };
    vi.mocked(searchCatalog).mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    renderSearch();
    await user.type(screen.getByLabelText('Buscar en el catálogo'), 'vieja{Enter}');
    await user.clear(screen.getByLabelText('Buscar en el catálogo'));
    await user.type(screen.getByLabelText('Buscar en el catálogo'), 'nueva');
    await act(async () => { resolve(PAGE); });
    expect(screen.queryByText(ITEM.name)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Agregar a mis medicamentos:/ })).not.toBeInTheDocument();
  });

  it('reports an empty search and allows retry after a network failure', async () => {
    const user = userEvent.setup();
    vi.mocked(searchCatalog).mockRejectedValueOnce(new Error('Synthetic failure'))
      .mockResolvedValueOnce({ ...PAGE, items: [], total: 0 });
    renderSearch();
    await user.type(screen.getByLabelText('Buscar en el catálogo'), 'ficticia{Enter}');
    await screen.findByText(/Podés volver a buscar/);
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByText(/No encontramos presentaciones/)).toBeInTheDocument();
  });

  it('focuses the consent error, preserves results and never claims a failed selection succeeded', async () => {
    const user = userEvent.setup();
    const failure = new axios.AxiosError('Synthetic failure', 'ERR_BAD_REQUEST', undefined, undefined, {
      data: { detail: 'Aceptá las condiciones vigentes.', code: 'consent_required' },
      status: 403, statusText: '', headers: {}, config: { headers: new AxiosHeaders() },
    });
    renderSearch(vi.fn().mockRejectedValue(failure));
    await search(user);
    await user.click(screen.getByRole('button', { name: /^Agregar a mis medicamentos:/ }));
    const message = await screen.findByText('Aceptá las condiciones vigentes.');
    await waitFor(() => expect(message.closest('[tabindex="-1"]')).toHaveFocus());
    expect(screen.getByRole('link', { name: /privacidad y consentimiento/i })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Presentaciones del catálogo' })).toBeInTheDocument();
    expect(screen.queryByText(/Se agregó a tus medicamentos/)).not.toBeInTheDocument();
  });

  it('selects a catalog product in an empty treatment form without submitting or changing dosage', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const { container } = render(<MemoryRouter><TreatmentForm medications={[]} onSubmit={onSubmit} /></MemoryRouter>);
    const trigger = screen.getByRole('button', { name: 'Buscar el medicamento en el catálogo' });
    await user.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Elegir un medicamento del catálogo' });
    expect(screen.getByLabelText('Buscar en el catálogo')).toHaveFocus();
    expect((await axe(container)).violations).toEqual([]);
    await search(user);
    await user.click(screen.getByRole('button', { name: /^Usar en el tratamiento:/ }));
    await waitFor(() => expect(screen.getByLabelText(/^Medicamento/)).toHaveValue('81'));
    expect(dialog).not.toBeInTheDocument();
    expect(addCatalogMedication).toHaveBeenCalledExactlyOnceWith(12);
    expect(screen.getByLabelText(/^Cantidad por toma/)).toHaveValue(null);
    expect(screen.getByLabelText(/^Frecuencia/)).toHaveValue(null);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/Presentación seleccionada para el tratamiento:/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Buscar otro medicamento en el catálogo' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Medicamento/)).toHaveFocus());
    expect((await axe(container)).violations).toEqual([]);
  });

  it('disables treatment submission while the selected presentation is being saved', async () => {
    const user = userEvent.setup();
    let resolve: (value: typeof PERSONAL) => void = () => { throw new Error('No pending addition'); };
    vi.mocked(addCatalogMedication).mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const onSubmit = vi.fn();
    render(<MemoryRouter><TreatmentForm medications={[]} onSubmit={onSubmit} /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: 'Buscar el medicamento en el catálogo' }));
    await search(user);
    await user.click(screen.getByRole('button', { name: /^Usar en el tratamiento:/ }));
    expect(screen.getByRole('button', { name: 'Crear tratamiento' })).toBeDisabled();
    // The search cannot be closed while the presentation is being added.
    expect(screen.getByRole('button', { name: 'Cerrar la búsqueda' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Elegir un medicamento del catálogo' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Cantidad por toma/)).toBeDisabled();
    await act(async () => { resolve(PERSONAL); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Crear tratamiento' })).toBeEnabled());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('closes the treatment catalog search with Escape and returns the focus to its button', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><TreatmentForm medications={[PERSONAL]} onSubmit={vi.fn()} /></MemoryRouter>);
    const trigger = screen.getByRole('button', { name: 'Buscar otro medicamento en el catálogo' });
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Elegir un medicamento del catálogo' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(searchCatalog).not.toHaveBeenCalled();
  });
});
