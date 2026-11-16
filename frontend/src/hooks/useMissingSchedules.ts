import { useEffect, useState } from 'react';

import { getSchedule } from '../services/scheduleService';
import type { TreatmentDetail } from '../types/treatment';

/**
 * Ids of the active, fixed-frequency treatments that still have no times.
 * The list endpoint does not include the schedule, so each one is read from
 * `GET /treatments/{id}/schedule`. A failed read marks nothing: the card only
 * flags what is known to be missing, and the detail shows its own error.
 */
export function useMissingSchedules(treatments: TreatmentDetail[]): ReadonlySet<number> {
  const [missing, setMissing] = useState<ReadonlySet<number>>(() => new Set());
  const candidates = treatments
    .filter((item) => item.status === 'active' && item.schedule_type !== 'as_needed')
    .map((item) => item.id);
  const key = candidates.join(',');

  useEffect(() => {
    let cancelled = false;
    const ids = key === '' ? [] : key.split(',').map(Number);
    void Promise.allSettled(ids.map(async (id) => ({ id, schedule: await getSchedule(id) }))).then((results) => {
      if (cancelled) return;
      const next = new Set<number>();
      for (const result of results) {
        if (result.status === 'fulfilled' && result.value.schedule.times.length === 0) next.add(result.value.id);
      }
      setMissing(next);
    });
    return () => { cancelled = true; };
  }, [key]);

  return missing;
}
