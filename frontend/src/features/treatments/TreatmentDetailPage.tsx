import { ArrowLeft, Clock } from 'lucide-react';
import { useRef } from 'react';
import { Link, useParams } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useTreatment } from '../../hooks/useTreatments';
import { formatEffectiveDate } from '../../utils/date';
import { formatFrequency, formatQuantity } from '../../utils/treatment';
import { TreatmentStatusBadge } from './TreatmentStatusBadge';

export function TreatmentDetailPage() {
  const params = useParams<{ id: string }>();
  const parsed = Number(params.id);
  const id = Number.isInteger(parsed) && parsed > 0 ? parsed : null;

  // A new route starts a fresh request without displaying the previous treatment.
  return <TreatmentDetailContent key={id ?? 'invalid'} id={id} />;
}

function TreatmentDetailContent({ id }: { id: number | null }) {
  const { treatment, isLoading, loadError, reload } = useTreatment(id);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const isReady = treatment !== null && !isLoading && loadError === null;

  function handleReload() {
    headingRef.current?.focus();
    reload();
  }

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content treatment-full-page focus:outline-none">
      <Link to="/tratamientos" className="treatment-text-link">
        <ArrowLeft className="size-5 shrink-0" aria-hidden="true" />
        Volver a mis tratamientos
      </Link>

      <header className="treatment-full-heading">
        <div className="min-w-0">
          {isReady ? <p className="mb-2 text-sm font-medium text-muted">Detalle del tratamiento</p> : null}
          <h1 ref={headingRef} tabIndex={-1} className="rounded text-3xl font-semibold tracking-tight sm:text-4xl">
            {isReady ? treatment.medication.name : 'Detalle del tratamiento'}
          </h1>
          {isReady ? (
            <dl className="mt-4 space-y-3">
              <div><dt className="text-sm font-medium text-muted">Presentación</dt><dd className="mt-1">{treatment.medication.presentation}</dd></div>
              <div className="flex flex-wrap items-center gap-3"><dt className="text-sm font-medium text-muted">Estado</dt><dd><TreatmentStatusBadge treatment={treatment} /></dd></div>
            </dl>
          ) : null}
        </div>
        {isReady ? (
          <Button appearance="brand" asChild className="treatment-full-action">
            <Link to={`/tratamientos/${treatment.id}/horarios`}>
              <Clock className="size-5 shrink-0" aria-hidden="true" />
              Configurar horarios
            </Link>
          </Button>
        ) : null}
      </header>

      <div role="status" aria-atomic="true" className={isLoading ? 'mt-8 text-muted' : 'sr-only'}>
        {isLoading ? 'Cargando el tratamiento…' : isReady ? `Tratamiento cargado: ${treatment.medication.name}.` : ''}
      </div>
      {!isLoading && (id === null || (loadError === null && treatment === null)) ? (
        <div className="mt-8" role="alert">
          <Alert tone="error" title="Tratamiento no encontrado."><p>Volvé a tus tratamientos para elegir uno de la lista.</p></Alert>
        </div>
      ) : !isLoading && loadError !== null ? (
        <div className="mt-8 flex flex-col items-start gap-4" role="alert">
          <Alert tone="error" title="No pudimos cargar el tratamiento"><p>{loadError}</p></Alert>
          <Button appearance="brand" type="button" variant="secondary" onClick={handleReload}>Reintentar</Button>
        </div>
      ) : isReady ? (
        <div className="treatment-full-card">
          <section aria-labelledby="treatment-dose-title">
            <h2 id="treatment-dose-title" className="text-xl font-semibold">Datos de la toma</h2>
            <dl className="treatment-full-facts">
              <div><dt className="text-sm font-medium text-muted">Cantidad por toma</dt><dd className="mt-2 text-2xl font-semibold">{formatQuantity(treatment.quantity)}</dd></div>
              <div><dt className="text-sm font-medium text-muted">Frecuencia</dt><dd className="mt-2 text-2xl font-semibold">{formatFrequency(treatment.frequency_hours)}</dd></div>
            </dl>
          </section>
          <section aria-labelledby="treatment-period-title">
            <h2 id="treatment-period-title" className="text-xl font-semibold">Duración del tratamiento</h2>
            <dl className="treatment-full-facts">
              <div><dt className="text-sm font-medium text-muted">Fecha de inicio</dt><dd className="mt-2">{formatEffectiveDate(treatment.start_date)}</dd></div>
              <div><dt className="text-sm font-medium text-muted">Fecha de finalización</dt><dd className="mt-2">{treatment.end_date === null ? 'Sin fecha de finalización (tratamiento continuo)' : formatEffectiveDate(treatment.end_date)}</dd></div>
            </dl>
          </section>
        </div>
      ) : null}
      <footer className="agenda-footer">
        <p>MediTrace no realiza diagnósticos ni ajusta dosis. Consultá a tu profesional de salud.</p>
      </footer>
    </main>
  );
}
