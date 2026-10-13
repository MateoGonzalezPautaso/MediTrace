import { useCallback, useEffect, useState } from 'react';

import { getDayDoses } from '../services/doseService';
import { extractErrorMessage } from '../services/errors';
import type { DayDoses } from '../types/dose';

interface DayDosesResult {
  /** Fecha y número de recarga que respondió: si no coinciden con los actuales, está cargando. */
  key: string;
  day: DayDoses | null;
  error: string | null;
}

/** Tomas del día elegido en la agenda. Mientras llega otra fecha no se muestran las de la anterior. */
export function useDayDoses(date: string) {
  const [result, setResult] = useState<DayDosesResult | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const key = `${date}#${reloadKey}`;

  useEffect(() => {
    let cancelled = false;
    getDayDoses(date)
      .then((day) => {
        if (!cancelled) setResult({ key, day, error: null });
      })
      .catch((error: unknown) => {
        if (!cancelled) setResult({ key, day: null, error: extractErrorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [date, key]);

  const reload = useCallback(() => setReloadKey((current) => current + 1), []);

  const settled = result !== null && result.key === key ? result : null;
  return {
    day: settled?.day ?? null,
    isLoading: settled === null,
    loadError: settled?.error ?? null,
    reload,
  };
}
