import { useCallback, useEffect, useState } from 'react';

import { extractErrorMessage } from '../services/errors';
import * as medicationService from '../services/medicationService';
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
  updateMedication: (id: number, payload: MedicationPayload) => Promise<Medication>;
  removeMedication: (id: number) => Promise<void>;
}

export function useMedications(): UseMedicationsResult {
  const [medications, setMedications] = useState<Medication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Sube cada vez que se pide recargar; el efecto de abajo depende de este valor.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    medicationService
      .listMedications()
      .then((items) => {
        if (!cancelled) {
          setMedications(sortByName(items));
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(extractErrorMessage(error));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // Para el botón "Reintentar".
  const reload = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((current) => current + 1);
  }, []);

  const createMedication = useCallback(async (payload: MedicationPayload) => {
    const created = await medicationService.createMedication(payload);
    setMedications((current) => sortByName([...current, created]));
    return created;
  }, []);

  const updateMedication = useCallback(async (id: number, payload: MedicationPayload) => {
    const updated = await medicationService.updateMedication(id, payload);
    setMedications((current) =>
      sortByName(current.map((item) => (item.id === id ? updated : item))),
    );
    return updated;
  }, []);

  const removeMedication = useCallback(async (id: number) => {
    await medicationService.deleteMedication(id);
    setMedications((current) => current.filter((item) => item.id !== id));
  }, []);

  return {
    medications,
    isLoading,
    loadError,
    reload,
    createMedication,
    updateMedication,
    removeMedication,
  };
}
