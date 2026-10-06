import { useCallback, useEffect, useState } from 'react';

import { fetchPrivacyNotice } from '../services/consentService';
import type { PrivacyNotice } from '../types/consent';

// El aviso es el paso previo a la aceptación: si no se puede leer, tampoco se
// puede crear la cuenta, así que el mensaje tiene que explicar esa consecuencia.
export const NOTICE_LOAD_ERROR_MESSAGE =
  'No pudimos cargar las condiciones de privacidad, así que hoy no se puede crear una cuenta. Intentá de nuevo en unos instantes.';

export interface UsePrivacyNoticeResult {
  notice: PrivacyNotice | null;
  isLoading: boolean;
  loadError: string | null;
  reload: () => void;
}

export function usePrivacyNotice(): UsePrivacyNoticeResult {
  const [notice, setNotice] = useState<PrivacyNotice | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    fetchPrivacyNotice()
      .then((data) => {
        if (!cancelled) {
          setNotice(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNotice(null);
          setLoadError(NOTICE_LOAD_ERROR_MESSAGE);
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
  }, [attempt]);

  // El reintento se dispara desde la UI, así que la resincronización de estado se
  // hace acá y no en el effect (que solo debe leer el resultado del fetch).
  const reload = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setNotice(null);
    setAttempt((current) => current + 1);
  }, []);

  return { notice, isLoading, loadError, reload };
}
