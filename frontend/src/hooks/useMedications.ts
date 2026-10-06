import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../context/AuthContext';
import * as medicationService from '../services/medicationService';
import { extractErrorMessage } from '../services/authService';
import type { Medication, MedicationPayload } from '../types/medication';

const SESSION_EXPIRED_MESSAGE = 'Tu sesión expiró. Iniciá sesión de nuevo.';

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
  const { getValidAccessToken } = useAuth();
  const [medications, setMedications] = useState<Medication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Sube cada vez que se pide recargar; el efecto de abajo depende de este valor.
  const [reloadKey, setReloadKey] = useState(0);

  const withToken = useCallback(
    async <T>(request: (token: string) => Promise<T>): Promise<T> => {
      const token = await getValidAccessToken();
      if (token === null) {
        throw new Error(SESSION_EXPIRED_MESSAGE);
      }
      return request(token);
    },
    [getValidAccessToken],
  );

  useEffect(() => {
    let cancelled = false;

    withToken(medicationService.listMedications)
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
  }, [withToken, reloadKey]);

  // Para el botón "Reintentar".
  const reload = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((current) => current + 1);
  }, []);

  const createMedication = useCallback(
    async (payload: MedicationPayload) => {
      const created = await withToken((token) =>
        medicationService.createMedication(token, payload),
      );
      setMedications((current) => sortByName([...current, created]));
      return created;
    },
    [withToken],
  );

  const updateMedication = useCallback(
    async (id: number, payload: MedicationPayload) => {
      const updated = await withToken((token) =>
        medicationService.updateMedication(token, id, payload),
      );
      setMedications((current) =>
        sortByName(current.map((item) => (item.id === id ? updated : item))),
      );
      return updated;
    },
    [withToken],
  );

  const removeMedication = useCallback(
    async (id: number) => {
      await withToken((token) => medicationService.deleteMedication(token, id));
      setMedications((current) => current.filter((item) => item.id !== id));
    },
    [withToken],
  );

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