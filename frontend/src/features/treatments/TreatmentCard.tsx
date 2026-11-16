import { ArrowRight, Clock } from 'lucide-react';

import type { TreatmentDetail } from '../../types/treatment';
import { formatFrequency, formatPeriod, formatQuantity } from '../../utils/treatment';

interface TreatmentCardProps {
  treatment: TreatmentDetail;
  selected: boolean;
  onSelect: () => void;
  row: number;
  /** Active fixed treatment without times: it generates no doses until they are set. */
  missingSchedule?: boolean;
}

export function TreatmentCard({ treatment, selected, onSelect, row, missingSchedule = false }: TreatmentCardProps) {
  const pendingId = `treatment-${treatment.id}-pending`;
  return (
    <article className="treatment-card" data-selected={selected} style={{ gridRow: row }}>
      <div className="treatment-card-meta">
        <p className="text-sm font-semibold text-focus">
          {treatment.status_label} · {treatment.is_continuous ? 'Continuo' : 'Temporal'}
        </p>
        {missingSchedule ? (
          <span id={pendingId} className="treatment-pending-badge">
            <Clock size={16} strokeWidth={2.25} className="shrink-0" aria-hidden="true" />
            Sin horarios
          </span>
        ) : null}
      </div>
      <h3 className="mt-2 text-xl font-semibold">{treatment.medication.name}</h3>
      <p className="mt-1 text-sm text-muted">{treatment.medication.presentation}</p>
      <p className="mt-2">
        Cantidad por toma: {formatQuantity(treatment.quantity)} · {formatFrequency(treatment.frequency_hours)}
      </p>
      <p className="mt-2 text-sm text-muted">{formatPeriod(treatment)}</p>
      <button
        type="button"
        className="treatment-detail-button"
        aria-label={`Ver detalle de ${treatment.medication.name}`}
        aria-describedby={missingSchedule ? pendingId : undefined}
        aria-expanded={selected}
        aria-controls={selected ? 'treatment-detail' : undefined}
        onClick={onSelect}
      >
        {selected ? 'Detalle abierto' : 'Ver detalle'}
        {!selected ? <ArrowRight size={17} aria-hidden="true" /> : null}
      </button>
    </article>
  );
}
