import { ArrowLeft, Clock, Pencil } from 'lucide-react';
import { useCallback, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useTreatment } from '../../hooks/useTreatments';
import { useTreatmentSchedule } from '../../hooks/useTreatmentSchedule';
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
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const restoreHeadingFocus = useRef(false);
  const isReady = treatment !== null && !isLoading && loadError === null;

  const attachHeading = useCallback((heading: HTMLHeadingElement | null) => {
    headingRef.current = heading;
    if (heading && restoreHeadingFocus.current) {
      heading.focus();
      restoreHeadingFocus.current = false;
    }
  }, []);

  function handleReload() {
    headingRef.current?.focus();
    restoreHeadingFocus.current = true;
    reload();
  }

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content treatment-full-page focus:outline-none">
      <Link to="/tratamientos" className="treatment-text-link">
        <ArrowLeft className="size-5 shrink-0" aria-hidden="true" />
        Volver a mis tratamientos
      </Link>
      {isReady ? (
        <LoadedTreatment treatment={treatment} headingRef={attachHeading} />
      ) : (
        <>
          <h1 ref={attachHeading} tabIndex={-1} className="mt-6 rounded text-3xl font-semibold tracking-tight sm:text-4xl">
            Detalle del tratamiento
          </h1>
          {isLoading ? null : id === null || (loadError === null && treatment === null) ? (
            <div className="mt-8" role="alert">
              <Alert tone="error" title="Tratamiento no encontrado."><p>Volvé a tus tratamientos para elegir uno de la lista.</p></Alert>
            </div>
          ) : (
            <div className="mt-8 flex flex-col items-start gap-4" role="alert">
              <Alert tone="error" title="No pudimos cargar el tratamiento"><p>{loadError}</p></Alert>
              <Button appearance="brand" type="button" variant="secondary" onClick={handleReload}>Reintentar</Button>
            </div>
          )}
        </>
      )}
      <div role="status" aria-atomic="true" className={isLoading ? 'mt-8 text-muted' : 'sr-only'}>
        {isLoading ? 'Cargando el tratamiento…' : isReady ? `Tratamiento cargado: ${treatment.medication.name}.` : ''}
      </div>
      <footer className="agenda-footer">
        <p>MediTrace no realiza diagnósticos ni ajusta dosis. Consultá a tu profesional de salud.</p>
      </footer>
    </main>
  );
}

function LoadedTreatment({ treatment, headingRef }: {
  treatment: NonNullable<ReturnType<typeof useTreatment>['treatment']>;
  headingRef: (heading: HTMLHeadingElement | null) => void;
}) {
  const { schedule, isLoading, loadError, reload } = useTreatmentSchedule(treatment.id);
  const hasNoSchedule = !isLoading && loadError === null && schedule !== null && schedule.times.length === 0;
  const canConfigure = treatment.schedule_type !== 'as_needed' && !isLoading && loadError === null && schedule !== null && !hasNoSchedule;

  return (
    <>
      <header className="treatment-full-heading">
        <div className="min-w-0">
          <p className="mb-2 text-sm font-medium text-muted">Detalle del tratamiento</p>
          <h1 ref={headingRef} tabIndex={-1} className="rounded text-3xl font-semibold tracking-tight sm:text-4xl">{treatment.medication.name}</h1>
          <dl className="mt-4 space-y-3">
            <div><dt className="text-sm font-medium text-muted">Presentación</dt><dd className="mt-1">{treatment.medication.presentation}</dd></div>
            <div className="flex flex-wrap items-center gap-3"><dt className="text-sm font-medium text-muted">Estado</dt><dd><TreatmentStatusBadge treatment={treatment} /></dd></div>
          </dl>
        </div>
        <div className="treatment-full-actions">
          {treatment.status === 'active' ? (
            <Button appearance="brand" variant="secondary" asChild className="treatment-full-action">
              <Link to={`/tratamientos/${treatment.id}/editar`}>
                <Pencil className="size-5 shrink-0" aria-hidden="true" />
                Editar tratamiento
              </Link>
            </Button>
          ) : null}
          {canConfigure ? (
            <Button appearance="brand" asChild className="treatment-full-action">
              <Link to={`/tratamientos/${treatment.id}/horarios`}>
                <Clock className="size-5 shrink-0" aria-hidden="true" />
                Configurar horarios
              </Link>
            </Button>
          ) : null}
        </div>
      </header>

      <div className="treatment-full-card">
        <section aria-labelledby="treatment-dose-title">
          <h2 id="treatment-dose-title" className="text-xl font-semibold">Datos de la toma</h2>
          <dl className="treatment-full-facts">
            <div><dt className="text-sm font-medium text-muted">Cantidad por toma</dt><dd className="mt-2 text-2xl font-semibold">{formatQuantity(treatment.quantity)}</dd></div>
            <div><dt className="text-sm font-medium text-muted">Frecuencia</dt><dd className="mt-2 text-2xl font-semibold">{formatFrequency(treatment.frequency_hours)}</dd></div>
          </dl>
        </section>
        <div className="mt-5" aria-live="polite" aria-busy={isLoading}>
          {treatment.schedule_type === 'as_needed' ? <p>Sin horarios fijos. Registrá cada toma desde la agenda.</p> : isLoading ? <p className="text-muted">Cargando los horarios…</p> : loadError !== null ? (
            <div className="flex flex-col items-start gap-3">
              <Alert tone="error" title="No pudimos cargar los horarios"><p>{loadError}</p></Alert>
              <Button appearance="brand" variant="secondary" onClick={reload}>Reintentar horarios</Button>
            </div>
          ) : hasNoSchedule ? (
            <div className="treatment-schedule-empty" data-active={treatment.status === 'active'}>
              <Clock size={26} className="shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <h3 className="text-xl font-semibold">Sin horarios configurados</h3>
                {treatment.status === 'active' ? (
                  <>
                    <p className="mt-2">Configurá los horarios de las tomas de este tratamiento.</p>
                    <Button appearance="brand" asChild className="mt-4">
                      <Link to={`/tratamientos/${treatment.id}/horarios`}>Configurar horarios</Link>
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
          ) : schedule ? (
            <p className="font-semibold">Horarios: {schedule.times.map((time) => time.slice(0, 5)).join(' · ')}</p>
          ) : null}
        </div>
        <section aria-labelledby="treatment-period-title">
          <h2 id="treatment-period-title" className="text-xl font-semibold">Duración del tratamiento</h2>
          <dl className="treatment-full-facts">
            <div><dt className="text-sm font-medium text-muted">Fecha de inicio</dt><dd className="mt-2">{formatEffectiveDate(treatment.start_date)}</dd></div>
            <div><dt className="text-sm font-medium text-muted">Fecha de finalización</dt><dd className="mt-2">{treatment.end_date === null ? 'Sin fecha de finalización (tratamiento continuo)' : formatEffectiveDate(treatment.end_date)}</dd></div>
          </dl>
        </section>
      </div>
    </>
  );
}
