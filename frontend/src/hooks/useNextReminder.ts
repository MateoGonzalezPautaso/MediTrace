import { useCallback, useEffect, useState } from 'react';

import { extractErrorMessage } from '../services/errors';
import { getNextReminder } from '../services/reminderService';
import type { NextReminder } from '../types/reminder';

/** Próxima toma que se va a recordar (HU11). `refreshKey` vuelve a consultarla, p. ej. tras registrar o posponer una toma. */
export function useNextReminder(refreshKey: unknown = null) {
  const [next, setNext] = useState<NextReminder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getNextReminder()
      .then((loaded) => {
        if (cancelled) return;
        setNext(loaded);
        setError(null);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(extractErrorMessage(failure));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey, refreshKey]);

  const reload = useCallback(() => {
    setError(null);
    setNext(null);
    setReloadKey((current) => current + 1);
  }, []);

  return { next, isLoading: next === null && error === null, error, reload };
}
