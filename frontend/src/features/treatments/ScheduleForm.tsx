import { useEffect, useId, useRef } from 'react';
import { AlertCircle, Plus, Trash2, Calculator } from 'lucide-react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TimeField } from '../../components/ui/TimeField';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { canFillFromFirst, MAX_TIMES_PER_DAY, timesCountMessage, useScheduleForm } from '../../hooks/useScheduleForm';
import type { SchedulePayload } from '../../types/schedule';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';

interface ScheduleFormProps {
  savedTimes: string[];
  requiredTimes: number;
  frequencyHours: number;
  onEdit?: () => void;
  onSubmit: (payload: SchedulePayload) => Promise<void>;
}

function timeFieldName(index: number): string {
  return `time-${index}`;
}

export function ScheduleForm({ savedTimes, requiredTimes, frequencyHours, onSubmit, onEdit }: ScheduleFormProps) {
  const { times, errors, isSubmitting, submitAttempt, failedSubmitCount, firstInvalidIndex, addedIndex, fillMessage,
    handleChange, fillFromFirst, addTime, removeTime, handleSubmit } =
    useScheduleForm(savedTimes, requiredTimes, frequencyHours, onSubmit);
  const formErrorRef = useFocusOnFailure(failedSubmitCount);
  const formRef = useRef<HTMLFormElement>(null);
  const groupErrorId = `times-error-${useId()}`;
  const formatHintId = `times-format-${useId()}`;
  // Every time is described by the 24-hour format hint and, if any, the group error.
  const groupDescription = errors.group ? `${formatHintId} ${groupErrorId}` : formatHintId;

  function focusTime(index: number) {
    const control = formRef.current?.elements.namedItem(timeFieldName(index));
    if (control instanceof HTMLElement) control.focus();
  }

  useEffect(() => {
    if (firstInvalidIndex !== null) focusTime(firstInvalidIndex);
  }, [firstInvalidIndex, submitAttempt]);

  useEffect(() => {
    if (addedIndex !== null) focusTime(addedIndex);
  }, [addedIndex]);

  function handleRemove(index: number) {
    onEdit?.();
    removeTime(index);
    // Move focus to a surviving field after removing a time.
    window.requestAnimationFrame(() => focusTime(Math.max(index - 1, 0)));
  }

  const hint = timesCountMessage(frequencyHours, requiredTimes);
  const canFill = canFillFromFirst(frequencyHours);

  return (
    <form ref={formRef} noValidate aria-label="Configurar horarios"
      onSubmit={(event) => void handleSubmit(event)} className="treatment-schedule-form">
      <fieldset className="min-w-0">
        <legend className="text-xl font-semibold">Horarios de las tomas</legend>
        <p className="mt-2 text-muted">{hint}</p>
        <p id={formatHintId} className="mt-1 text-sm text-muted">Usá el formato de 24 horas, por ejemplo 08:00 o 20:30.</p>
        {canFill ? <p className="mt-1 text-sm text-muted">Cargá el horario 1 y completamos los demás cada {frequencyHours} horas.</p> : null}
        {savedTimes.length === 0 ? <p className="mt-3 text-sm text-muted">Todavía no hay horarios guardados para este tratamiento.</p> : null}
        {errors.group ? (
          // Applies to every time at once, so each field is described by it too.
          <p id={groupErrorId} className="mt-4 flex items-center gap-2 text-sm font-medium text-danger">
            <AlertCircle className="size-4 shrink-0 text-danger" aria-hidden="true" />
            <span>{errors.group}</span>
          </p>
        ) : null}
        <ul className="treatment-schedule-times">
          {times.map((value, index) => (
            // Times can be repeated during editing and have no stable ID.
            <li key={index} className="treatment-schedule-time">
              <div className="min-w-0">
                <TimeField label={`Horario ${index + 1}`} name={timeFieldName(index)}
                  value={value} onChange={(next) => { onEdit?.(); handleChange(index, next); }}
                  error={errors.times[index]} describedBy={groupDescription}
                  isSubmitting={isSubmitting} />
              </div>
              <Button appearance="brand" type="button" variant="secondary" onClick={() => handleRemove(index)}
                disabled={isSubmitting || times.length <= 1}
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
            <Button appearance="brand" type="button" variant="secondary" onClick={() => { onEdit?.(); fillFromFirst(); }}
              disabled={isSubmitting}>
              <Calculator className="size-5" aria-hidden="true" />
              Calcular desde el horario 1
            </Button>
          ) : null}
          <Button appearance="brand" type="button" variant="secondary" onClick={() => { onEdit?.(); addTime(); }}
            disabled={isSubmitting || times.length >= MAX_TIMES_PER_DAY}>
            <Plus className="size-5" aria-hidden="true" />
            Agregar horario
          </Button>
        </div>
      </fieldset>
      <div className="treatment-schedule-actions">
        <div aria-live="assertive">
          {errors.form ? (
            <Alert tone="error" title={errors.form} focusRef={formErrorRef}>
              {errors.requiresConsent ? <ConsentRequiredLink /> : null}
            </Alert>
          ) : null}
        </div>
        <Button appearance="brand" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Guardando…' : 'Guardar horarios'}
        </Button>
      </div>
    </form>
  );
}
