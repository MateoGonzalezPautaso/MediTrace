import { ArrowLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useTreatmentSchedule } from '../../hooks/useTreatmentSchedule';
import { useTreatment } from '../../hooks/useTreatments';
import type { SchedulePayload } from '../../types/schedule';
import { parseRouteId } from '../../utils/routeId';
import { formatQuantity } from '../../utils/treatment';
import { ScheduleForm } from './ScheduleForm';

export function SchedulePage() {
  const id = parseRouteId(useParams().treatmentId);
  if (id === null) {
    return <Navigate to="/tratamientos" replace />;
  }
  return <ScheduleContent key={id} treatmentId={id} />;
}

function ScheduleContent({ treatmentId }: { treatmentId: number }) {
  const { schedule, isLoading, loadError, reload, saveSchedule } = useTreatmentSchedule(treatmentId);
  const { treatment, isLoading: isTreatmentLoading, loadError: treatmentError, reload: reloadTreatment } = useTreatment(treatmentId);
  const [saved, setSaved] = useState<string[] | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const treatmentHeadingRef = useRef<HTMLHeadingElement>(null);
  const successRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (saved !== null) successRef.current?.focus();
  }, [saved]);

  function handleReload() {
    headingRef.current?.focus();
    reload();
  }

  function handleTreatmentReload() {
    treatmentHeadingRef.current?.focus();
    reloadTreatment();
  }

  async function handleSave(payload: SchedulePayload): Promise<void> {
    setSaved(null);
    const result = await saveSchedule(payload);
    setSaved(result.times);
  }

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content treatment-schedule-page focus:outline-none">
      <Link to={`/tratamientos/${treatmentId}`} className="treatment-text-link">
        <ArrowLeft className="size-5 shrink-0" aria-hidden="true" />
        Volver al tratamiento
      </Link>
      <h1 ref={headingRef} tabIndex={-1} className="mt-6 rounded text-3xl font-semibold tracking-tight sm:text-4xl">Configurar horarios</h1>
      <p className="mt-2 max-w-2xl text-muted">
        Definí a qué hora corresponde cada toma, según tu indicación profesional. Los campos
        marcados con <span aria-hidden="true">*</span><span className="sr-only">un asterisco</span> son obligatorios.
      </p>
      <section aria-labelledby="schedule-treatment-title" className="treatment-schedule-context">
        <h2 id="schedule-treatment-title" ref={treatmentHeadingRef} tabIndex={-1} className="rounded text-xl font-semibold">
          {treatment ? treatment.medication.name : 'Tratamiento'}
        </h2>
        {isTreatmentLoading ? <p role="status" className="mt-2 text-muted">Cargando los datos del tratamiento…</p>
          : treatmentError || treatment === null ? (
            <div role="alert" className="mt-3 flex flex-col items-start gap-3">
              <Alert tone="error" title="No pudimos cargar los datos del tratamiento">
                <p>{treatmentError ?? 'Volvé a intentar la consulta.'}</p>
              </Alert>
              <Button appearance="brand" variant="secondary" onClick={handleTreatmentReload}>Reintentar tratamiento</Button>
            </div>
          ) : (
            <dl className="treatment-schedule-facts">
              <div><dt className="text-sm font-medium text-muted">Presentación</dt><dd className="mt-1">{treatment.medication.presentation}</dd></div>
              <div><dt className="text-sm font-medium text-muted">Cantidad por toma</dt><dd className="mt-1 font-semibold">{formatQuantity(treatment.quantity)}</dd></div>
            </dl>
          )}
      </section>
      <div aria-live="polite" aria-atomic="true" className="treatment-schedule-success">
        {saved ? (
          <Alert tone="success" title="Horarios guardados correctamente" focusRef={successRef}>
            <p>Tomas a las {saved.join(', ')}.</p>
          </Alert>
        ) : null}
      </div>
      <div className="treatment-schedule-card">
        {isLoading ? (
          <p role="status" className="text-muted">Cargando los horarios del tratamiento…</p>
        ) : loadError || schedule === null ? (
          <div className="flex flex-col items-start gap-4" role="alert">
            <Alert tone="error" title="No pudimos cargar los horarios">
              <p>{loadError ?? 'Volvé a intentar la consulta.'}</p>
            </Alert>
            <Button appearance="brand" type="button" variant="secondary" onClick={handleReload}>Reintentar</Button>
          </div>
        ) : (
          schedule.frequency_hours === null ? <p>Este tratamiento es según necesidad y no lleva horarios fijos.</p> : <ScheduleForm savedTimes={schedule.times} requiredTimes={schedule.required_times}
            frequencyHours={schedule.frequency_hours} onSubmit={handleSave} onEdit={() => setSaved(null)} />
        )}
      </div>
      <footer className="agenda-footer">
        <p>MediTrace no realiza diagnósticos ni ajusta dosis. Consultá a tu profesional de salud.</p>
      </footer>
    </main>
  );
}
