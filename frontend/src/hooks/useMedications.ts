import { useCallback, useEffect, useRef, useState } from 'react';

import { extractErrorMessage } from '../services/errors';
import * as medicationService from '../services/medicationService';
import { addCatalogMedication } from '../services/catalogService';
import type { Medication, MedicationPayload } from '../types/medication';

function sortByName(items: Medication[]): Medication[] {
  return [...items].sort((a, b) =>
    a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }),
  );
}

export interface UseMedicationsResult {
  medications: Medication[];
  isLoading: boolean;
  loadError: string | null;
  reload: () => void;
  createMedication: (payload: MedicationPayload) => Promise<Medication>;
  addFromCatalog: (id: number) => Promise<Medication>;
  updateMedication: (id: number, payload: Partial<MedicationPayload>) => Promise<Medication>;
  removeMedication: (id: number) => Promise<void>;
}

export function useMedications(): UseMedicationsResult {
  const [medications, setMedications] = useState<Medication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Successful writes that may not be reflected in an in-flight list response.
  const pendingChanges = useRef<Map<number, Medication | null> | null>(null);
  // Incrementing the key requests another list load.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const changes = new Map<number, Medication | null>();
    pendingChanges.current = changes;

    medicationService
      .listMedications()
      .then((items) => {
        if (!cancelled) {
          const merged = new Map(items.map((item) => [item.id, item]));
          for (const [id, change] of changes) {
            if (change === null) merged.delete(id);
            else merged.set(id, change);
          }
          setMedications(sortByName([...merged.values()]));
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(extractErrorMessage(error));
        }
      })
      .finally(() => {
        if (!cancelled) {
          pendingChanges.current = null;
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
      if (pendingChanges.current === changes) pendingChanges.current = null;
    };
  }, [reloadKey]);

  // Retry after a list loading failure.
  const reload = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((current) => current + 1);
  }, []);

  const createMedication = useCallback(async (payload: MedicationPayload) => {
    const created = await medicationService.createMedication(payload);
    pendingChanges.current?.set(created.id, created);
    setMedications((current) => sortByName([...current.filter((item) => item.id !== created.id), created]));
    return created;
  }, []);

  const updateMedication = useCallback(async (id: number, payload: Partial<MedicationPayload>) => {
    const updated = await medicationService.updateMedication(id, payload);
    pendingChanges.current?.set(id, updated);
    setMedications((current) =>
      sortByName(current.map((item) => (item.id === id ? updated : item))),
    );
    return updated;
  }, []);

  const addFromCatalog = useCallback(async (id: number) => {
    const added = await addCatalogMedication(id);
    pendingChanges.current?.set(added.id, added);
    setMedications((current) => sortByName([...current.filter((item) => item.id !== added.id), added]));
    return added;
  }, []);

  const removeMedication = useCallback(async (id: number) => {
    await medicationService.deleteMedication(id);
    pendingChanges.current?.set(id, null);
    setMedications((current) => current.filter((item) => item.id !== id));
  }, []);

  return {
    medications,
    isLoading,
    loadError,
    reload,
    createMedication,
    addFromCatalog,
    updateMedication,
    removeMedication,
  };
}
