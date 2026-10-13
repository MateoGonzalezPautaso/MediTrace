import { CheckCircle2, Circle, Clock3, MinusCircle } from 'lucide-react';

import type { DoseStatus } from '../../types/dose';

/** Ícono y estilo de cada estado: el texto siempre acompaña al color (WCAG 1.4.1). */
export const DOSE_STATUS_STYLES: Record<DoseStatus, { label: string; Icon: typeof Circle; className: string }> = {
  taken: { label: 'Realizada', Icon: CheckCircle2, className: 'agenda-status-done' },
  skipped: { label: 'Omitida', Icon: MinusCircle, className: 'agenda-status-skipped' },
  postponed: { label: 'Pospuesta', Icon: Clock3, className: 'agenda-status-delayed' },
  not_registered: { label: 'No registrada', Icon: Circle, className: 'agenda-status-pending' },
};

/** Orden del recuento «El día en registros», como en el wireframe. */
export const DOSE_STATUS_ORDER: DoseStatus[] = ['taken', 'skipped', 'postponed', 'not_registered'];
