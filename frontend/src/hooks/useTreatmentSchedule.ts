import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../services/authService';
import * as scheduleService from '../services/scheduleService';
import type { SchedulePayload, TreatmentSchedule } from '../types/schedule';

const SESSION_EXPIRED_MESSAGE = 'Tu sesión expiró. Iniciá sesión de nuevo.';

export interface UseTreatmentScheduleResult {
  schedule: TreatmentSchedule | null;
  isLoading: boolean;
  loadError: string | null;
  reload: () => void;
  saveSchedule: (payload: SchedulePayload) => Promise<TreatmentSchedule>;
}

export function useTreatmentSchedule(treatmentId: number): UseTreatmentScheduleResult {
  const { getValidAccessToken } = useAuth();
  const [schedule, setSchedule] = useState<TreatmentSchedule | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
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

    withToken((token) => scheduleService.getSchedule(token, treatmentId))
      .then((loaded) => {
        if (!cancelled) {
          setSchedule(loaded);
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
  }, [withToken, treatmentId, reloadKey]);

  // Para el botón "Reintentar".
  const reload = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((current) => current + 1);
  }, []);

  const saveSchedule = useCallback(
    async (payload: SchedulePayload) => {
      const saved = await withToken((token) =>
        scheduleService.updateSchedule(token, treatmentId, payload),
      );
      setSchedule(saved);
      return saved;
    },
    [withToken, treatmentId],
  );

  return { schedule, isLoading, loadError, reload, saveSchedule };
}
