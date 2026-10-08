import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../services/authService';
import { getTreatment, listTreatments } from '../services/treatmentService';
import type { TreatmentDetail } from '../types/treatment';

const SESSION_EXPIRED_MESSAGE = 'Tu sesión expiró. Iniciá sesión de nuevo.';

export function useTreatments() {
  const { getValidAccessToken } = useAuth();
  const [treatments, setTreatments] = useState<TreatmentDetail[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    getValidAccessToken()
      .then((token) => {
        if (token === null) throw new Error(SESSION_EXPIRED_MESSAGE);
        return listTreatments(token);
      })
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
  }, [getValidAccessToken, reloadKey]);

  const reload = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((current) => current + 1);
  }, []);

  return { treatments, isLoading, loadError, reload };
}

/** `id` en null = id inválido en la URL: no se hace ningún pedido. */
export function useTreatment(id: number | null) {
  const { getValidAccessToken } = useAuth();
  const [treatment, setTreatment] = useState<TreatmentDetail | null>(null);
  const [isLoading, setIsLoading] = useState(id !== null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (id === null) return undefined;
    let cancelled = false;

    getValidAccessToken()
      .then((token) => {
        if (token === null) throw new Error(SESSION_EXPIRED_MESSAGE);
        return getTreatment(token, id);
      })
      .then((item) => {
        if (!cancelled) setTreatment(item);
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
  }, [getValidAccessToken, id, reloadKey]);

  const reload = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((current) => current + 1);
  }, []);

  return { treatment, isLoading, loadError, reload };
}