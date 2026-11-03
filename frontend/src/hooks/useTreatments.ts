import { useCallback, useEffect, useState } from 'react';

import { extractErrorMessage, getErrorStatus } from '../services/errors';
import { getTreatment, listTreatments } from '../services/treatmentService';
import type { TreatmentDetail } from '../types/treatment';

export function useTreatments() {
  const [treatments, setTreatments] = useState<TreatmentDetail[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    listTreatments()
      .then((items) => {
        if (!cancelled) setTreatments(items);
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(extractErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const reload = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((current) => current + 1);
  }, []);

  return { treatments, isLoading, loadError, reload };
}

/** `id` en null = id inválido en la URL: no se hace ningún pedido. */
export function useTreatment(id: number | null) {
  const [treatment, setTreatment] = useState<TreatmentDetail | null>(null);
  const [isLoading, setIsLoading] = useState(id !== null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (id === null) return undefined;
    let cancelled = false;

    getTreatment(id)
      .then((item) => {
        if (!cancelled) setTreatment(item);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // Deleted or of another account: «not found», not a retry that cannot work.
        if (getErrorStatus(error) === 404) setTreatment(null);
        else setLoadError(extractErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  const reload = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((current) => current + 1);
  }, []);

  return { treatment, isLoading, loadError, reload };
}
