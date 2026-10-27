import { AlertCircle, Calculator, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TimeField } from '../../components/ui/TimeField';
import { canFillFromFirst, MAX_TIMES_PER_DAY, timesCountMessage } from '../../hooks/useScheduleForm';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { treatmentFormValues } from '../../hooks/useTreatmentForm';
import { useTreatmentEditForm } from '../../hooks/useTreatmentEditForm';
import type { Medication } from '../../types/medication';
import type { TreatmentSchedule } from '../../types/schedule';
import type { TreatmentDetail, TreatmentUpdatePayload } from '../../types/treatment';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';
import { TreatmentFields } from './TreatmentFields';

interface TreatmentEditFormProps {
  medications: Medication[];
  treatment: TreatmentDetail;
  schedule: TreatmentSchedule;
  onSubmit: (payload: TreatmentUpdatePayload) => Promise<void>;
  onEdit?: () => void;
}

function timeFieldName(index: number): string {
  return `time-${index}`;
}

export function TreatmentEditForm({ medications, treatment, schedule, onSubmit, onEdit }: TreatmentEditFormProps) {
  const hasSchedule = schedule.times.length > 0;
  const { values, times, errors, timeErrors, formError, requiresConsent, isSubmitting, submitAttempt,
    failedSubmitCount, focusTarget, addedTimeIndex, fillMessage, frequencyHours, requiredTimes, handleChange,
    handleTimeChange, fillTimesFromFirst, addTime, removeTime, handleSubmit } =
    useTreatmentEditForm(
      {
        initialValues: treatmentFormValues(treatment),
        initialTimes: hasSchedule ? schedule.times : [],
        hasSchedule,
        onEdit,
      },
      onSubmit,
    );
  const formErrorRef = useFocusOnFailure(failedSubmitCount);
  const formRef = useRef<HTMLFormElement>(null);
  const [catalogBusy, setCatalogBusy] = useState(false);
  const busy = isSubmitting || catalogBusy;

  function focusElement(name: string) {
    const control = formRef.current?.elements.namedItem(name);
    if (control instanceof HTMLElement) control.focus();
  }

  useEffect(() => {
    if (focusTarget === null) return;
    focusElement('field' in focusTarget ? focusTarget.field : timeFieldName(focusTarget.time));
  }, [focusTarget, submitAttempt]);

  useEffect(() => {
    if (addedTimeIndex !== null) focusElement(timeFieldName(addedTimeIndex));
  }, [addedTimeIndex]);

  function handleRemoveTime(index: number) {
    removeTime(index);
    // Move focus to a surviving field after removing a time.
    window.requestAnimationFrame(() => focusElement(timeFieldName(Math.max(index - 1, 0))));
  }

  const hint = timesCountMessage(frequencyHours, requiredTimes);
  const canFill = canFillFromFirst(frequencyHours);
  const groupErrorId = 'treatment-edit-times-error';
  const formatHintId = 'treatment-edit-times-format';
  // Every time is described by the 24-hour format hint and, if any, the group error.
  const groupDescription = timeErrors.group ? `${formatHintId} ${groupErrorId}` : formatHintId;

  return (
    <form ref={formRef} noValidate aria-label="Editar tratamiento" aria-busy={busy}
      onSubmit={(event) => { if (catalogBusy) event.preventDefault(); else void handleSubmit(event); }} className="treatment-create-form">
      <TreatmentFields medications={medications} values={values} errors={errors}
        isSubmitting={busy} onCatalogBusyChange={setCatalogBusy} onChange={handleChange} />
      {hasSchedule ? (
        <fieldset className="treatment-create-section">
          <legend className="text-xl font-semibold">Horarios de las tomas</legend>
          <p className="mt-2 text-muted">{hint}</p>
          <p id={formatHintId} className="mt-1 text-sm text-muted">Usá el formato de 24 horas, por ejemplo 08:00 o 20:30.</p>
          {canFill ? <p className="mt-1 text-sm text-muted">Cargá el horario 1 y completamos los demás cada {frequencyHours} horas.</p> : null}
          {timeErrors.group ? (
            <p id={groupErrorId} className="mt-4 flex items-center gap-2 text-sm font-medium text-danger">
              <AlertCircle className="size-4 shrink-0 text-danger" aria-hidden="true" />
              <span>{timeErrors.group}</span>
            </p>
          ) : null}
          <ul className="treatment-schedule-times">
            {times.map((value, index) => (
              // Times can be repeated during editing and have no stable ID.
              <li key={index} className="treatment-schedule-time">
                <div className="min-w-0">
                  <TimeField label={`Horario ${index + 1}`} name={timeFieldName(index)}
                    value={value} onChange={(next) => handleTimeChange(index, next)}
                    error={timeErrors.times[index]} describedBy={groupDescription}
                    isSubmitting={busy} />
                </div>
                <Button appearance="brand" type="button" variant="secondary" onClick={() => handleRemoveTime(index)}
                  disabled={busy || times.length <= 1}
                  aria-label={`Quitar horario ${index + 1}`}>
                  <Trash2 className="size-5" aria-hidden="true" />
                  Quitar
                </Button>
              </li>
            ))}
          </ul>
          <p role="status" className="mt-3 text-sm text-muted empty:mt-0">{fillMessage}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            {canFill ? (
              <Button appearance="brand" type="button" variant="secondary" onClick={fillTimesFromFirst} disabled={busy}>
                <Calculator className="size-5" aria-hidden="true" />
                Calcular desde el horario 1
              </Button>
            ) : null}
            <Button appearance="brand" type="button" variant="secondary" onClick={addTime}
              disabled={busy || times.length >= MAX_TIMES_PER_DAY}>
              <Plus className="size-5" aria-hidden="true" />
              Agregar horario
            </Button>
          </div>
        </fieldset>
      ) : null}
      <div className="treatment-create-actions">
        <div aria-live="assertive" aria-atomic="true">
          {formError ? (
            <Alert tone="error" title={formError} focusRef={formErrorRef}>
              {requiresConsent ? <ConsentRequiredLink /> : null}
            </Alert>
          ) : null}
        </div>
        <p className="text-sm text-muted">
          Los cambios se aplican a las tomas futuras. Las tomas ya registradas no se modifican.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button appearance="brand" type="submit" disabled={busy}>
            {isSubmitting ? 'Guardando…' : 'Guardar cambios'}
          </Button>
          <Button appearance="brand" type="button" variant="secondary" asChild>
            <Link to={`/tratamientos/${treatment.id}`}>Cancelar</Link>
          </Button>
        </div>
      </div>
    </form>
  );
}
