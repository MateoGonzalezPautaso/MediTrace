import { ArrowLeft, Clock } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useTreatment } from '../../hooks/useTreatments';
import { formatEffectiveDate } from '../../utils/date';
import { formatFrequency, formatQuantity } from '../../utils/treatment';
import { TreatmentStatusBadge } from './TreatmentStatusBadge';

const BACK_LINK_CLASSES =
  'inline-flex min-h-11 items-center gap-2 rounded font-semibold text-blue-800 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800';

export function TreatmentDetailPage() {
  const params = useParams<{ id: string }>();
  const parsed = Number(params.id);
  const id = Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  const { treatment, isLoading, loadError, reload } = useTreatment(id);

  const rows = treatment
    ? [
        ['Medicamento', treatment.medication.name],
        ['Presentación', treatment.medication.presentation],
        ['Cantidad por toma', formatQuantity(treatment.quantity)],
        ['Frecuencia', formatFrequency(treatment.frequency_hours)],
        ['Fecha de inicio', formatEffectiveDate(treatment.start_date)],
        [
          'Fecha de finalización',
          treatment.end_date === null
            ? 'Sin fecha de finalización (tratamiento continuo)'
            : formatEffectiveDate(treatment.end_date),
        ],
      ]
    : [];

  return (
    <main id="contenido-principal" className="mx-auto w-full max-w-3xl px-4 py-10">
      <Link to="/tratamientos" className={BACK_LINK_CLASSES}>
        <ArrowLeft className="size-5" aria-hidden="true" />
        Volver a mis tratamientos
      </Link>

      {treatment && !isLoading && loadError === null ? (
        <h1 className="mt-6 break-words text-2xl font-bold text-slate-900">
          {treatment.medication.name}
        </h1>
      ) : (
        // Every state keeps a page heading, so screen reader users can orient
        // themselves while loading or after an error.
        <h1 className="mt-6 text-2xl font-bold text-slate-900">Detalle del tratamiento</h1>
      )}

      {isLoading ? (
        <p aria-live="polite" className="mt-8 text-slate-700">
          Cargando el tratamiento…
        </p>
      ) : id === null ? (
        <div className="mt-8">
          <Alert tone="error" title="Tratamiento no encontrado." />
        </div>
      ) : loadError !== null ? (
        <div className="mt-8 flex flex-col items-start gap-4">
          <Alert tone="error" title="No pudimos cargar el tratamiento">
            <p>{loadError}</p>
          </Alert>
          <Button type="button" variant="secondary" onClick={reload}>
            Reintentar
          </Button>
        </div>
      ) : treatment ? (
        <>
          <dl className="mt-8 divide-y divide-slate-200 rounded-xl bg-white px-6 shadow-sm ring-1 ring-slate-300">
            {rows.map(([label, value]) => (
              <div key={label} className="grid gap-1 py-4 sm:grid-cols-3 sm:gap-4">
                <dt className="font-semibold text-slate-700">{label}</dt>
                <dd className="break-words text-slate-900 sm:col-span-2">{value}</dd>
              </div>
            ))}
            <div className="grid gap-1 py-4 sm:grid-cols-3 sm:gap-4">
              <dt className="font-semibold text-slate-700">Estado</dt>
              <dd className="sm:col-span-2">
                <TreatmentStatusBadge treatment={treatment} />
              </dd>
            </div>
          </dl>

          <div className="mt-6">
            <Button asChild variant="secondary" className="w-full sm:w-auto">
              <Link to={`/tratamientos/${treatment.id}/horarios`}>
                <Clock className="size-5" aria-hidden="true" />
                Configurar horarios
              </Link>
            </Button>
          </div>
        </>
      ) : null}
    </main>
  );
}