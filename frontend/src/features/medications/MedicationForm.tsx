import { useEffect, useRef } from 'react';
import type { KeyboardEvent, Ref } from 'react';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useFocusOnFailure } from '../../hooks/useFocusOnFailure';
import { useMedicationForm } from '../../hooks/useMedicationForm';
import type { MedicationFormValues } from '../../hooks/useMedicationForm';
import type { MedicationPayload } from '../../types/medication';
import { ConsentRequiredLink } from '../privacy/ConsentRequiredLink';
import type { ScanProposal } from '../../types/medicationScan';

export interface MedicationFormProps {
  label: string;
  submitLabel: string;
  submittingLabel: string;
  initialValues?: MedicationFormValues;
  resetOnSuccess?: boolean;
  focusOnMount?: boolean;
    /** Values read from a photo of the box. Only the fields that are not null are applied. */
  suggestion?: ScanProposal | null;
  /**
   * Name and presentation come from the shared catalog: show them without
   * allowing changes, so only the personal stock can be edited (HU18).
   */
  profileReadOnly?: boolean;
  /**
   * Shows only the stock and the low-stock threshold (the stock page). Name and
   * presentation keep their initial values and are not rendered.
   */
  stockOnly?: boolean;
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
  profileReadOnly = false,
  stockOnly = false,
  suggestion,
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
  const stockRef = useRef<HTMLInputElement>(null);
  const thresholdRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusOnMount) {
      (profileReadOnly || stockOnly ? stockRef : nameRef).current?.focus();
    }
  }, [focusOnMount, profileReadOnly, stockOnly]);

  useEffect(() => {
    if (firstInvalidField === 'name') {
      nameRef.current?.focus();
    } else if (firstInvalidField === 'presentation') {
      presentationRef.current?.focus();
    } else if (firstInvalidField === 'stock_quantity') {
      stockRef.current?.focus();
    } else if (firstInvalidField === 'low_stock_threshold') {
      thresholdRef.current?.focus();
    }
  }, [firstInvalidField, submitAttempt]);

  // After creating a medication, focus returns to the first field to add another.
  useEffect(() => {
    if (resetOnSuccess && successCount > 0) {
      nameRef.current?.focus();
    }
  }, [resetOnSuccess, successCount]);

  // A photo proposal fills name and presentation without touching stock or threshold.
  useEffect(() => {
    if (!suggestion) return;
    if (suggestion.name !== null) handleChange('name', suggestion.name);
    if (suggestion.presentation !== null) handleChange('presentation', suggestion.presentation);
  }, [suggestion, handleChange]);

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
      className="medication-form flex flex-col gap-5"
    >
      {stockOnly ? null : (
        <>
          <TextField
            label="Nombre del medicamento"
            appearance="brand"
            name="name"
            autoComplete="off"
            hint={profileReadOnly ? 'Este dato viene del catálogo compartido y es de solo lectura.' : undefined}
            value={values.name}
            onChange={(next) => handleChange('name', next)}
            error={errors.name}
            isSubmitting={isSubmitting}
            readOnly={profileReadOnly}
            inputRef={nameRef}
          />

          <TextField
            label="Presentación"
            appearance="brand"
            name="presentation"
            autoComplete="off"
            hint={profileReadOnly
              ? 'Esta presentación viene del catálogo compartido y es de solo lectura.'
              : 'Por ejemplo: Comprimidos 500 mg, Jarabe 120 ml, Ampollas 1 ml. Copiá la presentación del envase; no es la cantidad indicada para cada toma.'}
            value={values.presentation}
            onChange={(next) => handleChange('presentation', next)}
            error={errors.presentation}
            isSubmitting={isSubmitting}
            readOnly={profileReadOnly}
            inputRef={presentationRef}
          />
        </>
      )}

      <TextField
        label="Cantidad disponible"
        appearance="brand"
        name="stock_quantity"
        type="number"
        inputMode="decimal"
        autoComplete="off"
        min="0"
        max="999999999.999"
        step="0.001"
        optional
        hint="Unidades que tenés ahora. Dejalo vacío si no querés indicarlo; 0 significa que no te queda ninguna. No es la cantidad indicada para cada toma."
        value={values.stock_quantity}
        onChange={(next) => handleChange('stock_quantity', next)}
        error={errors.stock_quantity}
        isSubmitting={isSubmitting}
        inputRef={stockRef}
      />

      <TextField
        label="Avisarme cuando queden (tomas)"
        appearance="brand"
        name="low_stock_threshold"
        type="number"
        inputMode="numeric"
        autoComplete="off"
        min="1"
        max="365"
        step="1"
        optional
        hint="Te avisamos cuando tu stock alcance para esta cantidad de tomas o menos. Se calcula con la cantidad por toma de tus tratamientos activos, así que también necesitás cargar la cantidad disponible. El aviso no compra nada. Dejalo vacío si no querés aviso."
        value={values.low_stock_threshold}
        onChange={(next) => handleChange('low_stock_threshold', next)}
        error={errors.low_stock_threshold}
        isSubmitting={isSubmitting}
        inputRef={thresholdRef}
      />

      <div aria-live="assertive" className="medication-form-feedback">
        {formError !== null ? (
          <Alert tone="error" title={formError} focusRef={formErrorRef as Ref<HTMLDivElement>}>
            {requiresConsent ? <ConsentRequiredLink /> : null}
          </Alert>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-3">
        <Button appearance="brand" type="submit" disabled={isSubmitting}>
          {isSubmitting ? submittingLabel : submitLabel}
        </Button>
        {onCancel ? (
          <Button appearance="brand" type="button" variant="secondary" disabled={isSubmitting} onClick={onCancel}>
            Cancelar
          </Button>
        ) : null}
      </div>
    </form>
  );
}
