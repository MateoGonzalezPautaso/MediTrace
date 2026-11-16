import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { useTreatmentForm } from '../../hooks/useTreatmentForm';
import type { Medication } from '../../types/medication';
import type { TreatmentPayload } from '../../types/treatment';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';
import { TreatmentFields } from './TreatmentFields';

interface TreatmentFormProps {
  medications: Medication[];
  onSubmit: (payload: TreatmentPayload) => Promise<void>;
}

export function TreatmentForm({ medications, onSubmit }: TreatmentFormProps) {
  const { values, errors, formError, requiresConsent, isSubmitting, submitAttempt, failedSubmitCount,
    firstInvalidField, handleChange, handleSubmit } = useTreatmentForm(onSubmit);
  const formErrorRef = useFocusOnFailure(failedSubmitCount);
  const formRef = useRef<HTMLFormElement>(null);
  const [catalogBusy, setCatalogBusy] = useState(false);

  useEffect(() => {
    if (firstInvalidField) {
      const control = formRef.current?.elements.namedItem(firstInvalidField);
      if (control instanceof HTMLElement) control.focus();
    }
  }, [firstInvalidField, submitAttempt]);

  return (
    <form ref={formRef} noValidate aria-label="Crear tratamiento" aria-busy={isSubmitting || catalogBusy}
      onSubmit={(event) => { if (catalogBusy) event.preventDefault(); else void handleSubmit(event); }} className="treatment-create-form">
      <TreatmentFields allowScheduleType medications={medications} values={values} errors={errors}
        isSubmitting={isSubmitting || catalogBusy} onCatalogBusyChange={setCatalogBusy} onChange={handleChange} />
      <div className="treatment-create-actions">
        <div aria-live="assertive" aria-atomic="true">
          {formError ? (
            <Alert tone="error" title={formError} focusRef={formErrorRef}>
              {requiresConsent ? <ConsentRequiredLink /> : null}
            </Alert>
          ) : null}
        </div>
        <p className="text-sm text-muted">{values.schedule_type === 'as_needed' ? 'Vas a poder registrar cada toma desde la agenda. No se generan pendientes ni recordatorios automáticos.' : 'Después de crear el tratamiento, podés configurar los horarios de las tomas.'}</p>
        <div className="treatment-create-buttons">
          <Button appearance="brand" type="submit" disabled={isSubmitting || catalogBusy}>{isSubmitting ? 'Guardando…' : 'Crear tratamiento'}</Button>
          <Button appearance="brand" type="button" variant="secondary" asChild>
            <Link to="/tratamientos">Cancelar</Link>
          </Button>
        </div>
      </div>
    </form>
  );
}
