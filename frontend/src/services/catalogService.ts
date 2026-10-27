import type { CatalogPage } from '../types/catalog';
import type { Medication } from '../types/medication';
import { api } from './api';

export async function searchCatalog(query: string, offset: number, signal: AbortSignal): Promise<CatalogPage> {
  const response = await api.get<CatalogPage>('/medication-catalog', {
    params: { q: query, offset, limit: 20 }, signal,
  });
  return response.data;
}

export async function addCatalogMedication(catalogMedicationId: number): Promise<Medication> {
  const response = await api.post<Medication>('/medications/from-catalog', {
    catalog_medication_id: catalogMedicationId,
  });
  return response.data;
}
