import { Pill } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '../../components/ui/Button';
import type { TreatmentDetail } from '../../types/treatment';
import { formatFrequency, formatPeriod, formatQuantity } from '../../utils/treatment';
import { TreatmentStatusBadge } from './TreatmentStatusBadge';

export function TreatmentCard({ treatment }: { treatment: TreatmentDetail }) {
  const { medication } = treatment;

  return (
    <li className="flex flex-col gap-4 rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-300">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <Pill className="mt-1 size-5 shrink-0 text-blue-800" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="break-words text-lg font-semibold text-slate-900">
              {medication.name}
            </h3>
            <p className="break-words text-slate-700">{medication.presentation}</p>
          </div>
        </div>
        <TreatmentStatusBadge treatment={treatment} />
      </div>

      <dl className="grid gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-sm font-semibold text-slate-700">Cantidad por toma</dt>
          <dd className="text-slate-900">{formatQuantity(treatment.quantity)}</dd>
        </div>
        <div>
          <dt className="text-sm font-semibold text-slate-700">Frecuencia</dt>
          <dd className="text-slate-900">{formatFrequency(treatment.frequency_hours)}</dd>
        </div>
        <div>
          <dt className="text-sm font-semibold text-slate-700">Período</dt>
          <dd className="text-slate-900">{formatPeriod(treatment)}</dd>
        </div>
      </dl>

      <div>
        <Button asChild variant="secondary" className="w-full sm:w-auto">
          <Link
            to={`/tratamientos/${treatment.id}`}
            aria-label={`Ver detalle de ${medication.name}`}
          >
            Ver detalle
          </Link>
        </Button>
      </div>
    </li>
  );
}