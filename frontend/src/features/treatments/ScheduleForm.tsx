import { useEffect, useId, useRef } from 'react';
import { AlertCircle, Plus, Trash2 } from 'lucide-react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { MAX_TIMES_PER_DAY, useScheduleForm } from '../../hooks/useScheduleForm';
import type { SchedulePayload } from '../../types/schedule';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';

interface ScheduleFormProps {
  savedTimes: string[];
  requiredTimes: number | null;
  frequencyHours: number;
  onSubmit: (payload: SchedulePayload) => Promise<void>;
}

function timeFieldName(index: number): string {
  return `time-${index}`;
}

export function ScheduleForm({ savedTimes, requiredTimes, frequencyHours, onSubmit }: ScheduleFormProps) {
  const { times, errors, isSubmitting, submitAttempt, failedSubmitCount, firstInvalidIndex, addedIndex,
    handleChange, addTime, removeTime, handleSubmit } =
    useScheduleForm(savedTimes, requiredTimes, frequencyHours, onSubmit);
  const formErrorRef = useFocusOnFailure(failedSubmitCount);
  const formRef = useRef<HTMLFormElement>(null);
  const groupErrorId = `times-error-${useId()}`;
  const groupDescription = errors.group ? groupErrorId : undefined;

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
    removeTime(index);
    // El campo desaparece: el foco pasa al horario anterior, o al primero.
    window.requestAnimationFrame(() => focusTime(Math.max(index - 1, 0)));
  }

  const hint = requiredTimes === null
    ? `El tratamiento es cada ${frequencyHours} horas. Indicá a qué hora corresponde cada toma.`
    : `El tratamiento es cada ${frequencyHours} horas: indicá ${requiredTimes} ${
      requiredTimes === 1 ? 'horario' : 'horarios'
    } por día.`;

  return (
    <form ref={formRef} noValidate aria-label="Configurar horarios"
      onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-6">
      <p className="text-slate-700">{hint}</p>
      {errors.group ? (
        // Applies to every time at once, so each field is described by it too.
        <p id={groupErrorId} className="flex items-center gap-2 text-sm font-medium text-red-800">
          <AlertCircle className="size-4 shrink-0 text-red-700" aria-hidden="true" />
          <span>{errors.group}</span>
        </p>
      ) : null}
      <ul className="flex flex-col gap-4">
        {times.map((value, index) => (
          // Los horarios no tienen id propio y pueden repetirse mientras se editan.
          <li key={index} className="flex flex-wrap items-end gap-3">
            <div className="min-w-40 flex-1">
              <TextField label={`Horario ${index + 1}`} name={timeFieldName(index)} type="time"
                autoComplete="off" value={value} onChange={(next) => handleChange(index, next)}
                error={errors.times[index]} describedBy={groupDescription}
                isSubmitting={isSubmitting} />
            </div>
            <Button type="button" variant="secondary" onClick={() => handleRemove(index)}
              disabled={isSubmitting || times.length <= 1}
              aria-label={`Quitar horario ${index + 1}`}>
              <Trash2 className="size-5" aria-hidden="true" />
              Quitar
            </Button>
          </li>
        ))}
      </ul>
      <div>
        <Button type="button" variant="secondary" onClick={addTime}
          disabled={isSubmitting || times.length >= MAX_TIMES_PER_DAY}>
          <Plus className="size-5" aria-hidden="true" />
          Agregar horario
        </Button>
      </div>
      <div aria-live="assertive">
        {errors.form ? (
          <Alert tone="error" title={errors.form} focusRef={formErrorRef}>
            {errors.requiresConsent ? <ConsentRequiredLink /> : null}
          </Alert>
        ) : null}
      </div>
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? 'Guardando…' : 'Guardar horarios'}
      </Button>
    </form>
  );
}
