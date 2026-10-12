import { useEffect, useId, useRef } from 'react';
import { AlertCircle } from 'lucide-react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { useTreatmentForm } from '../../hooks/useTreatmentForm';
import type { Medication } from '../../types/medication';
import type { TreatmentPayload } from '../../types/treatment';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';

interface TreatmentFormProps {
  medications: Medication[];
  onSubmit: (payload: TreatmentPayload) => Promise<void>;
}

export function TreatmentForm({ medications, onSubmit }: TreatmentFormProps) {
  const { values, errors, formError, requiresConsent, isSubmitting, submitAttempt, failedSubmitCount,
    successCount, firstInvalidField, handleChange, handleSubmit } = useTreatmentForm(onSubmit);
  const formErrorRef = useFocusOnFailure(failedSubmitCount);
  const formRef = useRef<HTMLFormElement>(null);
  const id = useId();
  const medicationId = `medication-${id}`;
  const continuousId = `continuous-${id}`;

  useEffect(() => {
    if (firstInvalidField) {
      const control = formRef.current?.elements.namedItem(firstInvalidField);
      if (control instanceof HTMLElement) control.focus();
    }
  }, [firstInvalidField, submitAttempt]);

  useEffect(() => {
    if (successCount > 0) {
      const control = formRef.current?.elements.namedItem('medication_id');
      if (control instanceof HTMLElement) control.focus();
    }
  }, [successCount]);

  return (
    <form ref={formRef} noValidate aria-label="Crear tratamiento"
      onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <label htmlFor={medicationId} className="font-semibold text-slate-900">
          Medicamento <span aria-hidden="true">*</span>
        </label>
        <select id={medicationId} name="medication_id" required aria-required="true"
          value={values.medication_id} disabled={isSubmitting}
          aria-invalid={Boolean(errors.medication_id)}
          aria-describedby={errors.medication_id ? `${medicationId}-error` : undefined}
          onChange={(event) => handleChange('medication_id', event.target.value)}
          className="min-h-11 w-full rounded-lg border-2 border-slate-500 bg-white px-3 py-2 text-base text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800">
          <option value="">Seleccioná un medicamento</option>
          {medications.map((medication) => (
            <option key={medication.id} value={medication.id}>
              {medication.name} — {medication.presentation}
            </option>
          ))}
        </select>
        {errors.medication_id ? (
          <p id={`${medicationId}-error`} className="flex items-center gap-2 text-sm text-red-800">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />{errors.medication_id}
          </p>
        ) : null}
      </div>
      <TextField label="Cantidad por toma" name="quantity" type="number" autoComplete="off"
        min="0.001" max="999999999.999" step="0.001" value={values.quantity}
        hint="Indicá la cantidad en las unidades de tu medicamento (por ejemplo, comprimidos o ml), según tu indicación profesional."
        onChange={(value) => handleChange('quantity', value)} error={errors.quantity} isSubmitting={isSubmitting} />
      <TextField label="Frecuencia (cada cuántas horas)" name="frequency_hours" type="number"
        autoComplete="off" min="1" max="2147483647" step="1" value={values.frequency_hours}
        hint="Por ejemplo, 8 para cada 8 horas o 24 para una vez al día."
        onChange={(value) => handleChange('frequency_hours', value)}
        error={errors.frequency_hours} isSubmitting={isSubmitting} />
      <TextField label="Fecha de inicio" name="start_date" type="date" autoComplete="off"
        value={values.start_date} onChange={(value) => handleChange('start_date', value)}
        error={errors.start_date} isSubmitting={isSubmitting} />
      <div className="flex flex-col gap-2">
        <label htmlFor={continuousId} className="flex min-h-11 items-center gap-3 font-semibold text-slate-900">
          <input id={continuousId} name="is_continuous" type="checkbox" checked={values.is_continuous}
            disabled={isSubmitting} aria-describedby={`${continuousId}-hint`}
            onChange={(event) => handleChange('is_continuous', event.target.checked)}
            className="size-6 shrink-0 accent-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800" />
          Tratamiento continuo
        </label>
        <p id={`${continuousId}-hint`} className="text-sm text-slate-700">Sin fecha de finalización.</p>
      </div>
      {!values.is_continuous ? (
        <TextField label="Fecha de finalización" name="end_date" type="date" autoComplete="off"
          min={values.start_date || undefined} value={values.end_date}
          onChange={(value) => handleChange('end_date', value)} error={errors.end_date} isSubmitting={isSubmitting} />
      ) : null}
      <div aria-live="assertive">
        {formError ? (
          <Alert tone="error" title={formError} focusRef={formErrorRef}>
            {requiresConsent ? <ConsentRequiredLink /> : null}
          </Alert>
        ) : null}
      </div>
      <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Guardando…' : 'Crear tratamiento'}</Button>
    </form>
  );
}
