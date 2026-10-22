import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useMedications } from '../../hooks/useMedications';
import { createTreatment } from '../../services/treatmentService';
import type { TreatmentDetail, TreatmentPayload } from '../../types/treatment';
import { formatEffectiveDate } from '../../utils/date';
import { formatFrequency, formatQuantity } from '../../utils/treatment';
import { TreatmentForm } from './TreatmentForm';

export function TreatmentPage() {
  const { medications, isLoading, loadError, reload } = useMedications();
  const [created, setCreated] = useState<TreatmentDetail | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  function handleReload() {
    headingRef.current?.focus();
    reload();
  }

  async function handleCreate(payload: TreatmentPayload): Promise<void> {
    setCreated(null);
    setCreated(await createTreatment(payload));
  }

  return (
    <main id="contenido-principal" tabIndex={-1} className="agenda-content treatment-create-page focus:outline-none">
      <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-semibold tracking-tight focus:outline-none sm:text-4xl">Crear tratamiento</h1>
      <p className="mt-2 max-w-2xl text-muted">
        Cargá el tratamiento según tu indicación profesional. Los campos marcados con
        {' '}<span aria-hidden="true">*</span> son obligatorios.
      </p>
      <div aria-live="polite" aria-atomic="true">
        {created ? (
          <div className="mt-6">
            <Alert tone="success" title="Tratamiento creado correctamente">
              <p>
                {created.medication.name}: {formatQuantity(created.quantity)} por toma,{' '}
                {formatFrequency(created.frequency_hours).toLowerCase()}.
              </p>
              <p>
                Inicio: {formatEffectiveDate(created.start_date)}. {created.end_date === null
                  ? 'Tratamiento continuo, sin fecha de finalización.'
                  : `Finalización: ${formatEffectiveDate(created.end_date)}.`}
              </p>
              <Link to={created.schedule_type === 'as_needed' ? '/agenda' : `/tratamientos/${created.id}/horarios`} className="treatment-text-link mt-2 underline">
                {created.schedule_type === 'as_needed' ? 'Ir a la agenda para registrar una toma' : 'Configurar los horarios de las tomas'}
              </Link>
            </Alert>
          </div>
        ) : null}
      </div>
      <div className="treatment-create-card mt-6">
        {isLoading ? (
          <p role="status" className="text-muted">Cargando tus medicamentos…</p>
        ) : loadError ? (
          <div className="flex flex-col items-start gap-4" role="alert">
            <Alert tone="error" title="No pudimos cargar tus medicamentos">
              <p>{loadError}</p>
            </Alert>
            <Button appearance="brand" type="button" variant="secondary" onClick={handleReload}>
              Reintentar
            </Button>
          </div>
        ) : medications.length === 0 ? (
          <Alert
            tone="info"
            title="Primero registrá un medicamento"
            className="bg-agenda-soft text-ink ring-0 [&>svg]:text-focus"
          >
            <Link to="/medicamentos" className="treatment-text-link underline">
              Ir a mis medicamentos
            </Link>
          </Alert>
        ) : (
          <TreatmentForm medications={medications} onSubmit={handleCreate} />
        )}
      </div>
      <footer className="agenda-footer">
        <p>MediTrace no realiza diagnósticos ni ajusta dosis. Consultá a tu profesional de salud.</p>
      </footer>
    </main>
  );
}
