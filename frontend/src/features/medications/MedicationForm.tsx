import { useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { useMedicationForm } from '../../hooks/useMedicationForm';
import type { MedicationPayload } from '../../types/medication';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';

export interface MedicationFormProps {
  label: string;
  submitLabel: string;
  submittingLabel: string;
  initialValues?: MedicationPayload;
  resetOnSuccess?: boolean;
  focusOnMount?: boolean;
  onSubmit: (payload: MedicationPayload) => Promise<void>;
  onCancel?: () => void;
}

export function MedicationForm({
  label,
  submitLabel,
  submittingLabel,
  initialValues,
  resetOnSuccess = false,
  focusOnMount = false,
  onSubmit,
  onCancel,
}: MedicationFormProps) {
  const {
    values,
    errors,
    formError,
    requiresConsent,
    isSubmitting,
    submitAttempt,
    failedSubmitCount,
    successCount,
    firstInvalidField,
    handleChange,
    handleSubmit,
  } = useMedicationForm({ initialValues, resetOnSuccess, onSubmit });
  const formErrorRef = useFocusOnFailure(failedSubmitCount);

  const nameRef = useRef<HTMLInputElement>(null);
  const presentationRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusOnMount) {
      nameRef.current?.focus();
    }
  }, [focusOnMount]);

  useEffect(() => {
    if (firstInvalidField === 'name') {
      nameRef.current?.focus();
    } else if (firstInvalidField === 'presentation') {
      presentationRef.current?.focus();
    }
  }, [firstInvalidField, submitAttempt]);

  // Al agregar un medicamento, el foco vuelve al primer campo para cargar otro.
  useEffect(() => {
    if (resetOnSuccess && successCount > 0) {
      nameRef.current?.focus();
    }
  }, [resetOnSuccess, successCount]);

  // Escape cancels an edition, like its "Cancelar" button.
  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Escape' && onCancel && !isSubmitting) {
      event.preventDefault();
      onCancel();
    }
  }

  return (
    <form
      noValidate
      aria-label={label}
      onKeyDown={handleKeyDown}
      onSubmit={(event) => void handleSubmit(event)}
      className="flex flex-col gap-6"
    >
      <TextField
        label="Nombre del medicamento"
        name="name"
        autoComplete="off"
        value={values.name}
        onChange={(next) => handleChange('name', next)}
        error={errors.name}
        isSubmitting={isSubmitting}
        inputRef={nameRef}
      />

      <TextField
        label="Presentación"
        name="presentation"
        autoComplete="off"
        hint="Por ejemplo: Comprimidos 500 mg, Jarabe 120 ml, Ampollas 1 ml."
        value={values.presentation}
        onChange={(next) => handleChange('presentation', next)}
        error={errors.presentation}
        isSubmitting={isSubmitting}
        inputRef={presentationRef}
      />

      <div aria-live="assertive">
        {formError !== null ? (
          <Alert tone="error" title={formError} focusRef={formErrorRef}>
            {requiresConsent ? <ConsentRequiredLink /> : null}
          </Alert>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? submittingLabel : submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="secondary" disabled={isSubmitting} onClick={onCancel}>
            Cancelar
          </Button>
        ) : null}
      </div>
    </form>
  );
}