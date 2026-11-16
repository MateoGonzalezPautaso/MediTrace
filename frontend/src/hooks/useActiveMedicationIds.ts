import { useEffect, useState } from 'react';

import { listTreatments } from '../services/treatmentService';

/**
 * Medications used by an active treatment, or null while unknown (loading or
 * failed). Only for explanations on screen: the API keeps deciding what is allowed.
 */
export function useActiveMedicationIds(): ReadonlySet<number> | null {
  const [ids, setIds] = useState<ReadonlySet<number> | null>(null);
  useEffect(() => {
    let current = true;
    listTreatments()
      .then((treatments) => {
        if (current) setIds(new Set(treatments.filter((item) => item.is_active).map((item) => item.medication.id)));
      })
      // Without the list the screens just skip the explanation.
      .catch(() => undefined);
    return () => { current = false; };
  }, []);
  return ids;
}
