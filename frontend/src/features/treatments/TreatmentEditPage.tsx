import { ArrowLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useMedications } from '../../hooks/useMedications';
import { useTreatmentSchedule } from '../../hooks/useTreatmentSchedule';
import { useTreatment } from '../../hooks/useTreatments';
import { updateTreatment } from '../../services/treatmentService';
import type { Medication } from '../../types/medication';
import type { TreatmentDetail, TreatmentUpdatePayload } from '../../types/treatment';
import { formatFrequency, formatQuantity } from '../../utils/treatment';
import { TreatmentEditForm } from './TreatmentEditForm';

export function TreatmentEditPage() {
  const { id: rawId } = useParams<{ id: string }>();
  const id = Number(rawId);
  if (!/^[1-9]\d*$/.test(rawId ?? '') || !Number.isSafeInteger(id)) {
    return <Navigate to="/tratamientos" replace />;
  }
  return <TreatmentEditContent key={id} treatmentId={id} />;
}

/** The saved treatment keeps its own medication visible even if it was deleted from the catalog. */
function medicationOptions(medications: Medication[], treatment: TreatmentDetail): Medication[] {
  if (medications.some((item) => item.id === treatment.medication.id)) return medications;
  return [treatment.medication, ...medications];
}

function TreatmentEditContent({ treatmentId }: { treatmentId: number }) {
  const { treatment, isLoading: isTreatmentLoading, loadError: treatmentError, reload: reloadTreatment } = useTreatment(treatmentId);
  const { schedule, isLoading: isScheduleLoading, loadError: scheduleError, reload: reloadSchedule } = useTreatmentSchedule(treatmentId);
  const { medications, isLoading: isMedicationsLoading, loadError: medicationsError, reload: reloadMedications } = useMedications();
  const [saved, setSaved] = useState<TreatmentDetail | null>(null);
  // The last saved version: it stays after the confirmation is cleared by a new edit.
  const [latest, setLatest] = useState<TreatmentDetail | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const successRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (saved !== null) successRef.current?.focus();
  }, [saved]);

  function focusHeading() {
    headingRef.current?.focus();
  }

  function retryTreatment() {
    focusHeading();
    setLatest(null);
    reloadTreatment();
  }

  function retryMedications() {
    focusHeading();
    reloadMedications();
  }

  function retrySchedule() {
    focusHeading();
    reloadSchedule();
  }

  async function handleSubmit(payload: TreatmentUpdatePayload): Promise<void> {
    setSaved(null);
    const updated = await updateTreatment(treatmentId, payload);
    setLatest(updated);
    setSaved(updated);
  }

  // Only the loaded treatment decides whether the page is read only: a save never hides the form.
  const isFinished = treatment !== null && treatment.status === 'finished';
  const current = latest ?? treatment;

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content treatment-create-page focus:outline-none">
      <Link to={`/tratamientos/${treatmentId}`} className="treatment-text-link">
        <ArrowLeft className="size-5 shrink-0" aria-hidden="true" />
        Volver al tratamiento
      </Link>
      <h1 ref={headingRef} tabIndex={-1} className="mt-6 rounded text-3xl font-semibold tracking-tight sm:text-4xl">Editar tratamiento</h1>
      <p className="mt-2 max-w-2xl text-muted">
        Modificá el tratamiento según tu indicación profesional. Los cambios alcanzan a las tomas
        futuras que todavía no registraste; las pasadas y las registradas quedan intactas. Los campos
        marcados con <span aria-hidden="true">*</span><span className="sr-only">un asterisco</span> son obligatorios.
      </p>

      {isTreatmentLoading ? (
        <p role="status" className="mt-8 text-muted">Cargando el tratamiento…</p>
      ) : treatmentError !== null || treatment === null || current === null ? (
        <div role="alert" className="mt-8 flex flex-col items-start gap-4">
          <Alert tone="error" title="No pudimos cargar el tratamiento">
            <p>{treatmentError ?? 'Volvé a intentar la consulta.'}</p>
          </Alert>
          <Button appearance="brand" variant="secondary" onClick={retryTreatment}>Reintentar</Button>
        </div>
      ) : isFinished ? (
        <div className="mt-8 flex flex-col items-start gap-4">
          <Alert tone="info" title="Este tratamiento finalizó">
            <p>No se puede modificar un tratamiento que ya finalizó. Podés consultar sus datos y horarios.</p>
            <Link to={`/tratamientos/${treatmentId}`} className="treatment-text-link mt-2 underline">Volver al detalle del tratamiento</Link>
          </Alert>
        </div>
      ) : (
        <>
          <section aria-labelledby="edit-treatment-identity" className="treatment-schedule-context">
            <h2 id="edit-treatment-identity" className="text-xl font-semibold">{current.medication.name}</h2>
            <dl className="treatment-schedule-facts">
              <div><dt className="text-sm font-medium text-muted">Presentación</dt><dd className="mt-1">{current.medication.presentation}</dd></div>
              <div><dt className="text-sm font-medium text-muted">Configuración actual</dt><dd className="mt-1 font-semibold">{formatQuantity(current.quantity)} · {formatFrequency(current.frequency_hours)}</dd></div>
            </dl>
          </section>

          {/* The confirmation takes the focus, which already reads it: no live region on top. */}
          <div className="treatment-schedule-success">
            {saved ? (
              <Alert tone="success" title="Tratamiento actualizado correctamente" focusRef={successRef}>
                <p>{saved.medication.name}: {formatQuantity(saved.quantity)} por toma, {formatFrequency(saved.frequency_hours).toLowerCase()}.</p>
                <Link to={`/tratamientos/${treatmentId}`} className="treatment-text-link mt-2 underline">Ver el detalle del tratamiento</Link>
              </Alert>
            ) : null}
          </div>

          <div className="treatment-create-card mt-6">
            {isMedicationsLoading ? (
              <p role="status" className="text-muted">Cargando tus medicamentos…</p>
            ) : medicationsError !== null ? (
              <div role="alert" className="flex flex-col items-start gap-4">
                <Alert tone="error" title="No pudimos cargar tus medicamentos"><p>{medicationsError}</p></Alert>
                <Button appearance="brand" variant="secondary" onClick={retryMedications}>Reintentar</Button>
              </div>
            ) : isScheduleLoading ? (
              <p role="status" className="text-muted">Cargando los horarios del tratamiento…</p>
            ) : scheduleError !== null || schedule === null ? (
              <div role="alert" className="flex flex-col items-start gap-4">
                <Alert tone="error" title="No pudimos cargar los horarios"><p>{scheduleError ?? 'Volvé a intentar la consulta.'}</p></Alert>
                <Button appearance="brand" variant="secondary" onClick={retrySchedule}>Reintentar</Button>
              </div>
            ) : (
              <TreatmentEditForm medications={medicationOptions(medications, current)} treatment={treatment}
                schedule={schedule} onSubmit={handleSubmit} onEdit={() => setSaved(null)} />
            )}
          </div>
        </>
      )}
      <footer className="agenda-footer">
        <p>MediTrace no realiza diagnósticos ni ajusta dosis. Consultá a tu profesional de salud.</p>
      </footer>
    </main>
  );
}
