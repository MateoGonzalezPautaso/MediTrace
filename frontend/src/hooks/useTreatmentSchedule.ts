import { useCallback, useEffect, useState } from 'react';

import { extractErrorMessage } from '../services/errors';
import * as scheduleService from '../services/scheduleService';
import type { SchedulePayload, TreatmentSchedule } from '../types/schedule';

export interface UseTreatmentScheduleResult {
  schedule: TreatmentSchedule | null;
  isLoading: boolean;
  loadError: string | null;
  reload: () => void;
  saveSchedule: (payload: SchedulePayload) => Promise<TreatmentSchedule>;
}

export function useTreatmentSchedule(treatmentId: number): UseTreatmentScheduleResult {
  const [schedule, setSchedule] = useState<TreatmentSchedule | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    scheduleService
      .getSchedule(treatmentId)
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
  }, [treatmentId, reloadKey]);

  // Para el botón "Reintentar".
  const reload = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setReloadKey((current) => current + 1);
  }, []);

  const saveSchedule = useCallback(
    async (payload: SchedulePayload) => {
      const saved = await scheduleService.updateSchedule(treatmentId, payload);
      setSchedule(saved);
      return saved;
    },
    [treatmentId],
  );

  return { schedule, isLoading, loadError, reload, saveSchedule };
}
